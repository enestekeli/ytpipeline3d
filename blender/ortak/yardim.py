"""Metre cinsinden, yerel koordinatlı geometri yardımcıları."""
import math

def _bitir(o, ad, m, pah=0, yumusak=False):
    o.name = ad
    o.data.materials.append(m)
    if pah:
        md = o.modifiers.new("bevel", "BEVEL")
        md.width, md.segments, md.limit_method = pah, 3, "ANGLE"
    if yumusak and o.type == "MESH":
        for p in o.data.polygons:
            p.use_smooth = True
    return o

def kutu(ad, b, k, m, pah=.006):
    import bpy
    bpy.ops.mesh.primitive_cube_add(size=1, location=k)
    o = bpy.context.object
    o.scale = b
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _bitir(o, ad, m, pah)

def silindir(ad, r, h, k, m, pah=.004, kose=64):
    import bpy
    bpy.ops.mesh.primitive_cylinder_add(vertices=kose, radius=r, depth=h, location=k)
    return _bitir(bpy.context.object, ad, m, pah, True)

def koni(ad, r1, r2, h, k, m):
    import bpy
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r1, radius2=r2, depth=h, location=k)
    return _bitir(bpy.context.object, ad, m, .003, True)

def halka(ad, r, ince, k, m):
    import bpy
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=ince, location=k,
                                    major_segments=64, minor_segments=12)
    return _bitir(bpy.context.object, ad, m, yumusak=True)

def kubbe(ad, r, k, m):
    import bpy
    import bmesh
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=k, segments=64, ring_count=32)
    o = bpy.context.object
    o.scale = (1,1,.16)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-5], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return _bitir(o, ad, m, yumusak=True)

def boru(ad, noktalar, r, m, dirsek=True):
    import bpy
    pts = []
    for p in noktalar:
        p = tuple(p)
        if not pts or p != pts[-1]:
            pts.append(p)
    if len(pts) < 2:
        raise ValueError("boru için iki farklı nokta gerekli")
    cu = bpy.data.curves.new(ad, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", r, 6
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts)-1)
    for i,p in enumerate(pts):
        sp.points[i].co = (*p,1)
    o = bpy.data.objects.new(ad, cu)
    bpy.context.scene.collection.objects.link(o)
    _bitir(o, ad, m)
    if dirsek:
        for i,p in enumerate(pts[1:-1]):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r*1.35, location=p, segments=24, ring_count=12)
            _bitir(bpy.context.object, ad+"_dirsek"+str(i), m, yumusak=True)
    return o

def baglanti(ad, k, r, uz, m, yon="z"):
    o = silindir(ad,r,uz,k,m,pah=.002,kose=32)
    if yon == "x":
        o.rotation_euler = (0,math.pi/2,0)
    elif yon == "y":
        o.rotation_euler = (math.pi/2,0,0)
    return o

def grup_baslat():
    import bpy
    return set(bpy.data.objects)

def grup_bitir(ad, once):
    import bpy
    bpy.context.view_layer.update()
    yeni = [o for o in bpy.data.objects if o not in once]
    kok = bpy.data.objects.new(ad, None)
    bpy.context.scene.collection.objects.link(kok)
    for o in yeni:
        if o.parent is None:
            mat = o.matrix_world.copy()
            o.parent = kok
            o.matrix_world = mat
    return kok

def capa(o, yerel=(0,0,0)):
    return {"nesne":o.name,"yerel":list(yerel)}

def ag(ad, vertices, faces, m, yuzMalzeme=None):
    """World-origin indexed mesh; coordinates remain local for anchors."""
    import bpy
    mesh=bpy.data.meshes.new(ad)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    if mesh.validate():
        raise ValueError("geçersiz ağ: "+ad)
    ob=bpy.data.objects.new(ad,mesh)
    bpy.context.scene.collection.objects.link(ob)
    _bitir(ob,ad,m)
    for i,mat in (yuzMalzeme or {}).items():
        if mat.name not in mesh.materials:mesh.materials.append(mat)
        mesh.polygons[i].material_index=mesh.materials.find(mat.name)
    return ob

def bos(ad, k=(0,0,0)):
    """Geometrisiz nokta (çapa). Işın testi onu görmez; arada katı nesne varsa çapa örtülü sayılır."""
    import bpy
    o = bpy.data.objects.new(ad, None)
    o.location = k
    o.empty_display_size = .2
    bpy.context.scene.collection.objects.link(o)
    return o

def isik_nokta(ad, k, guc, renk, yaricap=.5):
    """Parçaya ait yerel ışık (ör. ateş parıltısı); gruba bağlanır, parçayla taşınır."""
    import bpy
    veri = bpy.data.lights.new(ad, "POINT")
    veri.energy, veri.color, veri.shadow_soft_size = guc, renk, yaricap
    o = bpy.data.objects.new(ad, veri)
    o.location = k
    bpy.context.scene.collection.objects.link(o)
    return o
