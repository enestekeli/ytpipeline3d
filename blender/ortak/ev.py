"""Shared house exterior (Z up, front +Y). No internal room geometry."""
import math
from ortak import yardim as y

def _pencere(m, ad, u,z,w,h, yuz, W,D):
    # A layered opaque glass representation on the exterior surface, not a cut opening.
    def kutu(n, x,z,gen,yuk,of,kal,mat):
        if yuz=="on": k=(x,D/2+of,z);b=(gen,kal,yuk)
        elif yuz=="arka": k=(-x,-D/2-of,z);b=(gen,kal,yuk)
        elif yuz=="sag": k=(W/2+of,-x,z);b=(kal,gen,yuk)
        else:k=(-W/2-of,x,z);b=(kal,gen,yuk)
        return y.kutu(ad+n,b,k,m[mat],.008)
    kutu("Cerceve",u,z,w+.12,h+.12,.035,.07,"evTrim")
    cam=kutu("Cam",u,z,w,h,.083,.025,"camTemsil")
    # Anchor on the upper-left pane, clear of the centre mullions (they stand in front of the glass).
    yerel={"on":(-w*.25,.0155,h*.25),"arka":(w*.25,-.0155,h*.25),"sag":(.0155,w*.25,h*.25),"sol":(-.0155,-w*.25,h*.25)}[yuz]
    kutu("Kayit",u,z,.045,h,.107,.025,"evTrim")
    kutu("KayitYatay",u,z,w,.045,.107,.025,"evTrim")
    kutu("Denizlik",u,z-h/2-.07,w+.20,.085,.09,.16,"beton")
    return y.capa(cam,yerel)

def _duzen(t,L,H,front):
    # Normal defaults follow the previous 6.6 x 6.2 exterior's proportions.
    if t=="yok":return []
    if t=="camDuvar":return [(0,H*.55,L*.66,H*.48)]
    # one large fixed picture window plus a small one (one-storey ranch front)
    if t=="resim":return [(L*.12,H*.52,min(3.2,L*.3),H*.36),(L*.38,H*.6,min(.9,L*.08),H*.24)]
    if t=="az":return [(L*.20,H*.72,min(.8,L*.18),H*.18)]
    if t=="cok":return [(sx*L*.23,z,L*.27,H*.24) for sx in (-1,1) for z in (H*.29,H*.74)]
    if front:return [(-L*.24,H*.75,L*.25,H*.18),(L*.24,H*.75,L*.25,H*.18),(L*.18,H*.29,L*.34,H*.29)]
    return [(L*.22,H*.75,L*.13,H*.18),(-L*.20,H*.30,L*.13,H*.18)]

def ev_kur(ctx,prm,tip):
    m=ctx["malzeme"]; once=y.grup_baslat()
    w,d,h=(prm[k] for k in ("genislik","derinlik","duvarYuksekligi"))
    e=prm["sacak"];pitch=math.tan(math.radians(prm["egim"]))
    x=w/2+(e if tip=="kirma" else prm.get("kalkanSacak",.4)); yy=d/2+e
    # A closed, correctly wound roof envelope. Equal-pitch hip ridge follows long axis.
    if tip=="kirma":
        rise=min(x,yy)*pitch; z0=h-e*pitch
        if x>=yy: ridge=[(-x+yy,0,z0+rise),(x-yy,0,z0+rise)]; axis="x"
        else: ridge=[(0,-yy+x,z0+rise),(0,yy-x,z0+rise)]; axis="y"
        v=[(-x,-yy,z0),(x,-yy,z0),(x,yy,z0),(-x,yy,z0)]
        if abs(x-yy)<1e-8:
            v.append((0,0,z0+rise));faces=[(0,3,2,1),(0,1,4),(1,2,4),(2,3,4),(3,0,4)]
        else:
            v+=ridge
            faces=[(0,3,2,1),(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)] if axis=="x" else [(0,3,2,1),(0,1,4),(1,2,5,4),(2,3,5),(3,0,4,5)]
        ridge_z=z0+rise
    else:
        ridge_z=h+d/2*pitch;z0=h-e*pitch
        # Roof is a thin closed shell, independent of the wall-width gable infill.
        v=[(-x,-yy,z0),(x,-yy,z0),(x,0,ridge_z),(-x,0,ridge_z),(-x,yy,z0),(x,yy,z0)]
        v += [(a,b,c+.16) for a,b,c in v]
        faces=[(0,3,2,1),(3,4,5,2),(6,7,8,9),(9,8,11,10),(0,1,7,6),(1,2,8,7),(2,5,11,8),(5,4,10,11),(4,3,9,10),(3,0,6,9)]
    kap=prm.get("catiKaplama","duz")
    catiMat=m["cati"] if kap=="duz" else m.kaplama(kap,prm["egim"]) if hasattr(m,"kaplama") else m["cati"]
    if kap=="saz" and tip=="besik":
        # thatch is a thick blanket: deepen the closed roof shell (outer layer)
        v=v[:6]+[(a,b,c+.38) for a,b,c in v[:6]]
    base=y.kutu("temel",(w+.06,d+.06,.4),(0,0,.2),m["beton"],.008)
    renk=prm.get("renk","krem")
    wallmat=m["evTugla"] if prm["kaplama"]=="tugla" else (m["evSiding"] if renk=="krem" else m["cephe_"+renk])
    wall=y.kutu("evGovde",(w,d,h-.4),(0,0,(h+.4)/2),wallmat,.008)
    if tip=="besik":
        # Gable infill at actual wall width, no fake wall in the side overhang.
        a=w/2;b=d/2
        y.ag("kalkan",[(-a,-b,h),(a,-b,h),(a,b,h),(-a,b,h),(-a,0,ridge_z),(a,0,ridge_z)],[(0,3,2,1),(0,1,5,4),(2,3,4,5),(3,0,4),(1,2,5)],wallmat)
        roof=y.ag("besikCati",v,faces,catiMat)
    else:roof=y.ag("kirmaCati",v,faces,catiMat)
    for sx in (-1,1):
        for sy in (-1,1):
            y.kutu("koseTrim",(.11,.11,h-.4),(sx*w/2,sy*d/2,(h+.4)/2),m["evTrim"],.004)
    for sy in (-1,1):
        y.kutu("katKusagi",(w+.08,.055,.09),(0,sy*(d/2+.025),h*.53),m["evTrim"],.004)
        y.kutu("alinTahtasi",(2*x,.085,.14),(0,sy*yy,z0-.065),m["evTrim"],.004)
    for sx in (-1,1):
        y.kutu("katKusagi",(.055,d+.08,.09),(sx*(w/2+.025),0,h*.53),m["evTrim"],.004)
        if tip=="kirma":y.kutu("alinTahtasi",(.085,2*yy,.14),(sx*x,0,z0-.065),m["evTrim"],.004)
    camlar={}
    for yuz,L in (("on",w),("arka",w),("sag",d),("sol",d)):
        for i,(u,z,g,b) in enumerate(_duzen(prm[yuz],L,h,yuz=="on")):
            camlar.setdefault(yuz,_pencere(m,yuz+str(i),u,z,g,b,yuz,w,d))
    # Optional side door on the right (+X) wall: the opening a close side yard may forbid.
    if prm.get("yanKapi")=="var":
        dh=min(2.05,h*.56)
        y.kutu("yanKapi",(.12,min(.95,d*.16),dh),(w/2+.075,-d*.24,.4+dh/2),m["ahsap"],.01)
        y.kutu("yanKapiCerceve",(.06,min(.95,d*.16)+.14,dh+.08),(w/2+.03,-d*.24,.4+dh/2),m["evTrim"],.004)
    # Front door on the left; no door for an explicitly blank or fully glazed facade.
    if prm["on"] not in ("yok","camDuvar","cok"):
        dh=min(2.05,h*.56)
        y.kutu("kapi",(min(.95,w*.18),.12,dh),(-w*.28,d/2+.075,.4+dh/2),m["ahsap"],.01)
    if prm.get("kar")=="var":
        # snow blanket: a thin white shell just above the roof surface
        sv=[(a,b,c+(.16 if tip=="besik" else 0)+.14) for a,b,c in v[:len(v)//2 if tip=="besik" else len(v)]]
        if tip=="besik":
            sv=sv+[(a,b,c+.1) for a,b,c in sv]
            y.ag("karOrtu",sv,faces,m["kar"])
        else:
            y.ag("karOrtu",[(a,b,c+.12) for a,b,c in v],faces,m["kar"])
    if prm.get("garaj") in ("sol","sag"):
        sx=-1 if prm["garaj"]=="sol" else 1
        gw,gd,gh=3.6,min(6.4,d),3.0
        gx=sx*(w/2+gw/2)
        y.kutu("garajGovde",(gw,gd,gh),(gx,(gd-d)/2*0+ (d-gd)/2,gh/2),wallmat,.008)
        y.kutu("garajCati",(gw+.4,gd+.5,.16),(gx,(d-gd)/2,gh+.08),catiMat,.006)
        if prm.get("kar")=="var":
            y.kutu("garajKar",(gw+.44,gd+.54,.12),(gx,(d-gd)/2,gh+.22),m["kar"],.04)
        y.kutu("garajKapi",(2.7,.06,2.2),(gx,(d-gd)/2+gd/2+.03,1.1),m["etiketBeyaz"],.004)
        for i in range(4):
            y.kutu("garajKapiCizgi",(2.6,.02,.025),(gx,(d-gd)/2+gd/2+.065,.45+i*.5),m["evTrim"],0)
    if prm.get("catiPencere")=="var" and tip=="besik":
        # front dormer on the gable roof slope
        dz=z0+(ridge_z-z0)*.35; dyy=yy*.55
        y.kutu("dormerGovde",(1.6,1.4,1.2),(0,dyy-.2,dz+.5),wallmat,.006)
        y.kutu("dormerCati",(1.9,1.7,.14),(0,dyy-.25,dz+1.17),catiMat,.006)
        _pencere(m,"dormer",0,dz+.55-0,.8,.6,"on",1.6,(dyy-.2+.7)*2)
    if prm.get("veranda")=="var":
        # covered front porch: deck, two posts and a shallow roof
        pw=min(3.6,w*.5); pd=1.8; ph=min(2.7,h*.48)
        y.kutu("verandaZemin",(pw,pd,.18),(-w*.22,d/2+pd/2,.31),m["ahsap"],.005)
        y.kutu("verandaCati",(pw+.3,pd+.25,.12),(-w*.22,d/2+pd/2+.05,.4+ph),m["cati"],.005)
        for sx in (-1,1):
            y.kutu("verandaDirek",(.12,.12,ph),(-w*.22+sx*(pw/2-.1),d/2+pd-.12,.4+ph/2),m["evTrim"],.004)
    if prm["baca"]=="var":
        z=ridge_z+.65
        y.kutu("baca",(.7,.62,z-h+.3),(-w*.22,-d*.18,(z+h-.3)/2),m["evTugla"],.008)
        y.kutu("bacaBaslik",(.82,.74,.12),(-w*.22,-d*.18,z+.06),m["beton"],.006)
    # Named anchors refer to persistent exterior surfaces, not optional windows.
    wz=h*.57-(h+.4)/2
    zc=(h+.4)/2
    # Window anchors sit on the first glass pane of that facade; a blank facade falls back to
    # the wall point where the single "az" window would be.
    onP=camlar["on"] if "on" in camlar else y.capa(wall,(0,d/2+.015,wz))
    sagP=camlar["sag"] if "sag" in camlar else y.capa(wall,(w/2+.015,-d*.20,h*.72-zc))
    return {"kok":y.grup_bitir("ev_"+tip,once),"capalar":{
      "onPencere":onP,"sagPencere":sagP,
      "cephe":y.capa(wall,(0,d/2+.015,wz)),"arka":y.capa(wall,(0,-d/2-.015,wz)),
      "sag":y.capa(wall,(w/2+.015,0,wz)),"sol":y.capa(wall,(-w/2-.015,0,wz)),
      "sacak":y.capa(roof,(0,yy,z0+((.388 if kap=="saz" else .168) if tip=="besik" else .008))),"mahya":y.capa(roof,(0,0,ridge_z+((.392 if kap=="saz" else .172) if tip=="besik" else .012))),
      "temel":y.capa(base,(0,(d+.06)/2+.012,0))},"alt":{}}
