"""parsel: modular static architectural illustration."""
import math
from ortak import yardim as y

SEMA = {"genislik":{"tur":"sayi","enAz":6.6,"enCok":24,"varsayilan":10},"derinlik":{"tur":"sayi","enAz":7.4,"enCok":30,"varsayilan":12},"pay":{"tur":"sayi","enAz":0,"enCok":1.2,"varsayilan":0}}
ACIKLAMA = "Static parcel diagram: dashed legal boundary, blue building footprint (6.2 x 6.8 m default), frontage road and centreline. Setback/area illustration, not a code-compliance calculation."
CAPALAR = ["sinir","yapiAlani","yol","onMesafe","yanMesafe"]

def kur(ctx, prm):
    w,d,p=(prm[k] for k in ("genislik","derinlik","pay"))
    m=ctx["malzeme"];once=y.grup_baslat()
    z=y.kutu("parselZemin",(w+4,d+9,.15),(0,3,-.075),m["peyzaj"],0)
    # Keep the legal boundary fixed even when the blue overhang exceeds it.
    for sy in (-1,1):
        for i in range(math.ceil(w/.55)):
            dx=w/math.ceil(w/.55)
            y.kutu("parselSinir",(dx*.63,.065,.016),(-w/2+(i+.5)*dx,sy*d/2,.012),m["valf"],0)
    for sx in (-1,1):
        for i in range(math.ceil(d/.55)):
            dy=d/math.ceil(d/.55)
            sinir=y.kutu("parselSinir",(.065,dy*.63,.016),(sx*w/2,-d/2+(i+.5)*dy,.012),m["valf"],0)
    a=y.kutu("yapiAlani",(6.2+2*p,6.8+2*p,.04),(0,-.3,.025),m["parselMavi"],0)
    # Outline wall footprint, independent from counted roof overhang.
    for sy in (-1,1):y.kutu("duvarIz",(6.2,.045,.012),(0,-.3+sy*3.4,.055),m["etiketBeyaz"],0)
    for sx in (-1,1):y.kutu("duvarIz",(.045,6.8,.012),(sx*3.1,-.3,.055),m["etiketBeyaz"],0)
    yy=d/2+3.6
    yol=y.kutu("yol",(w+4,6,.05),(0,yy,.025),m["asfalt"],0)
    for i in range(math.ceil(w/2)):
        dx=w/math.ceil(w/2)
        y.kutu("yolEkseni",(dx*.65,.10,.012),(-w/2+(i+.5)*dx,yy,.056),m["etiketBeyaz"],0)
    # Measurement endpoints are physical wall footprint to property/road centre.
    on=y.kutu("onOlcu",(.035,yy-3.1,.014),(-2.2,(yy+3.1)/2,.075),m["kirmizi"],0)
    yan=y.kutu("yanOlcu",(w/2-3.1,.035,.014),((w/2+3.1)/2,-1.5,.075),m["kirmizi"],0)
    return {"kok":y.grup_bitir("parsel",once),"capalar":{
        "sinir":y.capa(sinir,(0,0,.009)),"yapiAlani":y.capa(a,(0,0,.021)),
        "yol":y.capa(yol,(0,1,.026)),"onMesafe":y.capa(on,(0,0,.008)),
        "yanMesafe":y.capa(yan,(0,0,.008))},"alt":{}}
