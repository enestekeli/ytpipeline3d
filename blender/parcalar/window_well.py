"""window_well: parametrik eğitim modeli (metre)."""
import math
from ortak import yardim as y
SEMA = {"genislik":{"tur":"sayi","enAz":0.6,"enCok":2.4,"varsayilan":1.2},"derinlik":{"tur":"sayi","enAz":0.35,"enCok":1.5,"varsayilan":0.8},"yukseklik":{"tur":"sayi","enAz":0.45,"enCok":1.8,"varsayilan":0.9}}
ACIKLAMA = "Open rectangular galvanized basement window well with corrugated retaining sides, gravel bed and visible drain grate; no window, soil or drainage simulation included."
CAPALAR = ["kenar","oluk","drenaj","taban"]

def kur(ctx, prm):
    w,d,h=(prm[k] for k in ("genislik","derinlik","yukseklik"))
    m=ctx["malzeme"]
    once=y.grup_baslat()
    # Open toward -Y (foundation wall), top rim at Z=0, below-grade bed.
    t=.018
    arka=y.kutu("onPerde",(w,t,h),(0,d,-h/2),m["galvaniz"],.005)
    for side in (-1,1):
        x=side*(w/2-t/2)
        y.kutu("yanPerde",(t,d,h),(x,d/2,-h/2),m["galvaniz"],.005)
    for i in range(1,int(h/.09)+1):
        z=-i*.09
        if z<=-h+.025: break
        y.boru("oluk", [(-w/2+.025,.025,z),(-w/2+.025,d-.024,z),(w/2-.025,d-.024,z),(w/2-.025,.025,z)],.012,m["galvaniz"],False)
    kenar=y.boru("ustKenar",[(-w/2,0,0),(-w/2,d,0),(w/2,d,0),(w/2,0,0)],.022,m["galvaniz"],False)
    taban=y.kutu("cakilTaban",(w-.05,d-.035,.055),(0,d/2,-h+.0275),m["cakil"],0)
    # Dark drain recess represented above gravel, with parallel metal bars.
    r=min(.075,d*.12,w*.12)
    z=-h+.065
    dren=y.silindir("drenajYuvası",r,.018,(0,d*.62,z),m["valf"],pah=.001)
    for j in range(-2,3):
        x=j*r*.32
        uzun=2*math.sqrt(max(0,r*r-x*x))*.91
        y.kutu("drenajIzgara",(.009,uzun,.006),(x,d*.62,z+.011),m["galvaniz"],.001)
    return {"kok":y.grup_bitir("window_well",once),
        "capalar":{"kenar":y.capa(arka,(0,-t/2,h/2+.015)),
                   "oluk":y.capa(arka,(0,-t/2-.013,0)),
                   "drenaj":y.capa(dren,(0,0,.016)),
                   "taban":y.capa(taban,(w*.24,-d*.18,.029))},
        "alt":{"drenaj":dren}}
