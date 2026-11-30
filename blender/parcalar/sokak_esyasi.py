"""sokak_esyasi: street furniture - street lamp, mailbox, picket fence, low hedge."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["lamba","posta","cit","cali_sira"],"varsayilan":"lamba"},
        "uzunluk":{"tur":"sayi","enAz":1,"enCok":30,"varsayilan":6}}
ACIKLAMA = "Street furniture at real scale, base Z=0: lamba = 4.5 m street lamp (head glows at night, ortam gece); posta = curbside mailbox on a post; cit = white picket fence along X (uzunluk m); cali_sira = low clipped hedge along X (uzunluk m). Static."
CAPALAR = ["ust","alt"]

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat(); t = prm["tur"]; L = prm["uzunluk"]
    if t == "lamba":
        direk = y.silindir("lambaDirek", .06, 4.4, (0, 0, 2.2), m["siyahBoru"], .002, 16)
        y.kutu("lambaKol", (.7, .07, .07), (.33, 0, 4.35), m["siyahBoru"], .004)
        bas = y.kutu("lambaBas", (.42, .26, .14), (.62, 0, 4.25), m["lambaBas"], .02)
        return {"kok": y.grup_bitir("lamba", once), "capalar": {"ust": y.capa(bas, (0, 0, -.071)), "alt": y.capa(direk, (0, .061, -1.8))}, "alt": {}}
    if t == "posta":
        y.kutu("postaDirek", (.09, .09, 1.05), (0, 0, .525), m["ahsap"], .004)
        kutu = y.kutu("postaKutu", (.48, .24, .24), (0, 0, 1.15), m["araba_gri"], .03)
        y.kutu("postaBayrak", (.02, .1, .14), (.2, .13, 1.25), m["kirmizi"], 0)
        return {"kok": y.grup_bitir("posta", once), "capalar": {"ust": y.capa(kutu, (0, .121, .05)), "alt": y.capa(kutu, (0, .121, -.05))}, "alt": {}}
    if t == "cit":
        n = int(L / .13)
        ilk = None
        for i in range(n):
            o = y.kutu("citCita", (.08, .025, .9), (-L/2 + (i + .5) * L / n, 0, .45), m["etiketBeyaz"], .004)
            ilk = ilk or o
        for z in (.25, .7):
            y.kutu("citKiris", (L, .03, .07), (0, -.03, z), m["etiketBeyaz"], .003)
        return {"kok": y.grup_bitir("cit", once), "capalar": {"ust": y.capa(ilk, (0, .013, .4)), "alt": y.capa(ilk, (0, .013, -.3))}, "alt": {}}
    cali = y.kutu("caliSira", (L, .6, .8), (0, 0, .4), m["yaprak2"], .12)
    return {"kok": y.grup_bitir("cali_sira", once), "capalar": {"ust": y.capa(cali, (0, .301, .3)), "alt": y.capa(cali, (0, .301, -.2))}, "alt": {}}
