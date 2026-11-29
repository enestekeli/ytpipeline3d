"""saz_kesit: close-up thatch - layered straw stems at a pitch; water drops hop from straw tip to straw tip downhill."""
import math
from ortak import yardim as y

SEMA = {"egim":{"tur":"sayi","enAz":20,"enCok":60,"varsayilan":50},
        "genislik":{"tur":"sayi","enAz":.3,"enCok":1.2,"varsayilan":.6},
        "su":{"tur":"secenek","secenek":["var","yok"],"varsayilan":"var"}}
ACIKLAMA = "Close-up thatch cutaway: five overlapping courses of individual straw stems lying down a slope of egim degrees (eaves at Y=0 facing +Y, slope rising toward -Y), each course's tips over the course below. su=var: drops run along a straw, drop to the next straw tip downhill and so on; the run speed follows the pitch (sin of the angle) and below 45 degrees drops slow, stall and soak in, darkening the straw. Illustrative, not a flow simulation."
CAPALAR = ["sap","uc","su","islak"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    fps, kare = ctx.get("fps", 30), ctx.get("kare", 90)
    e = math.radians(prm["egim"]); W = prm["genislik"]
    ce, se = math.cos(e), math.sin(e)
    def nokta(s, n=0.0):   # s along slope from the eaves, n out of the roof surface
        return (-s*ce + n*se, s*se + n*ce)
    kurs, uz, ara = 5, .34, .16        # courses, straw length, course spacing along the slope
    sap0 = uc0 = None
    tipler = []                         # (s, n) of the course tips, bottom course first
    for c in range(kurs):
        s0 = c * ara; n0 = c * .018
        tipler.append((s0, n0 + .012))
        for i in range(int(W / .011)):
            x = -W/2 + (i + .5) * W / int(W / .011)
            jit = ((i * 37 + c * 11) % 7) / 7 * .02
            ya, za = nokta(s0 + uz/2 + jit, n0 + ((i % 3) * .004))
            o = y.kutu("sap", (.006, uz, .006), (x, ya, za), m["saz"], 0)
            o.rotation_euler = (-e, 0, 0)
            if c == 2 and sap0 is None and abs(x) < W * .1:
                sap0 = o
            if c == 0 and uc0 is None and abs(x) < W * .1:
                uc0 = o
    suC = y.capa(sap0, (0, 0, .004)); isC = suC
    if prm["su"] == "var":
        hiz = max(.03, .9 * se - .45) if prm["egim"] < 45 else .9 * se   # m/s along the straw, illustrative
        yavas = prm["egim"] < 45
        for d in range(4):
            x = -W/2 + (d + .5) * W / 4
            o = y.kutu("damla", (.022, .022, .022), (0, 0, 0), m["su"], .009)
            # path: start on the top course, run to its tip, drop onto the next course, repeat
            yol = []
            for c in range(kurs - 1, -1, -1):
                s0, n0 = tipler[c]
                yol.append((s0 + uz * .8, n0 + .006))
                yol.append((s0 + .005, n0 + .006))
            t = 1 + d * int(fps * .6)
            while t <= kare:
                kk = t
                for j, (s, n) in enumerate(yol):
                    ya, za = nokta(s, n)
                    o.location = (x, ya, za); o.keyframe_insert(data_path="location", frame=int(kk))
                    if j + 1 < len(yol):
                        s2, n2 = yol[j + 1]
                        ds = math.hypot(s - s2, n - n2)
                        # sliding along a straw follows the pitch; the hop down to the next tip is quick
                        kk += max(1, (ds / hiz if j % 2 == 0 else .12) * fps)
                        if yavas and j >= 3:
                            break            # stalls part way down and soaks in
                t = kk + fps * .4
            for fc in y.egriler(o):
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
        if prm["egim"] < 45:
            s0, n0 = tipler[kurs - 2]
            ya, za = nokta(s0 + .05, n0 + .016)
            # wet, darkened straw where the drops stall: a few soaked strips that spread in
            for j, (dx, gw) in enumerate(((-.22, .12), (.02, .16), (.2, .1))):
                isl = y.kutu("islakSaz", (W * gw, .14 + .04 * j, .003), (W * dx, ya, za), m["islakSaz"], 0)
                isl.rotation_euler = (-e, 0, 0)
                y.buyut(isl, int(kare * (.3 + .1 * j)), int(kare * (.7 + .1 * j)), kare)
                if j == 1:
                    isC = y.capa(isl, (0, 0, .002))
    return {"kok": y.grup_bitir("saz_kesit", once), "capalar": {
        "sap": y.capa(sap0, (0, 0, .004)), "uc": y.capa(uc0, (0, uz/2 - .01, .008)),   # local +Y is the downhill (eaves) end
        "su": suC, "islak": isC}, "alt": {}}
