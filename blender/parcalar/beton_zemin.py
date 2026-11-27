"""Prosedürel beton taban."""
from ortak import yardim as y
SEMA = {
    "genislik":{"tur":"sayi","enAz":.5,"enCok":20,"varsayilan":6},
    "derinlik":{"tur":"sayi","enAz":.5,"enCok":20,"varsayilan":6},
    "kalinlik":{"tur":"sayi","enAz":.05,"enCok":1,"varsayilan":.1},
}
ACIKLAMA = "Concrete floor slab, upper surface at Z=0."
CAPALAR = ["yuz"]
def kur(ctx, prm):
    once = y.grup_baslat()
    w,d,h = (prm[k] for k in ("genislik","derinlik","kalinlik"))
    o = y.kutu("zemin",(w,d,h),(0,0,-h/2),ctx["malzeme"]["beton"],0)
    return {"kok":y.grup_bitir("beton_zemin",once),"capalar":{"yuz":y.capa(o,(0,0,h/2))},"alt":{}}
