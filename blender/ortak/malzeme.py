"""Kanal malzemeleri. Materyaller ortak; nesneye özel değişiklikte copy().

Sanat yönü "pafta + maket": yapı yüzeyleri düz ve mat kanal paleti (krem duvar, açık mavi-gri çatı,
grafit pervaz, kâğıt zemin); gürültü dokusu ve parlama yok. Biçimi kontur (kos.py Freestyle) ve
yumuşak ışık taşır. Tesisat ve metal parçalar (tank, bakır, galvaniz…) kendi malzemesini korur."""
def _mat(ad, renk, metal=0, puruz=.5, kaplama=0):
    import bpy
    m = bpy.data.materials.new("YT." + ad)
    m.diffuse_color = (*renk, 1)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*renk, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = puruz
    # mat yüzeyler: parlama kanal dilinde değil (yalnız metal/cam malzemeler kendi pürüzüyle)
    if "Specular IOR Level" in b.inputs and metal == 0:
        b.inputs["Specular IOR Level"].default_value = .25
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = kaplama
    return m

def _isik(ad, renk, guc):
    """Kendinden ışıklı yüzey (ısı/ateş parıltısı); gölge düşürmez."""
    m = _mat(ad, renk, puruz=1)
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Emission Color"].default_value = (*renk, 1)
    b.inputs["Emission Strength"].default_value = guc
    return m

def _doku(ad, a, b, olcek, puruz, bump=0, ahsap=False):
    m = _mat(ad, a, puruz=puruz)
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    nz = nt.nodes.new("ShaderNodeTexWave" if ahsap else "ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = olcek
    nz.inputs["Detail"].default_value = 4 if ahsap else 8
    if ahsap:
        nz.inputs["Distortion"].default_value = 6
    cr = nt.nodes.new("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].color = (*a, 1)
    cr.color_ramp.elements[1].color = (*b, 1)
    nt.links.new(nz.outputs["Fac"], cr.inputs["Fac"])
    nt.links.new(cr.outputs["Color"], bs.inputs["Base Color"])
    if bump:
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump
        nt.links.new(nz.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], bs.inputs["Normal"])
    return m

# Çatı kaplamaları: (ana renk, ikinci renk, derz rengi, birim genişlik m, sıra aralığı m eğim boyunca, derz kalınlığı)
KAPLAMALAR = {
    "kiremit": ((.62,.33,.24), (.55,.28,.20), (.30,.17,.13), .165, .10, .010),
    "kenetli": ((.50,.30,.25), (.46,.27,.22), (.26,.15,.12), .30, .31, .014),
    "oluklu":  ((.66,.38,.24), (.60,.33,.21), (.33,.19,.13), .24, .28, .012),
    "arduvaz": ((.30,.32,.36), (.26,.28,.32), (.15,.16,.18), .30, .20, .008),
    "sindira": ((.28,.27,.26), (.24,.235,.23), (.12,.12,.12), .33, .14, .010),
}

def _kaplama(ad, tur, egim):
    """Sıralı çatı kaplaması: dokusu dünya koordinatından; sıralar yatay (sabit Z), eğim boyunca aralık doğru."""
    import math
    m = _mat(ad, (.55,.5,.45), 0, .9)
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    if tur == "saz":
        bs.inputs["Base Color"].default_value = (.66,.55,.34,1)
        w = nt.nodes.new("ShaderNodeTexWave"); w.wave_type = "BANDS"; w.bands_direction = "X"
        w.inputs["Scale"].default_value = 60; w.inputs["Distortion"].default_value = 6
        w.inputs["Detail"].default_value = 4
        cr = nt.nodes.new("ShaderNodeValToRGB")
        cr.color_ramp.elements[0].color = (.58,.47,.28,1); cr.color_ramp.elements[1].color = (.72,.61,.39,1)
        nt.links.new(w.outputs["Fac"], cr.inputs["Fac"]); nt.links.new(cr.outputs["Color"], bs.inputs["Base Color"])
        return m
    a, b, derz, gen, sira, dk = KAPLAMALAR[tur]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    ay = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], ay.inputs[0])
    # u = x + y (ön/arka ve yan düzlemlerde yatay), v = z / sin(eğim) (eğim boyunca mesafe)
    top = nt.nodes.new("ShaderNodeMath"); top.operation = "ADD"
    nt.links.new(ay.outputs["X"], top.inputs[0]); nt.links.new(ay.outputs["Y"], top.inputs[1])
    bol = nt.nodes.new("ShaderNodeMath"); bol.operation = "DIVIDE"
    nt.links.new(ay.outputs["Z"], bol.inputs[0]); bol.inputs[1].default_value = max(.12, math.sin(math.radians(egim)))
    bir = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(top.outputs[0], bir.inputs["X"]); nt.links.new(bol.outputs[0], bir.inputs["Y"])
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset, br.offset_frequency = .5, 2
    br.inputs["Scale"].default_value = 1
    br.inputs["Brick Width"].default_value = gen
    br.inputs["Row Height"].default_value = sira
    br.inputs["Mortar Size"].default_value = dk
    br.inputs["Mortar Smooth"].default_value = .2
    br.inputs["Color1"].default_value = (*a, 1); br.inputs["Color2"].default_value = (*b, 1)
    br.inputs["Mortar"].default_value = (*derz, 1)
    nt.links.new(bir.outputs[0], br.inputs["Vector"])
    nt.links.new(br.outputs["Color"], bs.inputs["Base Color"])
    if tur == "oluklu":
        # pantile dalgası: genişlik boyunca açık-koyu bant
        w = nt.nodes.new("ShaderNodeTexWave"); w.wave_type = "BANDS"; w.bands_direction = "X"
        w.inputs["Scale"].default_value = 1 / gen / 6.283; w.inputs["Distortion"].default_value = 0
        nt.links.new(bir.outputs[0], w.inputs["Vector"])
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = .35
        nt.links.new(br.outputs["Color"], mix.inputs["A"]); nt.links.new(w.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bs.inputs["Base Color"])
    return m

class Malzemeler:
    def __init__(self):
        self._cache = {}
    def kaplama(self, tur, egim):
        ad = "kaplama_%s_%d" % (tur, round(egim))
        if ad not in self._cache:
            self._cache[ad] = _kaplama(ad, tur, egim)
        return self._cache[ad]
    def __getitem__(self, ad):
        if ad not in self._cache:
            self._cache[ad] = self._uret(ad)
        return self._cache[ad]
    def _uret(self, ad):
        duz = {
            "evTrim": ((.30,.28,.26),0,.92,0),
            "peyzaj": ((.88,.86,.80),0,.95,0),
            "asfalt": ((.58,.58,.56),0,.95,0),
            "parselMavi": ((.18,.42,.68),0,.65,0),
            "bantKirmizi": ((.73,.37,.31),0,.7,0),
            "bantSari": ((.81,.65,.28),0,.7,0),
            "bantYesil": ((.46,.66,.32),0,.7,0),
            "aluminyum": ((.73,.76,.79),.85,.26,0),
            "camTemsil": ((.50,.62,.70),0,.6,0),
            "tank": ((.78,.77,.72),0,.35,.3),
            "tankKoyu": ((.62,.62,.6),0,.4,0),
            "galvaniz": ((.72,.73,.74),1,.38,0),
            "siyahBoru": ((.06,.06,.065),.8,.45,0),
            "bakir": ((.80,.45,.28),1,.3,0),
            "pirinc": ((.78,.62,.30),1,.3,0),
            "valf": ((.12,.12,.13),0,.4,0),
            "kirmizi": ((.70,.08,.06),0,.4,0),
            "etiket": ((.95,.83,.25),0,.6,0),
            "etiketBeyaz": ((.95,.95,.93),0,.6,0),
            "tava": ((.70,.71,.72),.9,.5,0),
            "derz": ((.42,.41,.39),0,.95,0),
            "mavi": ((.15,.35,.75),0,.4,0),
            "alciX": ((.74,.62,.60),0,.95,0),
            "kagitYuz": ((.80,.70,.62),0,.95,0),
            "yalitim": ((.93,.83,.55),0,1,0),
            "metalBoru": ((.62,.64,.66),.9,.35,0),
            "oturak": ((.22,.40,.55),0,.7,0),
            "tasYol": ((.74,.72,.68),0,.95,0),
            "cim": ((.62,.72,.48),0,.95,0),
            "su": ((.30,.58,.92),0,.05,0),
            "kilKiremit": ((.64,.34,.24),0,.85,0),
            "betonKiremit": ((.48,.29,.24),0,.9,0),
            "yosun": ((.36,.50,.24),0,1,0),
            "islak": ((.32,.26,.17),0,.4,0),
            "yaprak0": ((.42,.56,.32),0,.95,0),
            "yaprak1": ((.50,.62,.36),0,.95,0),
            "yaprak2": ((.36,.50,.34),0,.95,0),
            "kabuk": ((.42,.33,.25),0,.95,0),
            "yolAsfalt": ((.40,.41,.42),0,.95,0),
            "sonbahar0": ((.82,.48,.20),0,.95,0),
            "sonbahar1": ((.74,.32,.18),0,.95,0),
            "sonbahar2": ((.86,.66,.26),0,.95,0),
            "kar": ((.95,.96,.98),0,.7,0),
            "araba_kirmizi": ((.70,.20,.16),0,.35,0),
            "araba_mavi": ((.24,.40,.62),0,.35,0),
            "araba_beyaz": ((.88,.88,.86),0,.35,0),
            "araba_gri": ((.55,.57,.60),.4,.35,0),
            "araba_siyah": ((.14,.14,.15),0,.35,0),
            "araba_yesil": ((.32,.48,.38),0,.35,0),
            "cephe_beyaz": ((.93,.92,.89),0,.92,0),
            "cephe_gri": ((.70,.72,.72),0,.92,0),
            "cephe_mavi": ((.62,.72,.80),0,.92,0),
            "cephe_yesil": ((.66,.74,.62),0,.92,0),
            "cephe_sari": ((.92,.84,.60),0,.92,0),
            "cephe_kirmizi": ((.72,.42,.36),0,.92,0),
            "altlik": ((.16,.16,.17),0,.8,0),
            "saz": ((.70,.58,.36),0,.9,0),
            "islakSaz": ((.42,.33,.20),0,.5,0),
            "insan": ((.33,.40,.52),0,.9,0),
            "ten": ((.72,.58,.47),0,.8,0),
            "cita": ((.55,.43,.30),0,.9,0),
        }
        if ad == "celikPlaka":
            # punched tooth plate: grey steel with rows of dark slots (object coordinates, metres)
            m = _mat(ad, (.70,.72,.74), .9, .35)
            nt = m.node_tree; bs = nt.nodes.get("Principled BSDF")
            tc = nt.nodes.new("ShaderNodeTexCoord"); ay = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(tc.outputs["Object"], ay.inputs[0])
            bir = nt.nodes.new("ShaderNodeCombineXYZ")
            nt.links.new(ay.outputs["X"], bir.inputs["X"]); nt.links.new(ay.outputs["Z"], bir.inputs["Y"])
            br = nt.nodes.new("ShaderNodeTexBrick")
            br.inputs["Scale"].default_value = 1
            br.inputs["Brick Width"].default_value = .012; br.inputs["Row Height"].default_value = .02
            br.inputs["Mortar Size"].default_value = .003
            br.inputs["Color1"].default_value = (.70,.72,.74,1); br.inputs["Color2"].default_value = (.66,.68,.70,1)
            br.inputs["Mortar"].default_value = (.70,.72,.74,1)
            # invert roles: slots are the bricks' dark centre band -> use Fac to mix a dark slot colour
            mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
            mix.inputs["A"].default_value = (.22,.23,.25,1); mix.inputs["B"].default_value = (.72,.74,.76,1)
            nt.links.new(br.outputs["Fac"], mix.inputs["Factor"])
            nt.links.new(bir.outputs[0], br.inputs["Vector"])
            nt.links.new(mix.outputs["Result"], bs.inputs["Base Color"])
            return m
        if ad == "lambaBas":
            return _isik(ad, (1.0, .88, .62), .4)
        if ad == "ates":
            return _isik(ad, (1.0,.36,.08), 1.4)
        if ad in duz:
            return _mat(ad, *duz[ad])
        if ad == "evSiding":
            return _mat(ad, (.91,.88,.80), 0, .92)
        if ad == "evTugla":
            return _mat(ad, (.66,.42,.33), 0, .92)
        if ad == "cati":
            return _mat(ad, (.46,.50,.55), 0, .9)
        if ad == "cakil":
            return _doku(ad,(.23,.22,.20),(.60,.57,.53),42,.92,.8)
        if ad == "beton":
            return _mat(ad, (.84,.82,.77), 0, .95)
        if ad == "blok":
            return _mat(ad, (.76,.74,.70), 0, .95)
        if ad == "ahsap":
            return _mat(ad, (.62,.50,.36), 0, .9)
        raise ValueError("bilinmeyen malzeme: " + ad)
