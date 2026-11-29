"""kiremit: roof tiles laid in courses on battens, close-up, to show side joints and the headlap."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["duz","kenetli"],"varsayilan":"duz"},
        "adet":{"tur":"secenek","secenek":[1,2,3],"varsayilan":2},
        "sira":{"tur":"secenek","secenek":[1,2,3],"varsayilan":1},
        "bindirme":{"tur":"sayi","enAz":.03,"enCok":.15,"varsayilan":.1}}
ACIKLAMA = "Close-up roof tiles in sira courses of adet tiles on battens; X across, Y down the slope (course 1 nearest +Y), Z up; each upper course laps bindirme metres (the headlap) over the course below. duz = plain clay tile 265 x 165 mm, open straight side joint, courses staggered half a tile; kenetli = interlocking concrete tile 420 x 330 mm whose rolled side hook laps over its neighbour and covers the joint. Real dimensions."
CAPALAR = ["kiremit","ek","kanca","cita","bindirme"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    n, sr, lap = prm["adet"], prm["sira"], prm["bindirme"]
    if prm["tur"] == "duz":
        g, u, k, ara = .165, .265, .012, .004
        mat = m["kilKiremit"]
    else:
        g, u, k, ara = .30, .42, .025, 0
        mat = m["betonKiremit"]
    lap = min(lap, u - .04)
    adim = u - lap
    gen = n * (g + ara) - ara
    ilk = None; kancalar = []; citalar = []; ustOn = None
    for j in range(sr):
        yj = -j * adim
        zj = j * k * .85
        citalar.append(y.kutu("cita", (gen + .45, .05, .025), (0, yj - u/2 + .04, zj - .0125), m["cita"], .002))
        kay = (g + ara) / 2 if (prm["tur"] == "duz" and j % 2) else 0
        x0 = -gen / 2 + kay
        for i in range(n):
            cx = x0 + i * (g + ara) + g/2
            t = y.kutu("kiremit", (g, u, k), (cx, yj, zj + k/2), mat, .003)
            if ilk is None:
                ilk = t
            if j == 1 and ustOn is None:
                ustOn = t
            if prm["tur"] == "duz":
                y.kutu("tirnak", (.04, .02, .018), (cx, yj - u/2 + .01, zj - .009), mat, .002)
            else:
                kancalar.append(y.kutu("kanca", (.035, u, .035), (cx + g/2 - .005, yj, zj + k + .012), mat, .006))
                y.kutu("kanal", (.03, u, .008), (cx - g/2 + .02, yj, zj + k - .002), m["derz"], 0)
    # headlap: upper course's front edge over the lower tile; anchor sits on the upper tile's front band
    bind = y.capa(ustOn, (0, u/2 - lap/2, k/2 + .002)) if ustOn else y.capa(ilk, (0, -u/2 + lap/2, k/2 + .002))
    return {"kok": y.grup_bitir("kiremit_" + prm["tur"], once), "capalar": {
        "kiremit": y.capa(ilk, (0, .02, k/2 + .002)),
        "ek": y.capa(kancalar[0], (0, -.05, .018)) if kancalar else y.capa(ilk, (g/2 - .003, .05, k/2 + .001)),
        "kanca": y.capa(kancalar[0], (0, .05, .018)) if kancalar else y.capa(ilk, (g/2 - .003, .05, k/2 + .001)),
        "cita": y.capa(citalar[0], (gen/2 + .15, .026, 0)),
        "bindirme": bind}, "alt": {}}
