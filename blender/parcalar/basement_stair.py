"""basement_stair: parametrik eğitim modeli (metre)."""
import math
from ortak import yardim as y
SEMA = {"yukseklik":{"tur":"sayi","enAz":1.8,"enCok":3.2,"varsayilan":2.6},"genislik":{"tur":"sayi","enAz":0.65,"enCok":1.3,"varsayilan":0.9},"basamak":{"tur":"secenek","secenek":[9,10,11,12,13,14,15,16,17,18],"varsayilan":14},"gidis":{"tur":"sayi","enAz":0.2,"enCok":0.33,"varsayilan":0.25},"korkuluk":{"tur":"secenek","secenek":["sag","sol","iki"],"varsayilan":"sag"}}
ACIKLAMA = "Straight educational timber basement stair: evenly spaced treads and risers, two sloping stringers and a continuous handrail; floor openings and building-code compliance are not modeled."
CAPALAR = ["alt","ust","basamak","riht","tasiyici","korkuluk"]

def kur(ctx, prm):
    w,h,n,g=(prm[k] for k in ("genislik","yukseklik","basamak","gidis"))
    m=ctx["malzeme"]
    once=y.grup_baslat()
    r=h/n
    run=n*g
    th=min(.032,r*.22)
    orta=n//2
    for i in range(n):
        z=(i+1)*r
        yy=(i+.5)*g
        tread=y.kutu("basamak"+str(i+1),(w,g+.018,th),(0,yy,z-th/2),m["ahsap"],.003)
        riser=y.kutu("riht"+str(i+1),(w-.012,.018,r-th),(0,i*g+.012,i*r+(r-th)/2),m["ahsap"],.002)
        if i==0: alt=tread
        if i==orta: ort=tread; riht=riser
        if i==n-1: ust=tread
    # Beam below tread line. Local Y axis follows slope.
    angle=math.atan2(h,run)
    for side in (-1,1):
        tas=y.kutu("tasiyici",( .065,math.hypot(h,run),.18),(side*(w/2-.06),run/2,h/2-.11),m["ahsap"],.004)
        tas.rotation_euler.x=angle
    korkuluk=None
    sides={"sag":[1],"sol":[-1],"iki":[-1,1]}[prm["korkuluk"]]
    for side in sides:
        x=side*(w/2-.045)
        for i in sorted(set([0,n-1,*range(0,n,3)])):
            yy=(i+.5)*g
            z=(i+1)*r
            y.kutu("dikme",(.04,.04,.9),(x,yy,z+.45),m["ahsap"],.003)
        a=(x,g/2,r+.9);b=(x,run-g/2,h+.9)
        korkuluk=y.boru("elTutamagi",[a,b],.032,m["ahsap"],False)
    kc=y.capa(korkuluk,(x,run/2,(h+r)/2+.932))
    return {"kok":y.grup_bitir("basement_stair",once),
        "capalar":{"alt":y.capa(alt,(0,-g*.2,th/2)),
                   "ust":y.capa(ust,(0,0,th/2)),
                   "basamak":y.capa(ort,(0,0,th/2)),
                   "riht":y.capa(riht,(0,-.01,0)),
                   "tasiyici":y.capa(tas,(.034,0,0)),
                   "korkuluk":kc},
        "alt":{}}
