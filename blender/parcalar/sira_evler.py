"""sira_evler: a row of attached terrace houses sharing side walls, as in an English street."""
import math
from ortak import yardim as y
from ortak.ev import _pencere

SEMA = {"adet":{"tur":"secenek","secenek":[3,4,5,6,7,8],"varsayilan":5},
        "birim":{"tur":"sayi","enAz":3.4,"enCok":7,"varsayilan":5},
        "derinlik":{"tur":"sayi","enAz":7,"enCok":11,"varsayilan":8.5},
        "yukseklik":{"tur":"sayi","enAz":5.2,"enCok":7,"varsayilan":5.6},
        "kaplama":{"tur":"secenek","secenek":["tugla","siding"],"varsayilan":"tugla"}}
ACIKLAMA = "Row of attached two-storey terrace houses (adet units, birim metres wide each), shared side walls, one continuous gable roof with ridge along X, chimney stacks on the party walls; front +Y. Static exterior."
CAPALAR = ["ev1","ortakDuvar","cati","uc"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    n, b, d, h = prm["adet"], prm["birim"], prm["derinlik"], prm["yukseklik"]
    W = n * b
    duvar = m["evTugla" if prm["kaplama"] == "tugla" else "evSiding"]
    y.kutu("temel", (W + .06, d + .06, .4), (0, 0, .2), m["beton"], .008)
    govde = y.kutu("siraGovde", (W, d, h - .4), (0, 0, (h + .4) / 2), duvar, .008)
    pitch = math.tan(math.radians(38)); e = .3
    x, yy = W/2 + .12, d/2 + e
    rz = h + d/2*pitch; z0 = h - e*pitch
    v = [(-x,-yy,z0),(x,-yy,z0),(x,0,rz),(-x,0,rz),(-x,yy,z0),(x,yy,z0)]
    v += [(p, q, s + .16) for p, q, s in v]
    f = [(0,3,2,1),(3,4,5,2),(6,7,8,9),(9,8,11,10),(0,1,7,6),(1,2,8,7),(2,5,11,8),(5,4,10,11),(4,3,9,10),(3,0,6,9)]
    cati = y.ag("siraCati", v, f, m["cati"])
    a = W/2; bb = d/2
    y.ag("siraKalkan", [(-a,-bb,h),(a,-bb,h),(a,bb,h),(-a,bb,h),(-a,0,rz),(a,0,rz)],
         [(0,3,2,1),(0,1,5,4),(2,3,4,5),(3,0,4),(1,2,5)], duvar)
    ortak = None
    for i in range(n):
        cx = -W/2 + (i + .5) * b
        # door on alternating sides so neighbouring doors pair up, as terraces usually do
        dx = cx + (-1 if i % 2 == 0 else 1) * b * .28
        wx = cx + (1 if i % 2 == 0 else -1) * b * .16
        y.kutu("kapi", (.92, .12, 2.05), (dx, d/2 + .075, .4 + 1.025), m["ahsap"], .01)
        _pencere(m, "alt%d" % i, wx, h * .31, b * .34, h * .24, "on", W, d)
        for j, ux in enumerate((dx, wx)):
            _pencere(m, "ust%d_%d" % (i, j), ux, h * .76, b * (.18 if j == 0 else .34), h * .2, "on", W, d)
        _pencere(m, "arka%d" % i, -cx, h * .74, b * .3, h * .2, "arka", W, d)
        if i > 0:
            px = -W/2 + i * b
            s = y.kutu("ortakDuvar", (.09, .05, h - .4), (px, d/2 + .025, (h + .4) / 2), m["evTrim"], .004)
            if ortak is None:
                ortak = s
            ch = y.kutu("baca", (.55, 1.1, 1.1), (px, 0, rz - .05 + .55), m["evTugla"], .008)
            for k in (-.25, .25):
                y.kutu("bacaKap", (.16, .16, .3), (px, k, rz + .65), m["beton"], .004)
    for sy in (-1, 1):
        y.kutu("alinTahtasi", (2*x, .085, .14), (0, sy*yy, z0 - .065), m["evTrim"], .004)
    wz = h*.55 - (h + .4)/2
    return {"kok": y.grup_bitir("sira_evler", once), "capalar": {
        "ev1": y.capa(govde, (-W/2 + b*.5, d/2 + .015, wz)),
        "ortakDuvar": y.capa(ortak, (0, .03, wz + .3)),
        "cati": y.capa(cati, (0, yy*.45, z0 + (rz - z0)*.55 + .17)),
        "uc": y.capa(govde, (W/2 + .015, 0, wz))}, "alt": {}}
