"""yagmur: animated rain over an area, or fast thin runoff lines dropping from an eave line."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["alan","sacak"],"varsayilan":"alan"},
        "genislik":{"tur":"sayi","enAz":.5,"enCok":30,"varsayilan":8},
        "derinlik":{"tur":"sayi","enAz":.2,"enCok":30,"varsayilan":8},
        "yukseklik":{"tur":"sayi","enAz":.5,"enCok":20,"varsayilan":9},
        "yogunluk":{"tur":"secenek","secenek":["az","orta","cok"],"varsayilan":"orta"}}
ACIKLAMA = "Animated rain. alan: falling drop streaks over genislik x derinlik metres from yukseklik down to Z=0. sacak: a row of fast thin water lines along X (genislik) dropping yukseklik metres from Z=0 down to -yukseklik; place k at a roof eave. Loops for the whole scene; illustrative speed."
CAPALAR = ["yagmur","dusme"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    fps, kare = ctx.get("fps", 30), ctx.get("kare", 90)
    W, D, H = prm["genislik"], prm["derinlik"], prm["yukseklik"]
    n = {"az": 30, "orta": 70, "cok": 140}[prm["yogunluk"]]
    if prm["tur"] == "alan":
        n = int(n * min(4, max(.5, W * D / 64)))
        for i in range(n):
            x = -W/2 + ((i * .6180339) % 1) * W
            yy = -D/2 + ((i * .4142135) % 1) * D
            d = y.kutu("damla", (.012, .012, .32), (0, 0, 0), m["su"], 0)
            y.dongu(d, (x, yy, H), (x, yy, .15), H / 7.0 * fps, i * 3, kare)
        n1 = y.bos("yagmurAlani", (0, 0, H * .5)); n2 = y.bos("yagmurAlt", (0, 0, .6))
        return {"kok": y.grup_bitir("yagmur", once), "capalar": {"yagmur": y.capa(n1), "dusme": y.capa(n2)}, "alt": {}}
    n = max(4, int(W / .25))
    for i in range(n):
        x = -W/2 + (i + .5) * W / n
        d = y.kutu("sacakSuyu", (.01, .01, .45), (0, 0, 0), m["su"], 0)
        y.dongu(d, (x, 0, -.2), (x, 0, -H), H / 5.0 * fps, i * 5, kare)
    n1 = y.bos("sacakHatti", (0, .05, -.1)); n2 = y.bos("sacakAlt", (0, .05, -H * .6))
    return {"kok": y.grup_bitir("sacak_suyu", once), "capalar": {"yagmur": y.capa(n1), "dusme": y.capa(n2)}, "alt": {}}
