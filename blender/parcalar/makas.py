"""makas: a factory-made light timber roof truss (Fink W web) with punched steel connector plates."""
import math
from ortak import yardim as y

SEMA = {"aciklik":{"tur":"sayi","enAz":5,"enCok":12,"varsayilan":8},
        "egim":{"tur":"sayi","enAz":8,"enCok":45,"varsayilan":18},
        "adet":{"tur":"secenek","secenek":[1,3,5],"varsayilan":1}}
ACIKLAMA = "Light timber roof truss (Fink W web) of 38 x 89 mm lumber, span aciklik metres, top chords at egim degrees, steel tooth plates at every joint; adet trusses stand 0.6 m apart along Y. Truss plane is XZ, bottom chord at Z=0."
CAPALAR = ["ust","alt","plaka","dikme"]

def _cubuk(ad, a, b, m, en=.089, kal=.038, yy=0):
    """Two points in XZ -> a lumber member as a closed box mesh."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dz); nx, nz = -dz / L * en / 2, dx / L * en / 2
    p = [(a[0]+nx, a[1]+nz), (b[0]+nx, b[1]+nz), (b[0]-nx, b[1]-nz), (a[0]-nx, a[1]-nz)]
    v = [(x, yy - kal/2, z) for x, z in p] + [(x, yy + kal/2, z) for x, z in p]
    f = [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    return y.ag(ad, v, f, m)

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    S = prm["aciklik"]; h = S/2 * math.tan(math.radians(prm["egim"]))
    sol, sag, tepe = (-S/2, 0), (S/2, 0), (0, h)
    q1, q3 = (-S/6, 0), (S/6, 0)                 # bottom chord panel points
    u1, u3 = (-S/4, h/2), (S/4, h/2)             # top chord mid points
    ilk = None
    for j in range(prm["adet"]):
        yy = (j - (prm["adet"] - 1) / 2) * .6
        ust = _cubuk("ustBaslik", sol, tepe, m["ahsap"], yy=yy)
        _cubuk("ustBaslik", tepe, sag, m["ahsap"], yy=yy)
        alt = _cubuk("altBaslik", sol, sag, m["ahsap"], yy=yy)
        for a, b in ((q1, u1), (q1, tepe), (q3, tepe), (q3, u3)):
            d = _cubuk("dikme", a, b, m["ahsap"], en=.064, yy=yy)
        plakalar = []
        for x, z, w, hh in ((sol[0] + .25, .06, .3, .16), (sag[0] - .25, .06, .3, .16), (0, h - .07, .26, .2),
                            (q1[0], .04, .22, .12), (q3[0], .04, .22, .12), (u1[0], u1[1], .18, .16), (u3[0], u3[1], .18, .16)):
            for s in (-1, 1):
                plakalar.append(y.kutu("disliPlaka", (w, .002, hh), (x, yy + s * .02, z), m["celikPlaka"], 0))
        ilk = (ust, alt, plakalar[9], d)    # anchors on the front-most (+Y) truss, +Y face   # q3 plate on the +Y face
    ust, alt, pl, d = ilk
    yy0 = (prm["adet"] - 1) / 2 * .6
    return {"kok": y.grup_bitir("makas", once), "capalar": {
        "ust": y.capa(ust, (-S/8, yy0 + .02, h*.75)),
        "alt": y.capa(alt, (S/3, yy0 + .02, 0)),
        "plaka": y.capa(pl, (0, .0015, 0)),
        "dikme": y.capa(d, ((q3[0] + u3[0]) / 2, yy0 + .02, h / 4))}, "alt": {}}
