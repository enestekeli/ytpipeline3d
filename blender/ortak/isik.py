"""Ortak ışık düzenleri."""
import math
def kur(ortam):
    import bpy
    from mathutils import Vector
    sc=bpy.context.scene
    def alan(ad,k,hedef,guc,boyut,renk):
        bpy.ops.object.light_add(type="AREA",location=k)
        o=bpy.context.object
        o.name=ad
        o.data.energy,o.data.size,o.data.color=guc,boyut,renk
        o.rotation_euler=(Vector(hedef)-o.location).to_track_quat("-Z","Y").to_euler()
    alan("anaIsik",(1.6,1.8,2.3),(0,0,1),260 if ortam=="bodrum" else 400,1.6,(1,.92,.82))
    alan("dolgu",(-.3,2.5,1.2),(0,0,1),45 if ortam=="bodrum" else 90,2.5,(1,1,1))
    w=bpy.data.worlds.new("YT.dunya")
    w.use_nodes=True
    bg=w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value=(.85,.84,.82,1)
    bg.inputs["Strength"].default_value=.18 if ortam=="bodrum" else .4
    sc.world=w
