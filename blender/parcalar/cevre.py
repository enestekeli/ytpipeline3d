"""cevre: neighbourhood ground - lawn, street with curbs and sidewalks, driveways, street trees and parked cars."""
import math
from ortak import yardim as y
from parcalar import agac, araba, sokak_esyasi

SEMA = {"genislik":{"tur":"sayi","enAz":12,"enCok":120,"varsayilan":40},
        "derinlik":{"tur":"sayi","enAz":10,"enCok":80,"varsayilan":36},
        "yolY":{"tur":"sayi","enAz":4,"enCok":30,"varsayilan":10},
        "yolGenislik":{"tur":"sayi","enAz":4,"enCok":12,"varsayilan":7},
        "agac":{"tur":"secenek","secenek":["yok","az","cok"],"varsayilan":"az"},
        "araba":{"tur":"secenek","secenek":[0,1,2,3,4],"varsayilan":2},
        "arka":{"tur":"secenek","secenek":["yok","agac"],"varsayilan":"agac"},
        "girisX":{"tur":"sayi","enAz":-60,"enCok":60,"varsayilan":2.2},
        "aralik":{"tur":"sayi","enAz":4,"enCok":30,"varsayilan":9.5},
        "giris":{"tur":"secenek","secenek":[0,1,2,3,4,5],"varsayilan":0},
        "lamba":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"var"},
        "cit":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"},
        "mevsim":{"tur":"secenek","secenek":["yaz","sonbahar","kis"],"varsayilan":"yaz"}}
ACIKLAMA = "Neighbourhood setting around houses that stand at Y=0 facing +Y: a lawn genislik x derinlik metres, a street along X centred at yolY (asphalt, centre dashes, curbs, sidewalks and a grass verge), street trees on the verge (agac), parked cars at the curb (araba), trees behind the houses (arka), and giris concrete driveways from the street to houses spaced aralik metres apart starting at girisX. lamba adds street lamps on the far verge (they glow when ortam is gece), giris also puts a mailbox at each driveway, cit adds a white picket fence along each front yard; mevsim sonbahar turns the trees orange, kis makes them bare and covers the lawn in snow. Static; gives every outdoor house scene ground, a road and life."
CAPALAR = ["yol","kaldirim","cim","araba","agac"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    W, D, yY, R = prm["genislik"], prm["derinlik"], prm["yolY"], prm["yolGenislik"]
    mev = prm["mevsim"]
    cim = y.kutu("cim", (W, D, .1), (0, yY - D * .45, -.05), m["kar" if mev == "kis" else "cim"], 0)
    yol = y.kutu("yol", (W, R, .06), (0, yY, .03), m["yolAsfalt"], 0)
    n = int(W / 4)
    for i in range(n):
        y.kutu("yolCizgi", (1.6, .12, .01), (-W/2 + (i + .5) * W / n, yY, .065), m["etiketBeyaz"], 0)
    kal = None
    for sy in (-1, 1):
        y.kutu("bordur", (W, .15, .16), (0, yY + sy * (R/2 + .075), .08), m["beton"], .005)
        k = y.kutu("kaldirim", (W, 1.5, .1), (0, yY + sy * (R/2 + 1.15 + .75), .05), m["beton"], .005)
        if sy < 0:
            kal = k
    # driveways from the street to the houses
    for i in range(prm["giris"]):
        x = prm["girisX"] + i * prm["aralik"]
        uz = yY - R/2 - 3.1
        y.kutu("girisYolu", (2.8, uz, .04), (x, 3.1 + uz/2, .02), m["beton"], 0)
        pk = sokak_esyasi.kur(ctx, {"tur": "posta", "uzunluk": 1})
        pk["kok"].location = (x + 1.9, yY - R/2 - .45, 0)
        if prm["cit"] == "var":
            for sx, gen in ((-1, prm["aralik"] - 2.8), ):
                c = sokak_esyasi.kur(ctx, {"tur": "cit", "uzunluk": max(1, prm["aralik"] - 3.4)})
                c["kok"].location = (x + 1.4 + (prm["aralik"] - 2.8) / 2, yY - R/2 - 2.6, 0)
    # street trees on the near verge
    ag0 = None
    if prm["agac"] != "yok":
        adim = 9 if prm["agac"] == "az" else 5.5
        k = int(W / adim)
        for i in range(k):
            x = -W/2 + (i + .5) * W / k
            if prm["giris"] and any(abs(x - (prm["girisX"] + j * prm["aralik"] + 2.2)) < 4.6 for j in range(prm["giris"])):  # keep the house front clear (driveway sits at the house edge)
                continue
            tur = "yaprakli" if i % 3 else "kozalakli"
            a = agac.kur(ctx, {"tur": tur, "boy": 6 + (i * 1.7) % 3, "ton": i % 3, "mevsim": mev})
            a["kok"].location = (x, yY - R/2 - .6, 0)
            ag0 = ag0 or a
    if prm["arka"] == "agac":
        k = int(W / 6)
        for i in range(k):
            x = -W/2 + (i + .5) * W / k + ((i * 2.3) % 2 - 1)
            a = agac.kur(ctx, {"tur": "yaprakli" if i % 2 else "kozalakli", "boy": 8 + (i * 1.3) % 4, "ton": (i + 1) % 3, "mevsim": mev})
            a["kok"].location = (x, -9 - (i % 2) * 2.5, 0)
            ag0 = ag0 or a
    if prm["lamba"] == "var":
        k = max(2, int(W / 16))
        for i in range(k):
            l = sokak_esyasi.kur(ctx, {"tur": "lamba", "uzunluk": 1})
            l["kok"].location = (-W/2 + (i + .5) * W / k, yY + R/2 + .7, 0)
            l["kok"].rotation_euler.z = 3.14159   # arm reaches over the road
    ar0 = None
    renkler = ("kirmizi", "beyaz", "gri", "mavi", "siyah", "yesil")
    for i in range(prm["araba"]):
        c = araba.kur(ctx, {"tur": ("sedan", "suv", "pikap")[i % 3], "renk": renkler[(i * 2) % 6]})
        x = -W * .3 + i * W * .6 / max(1, prm["araba"] - 1) if prm["araba"] > 1 else W * .15
        c["kok"].location = (x, yY - R/2 + 1.15, 0)
        ar0 = ar0 or c
    return {"kok": y.grup_bitir("cevre", once), "capalar": {
        "yol": y.capa(yol, (0, R * .25, .031)), "kaldirim": y.capa(kal, (0, 0, .051)), "cim": y.capa(cim, (0, D * .3, .051)),
        "araba": ar0["capalar"]["tavan"] if ar0 else y.capa(yol, (0, 0, .031)),
        "agac": ag0["capalar"]["tac"] if ag0 else y.capa(cim, (0, D * .3, .051))}, "alt": {}}
