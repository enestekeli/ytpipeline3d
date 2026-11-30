"""Kilitli .blend için ilk dikey dilim. Geometriyi yeniden kurmaz."""
import argparse
import json
import shutil
import sys
import time
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sozlesme import capalari_dogrula, json_oku, json_yaz, kare_araligi, manifest_dogrula, sha256
from ortak.capa import izdusus

def argumanlar():
    p = argparse.ArgumentParser()
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--kilitle", type=Path, help="mevcut kayıtlı blend için manifest oluştur")
    g.add_argument("--manifest", type=Path)
    g.add_argument("--sahne", type=Path, help="parametrik test JSON; üretim yolu değildir")
    p.add_argument("--capalar", type=Path, help="çapa tanımları (kilitle)")
    p.add_argument("--profil", choices=("metadata", "kare", "final", "taslak"), default="metadata")
    p.add_argument("--cikti", type=Path)
    p.add_argument("--bas", type=int)
    p.add_argument("--son", type=int)
    p.add_argument("--genislik", type=int, default=None)
    p.add_argument("--yukseklik", type=int, default=None)
    p.add_argument("--ornek", type=int, default=8)
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

def yerel_varliklar():
    # İlk dilim yalnız paketli/prosedürel varlıklara izin verir.
    if bpy.data.libraries:
        raise ValueError("bağlı Blender kütüphanesi: v1 öncesinde yerelleştir")
    for im in bpy.data.images:
        if im.source in ("FILE", "SEQUENCE", "MOVIE", "TILED") and not im.packed_file:
            raise ValueError("paketlenmemiş resim: " + im.name)
    for font in bpy.data.fonts:
        if font.filepath not in ("", "<builtin>") and not font.packed_file:
            raise ValueError("paketlenmemiş font: " + font.name)
    if bpy.data.movieclips or bpy.data.sounds or bpy.data.cache_files:
        raise ValueError("harici film/ses/simülasyon önbelleği v1 kapsamı dışında")

def nesneleri_dogrula(sc, capalar):
    for ad, tanim in capalar.items():
        if sc.objects.get(tanim["nesne"]) is None:
            raise ValueError("çapa nesnesi yok: " + ad + " -> " + tanim["nesne"])

def fps_oku(sc):
    if abs(sc.render.fps_base - 1.0) > 1e-6:
        raise ValueError("v1 kesirli FPS desteklemez")
    return sc.render.fps

def kare_imzasi(sc):
    """Görüntüyü belirleyen durum: kamera (konum, lens) ve görünen her nesnenin dünya matrisi."""
    dg = bpy.context.evaluated_depsgraph_get()
    cam = sc.camera.evaluated_get(dg)
    parcalar = [round(cam.data.lens, 5)] + [round(x, 6) for r in cam.matrix_world for x in r]
    for o in sc.objects:
        if o.hide_render:
            continue
        e = o.evaluated_get(dg)
        parcalar.append(o.name)
        parcalar.extend(round(x, 6) for r in e.matrix_world for x in r)
    return tuple(parcalar)

def gorunum(sc):
    """Eevee görünüm ayarları (render anında; kilitli .blend değişmez): ışın izleme + hızlı GI,
    kontrastlı AgX ve kanalın çizim diline uyan ince grafit kontur (Freestyle)."""
    e = sc.eevee
    for ad, deger in (("use_raytracing", True), ("use_fast_gi", True), ("use_shadows", True)):
        if hasattr(e, ad):
            setattr(e, ad, deger)
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    r = sc.render
    r.use_freestyle = True
    r.line_thickness_mode = "ABSOLUTE"
    r.line_thickness = 1.3 * r.resolution_y / 1080
    vl = sc.view_layers[0]
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new("YT.cizgi")
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new("YT.grafit")
    # varsayılan çizgi dokusu konturu kumlu/noktalı çizer: kapalı
    ls.linestyle.use_texture = False
    ls.select_by_visibility = True
    ls.select_by_edge_types = True
    ls.select_silhouette = True
    ls.select_border = True
    ls.select_crease = True
    ls.linestyle.color = (.20, .19, .18)
    ls.linestyle.alpha = .85
    ls.linestyle.thickness = 1.0
    # far lines thinner (illustration feel): thickness falls off with camera distance
    if not any(md.type == "DISTANCE_FROM_CAMERA" for md in ls.linestyle.thickness_modifiers):
        md = ls.linestyle.thickness_modifiers.new("YT.uzaklik", "DISTANCE_FROM_CAMERA")
        md.range_min, md.range_max = 6, 60
        md.value_min, md.value_max = 1.0, .35
        md.mapping = "LINEAR"
        md.blend = "MULTIPLY"

def kilitle(a, sc, blend):
    if not a.capalar:
        raise ValueError("--capalar gerekli")
    if a.kilitle.resolve().parent != blend.parent:
        raise ValueError("manifest .blend ile aynı klasörde olmalı")
    capalar = capalari_dogrula(json_oku(a.capalar))
    nesneleri_dogrula(sc, capalar)
    bas = a.bas if a.bas is not None else sc.frame_start
    son = a.son if a.son is not None else sc.frame_end
    kare_araligi(bas, son, sc.frame_start, sc.frame_end)
    m = dict(surum=1, blend=blend.name, sha256=sha256(blend), bas=bas, son=son,
             fps=fps_oku(sc), kamera=sc.camera.name, blenderSurumu=bpy.app.version_string,
             disVarliklar=[], capalar=capalar)
    manifest_dogrula(m, a.kilitle, blend)
    json_yaz(a.kilitle, m)
    return dict(ok=True, manifest=str(a.kilitle), kare=son-bas+1)

def calistir(a, sc, blend=None, capalar=None):
    if a.sahne:
        m = dict(kamera=sc.camera.name, fps=fps_oku(sc), blenderSurumu=bpy.app.version_string,
                 bas=sc.frame_start, son=sc.frame_end, capalar=capalari_dogrula(capalar))
    else:
        if a.profil == "taslak":
            raise ValueError("Workbench taslak yalnız parametrik test modunda")
        m = manifest_dogrula(json_oku(a.manifest), a.manifest, blend)
    if sc.camera.name != m["kamera"] or fps_oku(sc) != m["fps"] or bpy.app.version_string != m["blenderSurumu"]:
        raise ValueError("kamera/FPS/Blender sürümü kilitle farklı; yeniden kilitle")
    nesneleri_dogrula(sc, m["capalar"])
    if not a.cikti:
        raise ValueError("--cikti gerekli")
    a.genislik = a.genislik if a.genislik is not None else (960 if a.profil == "taslak" else 1920)
    a.yukseklik = a.yukseklik if a.yukseklik is not None else (540 if a.profil == "taslak" else 1080)
    if not (16 <= a.genislik <= 7680 and 16 <= a.yukseklik <= 4320 and 1 <= a.ornek <= 1024):
        raise ValueError("render profili geçersiz")
    bas = a.bas if a.bas is not None else m["bas"]
    son = a.son if a.son is not None else (bas if a.profil == "kare" else m["son"])
    aralik = kare_araligi(bas, son, m["bas"], m["son"])
    if a.profil == "kare" and len(aralik) != 1:
        raise ValueError("kare profili tek kare olmalı")
    cikti = a.cikti.resolve()
    cikti.mkdir(parents=True, exist_ok=True)
    if any(cikti.iterdir()):
        raise ValueError("çıktı klasörü boş olmalı")
    sc.render.resolution_x = a.genislik
    sc.render.resolution_y = a.yukseklik
    sc.render.resolution_percentage = 100
    sc.render.pixel_aspect_x = sc.render.pixel_aspect_y = 1
    sc.render.use_border = False
    sc.frame_start, sc.frame_end, sc.frame_step = bas, son, 1
    kayit = []
    imzalar = []
    for k in aralik:
        sc.frame_set(k)
        bpy.context.view_layer.update()
        if sc.camera is None or sc.camera.name != m["kamera"]:
            raise ValueError("v1 sahne içi kamera değişimini desteklemez")
        kayit.append(dict(k=k, capalar=izdusus(sc, m["capalar"])))
        imzalar.append(kare_imzasi(sc))
    if a.profil != "metadata":
        if a.profil == "taslak":
            sc.render.engine = "BLENDER_WORKBENCH"
            sc.display.shading.light = "STUDIO"
            sc.display.shading.color_type = "MATERIAL"
            sc.display.shading.show_shadows = True
            sc.display.shading.show_object_outline = True
        else:
            sc.render.engine = "BLENDER_EEVEE"
            if not hasattr(sc.eevee, "taa_render_samples"):
                raise RuntimeError("Eevee örnek ayarı bulunamadı; Blender sürümünü kontrol et")
            sc.eevee.taa_render_samples = a.ornek
            sc.view_settings.view_transform = "AgX"
            gorunum(sc)
        sc.render.image_settings.file_format = "JPEG"
        sc.render.image_settings.color_mode = "RGB"
        sc.render.image_settings.quality = 92
        sc.render.use_file_extension = True
        sc.render.use_persistent_data = True
        sc.render.filepath = str(cikti / "k_")
        sc.frame_set(bas)
        # Report completed frame writes, not sample/tile messages. Do not change visual settings.
        def kare_yazildi(scene, *_):
            print(f"BLENDER_KARE {scene.frame_current}", flush=True)
        bpy.app.handlers.render_write.append(kare_yazildi)
        # Bir önceki kareyle birebir aynı kareler (duran kamera, duran nesneler) yeniden çizilmez:
        # değişen kare dizileri ayrı ayrı render edilir, tekrarlar kaynağın kopyasıdır (bayt bayt aynı).
        diziler, tekrar = [], {}
        for i, k in enumerate(aralik):
            if i and imzalar[i] == imzalar[i - 1]:
                tekrar[k] = tekrar.get(aralik[i - 1], aralik[i - 1])
            elif diziler and diziler[-1][1] == k - 1:
                diziler[-1][1] = k
            else:
                diziler.append([k, k])
        try:
            for d0, d1 in diziler:
                sc.frame_start, sc.frame_end = d0, d1
                sc.frame_set(d0)
                bpy.ops.render.render(animation=True)
        finally:
            bpy.app.handlers.render_write.remove(kare_yazildi)
            sc.frame_start, sc.frame_end = bas, son
        for k, kaynak in tekrar.items():
            shutil.copyfile(cikti / f"k_{kaynak:04d}.jpg", cikti / f"k_{k:04d}.jpg")
            print(f"BLENDER_KARE {k}", flush=True)
        for k in aralik:
            yol = cikti / f"k_{k:04d}.jpg"
            if not yol.is_file() or yol.stat().st_size == 0:
                raise RuntimeError("eksik render karesi: " + str(yol))
    json_yaz(cikti / "capalar.json", dict(fps=m["fps"], genislik=a.genislik,
             yukseklik=a.yukseklik, kareler=kayit))
    return dict(ok=True, profil=a.profil, kare=len(aralik), uyarilar=[])

def main():
    a = argumanlar()
    t = time.monotonic()
    if a.sahne:
        from ortak.sahne import kur
        sc, capalar = kur(json_oku(a.sahne))
        r = calistir(a, sc, capalar=capalar)
        r["sure"] = round(time.monotonic() - t, 3)
        print("SONUC:" + json.dumps(r, ensure_ascii=False), flush=True)
        return
    if not bpy.data.filepath:
        raise ValueError("önce kayıtlı .blend açılmalı")
    blend = Path(bpy.data.filepath).resolve()
    sc = bpy.context.scene
    if sc.camera is None:
        raise ValueError("aktif kamera yok")
    yerel_varliklar()
    r = kilitle(a, sc, blend) if a.kilitle else calistir(a, sc, blend)
    r["sure"] = round(time.monotonic() - t, 3)
    print("SONUC:" + json.dumps(r, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("SONUC:" + json.dumps(dict(ok=False, hata=str(e)), ensure_ascii=False), flush=True)
        raise
