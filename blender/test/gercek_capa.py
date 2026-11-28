"""Gerçek Blender çapa görünürlük regresyonu (headless).

blender -b <heater.blend> --disable-autoexec --python-exit-code 1 -P blender/test/gercek_capa.py -- <capalar.json> [--ara]

- capalar.json'daki her çapa için sahnenin bütün karelerinde izdüşüm + örtülme hesaplanır (ortak.capa.izdusus).
- Ek olarak gerçekten örtülü bir çapa üretilir: kameradan su ısıtıcısı gövdesinin merkezine
  atılan ışının arkadaki yüzeyde (duvar) çarptığı nokta. Bu nokta gövdenin arkasındadır; görünmez çıkmalı.
- --ara: gazValf ön yüzünde aday yerel konumları dener (kalibrasyon için).
Sonuç son satırda: SONUC:{...}
"""
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ortak.capa import izdusus  # noqa: E402

arg = sys.argv[sys.argv.index("--") + 1:]
capalar = json.loads(Path(arg[0]).read_text(encoding="utf-8-sig"))
ara = "--ara" in arg
sc = bpy.context.scene
kareler = list(range(sc.frame_start, sc.frame_end + 1))


def gorunurluk(tanim):
    out = []
    for k in kareler:
        sc.frame_set(k)
        bpy.context.view_layer.update()
        out.append(izdusus(sc, {"x.y": tanim})["x.y"]["gorunur"])
    return out


sonuc = {"kare": len(kareler), "capalar": {}}
for ad, tanim in capalar.items():
    g = gorunurluk(tanim)
    sonuc["capalar"][ad] = {"gorunurKare": sum(g), "hepsi": all(g)}

# gerçekten örtülü çapa: gövde merkezinin arkasındaki ilk yüzey (1. karede hesaplanır)
sc.frame_set(kareler[0])
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
cam = sc.camera.evaluated_get(dg)
govde = sc.objects["govde"]
merkez = govde.matrix_world.translation
orijin = cam.matrix_world.translation
yon = (merkez - orijin).normalized()
basla = merkez + yon * 0.6  # gövdenin (r≈0,28) arkasından başla
hit, nokta, _n, _i, ob, _m = sc.ray_cast(dg, basla, yon, distance=20)
if hit and ob is not None:
    duvar = ob.original
    yerel = list(duvar.matrix_world.inverted() @ (nokta - yon * 0.002))
    g = gorunurluk({"nesne": duvar.name, "yerel": yerel})
    sonuc["ortulu"] = {"nesne": duvar.name, "gorunurKare": sum(g), "hicbiri": not any(g)}
else:
    sonuc["ortulu"] = {"hata": "arka yüzey bulunamadı"}

if ara:
    adaylar = []
    for x in (-0.05, -0.03, 0.0, 0.03, 0.05):
        for z in (-0.06, -0.03, 0.0, 0.03, 0.06):
            t = {"nesne": "gazValf", "yerel": [x, 0.046, z]}
            adaylar.append({"yerel": t["yerel"], "gorunurKare": sum(gorunurluk(t))})
    sonuc["adaylar"] = adaylar

print("SONUC:" + json.dumps(sonuc, ensure_ascii=False), flush=True)
