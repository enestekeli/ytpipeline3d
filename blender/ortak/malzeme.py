"""Kanal malzemeleri. Materyaller ortak; nesneye özel değişiklikte copy()."""
def _mat(ad, renk, metal=0, puruz=.5, kaplama=0):
    import bpy
    m = bpy.data.materials.new("YT." + ad)
    m.diffuse_color = (*renk, 1)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*renk, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = puruz
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = kaplama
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

class Malzemeler:
    def __init__(self):
        self._cache = {}
    def __getitem__(self, ad):
        if ad not in self._cache:
            self._cache[ad] = self._uret(ad)
        return self._cache[ad]
    def _uret(self, ad):
        duz = {
            "evTrim": ((.63,.29,.09),0,.6,0),
            "peyzaj": ((.57,.62,.43),0,.85,0),
            "asfalt": ((.25,.26,.27),0,.9,0),
            "parselMavi": ((.18,.42,.68),0,.65,0),
            "bantKirmizi": ((.73,.37,.31),0,.7,0),
            "bantSari": ((.81,.65,.28),0,.7,0),
            "bantYesil": ((.46,.66,.32),0,.7,0),
            "aluminyum": ((.73,.76,.79),.85,.26,0),
            "camTemsil": ((.36,.55,.63),.15,.25,.2),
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
        }
        if ad in duz:
            return _mat(ad, *duz[ad])
        if ad == "evSiding":
            return _doku(ad,(.69,.67,.61),(.87,.85,.79),6,.85,.12,ahsap=True)
        if ad == "evTugla":
            return _doku(ad,(.37,.12,.07),(.67,.31,.20),15,.9,.3)
        if ad == "cati":
            return _doku(ad,(.27,.18,.14),(.49,.34,.24),13,.8,.3)
        if ad == "cakil":
            return _doku(ad,(.23,.22,.20),(.60,.57,.53),42,.92,.8)
        if ad == "beton":
            return _doku(ad,(.33,.32,.30),(.45,.44,.41),5,.85,.2)
        if ad == "blok":
            return _doku(ad,(.46,.45,.42),(.56,.55,.51),14,.9,.25)
        if ad == "ahsap":
            return _doku(ad,(.55,.38,.22),(.78,.60,.40),3,.7,ahsap=True)
        raise ValueError("bilinmeyen malzeme: " + ad)
