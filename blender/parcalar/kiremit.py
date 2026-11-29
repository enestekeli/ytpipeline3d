"""kiremit: two neighbouring roof tiles as a close-up object pair, to show how the side joint is (or is not) covered."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["duz","kenetli"],"varsayilan":"duz"},
        "adet":{"tur":"secenek","secenek":[1,2,3],"varsayilan":2}}
ACIKLAMA = "Close-up roof tiles lying side by side on a batten, X across, Y down the slope, Z up: duz = plain clay tile 265 x 165 mm with an open straight side joint; kenetli = interlocking concrete tile 420 x 330 mm whose rolled side hook laps over its neighbour and covers the joint. Real dimensions, shown at real scale."
CAPALAR = ["kiremit","ek","kanca","cita"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    n = prm["adet"]
    if prm["tur"] == "duz":
        g, u, k, ara = .165, .265, .012, .004
        mat = m["kilKiremit"]
    else:
        g, u, k, ara = .30, .42, .025, 0
        mat = m["betonKiremit"]
    cita = y.kutu("cita", (n * (g + ara) + .3, .05, .025), (0, -u/2 + .04, -.0125), m["cita"], .002)
    tas = []; kancalar = []
    x0 = -(n * (g + ara) - ara) / 2
    for i in range(n):
        cx = x0 + i * (g + ara) + g/2
        t = y.kutu("kiremit", (g, u, k), (cx, 0, k/2), mat, .003)
        tas.append(t)
        if prm["tur"] == "duz":
            y.kutu("tirnak", (.04, .02, .018), (cx, -u/2 + .01, -.009), mat, .002)   # nib hooking the batten
        else:
            # rolled side hook on the right edge: a raised roll laps over the next tile's left channel
            kancalar.append(y.kutu("kanca", (.035, u, .035), (cx + g/2 - .005, 0, k + .012), mat, .006))
            y.kutu("kanal", (.03, u, .008), (cx - g/2 + .02, 0, k - .002), m["derz"], 0)
    ekx = x0 + g + ara/2 if n > 1 else x0 + g
    return {"kok": y.grup_bitir("kiremit_" + prm["tur"], once), "capalar": {
        "kiremit": y.capa(tas[0], (0, .02, k/2 + .002)),
        "ek": y.capa(kancalar[0], (0, -.05, .018)) if kancalar else y.capa(tas[0], (g/2 - .003, -.05, k/2 + .001)),
        "kanca": y.capa(kancalar[0], (0, .05, .018)) if kancalar else y.capa(tas[0], (g/2 - .003, .05, k/2 + .001)),
        "cita": y.capa(cita, (0, .026, 0))}, "alt": {}}
