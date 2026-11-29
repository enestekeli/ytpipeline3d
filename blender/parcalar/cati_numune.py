"""cati_numune: close-up roof sample at a chosen pitch with its covering, optional running water and moss."""
import math
from ortak import yardim as y

SEMA = {"egim":{"tur":"sayi","enAz":8,"enCok":60,"varsayilan":45},
        "kaplama":{"tur":"secenek","secenek":["kiremit","kenetli","oluklu","saz","arduvaz","sindira"],"varsayilan":"kiremit"},
        "genislik":{"tur":"sayi","enAz":1,"enCok":4,"varsayilan":2},
        "uzunluk":{"tur":"sayi","enAz":1,"enCok":4,"varsayilan":2.4},
        "su":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"},
        "yosun":{"tur":"secenek","secenek":["yok","az","cok"],"varsayilan":"yok"},
        "islanma":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"},
        "zamanla":{"tur":"secenek","secenek":["hayir","evet"],"varsayilan":"hayir"}}
ACIKLAMA = "Close-up roof sample: one roof plane of genislik x uzunluk metres at egim degrees on rafters, covering as on the houses; eaves edge at Y=0 facing +Y, slope rising toward -Y. su=var animates water streaks running down the slope, faster on steeper roofs (sin of the pitch); yosun adds moss patches; islanma=var adds dark wet patches soaking into the covering; zamanla=evet makes moss and wet patches grow in over the scene."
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
            yerel = nokta(u, s0, kal + .022)
            if prm["zamanla"] == "evet":
                c = nokta(u, s0, kal + .01)
                for vv in o.data.vertices:
                    vv.co = (vv.co[0] - c[0], vv.co[1] - c[1], vv.co[2] - c[2])
                o.location = c
                yerel = (yerel[0] - c[0], yerel[1] - c[1], yerel[2] - c[2])
                bas = int(kare * (.25 + .5 * ((i * .37) % 1)))
                y.buyut(o, bas, bas + int(fps * 1.2), kare)
            if i == 0:
                yC = y.capa(o, yerel)
    if prm["islanma"] == "var":
        for i in range(5):
            u = -W/2 + .3 + ((i * .53) % 1) * (W - .6); s0 = .25 + ((i * .29) % 1) * L * .5; r = .18 + (i % 2) * .08
            c = nokta(u, s0, kal + .002)
            wv = [(-r, -r*.8*ce, r*.8*se), (r, -r*.8*ce, r*.8*se), (r, r*.8*ce, -r*.8*se), (-r, r*.8*ce, -r*.8*se)]
            wv = wv + [(a, b + .004*se, cc + .004*ce) for a, b, cc in wv]
            o = y.ag("islakLeke", wv, [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], m["islak"])
            o.location = c
            if prm["zamanla"] == "evet":
                bas = int(kare * (.1 + .4 * ((i * .41) % 1)))
                y.buyut(o, bas, bas + int(fps * 2), kare)
    return {"kok": y.grup_bitir("cati_numune", once), "capalar": {
        "yuz": y.capa(yuz, nokta(0, L*.55, kal + .005)),
        "sacak": y.capa(yuz, nokta(0, .02, kal*.5)),
        "mahya": y.capa(yuz, nokta(0, L - .02, kal + .005)),
        "su": suC, "yosun": yC}, "alt": {}}
