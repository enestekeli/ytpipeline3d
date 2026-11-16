"""Buz dağı videosunun sesini YEREL TTS ile üretir (bulut yok, kredi yok).

Kullanım (motorun kendi sanal ortamının python'u ile):
    C:/Users/Windows/yerel-tts/piper/Scripts/python araclar/buzdagi-ses.py piper
    C:/Users/Windows/yerel-tts/chatterbox/Scripts/python araclar/buzdagi-ses.py chatterbox [referans.wav] [--sadece id,id] [--tohum N]

--sadece: yalnız bu bölümleri yeniden üretir, diğerlerinin sesi ve zamanı korunur.
--tohum: Chatterbox her üretimde biraz farklı okur; bozuk çıkan bölüm başka tohumla denenir.

Çıktı: public/buzdagi/ses/<bolum>.wav ve src/buzdagi/zamanlama.json
(bölüm süreleri + her cümlenin bölüm içindeki başlangıç ve bitişi).
"""
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

KOK = Path(__file__).resolve().parent.parent
SENARYO = KOK / "buzdagi" / "senaryo.json"
SES_DIR = KOK / "public" / "buzdagi" / "ses"
ZAMANLAMA = KOK / "src" / "buzdagi" / "zamanlama.json"
YEREL = Path("C:/Users/Windows/yerel-tts")

CUMLE_ARASI = 0.30  # cümleler arası sessizlik (sn)
ESIK = 0.012  # baştaki/sondaki sessizliği kırpma eşiği (tam ölçeğe göre)
HIZ = {"piper": 1.0, "chatterbox": 1.08}  # Chatterbox ~117 k/dk okuyor; atempo tonu bozmadan hızlandırır

# Yalnız seslendirilen metne uygulanır, altyazı asıl yazımı gösterir.
# Chatterbox "gölün"ü "görün" okuyor; "göllün" yazınca doğru çıkıyor (Whisper ile denendi).
TELAFFUZ = [(r"\b([Gg])öl(?=[üu])", r"\1öll")]


def okunus(metin: str) -> str:
    for kalip, yerine in TELAFFUZ:
        metin = re.sub(kalip, yerine, metin)
    return metin


def hizlandir(x: np.ndarray, sr: int, hiz: float) -> np.ndarray:
    if hiz == 1:
        return x
    komut = ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "pipe:0", "-af", f"atempo={hiz}", "-f", "f32le", "pipe:1"]
    return np.frombuffer(subprocess.run(komut, input=x.tobytes(), capture_output=True, check=True).stdout, dtype=np.float32)


def piper_motoru():
    from piper import PiperVoice

    ses = PiperVoice.load(str(YEREL / "sesler" / "tr_TR-dfki-medium.onnx"))
    sr = ses.config.sample_rate

    def uret(metin: str) -> np.ndarray:
        parcalar = [p.audio_float_array for p in ses.synthesize(metin)]
        return np.concatenate(parcalar).astype(np.float32)

    return uret, sr


def chatterbox_motoru(referans: str | None, tohum: int):
    import torch
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    # Model dosyaları curl ile önceden indirildi (Hugging Face indiricisi bu ağda kopuyordu).
    model = ChatterboxMultilingualTTS.from_local(YEREL / "chatterbox-model", "cuda" if torch.cuda.is_available() else "cpu")

    def uret(metin: str) -> np.ndarray:
        torch.manual_seed(tohum)  # aynı tohum, aynı okuma
        wav = model.generate(metin, language_id="tr", audio_prompt_path=referans, exaggeration=0.45, cfg_weight=0.5)
        return wav.squeeze(0).cpu().numpy().astype(np.float32)

    return uret, model.sr


def kirp(x: np.ndarray, sr: int) -> np.ndarray:
    dolu = np.flatnonzero(np.abs(x) > ESIK)
    if len(dolu) == 0:
        return x
    pay = int(0.04 * sr)
    return x[max(0, dolu[0] - pay): dolu[-1] + pay]


def yaz(yol: Path, x: np.ndarray, sr: int) -> None:
    x = np.clip(x, -1, 1)
    with wave.open(str(yol), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def secenek(ad: str) -> str | None:
    return sys.argv[sys.argv.index(ad) + 1] if ad in sys.argv else None


def main() -> None:
    motor = sys.argv[1]
    sadece = set(secenek("--sadece").split(",")) if secenek("--sadece") else None
    konumsal = [a for i, a in enumerate(sys.argv[2:], 2) if not a.startswith("--") and not sys.argv[i - 1].startswith("--")]
    if motor == "piper":
        uret, sr = piper_motoru()
    elif motor == "chatterbox":
        uret, sr = chatterbox_motoru(konumsal[0] if konumsal else None, int(secenek("--tohum") or 7))
    else:
        raise SystemExit(f"bilinmeyen motor: {motor}")
    eski = {b["id"]: b for b in json.loads(ZAMANLAMA.read_text(encoding="utf-8"))["bolumler"]} if sadece else {}

    SES_DIR.mkdir(parents=True, exist_ok=True)
    ZAMANLAMA.parent.mkdir(parents=True, exist_ok=True)
    senaryo = json.loads(SENARYO.read_text(encoding="utf-8"))
    ara = np.zeros(int(CUMLE_ARASI * sr), dtype=np.float32)
    cikti = {"motor": motor, "bolumler": []}
    for bolum in senaryo["bolumler"]:
        if sadece and bolum["id"] not in sadece:
            cikti["bolumler"].append(eski[bolum["id"]])
            continue
        parcalar, cumleler, t = [], [], 0.0
        for i, metin in enumerate(bolum["cumleler"]):
            x = hizlandir(kirp(uret(okunus(metin)), sr), sr, HIZ[motor])
            if i:
                parcalar.append(ara)
                t += CUMLE_ARASI
            cumleler.append({"metin": metin, "bas": round(t, 3), "son": round(t + len(x) / sr, 3)})
            parcalar.append(x)
            t += len(x) / sr
        yaz(SES_DIR / f"{bolum['id']}.wav", np.concatenate(parcalar), sr)
        etiket = {k: bolum.get(k, "") for k in ("ad", "yer", "tarih")}
        cikti["bolumler"].append({"id": bolum["id"], "katman": bolum["katman"], **etiket, "sure": round(t, 3), "cumleler": cumleler})
        print(f"{bolum['id']:11} {t:6.1f} sn")
    ZAMANLAMA.write_text(json.dumps(cikti, ensure_ascii=False, indent="\t"), encoding="utf-8")
    print(f"toplam {sum(b['sure'] for b in cikti['bolumler']):.1f} sn")


if __name__ == "__main__":
    main()
