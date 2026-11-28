"""Tek kamera ve zamanlanmış konum/hedef/lens anahtarları."""
def kur(sc, anahtarlar):
    import bpy
    bpy.ops.object.camera_add()
    cam=bpy.context.object
    cam.name="YT.Kamera"
    sc.camera=cam
    hedef=bpy.data.objects.new("YT.Hedef",None)
    sc.collection.objects.link(hedef)
    t=cam.constraints.new("TRACK_TO")
    t.target,t.track_axis,t.up_axis=hedef,"TRACK_NEGATIVE_Z","UP_Y"
    # Blender varsayılan Bezier geçişi; nihai sanat yönetimi canlı sahnede yapılır.
    for k in anahtarlar:
        cam.location,hedef.location,cam.data.lens=k["p"],k["h"],k["lens"]
        cam.keyframe_insert(data_path="location",frame=k["kare"])
        hedef.keyframe_insert(data_path="location",frame=k["kare"])
        cam.data.keyframe_insert(data_path="lens",frame=k["kare"])
    sc.frame_set(1)
    return cam
