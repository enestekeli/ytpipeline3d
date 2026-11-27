"""yan_bahce_bantlari: modular static architectural illustration."""
import math
from ortak import yardim as y

SEMA = {"genislik":{"tur":"sayi","enAz":1.6,"enCok":6,"varsayilan":2.4},"derinlik":{"tur":"sayi","enAz":4,"enCok":12,"varsayilan":6.2},"aUzaklik":{"tur":"sayi","enAz":0.3,"enCok":6,"varsayilan":1.524},"bUzaklik":{"tur":"sayi","enAz":0.3,"enCok":6,"varsayilan":1.524}}
ACIKLAMA = "Side-yard setback illustration with red 0-3 ft, amber 3-5 ft and green beyond 5 ft bands measured from boundary X=0 toward negative X. Distances are metres; colors illustrative, not universal legal limits."
CAPALAR = ["sinir","bant03","bant35","bant5","aDuvar","bDuvar","olcu"]

def kur(ctx, prm):
    w,d,ua,ub=(prm[k] for k in ("genislik","derinlik","aUzaklik","bUzaklik"))
    m=ctx["malzeme"];once=y.grup_baslat()
    # Bands span the requested ruler width, with short wall-footprint markers.
    lo=-max(w,ua); hi=ub
    z=y.kutu("bahceZemin",(hi-lo+.4,d+1,.12),((lo+hi)/2,0,-.06),m["peyzaj"],0)
    b=[]
    for a,c,r in [(0,.9144,"bantKirmizi"),(.9144,1.524,"bantSari"),(1.524,w,"bantYesil")]:
        c=min(c,w)
        o=y.kutu("mesafeBandi",(c-a,d,.018),(-(a+c)/2,0,.012),m[r],0)
        b.append(o)
    for i in range(math.ceil(d/.55)):
        dy=d/math.ceil(d/.55)
        y.kutu("sinir",(.055,dy*.64,.014),(0,-d/2+(i+.5)*dy,.032),m["kirmizi"],0)
    a=y.kutu("aDuvarIz",(.06,d,.04),(-ua,0,.035),m["valf"],0)
    bduvar=y.kutu("bDuvarIz",(.06,d,.04),(ub,0,.035),m["valf"],0)
    o=y.kutu("olcu",(ua,.035,.018),(-ua/2,d/2+.16,.035),m["kirmizi"],0)
    return {"kok":y.grup_bitir("yan_bahce_bantlari",once),"capalar":{
        "sinir":y.capa(z,(-(lo+hi)/2,-d*.3,.041+.06)),
        "bant03":y.capa(b[0],(0,0,.010)),"bant35":y.capa(b[1],(0,0,.010)),
        "bant5":y.capa(b[2],(0,0,.010)),"aDuvar":y.capa(a,(0,0,.021)),
        "bDuvar":y.capa(bduvar,(0,0,.021)),"olcu":y.capa(o,(0,0,.010))},"alt":{}}
