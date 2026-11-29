"""insan: a simple faceless figure at real scale (scale reference, or a worker lifting)."""
import math
from ortak import yardim as y

SEMA = {"poz":{"tur":"secenek","secenek":["ayakta","kaldiriyor"],"varsayilan":"ayakta"},
        "boy":{"tur":"sayi","enAz":1.5,"enCok":1.95,"varsayilan":1.78}}
ACIKLAMA = "Faceless simplified person, boy metres tall, facing +Y, feet at Z=0: ayakta stands; kaldiriyor raises both hands above the head (hands at about boy + 0.35 m) as if lifting something overhead. Hard hat colour. Static."
CAPALAR = ["bas","el"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    h = prm["boy"]; s = h / 1.78
    gov = m["insan"]
    for sx in (-1, 1):
        y.kutu("bacak", (.13*s, .15*s, .84*s), (sx*.09*s, 0, .42*s), gov, .02)
    govde = y.kutu("govde", (.36*s, .2*s, .58*s), (0, 0, 1.13*s), gov, .03)
    bas = y.kutu("bas", (.2*s, .22*s, .23*s), (0, 0, 1.56*s), m["ten"], .05)
    y.kutu("baret", (.25*s, .27*s, .09*s), (0, 0, 1.70*s), m["etiket"], .03)
    el = None
    for sx in (-1, 1):
        if prm["poz"] == "kaldiriyor":
            k = y.kutu("kol", (.1*s, .1*s, .62*s), (sx*.2*s, 0, 1.68*s), gov, .02)
            e = y.kutu("el", (.09*s, .09*s, .09*s), (sx*.2*s, 0, 2.03*s), m["ten"], .02)
        else:
            k = y.kutu("kol", (.1*s, .1*s, .6*s), (sx*.24*s, 0, 1.12*s), gov, .02)
            e = y.kutu("el", (.09*s, .09*s, .09*s), (sx*.24*s, 0, .78*s), m["ten"], .02)
        el = el or e
    return {"kok": y.grup_bitir("insan", once), "capalar": {
        "bas": y.capa(bas, (0, .112*s, 0)), "el": y.capa(el, (0, .046*s, 0))}, "alt": {}}
