"""Kareye göre çapa izdüşümü. Kilitli ve parametrik yol ortak kullanır."""
def izdusus(sc, capalar):
    import bpy
    from mathutils import Vector
    from bpy_extras.object_utils import world_to_camera_view
    dg=bpy.context.evaluated_depsgraph_get()
    cam=sc.camera.evaluated_get(dg)
    orijin=cam.matrix_world.translation
    sonuc={}
    for ad,tanim in capalar.items():
        nesne=sc.objects[tanim["nesne"]].evaluated_get(dg)
        nokta=nesne.matrix_world @ Vector(tanim.get("yerel",[0,0,0]))
        uv=world_to_camera_view(sc,cam,nokta)
        gorunur=cam.data.clip_start < uv.z < cam.data.clip_end and 0<=uv.x<=1 and 0<=uv.y<=1
        if gorunur:
            yon=nokta-orijin
            mesafe=yon.length
            if mesafe>1e-6:
                hit,_,_,_,ob,_=sc.ray_cast(dg,orijin,yon.normalized(),distance=mesafe)
                if hit and ob is not None and ob.original != nesne.original:
                    gorunur=False
        sonuc[ad]=dict(x=uv.x*sc.render.resolution_x,y=(1-uv.y)*sc.render.resolution_y,
                        gorunur=bool(gorunur),derinlik=uv.z)
    return sonuc
