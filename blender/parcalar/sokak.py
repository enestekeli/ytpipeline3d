"""sokak: modular static architectural illustration."""
import math
from ortak import yardim as y
from parcalar import ev_kirma, ev_besik
SEMA = {"adet":{"tur":"secenek","secenek":[2,3,4,5],"varsayilan":3},"ev":{"tur":"secenek","secenek":["kirma","besik","karisik"],"varsayilan":"karisik"},"aralik":{"tur":"sayi","enAz":1.2,"enCok":6,"varsayilan":2.6},"yolGenislik":{"tur":"sayi","enAz":4,"enCok":10,"varsayilan":6.8},"karsi":{"tur":"secenek","secenek":["var","yok"],"varsayilan":"yok"}}
ACIKLAMA = "Street assembly with modular hip/gable houses, 6.8 m default road, sidewalks and optional opposite row; spacing is between outer roof edges. No traffic or utility animation."
CAPALAR = ["yol","kaldirim","ev1","ev2","aralik","ev1Yan","ev1Pencere"]

def kur(ctx, prm):
    n=prm["adet"]
    m=ctx["malzeme"]; once=y.grup_baslat()
    # Default house roofs span at most 8.4 m in X. Spacing is conservative.
    adim=8.4+prm["aralik"]; w=n*adim+2
    road=prm["yolGenislik"]; hy=road/2+.6+1.2+3.1+.9
    lawn=y.kutu("sokakZemin",(w,2*(hy+4.4),.2),(0,0,-.1),m["cim"],0)
    yol=y.kutu("asfalt",(w,road,.05),(0,0,.025),m["yolAsfalt"],0)
    for i in range(n*3):
        x=-w/2+(i+.5)*w/(n*3)
        y.kutu("ortaCizgi",(min(1.6,w/(n*3)*.6),.12,.012),(x,0,.056),m["etiketBeyaz"],0)
    kaldirim=None
    for sy in (-1,1):
        kl=y.kutu("kaldirim",(w,.6,.16),(0,sy*(road/2+.3),.08),m["beton"],.008)
        if sy==-1:kaldirim=kl
    evler=[]
    for sy in ([-1,1] if prm["karsi"]=="var" else [-1]):
        for i in range(n):
            tip=prm["ev"] if prm["ev"]!="karisik" else ("kirma" if i%2==0 else "besik")
            mod=ev_kirma if tip=="kirma" else ev_besik
            p={k:v["varsayilan"] for k,v in mod.SEMA.items()}
            # every house a little different: colour, porch, covering
            j=i+(3 if sy==1 else 0)
            p["renk"]=("krem","mavi","beyaz","sari","gri","yesil")[j%6]
            p["veranda"]="var" if j%2==0 else "yok"
            p["catiKaplama"]=("sindira","duz","kenetli","sindira","arduvaz","duz")[j%6]
            p["egim"]=(24,30,20,26,22,28)[j%6]
            ev=mod.kur(ctx,p)
            x=(i-(n-1)/2)*adim
            ev["kok"].location=(x,sy*hy,0)
            if sy==1:ev["kok"].rotation_euler.z=math.pi
            else:evler.append(ev)
    # street trees between the houses and two parked cars (the street is lived in)
    from parcalar import agac, araba
    for i in range(n+1):
        x=(i-n/2)*adim
        a=agac.kur(ctx,{"tur":"yaprakli" if i%2 else "kozalakli","boy":6.5+(i%3),"ton":i%3})
        a["kok"].location=(x,-(road/2+.6+.6),0)
    for i,(x,t,r) in enumerate(((-adim*.6,"sedan","kirmizi"),(adim*.9,"suv","beyaz"))):
        c=araba.kur(ctx,{"tur":t,"renk":r})
        c["kok"].location=(x,-(road/2-1.1),0)
    x0=-(n-1)*adim/2
    return {"kok":y.grup_bitir("sokak",once),"capalar":{
        "yol":y.capa(yol,(0,road*.28,.026)),
        "kaldirim":y.capa(kaldirim,(0,0,.081)),
        "ev1":evler[0]["capalar"]["cephe"],"ev2":evler[1]["capalar"]["cephe"],
        # first house's side wall that faces house 2 (+X) and its first front window
        "ev1Yan":evler[0]["capalar"]["sag"],"ev1Pencere":evler[0]["capalar"]["onPencere"],
        "aralik":y.capa(lawn,(x0+adim/2,-hy,.101))},"alt":{}}
