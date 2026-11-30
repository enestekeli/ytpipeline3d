"""Shared lighting profiles and packed HDRI assets."""
import math
from pathlib import Path

HDRI_ROOT = Path(__file__).resolve().parents[1] / "local" / "hdri"
HDRI_FILES = ("courtyard.exr", "studio.exr", "interior.exr")

OUTDOOR = {"ev_kirma", "ev_besik", "sokak", "sira_evler", "bahce_ogesi", "yangin_duvari", "cati_numune", "kiremit", "makas", "carport", "insan", "duvar_iskeleti", "kamyon", "makasli_cati", "cetvel", "saz_kesit", "agac", "araba", "cevre", "sokak_esyasi"}
DIAGRAM = {"parsel", "yan_bahce_bantlari"}


def gece_isiklari():
    """Gece: cam malzemesi sıcak ışık yayar (pencereler yanar), sokak lambası başları parlar ve
    her lambanın altına sıcak bir nokta ışığı konur."""
    import bpy
    cam = bpy.data.materials.get("YT.camTemsil")
    if cam:
        b = next(n for n in cam.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Emission Color"].default_value = (1.0, .78, .45, 1)
        b.inputs["Emission Strength"].default_value = 2.2
    lb = bpy.data.materials.get("YT.lambaBas")
    if lb:
        b = next(n for n in lb.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Emission Strength"].default_value = 12
    for o in list(bpy.data.objects):
        if o.name.startswith("lambaBas"):
            o.matrix_world  # ensure evaluated
            veri = bpy.data.lights.new("lambaIsik", "POINT")
            veri.energy, veri.color, veri.shadow_soft_size = 900, (1, .82, .55), .4
            l = bpy.data.objects.new("lambaIsik", veri)
            bpy.context.scene.collection.objects.link(l)
            l.parent = o
            l.location = (0, 0, -.3)

def kur(ortam, parcalar=()):
    import bpy
    from mathutils import Vector

    sc = bpy.context.scene
    adlar = {p["parca"] for p in parcalar}

    def alan(ad, k, hedef, guc, boyut, renk):
        bpy.ops.object.light_add(type="AREA", location=k)
        o = bpy.context.object
        o.name = ad
        o.data.energy = guc
        o.data.size = boyut
        o.data.color = renk
        o.rotation_euler = (
            Vector(hedef) - o.location
        ).to_track_quat("-Z", "Y").to_euler()

    def gunes(guc, aksam=False):
        # Alçak ve yumuşak güneş (3° disk): uzun, kenarı yumuşak gölgeler sahneye derinlik verir.
        # Akşam: daha alçak (yerden ~22°), sıcak turuncu ışık; ön cephe aydınlık, yan duvar gölgede kalır.
        bpy.ops.object.light_add(type="SUN")
        o = bpy.context.object
        o.name = "studyoGunes"
        o.data.energy = guc
        o.data.angle = math.radians(5 if aksam else 4.5)   # softer shadow edges
        o.data.color = (1.0, .74, .50) if aksam else (1.0, .95, .88)
        o.rotation_euler = tuple(
            math.radians(x) for x in ((68, 0, -28) if aksam else (52, 0, -35))
        )

    def bodrum_isik():
        alan("anaIsik", (1.6, 1.8, 2.3),
             (0, 0, 1), 260, 1.6, (1, .92, .82))
        alan("dolgu", (-.3, 2.5, 1.2),
             (0, 0, 1), 45, 2.5, (1, 1, 1))

    w = bpy.data.worlds.new("YT.dunya")
    w.use_nodes = True
    sc.world = w

    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (.85, .84, .82, 1)
    bg.inputs["Strength"].default_value = (
        .18 if ortam == "bodrum" else .4
    )

    # Backward-compatible lighting without local assets.
    if not HDRI_ROOT.exists():
        if ortam == "bodrum":
            bodrum_isik()
        else:
            alan("anaIsik", (1.6, 1.8, 2.3),
                 (0, 0, 1), 400, 1.6, (1, .92, .82))
            alan("dolgu", (-.3, 2.5, 1.2),
                 (0, 0, 1), 90, 2.5, (1, 1, 1))
        print("LIGHTING: fallback", flush=True)
        return

    for f in HDRI_FILES:
        if not (HDRI_ROOT / f).is_file():
            raise FileNotFoundError("Missing HDRI: " + f)

    if ortam == "bodrum":
        dosya, guc = "interior.exr", .4
        bodrum_isik()

    elif ortam == "aksam":
        dosya, guc = "courtyard.exr", .45
        gunes(4.2, aksam=True)

    elif ortam == "gece":
        # night: dim cool moonlight, faint sky; windows and street lamps glow (gece_isiklari below)
        dosya, guc = "courtyard.exr", .08
        gunes(.6)
        ay = bpy.data.objects.get("studyoGunes")
        ay.data.color = (.62, .70, 1.0)

    elif adlar & OUTDOOR:
        dosya, guc = "courtyard.exr", .7
        gunes(3.0)

    else:
        dosya, guc = "studio.exr", 1.5

        if not adlar & DIAGRAM:
            alan("studyoDolgu", (1.6, 1.8, 2.3),
                 (0, 0, .7), 90, 2.5, (1, 1, 1))

    env = w.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(HDRI_ROOT / dosya))
    env.image.pack()

    if not env.image.packed_file:
        raise RuntimeError("HDRI pack failed: " + dosya)

    w.node_tree.links.new(
        env.outputs["Color"], bg.inputs["Color"]
    )

    bg.inputs["Strength"].default_value = guc
    w.sun_threshold = 0.0

    # Separate camera background from HDRI lighting.
    nodes = w.node_tree.nodes
    links = w.node_tree.links

    camera_bg = nodes.new("ShaderNodeBackground")
    # Kamera arka planı kanalın krem paftasına yakın (Remotion sahneleriyle aynı dil); aydınlatma HDRI'dan.
    camera_bg.inputs["Color"].default_value = (.80, .72, .62, 1) if ortam == "aksam" else (.80, .78, .72, 1)
    # Hafif gökyüzü geçişi (yalnız kamera ışını): ufukta krem, yukarı doğru açık mavi; ufkun altı kâğıt zemin.
    # Aydınlatma değişmez (HDRI); çizim dili düz renk ve kontur olarak kalır.
    if ortam != "bodrum":
        yon = nodes.new("ShaderNodeTexCoord")
        ayir = nodes.new("ShaderNodeSeparateXYZ")
        links.new(yon.outputs["Window"], ayir.inputs[0])
        rampa = nodes.new("ShaderNodeValToRGB")
        el = rampa.color_ramp.elements
        if ortam == "gece":
            zemin, ufuk, tepe = (.10, .11, .16, 1), (.20, .22, .34, 1), (.05, .07, .16, 1)
        elif ortam == "aksam":
            zemin, ufuk, tepe = (.80, .72, .62, 1), (.93, .82, .68, 1), (.66, .70, .80, 1)
        else:
            zemin, ufuk, tepe = (.80, .78, .72, 1), (.90, .89, .84, 1), (.52, .68, .88, 1)
        # Ekran koordinatı (Window Y: 0 alt, 1 üst): alt yarı kâğıt zemin, ortada krem ufuk, üstte açık mavi
        esle = nodes.new("ShaderNodeMapRange")
        esle.inputs["From Min"].default_value, esle.inputs["From Max"].default_value = 0, 1
        links.new(ayir.outputs["Y"], esle.inputs["Value"])
        el[0].position, el[0].color = .30, zemin
        el[1].position, el[1].color = .98, tepe
        orta = el.new(.52); orta.color = ufuk
        links.new(esle.outputs["Result"], rampa.inputs["Fac"])
        links.new(rampa.outputs["Color"], camera_bg.inputs["Color"])
    camera_bg.inputs["Strength"].default_value = 1.0
    if ortam == "gece":
        gece_isiklari()

    light_path = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")

    links.new(light_path.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(bg.outputs[0], mix.inputs[1])
    links.new(camera_bg.outputs[0], mix.inputs[2])

    output = nodes.get("World Output")
    links.new(mix.outputs[0], output.inputs["Surface"])

    sc.view_settings.view_transform = "AgX"

    print("LIGHTING:", dosya, "PACKED: True", flush=True)
