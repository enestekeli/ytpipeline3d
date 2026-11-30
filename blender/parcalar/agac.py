"""agac: a simple stylised tree or shrub at real scale."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["yaprakli","kozalakli","cali"],"varsayilan":"yaprakli"},
        "boy":{"tur":"sayi","enAz":1,"enCok":14,"varsayilan":7},
        "ton":{"tur":"secenek","secenek":[0,1,2],"varsayilan":0},
        "mevsim":{"tur":"secenek","secenek":["yaz","sonbahar","kis"],"varsayilan":"yaz"}}
ACIKLAMA = "Stylised tree, boy metres tall, base at Z=0: yaprakli = round broadleaf crown on a trunk; kozalakli = stacked conifer cones; cali = low round shrub. ton 0..2 varies the colour; mevsim sonbahar gives orange/red broadleaf crowns, kis leaves broadleaf trees bare (branches) and dusts conifers with snow. Static."
CAPALAR = ["tac","govde"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    h = prm["boy"]; mev = prm.get("mevsim", "yaz")
    yesil = m[("sonbahar%d" if mev == "sonbahar" and prm["tur"] != "kozalakli" else "yaprak%d") % prm["ton"]]
    if prm["tur"] == "cali":
        tac = y.kure("cali", h * .55, (0, 0, h * .42), yesil, (1, .9, .8))
        return {"kok": y.grup_bitir("cali", once), "capalar": {"tac": y.capa(tac, (0, h * .5, h * .1)), "govde": y.capa(tac, (0, h * .5, -h * .2))}, "alt": {}}
    govde = y.silindir("govde", max(.08, h * .025), h * .45, (0, 0, h * .225), m["kabuk"], 0, 12)
    if prm["tur"] == "kozalakli":
        for i, (z, r) in enumerate(((.38, .30), (.58, .23), (.76, .15))):
            tac = y.koni("tac", h * r, 0, h * .36, (0, 0, h * z), yesil)
        if mev == "kis":
            y.koni("karUst", h * .17, 0, h * .2, (0, 0, h * .83), m["kar"])
    elif mev == "kis":
        # bare broadleaf: a few branches instead of a crown
        tac = govde
        for i, (dx, dy) in enumerate(((1, 0), (-.7, .7), (-.6, -.8), (.3, .9))):
            y.boru("dal", [(0, 0, h * .4), (dx * h * .18, dy * h * .18, h * .72)], max(.04, h * .012), m["kabuk"], dirsek=False)
    else:
        tac = y.kure("tac", h * .30, (0, 0, h * .66), yesil, (1, 1, .9))
        y.kure("tac2", h * .2, (h * .14, h * .06, h * .55), yesil, (1, 1, .9))
    return {"kok": y.grup_bitir("agac_" + prm["tur"], once), "capalar": {
        "tac": y.capa(tac, (0, h * .2, 0)), "govde": y.capa(govde, (0, max(.08, h * .025) + .01, 0))}, "alt": {}}
