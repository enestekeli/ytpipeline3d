"""kamyon: a flatbed delivery truck, optionally loaded with a stack of factory roof trusses."""
import math
from ortak import yardim as y

SEMA = {"yuk":{"tur":"secenek","secenek":["makas","bos"],"varsayilan":"makas"},
        "aciklik":{"tur":"sayi","enAz":5,"enCok":10,"varsayilan":8}}
ACIKLAMA = "Flatbed delivery truck along X (cab at +X), about 9 m long; yuk=makas stacks ten flat-packed timber roof trusses (span aciklik metres) on the bed, tied down. Static; animate it with part anim k to drive in."
CAPALAR = ["kabin","yuk","teker"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    kab = y.kutu("kabin", (1.9, 2.3, 2.1), (3.6, 0, 1.75), m["oturak"], .04)
    y.kutu("cam", (.05, 1.9, .7), (4.56, 0, 2.2), m["camTemsil"], .01)
    kasa = y.kutu("kasa", (6.6, 2.4, .25), (-.7, 0, 1.05), m["evTrim"], .01)
    y.kutu("sasi", (8.6, 1.4, .3), (.2, 0, .75), m["siyahBoru"], .01)
    teker = None
    for x in (3.4, -1.9, -3.1):
        for sy in (-1, 1):
            t = y.silindir("teker", .5, .32, (x, sy*1.05, .5), m["valf"])
            t.rotation_euler = (math.pi/2, 0, 0)
            teker = teker or t
    yukC = y.capa(kasa, (0, 1.21, .13))
    if prm["yuk"] == "makas":
        S = min(prm["aciklik"], 6.4); h = S/2 * math.tan(math.radians(18))
        for i in range(10):
            z = 1.2 + i * .045
            # a flat-packed truss: bottom chord + two top chords as thin boards lying flat
            y.kutu("yukAlt", (S, .089, .038), (-.7, -.6, z), m["ahsap"], .002)
            L = math.hypot(S/2, h)
            for sx in (-1, 1):
                o = y.kutu("yukUst", (L, .089, .038), (-.7 + sx*S/4, -.6 + h/2 * 0, z), m["ahsap"], .002)
            y.kutu("yukAlt2", (S, .089, .038), (-.7, .6, z), m["ahsap"], .002)
        for x in (-2.5, -.7, 1.1):
            y.kutu("kayis", (.05, 2.42, .02), (x, 0, 1.66), m["kirmizi"], 0)
        yukC = y.capa(kasa, (0, 1.21, .5))
    return {"kok": y.grup_bitir("kamyon", once), "capalar": {
        "kabin": y.capa(kab, (0, 1.151, .3)), "yuk": yukC, "teker": y.capa(teker, (0, 0, .17))}, "alt": {}}
