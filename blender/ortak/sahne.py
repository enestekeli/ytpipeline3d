"""Parametrik test sahnesi. Üretim kilitli .blend dosyasını yeniden kurmaz."""
import math
from ortak.plan import dogrula, PARCALAR
from ortak.malzeme import Malzemeler
from ortak import isik, kamera

def _egriler(o):
    """Nesnenin bütün F-eğrileri (Blender 5 katmanlı eylem ya da eski düz eylem)."""
    ad=o.animation_data
    if not ad or not ad.action:
        return []
    eg=list(getattr(ad.action,"fcurves",None) or [])
    if not eg:
        for katman in getattr(ad.action,"layers",[]):
            for serit in katman.strips:
                for cb in serit.channelbags:
                    eg+=list(cb.fcurves)
    return eg

def canlandir(kok,x):
    """Kök konum/ölçek anahtarları ve görünürlük (alt nesnelerle). Kare 1'de taban durum anahtarlanır."""
    import bpy
    k0=tuple(x["k"])
    ilk=x["anim"][0]["kare"]
    def kare_ekle(f,k=None,olcek=None):
        if k is not None:
            kok.location=k; kok.keyframe_insert(data_path="location",frame=f)
        if olcek is not None:
            s=max(olcek,1e-3); kok.scale=(s,s,s); kok.keyframe_insert(data_path="scale",frame=f)
    kullanK=any("k" in a for a in x["anim"]); kullanO=any("olcek" in a for a in x["anim"])
    if ilk>1:
        kare_ekle(1,k0 if kullanK else None,1.0 if kullanO else None)
    for a in x["anim"]:
        kare_ekle(a["kare"],a.get("k"),a.get("olcek"))
    for a in x["anim"]:
        if not a.get("ani"):
            continue
        for fc in _egriler(kok):
            onceki=[p for p in fc.keyframe_points if p.co.x<a["kare"]-.5]
            if onceki:
                onceki[-1].interpolation="CONSTANT"
    gor=[a for a in x["anim"] if "gorunur" in a]
    if gor:
        # Görünmezlik: delta ölçek ~0 + kadraj dışına delta konum, sabit (CONSTANT) geçiş.
        # hide_* anahtarlarından farklı olarak depsgraph, ışın testi ve render aynı sonucu görür.
        def gizle(f,acik):
            kok.delta_scale=(1,1,1) if acik else (1e-4,1e-4,1e-4)
            kok.delta_location=(0,0,0) if acik else (0,0,-1000)
            kok.keyframe_insert(data_path="delta_scale",frame=f)
            kok.keyframe_insert(data_path="delta_location",frame=f)
        if gor[0]["kare"]>1:
            gizle(1,True)
        for a in gor:
            gizle(a["kare"],a["gorunur"])
        for fc in _egriler(kok):
            if fc.data_path in ("delta_scale","delta_location"):
                for p in fc.keyframe_points:
                    p.interpolation="CONSTANT"
    bpy.context.scene.frame_set(1)

def kur(ham):
    import bpy
    p=dogrula(ham) # sahne silinmeden önce doğrula
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.unit_settings.system="METRIC"
    sc.render.fps,sc.render.fps_base=p["fps"],1
    sc.frame_start,sc.frame_end=1,p["kareSayisi"]
    ctx={"malzeme":Malzemeler(),"fps":p["fps"],"kare":p["kareSayisi"]}
    capalar={}
    for x in p["parcalar"]:
        parca=PARCALAR[x["parca"]]
        r=parca.kur(ctx,x["prm"])
        kok=r["kok"]
        kok.name=x["id"]
        kok.location=x["k"]
        kok.rotation_euler.z=math.radians(x["don"])
        if set(r["capalar"]) != set(parca.CAPALAR):
            raise ValueError("parça çapa sözleşmesi tutarsız: "+x["id"])
        for ad,c in r["capalar"].items():
            capalar[x["id"]+"."+ad]=c
        if x["anim"]:
            canlandir(kok,x)
    isik.kur(p["ortam"], p["parcalar"])
    kamera.kur(sc,p["kamera"])
    bpy.context.view_layer.update()
    return sc,capalar
