"""Beton blok duvar; yüzey + derzler, metre."""
from ortak import yardim as y
SEMA = {
    "genislik":{"tur":"sayi","enAz":.4,"enCok":12,"varsayilan":6},
    "yukseklik":{"tur":"sayi","enAz":.2,"enCok":5,"varsayilan":2.6},
    "kalinlik":{"tur":"sayi","enAz":.1,"enCok":.6,"varsayilan":.2},
}
ACIKLAMA = "Concrete masonry wall with staggered block joints, front faces +Y."
CAPALAR = ["ust","yuz"]
def kur(ctx, prm):
    m = ctx["malzeme"]
    once = y.grup_baslat()
    w,h,d = (prm[k] for k in ("genislik","yukseklik","kalinlik"))
    duvar = y.kutu("duvar",(w,d,h),(0,0,h/2),m["blok"],0)
    for row in range(int(h/.2)+1):
        z = row*.2
        if .001 < z < h-.001:
            y.kutu("derzY",(w,.003,.009),(0,d/2+.001,z),m["derz"],0)
        z0,z1 = z,min(z+.2,h)
        if z1-z0 < .01:
            continue
        for col in range(int(w/.4)+2):
            x = -w/2+col*.4+(row%2)*.2
            if -w/2+.006 < x < w/2-.006:
                y.kutu("derzD",(.009,.003,z1-z0),(x,d/2+.001,(z0+z1)/2),m["derz"],0)
    return {"kok":y.grup_bitir("blok_duvar",once),
            "capalar":{"ust":y.capa(duvar,(0,d/2,h/2)),"yuz":y.capa(duvar,(0,d/2+.004,.05))},"alt":{}}
