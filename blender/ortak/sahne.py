"""Parametrik test sahnesi. Üretim kilitli .blend dosyasını yeniden kurmaz."""
import math
from ortak.plan import dogrula, PARCALAR
from ortak.malzeme import Malzemeler
from ortak import isik, kamera

def kur(ham):
    import bpy
    p=dogrula(ham) # sahne silinmeden önce doğrula
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.unit_settings.system="METRIC"
    sc.render.fps,sc.render.fps_base=p["fps"],1
    sc.frame_start,sc.frame_end=1,p["kareSayisi"]
    ctx={"malzeme":Malzemeler()}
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
    isik.kur(p["ortam"], p["parcalar"])
    kamera.kur(sc,p["kamera"])
    bpy.context.view_layer.update()
    return sc,capalar
