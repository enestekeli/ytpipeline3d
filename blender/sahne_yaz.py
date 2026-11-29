"""Üretim sahnesi yazarı: derlenmiş Blender niyetinden (blender_sahneleri) iş klasörüne kayıtlı .blend,
çapa tanımı ve viewport (Workbench) önizlemesi üretir. Headless çalışır; canlı MCP gerektirmez.

  blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P blender/sahne_yaz.py -- \
      --niyet <id>.niyet.json --blend <kok>/<id>.blend --capalar <kok>/<id>.capalar.json \
      --onizleme <kok>/<id>-onizleme [--adim 2]

Sonra: kos.py --kilitle <id>.json --capalar <id>.capalar.json, manifeste niyetSha, preview.json'a
manifestSha eklenir (README §9). Önizleme kareleri ve çapalar aynı kaynak kareden alınır."""
import argparse
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak.capa import izdusus
from ortak.sahne import kur
from sozlesme import json_yaz


def argumanlar():
    p = argparse.ArgumentParser()
    p.add_argument("--niyet", type=Path, required=True, help="{sahne, kamera, fps, kare}")
    p.add_argument("--blend", type=Path, required=True)
    p.add_argument("--capalar", type=Path, required=True)
    p.add_argument("--onizleme", type=Path, required=True)
    p.add_argument("--adim", type=int, default=2)
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:])


def main():
    a = argumanlar()
    n = json.loads(a.niyet.read_text(encoding="utf-8"))
    sahne = dict(n["sahne"], kamera=n["kamera"], fps=n["fps"], kareSayisi=n["kare"])
    sc, capalar = kur(sahne)
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1920, 1080, 100
    a.blend.parent.mkdir(parents=True, exist_ok=True)
    for im in bpy.data.images:
        if im.source == "FILE" and not im.packed_file:
            im.pack()
    bpy.ops.wm.save_as_mainfile(filepath=str(a.blend), compress=True)
    json_yaz(a.capalar, capalar)
    # Viewport önizlemesi: Workbench (katı gölgeleme, malzeme rengi), 640x360, her `adim` karede bir.
    d = a.onizleme
    d.mkdir(parents=True, exist_ok=True)
    if any(d.iterdir()):
        raise ValueError("önizleme klasörü boş olmalı")
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_shadows = True
    sc.display.shading.show_object_outline = True
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    kareler = []
    son = n["kare"]
    ks = list(range(1, son + 1, a.adim))
    if ks[-1] != son:
        ks.append(son)
    for k in ks:
        sc.frame_set(k)
        bpy.context.view_layer.update()
        ad = f"pb_{k:04d}.jpg"
        sc.render.filepath = str(d / ad)
        bpy.ops.render.render(write_still=True)
        kareler.append(dict(k=k, dosya=ad, capalar=izdusus(sc, capalar)))
    json_yaz(d / "preview.json", dict(surum=1, fps=n["fps"], genislik=640, yukseklik=360, bas=1, son=son, kareler=kareler))
    print("SONUC:" + json.dumps(dict(ok=True, kare=len(kareler))), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("SONUC:" + json.dumps(dict(ok=False, hata=str(e)), ensure_ascii=False), flush=True)
        raise
