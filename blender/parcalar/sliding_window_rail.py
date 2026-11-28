"""sliding_window_rail: parametrik eğitim modeli (metre)."""
import math
from ortak import yardim as y
SEMA = {"uzunluk":{"tur":"sayi","enAz":0.35,"enCok":1.8,"varsayilan":0.85},"genislik":{"tur":"sayi","enAz":0.09,"enCok":0.22,"varsayilan":0.14},"yukseklik":{"tur":"sayi","enAz":0.035,"enCok":0.09,"varsayilan":0.055}}
ACIKLAMA = "Enlarged educational sliding-window sill profile with two aluminum tracks, sample lower sash, exposed guide roller and drainage opening representation; static cutaway sample, not a working window."
CAPALAR = ["ray","kanal","makara","tahliye","kanat"]

def kur(ctx, prm):
    l,w,h=(prm[k] for k in ("uzunluk","genislik","yukseklik"))
    m=ctx["malzeme"]
    once=y.grup_baslat()
    al=m["aluminyum"]
    t=min(.006,h*.13)
    taban=y.kutu("taban",(l,w,t),(0,0,t/2),al,.001)
    # Parallel continuous ribs; split front lip to show a real drain slot.
    for i,a in enumerate((-w*.17,w*.17)):
        ray=y.kutu("ray"+str(i),(l,t,h*.8),(0,a,h*.4),al,.001)
    y.kutu("arkaDudak",(l,t,h),(0,-w/2+t/2,h/2),al,.001)
    slot=min(.045,l*.12)
    seg=(l-slot)/2
    for side in (-1,1):
        y.kutu("onDudak",(seg,t,h*.62),(side*(slot/2+seg/2),w/2-t/2,h*.31),al,.001)
    kanal=y.kutu("kanalTabani",(l,w*.24,.002),(0,0,t+.001),m["tankKoyu"],0)
    # Lower sash is a deliberately short sample, leaving the track visible.
    sx=-l*.26
    sl=l*.28
    sy=w*.17
    z=h*.8
    kanat=y.kutu("kanatAlt",(sl,w*.22,h*.48),(sx,sy,z+h*.38),al,.002)
    y.kutu("kanatPanel",(sl*.94,w*.045,h*1.2),(sx,sy,z+h*1.15),m["camTemsil"],.001)
    rr=min(h*.22,w*.09)
    mx=sx+sl/2+.02
    makara=y.baglanti("makara",(mx,sy,z+rr),rr,w*.12,m["valf"],"y")
    y.baglanti("makaraMil",(mx,sy,z+rr),rr*.32,w*.15,al,"y")
    return {"kok":y.grup_bitir("sliding_window_rail",once),
        "capalar":{"ray":y.capa(ray,(l*.3,0,h*.4)),
                   "kanal":y.capa(kanal,(l*.22,0,.001)),
                   "makara":y.capa(makara,(rr*.75,0,w*.06)),
                   "tahliye":y.capa(taban,(0,w/2-t,t/2)),
                   "kanat":y.capa(kanat,(0,w*.11,0))},
        "alt":{"makara":makara,"kanat":kanat}}
