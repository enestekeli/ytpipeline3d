"""araba: a simple stylised passenger car, length along X (front at +X)."""
import math
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["sedan","suv","pikap"],"varsayilan":"sedan"},
        "renk":{"tur":"secenek","secenek":["kirmizi","mavi","beyaz","gri","siyah","yesil"],"varsayilan":"mavi"}}
ACIKLAMA = "Stylised car at real scale (about 4.6 x 1.8 m), front at +X, wheels on Z=0: sedan, suv (taller) or pikap (open bed). Body colour renk. Static; move it with anim k."
CAPALAR = ["govde","tavan"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    t = prm["tur"]; boya = m["araba_" + prm["renk"]]
    L, W = (4.6, 1.8) if t == "sedan" else (4.8, 1.9) if t == "suv" else (5.4, 1.95)
    gh = .62 if t == "sedan" else .78
    govde = y.kutu("arabaGovde", (L, W, gh), (0, 0, .30 + gh/2), boya, .06)
    if t == "pikap":
        kab = y.kutu("arabaKabin", (L * .38, W * .96, .62), (L * .12, 0, .30 + gh + .31), boya, .06)
        y.kutu("kasaIc", (L * .40, W * .82, .05), (-L * .26, 0, .30 + gh + .02), m["siyahBoru"], 0)
    else:
        ust = .55 if t == "sedan" else .72
        kab = y.kutu("arabaKabin", (L * (.52 if t == "sedan" else .70), W * .92, ust), (-L * .03, 0, .30 + gh + ust/2), boya, .08)
    for sx in (-1, 1):  # window bands
        y.kutu("arabaCam", (L * (.46 if t == "sedan" else .60 if t == "suv" else .30), .02, .34), (-L * .03 + (L * .12 if t == "pikap" else 0), sx * (W * .46 + .012), .30 + gh + .30), m["camTemsil"], .01)
    for x in (L * .32, -L * .32):
        for sy in (-1, 1):
            w = y.silindir("teker", .33, .24, (x, sy * W * .44, .33), m["valf"], .02, 20)
            w.rotation_euler = (math.pi / 2, 0, 0)
    return {"kok": y.grup_bitir("araba_" + t, once), "capalar": {
        "govde": y.capa(govde, (0, W/2 + .01, 0)), "tavan": y.capa(kab, (0, 0, .4 if t != "pikap" else .32))}, "alt": {}}
