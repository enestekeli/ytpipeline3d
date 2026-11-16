#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Yerel TTS işçisi: metni yerel Chatterbox kurulumuyla (ayrı klasör, kendi .venv'i) seslendirir.

TTS klasörüne DOKUNMAZ: oradaki tts_engine.py içe aktarılır, çıktı başka yere yazılır.
TTS klasörünün kendi Python'uyla çalıştırılır:
    <tts>\\.venv\\Scripts\\python.exe yerel_tts_uret.py --tts-klasor <tts> --metin m.txt --cikti ses.wav
        --parcalar parcalar.json --dil en --ses erkek_tok [--temperature 0.8 --exaggeration 0.5 --cfg 0.5]

stdout:  "ILERLEME 12/140" satırları, sonda tek satır  SONUC {"ok":true,"sure":..,"parca":..,"cihaz":".."}
parcalar.json: [{"bas": sn, "bit": sn, "metin": "..."}]  (motorun kendi parça zamanları; altyazı yedeği)
"""
import argparse
import json
import os
import sys
import time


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
    a = p.parse_args()

    def bitir(sonuc, kod):
        print("SONUC " + json.dumps(sonuc, ensure_ascii=False), flush=True)
        return kod

    klasor = os.path.abspath(a.tts_klasor)
    if not os.path.isfile(os.path.join(klasor, "tts_engine.py")):
        return bitir({"ok": False, "hata": "tts_engine.py bulunamadı: " + klasor}, 2)
    sys.path.insert(0, klasor)
    with open(a.metin, encoding="utf-8") as f:
        metin = f.read().strip()
    if not metin:
        return bitir({"ok": False, "hata": "metin boş"}, 2)

    t0 = time.time()
    try:
        import soundfile as sf
        from tts_engine import SRT_MAX_CHARS, Engine, resolve_voice

        if a.ses:
            resolve_voice(a.ses)  # ses yoksa model yüklenmeden (dakikalar) önce söyle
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
