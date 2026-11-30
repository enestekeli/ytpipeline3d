"""duvar_iskeleti: an open timber stud wall frame with a doubled top plate (where roof trusses land)."""
from ortak import yardim as y

SEMA = {"uzunluk":{"tur":"sayi","enAz":1.5,"enCok":14,"varsayilan":6},
        "yukseklik":{"tur":"sayi","enAz":2.2,"enCok":3,"varsayilan":2.44}}
ACIKLAMA = "Open timber wall frame along X: 38 x 89 mm studs at 406 mm (16 in) centres, bottom plate and doubled top plate, no sheathing; wall plane XZ at Y=0. Static."
CAPALAR = ["ustBaslik","dikme","altBaslik"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    L, H = prm["uzunluk"], prm["yukseklik"]
    alt = y.kutu("altBaslik", (L, .089, .038), (0, 0, .019), m["ahsap"], .002)
    ust = y.kutu("ustBaslik", (L, .089, .038), (0, 0, H - .019), m["ahsap"], .002)
    y.kutu("ustBaslik2", (L, .089, .038), (0, 0, H - .057), m["ahsap"], .002)
    n = int(L / .406) + 1
    d0 = None
    for i in range(n):
        x = min(-L/2 + .019 + i * .406, L/2 - .019)
        d = y.kutu("dikme", (.038, .089, H - .114), (x, 0, (H - .114)/2 + .038), m["ahsap"], .002)
        d0 = d0 or d
    return {"kok": y.grup_bitir("duvar_iskeleti", once), "capalar": {
        "ustBaslik": y.capa(ust, (L*.3, .046, 0)), "dikme": y.capa(d0, (0, .046, 0)), "altBaslik": y.capa(alt, (L*.3, .046, 0))}, "alt": {}}
