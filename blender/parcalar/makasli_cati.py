"""makasli_cati: cutaway roof - identical factory trusses with deck and covering on the back half only."""
import math
from ortak import yardim as y
from parcalar.makas import _cubuk

SEMA = {"aciklik":{"tur":"sayi","enAz":4,"enCok":10,"varsayilan":6},
        "egim":{"tur":"sayi","enAz":8,"enCok":45,"varsayilan":18.4},
        "kaplama":{"tur":"secenek","secenek":["kiremit","kenetli","oluklu","arduvaz","sindira"],"varsayilan":"sindira"},
        "adet":{"tur":"secenek","secenek":[4,5,6,7],"varsayilan":6},
        "kesit":{"tur":"sayi","enAz":.2,"enCok":.8,"varsayilan":.5}}
ACIKLAMA = "Cutaway roof: adet identical Fink trusses (span aciklik m, pitch egim degrees, steel tooth plates) 0.6 m apart along Y on two wall plates; roof deck and covering laid on both slopes over the back part only (fraction kesit of the length, at -Y), so the bare trusses show in front (+Y). Put two side by side with different kaplama and egim to compare coverings on the same frame."
CAPALAR = ["kaplama","makas","plaka","egim"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    S, e, n = prm["aciklik"], math.radians(prm["egim"]), prm["adet"]
    h = S/2 * math.tan(e)
    L = (n - 1) * .6
    ys = [L/2 - j * .6 for j in range(n)]        # +Y first (front, bare)
    on = None; plaka = None
    for j, yy in enumerate(ys):
        ust = _cubuk("ustBaslik", (-S/2, 0), (0, h), m["ahsap"], yy=yy)
        _cubuk("ustBaslik", (0, h), (S/2, 0), m["ahsap"], yy=yy)
        _cubuk("altBaslik", (-S/2, 0), (S/2, 0), m["ahsap"], yy=yy)
        q1, q3, u1, u3 = (-S/6, 0), (S/6, 0), (-S/4, h/2), (S/4, h/2)
        for a, b in ((q1, u1), (q1, (0, h)), (q3, (0, h)), (q3, u3)):
            _cubuk("dikme", a, b, m["ahsap"], en=.064, yy=yy)
        for x, z in ((-S/2 + .25, .06), (S/2 - .25, .06), (0, h - .07), (q1[0], .04), (q3[0], .04)):
            p = y.kutu("disliPlaka", (.24, .002, .14), (x, yy + .021, z), m["celikPlaka"], 0)
            if j == 0 and plaka is None and x == q3[0]:
                plaka = p
        if j == 0:
            on = ust
    for sx in (-1, 1):
        y.kutu("duvarBasligi", (.09, L + .4, .076), (sx * (S/2 - .045), 0, -.038), m["ahsap"], .002)
    # deck + covering over the back fraction of the length
    kap = m.kaplama(prm["kaplama"], prm["egim"]) if hasattr(m, "kaplama") else m["cati"]
    yb, ye = -L/2 - .3, -L/2 - .3 + (L + .6) * prm["kesit"]
    c, s = math.cos(e), math.sin(e)
    kapC = None
    for sx in (-1, 1):
        # slope plane from eave (x = sx*(S/2+.3)) to ridge (x=0); thickness along the normal
        ex, ez = sx * (S/2 + .3), -.3 * math.tan(e) + .045
        rx, rz = 0, h + .045
        def nk(x, z, t):
            nx, nz = sx * s * t, c * t
            return (x + nx, z + nz)
        for ad, t0, t1, mat in (("deste", 0, .018, m["ahsap"]), ("kaplama", .018, .06, kap)):
            pts = [nk(ex, ez, t0), nk(rx, rz, t0), nk(rx, rz, t1), nk(ex, ez, t1)]
            v = [(x, yb, z) for x, z in pts] + [(x, ye, z) for x, z in pts]
            f = [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
            o = y.ag(ad + ("Sol" if sx < 0 else "Sag"), v, f, mat)
            if ad == "kaplama" and sx > 0:
                q = nk(ex/2, (ez + rz)/2, .062)
                kapC = y.capa(o, (q[0], ye - .15, q[1]))
    egimC = y.capa(on, (S/4, ys[0] - .025, h/2))
    return {"kok": y.grup_bitir("makasli_cati", once), "capalar": {
        "kaplama": kapC, "makas": y.capa(on, (-S/8, ys[0] - .025, h*.75)),
        "plaka": y.capa(plaka, (0, .0015, 0)), "egim": egimC}, "alt": {}}
