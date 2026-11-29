"""carport: an open car shelter - a low flat roof on posts, no walls."""
from ortak import yardim as y

SEMA = {"genislik":{"tur":"sayi","enAz":3,"enCok":7,"varsayilan":3.6},
        "derinlik":{"tur":"sayi","enAz":4,"enCok":8,"varsayilan":6},
        "yukseklik":{"tur":"sayi","enAz":2.2,"enCok":3.2,"varsayilan":2.6}}
ACIKLAMA = "Open carport: thin flat roof with fascia on slim posts, open on all sides; front +Y. Place it against a house side; static."
CAPALAR = ["cati","direk"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    W, D, H = prm["genislik"], prm["derinlik"], prm["yukseklik"]
    cati = y.kutu("carportCati", (W + .3, D + .3, .12), (0, 0, H + .06), m["cati"], .005)
    y.kutu("carportAlin", (W + .34, .05, .2), (0, (D + .3)/2, H + .02), m["evTrim"], .003)
    direk = None
    ys = (-D/2 + .15, D/2 - .15) if D < 6.5 else (-D/2 + .15, 0, D/2 - .15)
    for sx in (-1, 1):
        for yy in ys:
            o = y.kutu("carportDirek", (.1, .1, H), (sx * (W/2 - .1), yy, H/2), m["evTrim"], .003)
            direk = direk or o
    y.kutu("carportZemin", (W, D, .04), (0, 0, .02), m["beton"], 0)
    return {"kok": y.grup_bitir("carport", once), "capalar": {
        "cati": y.capa(cati, (0, (D + .3)/2 + .002, 0)), "direk": y.capa(direk, (0, .051, 0))}, "alt": {}}
