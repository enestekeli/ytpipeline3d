#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Yerel TTS işçisi: metni yerel Chatterbox kurulumuyla (ayrı klasör, kendi .venv'i) seslendirir.

TTS klasörüne DOKUNMAZ: oradaki tts_engine.py içe aktarılır, çıktı başka yere yazılır.
TTS klasörünün kendi Python'uyla çalıştırılır:
    <tts>\\.venv\\Scripts\\python.exe yerel_tts_uret.py --tts-klasor <tts> --metin m.txt --cikti ses.wav
        --parcalar parcalar.json --dil en --ses erkek_tok [--temperature 0.8 --exaggeration 0.5 --cfg 0.5]

stdout:  "ILERLEME 12/140" satırları, sonda tek satır  SONUC {"ok":true,"sure":..,"parca":..,"cihaz":".."}
parcalar.json: [{"bas": sn, "bit": sn, "metin": "..."}]  (motorun kendi parça zamanları; altyazı yedeği)

--onbellek <klasör>: PARÇA ÖNBELLEĞİ. Metin 1-2 cümlelik parçalara bölünür; her parçanın sesi
(metin + ses + ayarlar anahtarıyla) bu klasöre yazılır. Senaryoda birkaç cümle değişip ses
yeniden istendiğinde yalnız değişen parçalar üretilir, gerisi diskten okunur (10 dk'lık anlatım
~11 dk yerine saniyeler; hepsi önbellekteyse model hiç yüklenmez). Önbellekten gelen parça
örnek örnek aynıdır: değişmeyen cümlelerin süresi de değişmez.

--izgara <sn> (varsayılan 0.2): parçalar arası sessizlik sabit 0,25 sn yerine en az --en-az-ara
(0.15) olacak biçimde uzatılır ki HER PARÇA ızgaranın katında başlasın. 0,2 sn hem tam milisaniye
hem 15 ve 30 fps'te tam kare sayısıdır: bir cümle değişince sonraki bütün zamanlar tam kare kadar
kayar, değişmeyen sahneler derleyiciden birebir aynı çıkar ve render önbelleğinden gelir. Ortalama
ara yine ~0,25 sn. parcalar.json'daki "anahtar" parçanın önbellek adıdır (kelime zamanları da onunla saklanır).
"""
import argparse
import hashlib
import json
import os
import sys
import time


class _OnbellekYok(Exception):
    pass


def onbellekli_uret(a, metin, t0):
    """Motorun synthesize_segments döngüsünün parça önbellekli eşi (aynı bölme, aynı temizlik, aynı ara)."""
    import numpy as np
    import soundfile as sf
    try:
        import tts_engine as te
        split_text, clean_chunk, voiced_span = te.split_text, te.clean_chunk, te._voiced_span
        PAUSE_SEC, MTL_MAX, SRT_MAX = te.PAUSE_SEC, te.MTL_MAX_CHARS, te.SRT_MAX_CHARS
    except Exception as e:  # noqa: BLE001
        raise _OnbellekYok("tts_engine iç işlevleri yok (%s)" % e)

    dil = (a.dil or "en").lower()
    mtl = dil != "en"
    ses_yolu = te.resolve_voice(a.ses) if a.ses else None
    ses_imza = ""
    if ses_yolu and os.path.isfile(ses_yolu):
        st = os.stat(ses_yolu)
        ses_imza = "%s:%d:%d" % (os.path.basename(ses_yolu), st.st_size, int(st.st_mtime))
    if mtl:
        metin = te.strip_tags(metin)
    max_chars = a.parca_karakter or SRT_MAX
    if mtl:
        max_chars = min(max_chars, MTL_MAX)
    chunks = split_text(metin, max_chars)
    if not chunks:
        return {"ok": False, "hata": "metin parçalara bölünemedi"}
    os.makedirs(a.onbellek, exist_ok=True)
    temiz = not a.temizleme_yok

    def anahtar(chunk):
        ayar = [chunk, dil, ses_imza, a.temperature, a.exaggeration, a.cfg, temiz, "p1"]
        if not mtl:
            ayar += [a.top_p, a.repetition_penalty]
        return hashlib.sha1(json.dumps(ayar, ensure_ascii=False).encode("utf-8")).hexdigest()

    def hazir(y):
        return os.path.isfile(y) and os.path.getsize(y) > 256

    anahtarlar = [anahtar(c) for c in chunks]
    yollar = [os.path.join(a.onbellek, k + ".flac") for k in anahtarlar]
    eksik = sum(1 for y in yollar if not hazir(y))
    print("ONBELLEK %d/%d" % (len(chunks) - eksik, len(chunks)), flush=True)

    eng = None
    sr = 24000
    if eksik:
        print("ILERLEME yukleniyor", flush=True)
        from local_service import get_engine
        eng = get_engine(warmup=True, languages=(dil,))
        print("CIHAZ " + eng.device_name, flush=True)
        eng.slot(dil).set_voice(ses_yolu)
        sr = eng.sr
    uretilen = 0
    parts, segments, pos = [], [], 0
    for i, chunk in enumerate(chunks):
        print("ILERLEME %d/%d" % (i + 1, len(chunks)), flush=True)
        y = yollar[i]
        if not hazir(y):
            if mtl:
                wav = eng._generate_mtl(chunk, dil, a.temperature, a.exaggeration, a.cfg)
            else:
                wav = eng.turbo.model.generate(chunk, temperature=a.temperature, top_p=a.top_p,
                                               repetition_penalty=a.repetition_penalty)
            wav = wav.squeeze(0).numpy().astype(np.float32)
            if temiz:
                wav = clean_chunk(wav, sr, keep_events=(not mtl and "[" in chunk))
            gecici = y + ".%d.tmp.flac" % os.getpid()
            sf.write(gecici, wav, sr, format="FLAC", subtype="PCM_16")
            os.replace(gecici, y)
            uretilen += 1
        # Taze üretilen parça da diskten okunur: iki çalıştırmada aynı örnekler, aynı süre.
        wav, dsr = sf.read(y, dtype="float32")
        if wav.ndim > 1:
            wav = wav[:, 0]
        if eng is None:
            sr = dsr
        elif dsr != sr:
            raise _OnbellekYok("önbellek parçası %d Hz, motor %d Hz" % (dsr, sr))
        os.utime(y, None)  # kullanılan parça taze sayılır (süpürme mtime'a bakar)
        b0, b1 = voiced_span(wav, sr)
        segments.append(((pos + b0) / sr, (pos + b1) / sr, chunk, anahtarlar[i], pos / sr, (pos + len(wav)) / sr))
        parts.append(wav)
        pos += len(wav)
        if i < len(chunks) - 1:
            dilim = int(round(a.izgara * sr)) if a.izgara and a.izgara > 0 else 0
            if dilim > 0:  # sonraki parça ızgaranın katında başlar
                ara = -(-(len(wav) + int(sr * a.en_az_ara)) // dilim) * dilim - len(wav)
            else:
                ara = int(sr * PAUSE_SEC)
            parts.append(np.zeros(ara, dtype=np.float32))
            pos += ara
    ses = np.concatenate(parts) if parts else np.zeros(0, dtype=np.float32)
    if len(ses) == 0:
        return {"ok": False, "hata": "motor ses üretmedi"}
    sf.write(a.cikti, ses, sr)
    with open(a.parcalar, "w", encoding="utf-8") as f:
        # konum/son: parçanın ses dosyasındaki yeri (sessiz payları dahil) — kısmi hizalama bu aralıkları keser
        json.dump([{"bas": round(float(s), 3), "bit": round(float(e), 3), "metin": t, "anahtar": k,
                    "konum": round(float(k0), 6), "son": round(float(k1), 6)} for s, e, t, k, k0, k1 in segments], f, ensure_ascii=False)
    # Süpürme: bu çalıştırmada kullanılmayan ve 14 günden eski parçalar silinir.
    kullanilan = set(os.path.abspath(y) for y in yollar) | set(os.path.abspath(os.path.join(a.onbellek, k + ".zaman.json")) for k in anahtarlar)
    sinir = time.time() - 14 * 86400
    for ad in os.listdir(a.onbellek):
        yol = os.path.abspath(os.path.join(a.onbellek, ad))
        try:
            if yol not in kullanilan and os.path.getmtime(yol) < sinir:
                os.remove(yol)
        except OSError:
            pass
    return {"ok": True, "sure": round(len(ses) / sr, 2), "parca": len(segments),
            "cihaz": eng.device_name if eng else "önbellek (model yüklenmedi)",
            "uretim_sn": round(time.time() - t0, 1), "ornekleme": sr,
            "onbellekten": len(chunks) - uretilen, "uretilen": uretilen}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--tts-klasor", required=True)
    p.add_argument("--metin", required=True)
    p.add_argument("--cikti", required=True)
    p.add_argument("--parcalar", required=True)
    p.add_argument("--dil", default="en")
    p.add_argument("--ses", default="")
    p.add_argument("--temperature", type=float, default=0.8)
    p.add_argument("--top-p", type=float, default=0.95)
    p.add_argument("--repetition-penalty", type=float, default=1.2)
    p.add_argument("--exaggeration", type=float, default=0.5)
    p.add_argument("--cfg", type=float, default=0.5)
    p.add_argument("--parca-karakter", type=int, default=0)
    p.add_argument("--temizleme-yok", action="store_true")
    p.add_argument("--onbellek", default="")
    p.add_argument("--izgara", type=float, default=0.2)
    p.add_argument("--en-az-ara", type=float, default=0.15)
    a = p.parse_args()

    def bitir(sonuc, kod):
        print("SONUC " + json.dumps(sonuc, ensure_ascii=False), flush=True)
        return kod

    klasor = os.path.abspath(a.tts_klasor)
    if not os.path.isfile(os.path.join(klasor, "tts_engine.py")):
        return bitir({"ok": False, "hata": "tts_engine.py bulunamadı: " + klasor}, 2)
    sys.path.insert(0, klasor)
    if os.environ.get("YTP_SERVICE_WORKER") != "tts":
        from local_service import dispatch_script
        return dispatch_script("tts", __file__, sys.argv[1:])
    with open(a.metin, encoding="utf-8") as f:
        metin = f.read().strip()
    if not metin:
        return bitir({"ok": False, "hata": "metin boş"}, 2)

    t0 = time.time()
    try:
        import soundfile as sf
        from tts_engine import SRT_MAX_CHARS, resolve_voice
        from local_service import get_engine as Engine

        if a.ses:
            resolve_voice(a.ses)  # ses yoksa model yüklenmeden (dakikalar) önce söyle
        if a.onbellek:
            try:
                sonuc = onbellekli_uret(a, metin, t0)
            except _OnbellekYok as e:  # motor sürümü parça parça üretime uymuyor: eski yol
                print("UYARI parça önbelleği kullanılamadı: %s" % e, flush=True)
                sonuc = None
            if sonuc is not None:
                return bitir(sonuc, 0 if sonuc.get("ok") else 1)
        print("ILERLEME yukleniyor", flush=True)
        eng = Engine(warmup=True, languages=(a.dil,))
        print("CIHAZ " + eng.device_name, flush=True)
        ses, parcalar = eng.synthesize_segments(
            metin, voice_path=a.ses or None, language=a.dil, temperature=a.temperature, top_p=a.top_p,
            repetition_penalty=a.repetition_penalty, exaggeration=a.exaggeration, cfg_weight=a.cfg,
            max_chars=a.parca_karakter or SRT_MAX_CHARS, clean=not a.temizleme_yok,
            progress=lambda i, n, c: print("ILERLEME %d/%d" % (i + 1, n), flush=True),
        )
        if len(ses) == 0:
            return bitir({"ok": False, "hata": "motor ses üretmedi"}, 1)
        sf.write(a.cikti, ses, eng.sr)
        with open(a.parcalar, "w", encoding="utf-8") as f:
            json.dump([{"bas": round(float(s), 3), "bit": round(float(e), 3), "metin": t} for s, e, t in parcalar], f, ensure_ascii=False)
        sure = len(ses) / eng.sr
        return bitir({"ok": True, "sure": round(sure, 2), "parca": len(parcalar), "cihaz": eng.device_name,
                      "uretim_sn": round(time.time() - t0, 1), "ornekleme": eng.sr}, 0)
    except Exception as e:  # motorun her hatası tek satırda yardımcıya dönsün
        return bitir({"ok": False, "hata": "%s: %s" % (type(e).__name__, str(e)[:400])}, 1)


if __name__ == "__main__":
    sys.exit(main())
