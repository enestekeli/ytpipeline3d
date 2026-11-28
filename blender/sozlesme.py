"""Blender'dan bağımsız kilit manifesti sözleşmesi (v1)."""
import hashlib
import json
import math
import re
from pathlib import Path

def sha256(dosya):
    with open(dosya, "rb") as f:
        h = hashlib.sha256()
        for blok in iter(lambda: f.read(1024 * 1024), b""):
            h.update(blok)
        return h.hexdigest()

def json_oku(yol):
    return json.loads(Path(yol).read_text(encoding="utf-8-sig"))

def json_yaz(yol, veri):
    yol = Path(yol)
    gecici = yol.with_name(yol.name + ".tmp")
    gecici.write_text(json.dumps(veri, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    gecici.replace(yol)

def kare_araligi(bas, son, alt, ust):
    if type(bas) is not int or type(son) is not int or not 1 <= alt <= bas <= son <= ust <= 999999:
        raise ValueError("kare aralığı geçersiz")
    return range(bas, son + 1)

def capalari_dogrula(capalar):
    if not isinstance(capalar, dict) or not capalar:
        raise ValueError("en az bir çapa gerekli")
    for ad, tanim in capalar.items():
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", ad):
            raise ValueError("geçersiz çapa adı: " + ad)
        if not isinstance(tanim, dict) or not isinstance(tanim.get("nesne"), str) or not tanim["nesne"].strip():
            raise ValueError("çapa nesnesi eksik: " + ad)
        k = tanim.get("yerel", [0, 0, 0])
        if not isinstance(k, list) or len(k) != 3 or any(type(x) not in (int, float) or not math.isfinite(x) for x in k):
            raise ValueError("çapa yerel konumu geçersiz: " + ad)
    return capalar

def manifest_dogrula(m, manifest_yolu, blend_yolu):
    if not isinstance(m, dict) or m.get("surum") != 1:
        raise ValueError("manifest sürümü geçersiz")
    ad = m.get("blend")
    if not isinstance(ad, str) or "/" in ad or "\\" in ad or not ad.endswith(".blend") or ad in (".", ".."):
        raise ValueError("manifest blend adı geçersiz")
    blend_yolu = Path(blend_yolu).resolve()
    if (Path(manifest_yolu).resolve().parent / ad).resolve() != blend_yolu:
        raise ValueError("manifest başka .blend dosyasına ait")
    if m.get("sha256") != sha256(blend_yolu):
        raise ValueError(".blend değişmiş: yeniden kilitle")
    if type(m.get("fps")) is not int or not 1 <= m["fps"] <= 120:
        raise ValueError("fps geçersiz")
    kare_araligi(m.get("bas"), m.get("son"), 1, 999999)
    if not isinstance(m.get("kamera"), str) or not m["kamera"]:
        raise ValueError("kamera eksik")
    if not isinstance(m.get("blenderSurumu"), str) or not m["blenderSurumu"]:
        raise ValueError("Blender sürümü eksik")
    if m.get("disVarliklar") != []:
        raise ValueError("v1 yalnız kendi içinde taşınabilir .blend destekler")
    capalari_dogrula(m.get("capalar"))
    return m
