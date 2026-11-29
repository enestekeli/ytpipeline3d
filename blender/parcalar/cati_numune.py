"""cati_numune: close-up roof sample at a chosen pitch with its covering, optional running water and moss."""
import math
from ortak import yardim as y

SEMA = {"egim":{"tur":"sayi","enAz":8,"enCok":60,"varsayilan":45},
        "kaplama":{"tur":"secenek","secenek":["kiremit","kenetli","oluklu","saz","arduvaz","sindira"],"varsayilan":"kiremit"},
        "genislik":{"tur":"sayi","enAz":1,"enCok":4,"varsayilan":2},
        "uzunluk":{"tur":"sayi","enAz":1,"enCok":4,"varsayilan":2.4},
        "su":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"},
        "yosun":{"tur":"secenek","secenek":["yok","az","cok"],"varsayilan":"yok"}}
ACIKLAMA = "Close-up roof sample: one roof plane of genislik x uzunluk metres at egim degrees on rafters, covering as on the houses; eaves edge at Y=0 facing +Y, slope rising toward -Y. su=var animates water streaks running down the slope, faster on steeper roofs (sin of the pitch); yosun adds moss patches. Static otherwise."
CAPALAR = ["yuz","sacak","mahya","su","yosun"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    e = math.radians(prm["egim"]); W, L = prm["genislik"], prm["uzunluk"]
    kal = .38 if prm["kaplama"] == "saz" else .05
    ce, se = math.cos(e), math.sin(e)
    # roof plane: from eaves (y=0, z=0) up-slope toward -Y; closed slab of thickness kal
    def nokta(u, s, n=0):
        return (u, -s*ce + n*se, s*se + n*ce)
    v = [nokta(-W/2,0),nokta(W/2,0),nokta(W/2,L),nokta(-W/2,L)]
    v += [nokta(a[0], (0 if i < 2 else L), kal) for i, a in enumerate(v)]
    f = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    kap = m.kaplama(prm["kaplama"], prm["egim"]) if hasattr(m, "kaplama") else m["cati"]
    yuz = y.ag("numuneYuz", v, f, kap)
    # rafters underneath (two), visible from the side
    for u in (-W/2 + .12, W/2 - .12):
        rv = [nokta(u-.025,0,-.14),nokta(u+.025,0,-.14),nokta(u+.025,L,-.14),nokta(u-.025,L,-.14)]
        rv += [nokta(q[0], (0 if i < 2 else L), 0) for i, q in enumerate(rv)]
        y.ag("mertek", rv, f, m["ahsap"])
    fps, kare = ctx.get("fps", 30), ctx.get("kare", 90)
    suC = y.capa(yuz, nokta(0, L*.5, kal + .005))
    if prm["su"] == "var":
        import bpy
        # water streaks: thin slabs on the surface sliding down the slope; speed ~ sin(pitch)
        hiz = .35 + 1.8 * se            # m/s along the slope, illustrative
        n = 7
        for i in range(n):
            u = -W/2 + (i + .5) * W/n
            uz = .4
            sv = [nokta(u-.03,0,kal+.004),nokta(u+.03,0,kal+.004),nokta(u+.03,uz,kal+.004),nokta(u-.03,uz,kal+.004)]
            sv += [nokta(q[0], (0 if j < 2 else uz), kal+.012) for j, q in enumerate(sv)]
            d = y.ag("suCizgisi", sv, f, m["su"])
            # loop: start high on the slope (staggered), run to the eaves, jump back up
            yol = L - uz
            sure = yol / hiz
            f0 = 1 + (i * 7) % max(1, int(sure * fps))
            t = f0
            while t <= kare + int(sure * fps):
                for kk, s0 in ((t, yol), (t + int(sure * fps), 0.0)):
                    d.location = (0, -s0*ce, s0*se)
                    d.keyframe_insert(data_path="location", frame=kk)
                t += int(sure * fps) + 1
            ad = d.animation_data
            eg = list(getattr(ad.action, "fcurves", None) or [])
            if not eg:
                for kat in getattr(ad.action, "layers", []):
                    for st in kat.strips:
                        for cb in st.channelbags:
                            eg += list(cb.fcurves)
            for fc in eg:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
            # jump back: constant from bottom to next start
            for fc in eg:
                pts = list(fc.keyframe_points)
                for j in range(1, len(pts), 2):
                    pts[j].interpolation = "CONSTANT"
    yC = y.capa(yuz, nokta(W*.2, L*.3, kal + .005))
    if prm["yosun"] != "yok":
        adet = 4 if prm["yosun"] == "az" else 11
        for i in range(adet):
            u = -W/2 + .2 + ((i * 0.618) % 1) * (W - .4)
            s0 = .15 + ((i * 0.377) % 1) * (L * .55)
            r = .06 + (i % 3) * .03
            mv = [nokta(u-r,s0-r*.7,kal+.003),nokta(u+r,s0-r*.7,kal+.003),nokta(u+r,s0+r*.7,kal+.003),nokta(u-r,s0+r*.7,kal+.003)]
            mv += [nokta(q[0], s0 + (-r*.7 if j < 2 else r*.7), kal+.02) for j, q in enumerate(mv)]
            o = y.ag("yosun", mv, f, m["yosun"])
            if i == 0:
                yC = y.capa(o, nokta(u, s0, kal + .022))
    return {"kok": y.grup_bitir("cati_numune", once), "capalar": {
        "yuz": y.capa(yuz, nokta(0, L*.55, kal + .005)),
        "sacak": y.capa(yuz, nokta(0, .02, kal*.5)),
        "mahya": y.capa(yuz, nokta(0, L - .02, kal + .005)),
        "su": suC, "yosun": yC}, "alt": {}}
