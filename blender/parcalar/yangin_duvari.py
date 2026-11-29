"""yangin_duvari: exploded, stepped cutaway of a one-hour fire-rated exterior wall."""
from ortak import yardim as y

SEMA = {"genislik":{"tur":"sayi","enAz":1.8,"enCok":3.6,"varsayilan":2.4},
        "yukseklik":{"tur":"sayi","enAz":1.6,"enCok":3,"varsayilan":2.4},
        "ates":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"}}
ACIKLAMA = "Exploded cutaway of a one-hour fire-rated exterior wall, exterior +Y: lap siding, fire-rated gypsum board, 2x4 studs at 16 in centres, fire-rated gypsum board; layers pulled 0.22 m apart and each cut back 0.35 m on the right (+X) so every layer shows; ates=var adds an orange glow behind the wall (fire on the far side). Layer thicknesses are real, spacing is diagrammatic."
CAPALAR = ["siding","levha1","dikme","levha2","ates"]

ARA = .22    # exploded gap between layers (diagram spacing)
ADIM = .35   # left cut-back per layer

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    W, H = prm["genislik"], prm["yukseklik"]
    y.kutu("zemin", (W + 3, 3.2, .1), (0, .5, -.05), m["peyzaj"], 0)
    t2, tc, t1, ts = .016, .089, .016, .02
    # inner fire-rated board (back, full width) at y=0
    l2 = y.kutu("levhaIc", (W, t2, H), (0, t2/2, H/2), m["alciX"], .002)
    # studs with plates, one step narrower
    yc = t2 + ARA + tc/2
    x0 = W/2 - ADIM
    for z in (.019, H - .019):
        y.kutu("baslik", (x0 + W/2, tc, .038), ((x0 - W/2)/2, yc, z), m["ahsap"], .002)
    dikme = None
    x = x0 - .02
    while x > -W/2 + .01:
        s = y.kutu("dikme", (.038, tc, H - .076), (x, yc, H/2), m["ahsap"], .002)
        dikme = dikme or s
        x -= .406
    y.kutu("dikmeSon", (.038, tc, H - .076), (-W/2 + .019, yc, H/2), m["ahsap"], .002)
    # outer fire-rated board
    y1 = yc + tc/2 + ARA + t1/2
    x1 = W/2 - 2*ADIM
    l1 = y.kutu("levhaDis", (x1 + W/2, t1, H), ((x1 - W/2)/2, y1, H/2), m["alciX"], .002)
    # lap siding, front
    ys = y1 + t1/2 + ARA + ts/2
    xs = W/2 - 3*ADIM
    n = int(H / .2)
    tahta = [y.kutu("siding", (xs + W/2, ts, H/n - .014), ((xs - W/2)/2, ys, (i + .5) * H/n), m["evSiding"], .003)
             for i in range(n)]
    if prm["ates"] == "var":
        # glowing sheet just behind the wall (only its rim shows) + orange light spilling round the edges
        ates = y.kutu("atesIsigi", (W + .3, .02, H + .2), (0, -.2, H/2 + .04), m["ates"], 0)
        atesC = y.capa(ates, (W/2 + .05, .012, .2))
    else:
        atesC = y.capa(l2, (0, -t2/2 - .003, 0))
    return {"kok": y.grup_bitir("yangin_duvari", once), "capalar": {
        "siding": y.capa(tahta[n // 2], (-(xs + W/2)*.1, ts/2 + .003, 0)),
        "levha1": y.capa(l1, (x1 - ADIM/2 - (x1 - W/2)/2, t1/2 + .003, .25)),
        "dikme": y.capa(dikme, (0, tc/2 + .003, -.25)),
        "levha2": y.capa(l2, (W/2 - ADIM/2, t2/2 + .003, .5)),
        "ates": atesC}, "alt": {}}
