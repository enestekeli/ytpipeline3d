"""cetvel: a 12 inch ruler on a table with one end lifted - the rise-over-run picture of a roof slope."""
import math
from ortak import yardim as y

SEMA = {"yukselti":{"tur":"sayi","enAz":0,"enCok":.15,"varsayilan":.0508},
        "masa":{"tur":"secenek","secenek":["var","yok"],"varsayilan":"var"}}
ACIKLAMA = "12 inch (304.8 mm) wooden ruler with inch and half-inch ticks lying on a table top along X, its +X end lifted yukselti metres (default 2 in = 0.0508 m, i.e. a 2 in 12 slope) on a small block; masa=var adds the table top. Real scale; frame it close."
CAPALAR = ["uc","dip","yukselti","cetvel"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    L, H = .3048, prm["yukselti"]
    a = math.asin(min(.99, H / L))
    if prm["masa"] == "var":
        y.kutu("masa", (.8, .45, .03), (0, 0, -.015), m["ahsap"], .004)
    # ruler: modelled flat, then the whole set is tilted about the -X end (ticks are children by mesh)
    v = []
    f = []
    def kutu(ad, b, k, mat):
        return y.kutu(ad, b, k, mat, 0)
    cetvel = kutu("cetvel", (L, .032, .004), (0, 0, .002), m["etiketBeyaz"])
    cizgiler = []
    for i in range(25):
        x = -L/2 + i * L / 24
        uz = .012 if i % 2 == 0 else .007
        cizgiler.append(kutu("cizgi", (.0007, uz, .0006), (x, .016 - uz/2, .0043), m["valf"]))
    grup = [cetvel] + cizgiler
    for o in grup:
        # rotate each piece about the pivot (-L/2, 0, 0) by angle a around -Y (lift the +X end)
        x, yy, z = o.location
        dx, dz = x + L/2, z
        o.location = (-L/2 + dx * math.cos(a) - dz * math.sin(a), yy, dx * math.sin(a) + dz * math.cos(a))
        o.rotation_euler = (0, -a, 0)
    blok = None
    if H > 0:
        blok = y.kutu("takoz", (.03, .04, H), (L/2 - .01, 0, H/2), m["ahsap"], .002)
    uc = (-L/2 + L * math.cos(a), 0, L * math.sin(a))
    return {"kok": y.grup_bitir("cetvel", once), "capalar": {
        "uc": y.capa(cetvel, (L/2 - .005, 0, .0045)), "dip": y.capa(cetvel, (-L/2 + .005, 0, .0045)),
        "yukselti": y.capa(blok, (0, .0205, 0)) if blok else y.capa(cetvel, (L/2, .0165, 0)),
        "cetvel": y.capa(cetvel, (0, 0, .0045))}, "alt": {}}
