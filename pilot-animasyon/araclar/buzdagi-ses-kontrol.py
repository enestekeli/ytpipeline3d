"""Üretilen sesi Whisper ile geri dinletip bölüm bölüm kelime hatasını ve hızı ölçer.

Kullanım (faster-whisper kurulu python ile):
    C:/Users/Windows/AppData/Local/Programs/Python/Python313/python araclar/buzdagi-ses-kontrol.py [ses_klasoru zamanlama.json]

Karşılaştırma harf düzeyinde yapılır (boşluk, kesme işareti ve şapka yok sayılır, rakamlar
yazıya çevrilir): "buz dağı/buzdağı", "Halfeti'nin/Halfetinin", "2400/iki bin dört yüz" hata sayılmaz.

Ayrıca her cümlenin harf başına süresine bakar: ortalamadan çok uzun cümle,
TTS'in takıldığını ya da tekrar ettiğini gösterir.
"""
import difflib
import json
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel
from num2words import num2words

KOK = Path(__file__).resolve().parent.parent
ZAMANLAMA = KOK / "src" / "buzdagi" / "zamanlama.json"
MODEL = "C:/Users/Windows/yerel-tts/whisper-small"


def kelimeler(metin: str) -> list[str]:
    metin = re.sub(r"\d+", lambda m: " " + num2words(int(m.group()), lang="tr") + " ", metin.replace(".", "").replace(",", " "))
    metin = metin.replace("İ", "i").replace("I", "ı").lower().replace("â", "a").replace("î", "i").replace("û", "u")
    metin = re.sub(r"['’]", "", metin)
    return re.sub(r"[^\wçğıöşü ]", " ", metin).split()


def main() -> None:
    ses_dir = Path(sys.argv[1]) if len(sys.argv) > 2 else KOK / "public" / "buzdagi" / "ses"
    zamanlama = json.loads((Path(sys.argv[2]) if len(sys.argv) > 2 else ZAMANLAMA).read_text(encoding="utf-8"))
    model = WhisperModel(MODEL, device="cpu", compute_type="int8")
    oranlar = [(c["son"] - c["bas"]) / len(c["metin"]) for b in zamanlama["bolumler"] for c in b["cumleler"]]
    ortalama = sum(oranlar) / len(oranlar)
    print(f"motor: {zamanlama['motor']}")
    for b in zamanlama["bolumler"]:
        hedef = kelimeler(" ".join(c["metin"] for c in b["cumleler"]))
        parcalar, _ = model.transcribe(str(ses_dir / f"{b['id']}.wav"), language="tr", beam_size=5)
        duyulan = kelimeler(" ".join(p.text for p in parcalar))
        a, d = "".join(hedef), "".join(duyulan)
        harf = difflib.SequenceMatcher(a=a, b=d, autojunk=False)
        hata_harf = sum(max(i2 - i1, j2 - j1) for op, i1, i2, j1, j2 in harf.get_opcodes() if op != "equal")
        eslesme = difflib.SequenceMatcher(a=hedef, b=duyulan)
        farklar = [f"{' '.join(hedef[i1:i2])} → {' '.join(duyulan[j1:j2])}" for op, i1, i2, j1, j2 in eslesme.get_opcodes()
                   if op != "equal" and "".join(hedef[i1:i2]) != "".join(duyulan[j1:j2])]
        uzun = [i for i, c in enumerate(b["cumleler"]) if (c["son"] - c["bas"]) / len(c["metin"]) > 1.6 * ortalama]
        print(f"{b['id']:11} harf hatası %{100 * hata_harf / len(a):4.1f}  {len(kelimeler(' '.join(c['metin'] for c in b['cumleler']))) / b['sure'] * 60:4.0f} k/dk  uzun cümle: {uzun or '-'}")
        for f in farklar[:6]:
            print(f"   {f}")


if __name__ == "__main__":
    main()
