"""Parametrik test planı. bpy gerekmez; yalnız açık kayıtlı parçalar."""
import math
import re
from parcalar import water_heater, blok_duvar, beton_zemin, window_well, sliding_window_rail, basement_stair, ev_kirma, ev_besik, sokak, parsel, yan_bahce_bantlari, isaret, bahce_ogesi, sira_evler, yangin_duvari, cati_numune, kiremit, makas, yagmur, carport, insan, duvar_iskeleti, kamyon, makasli_cati, cetvel, saz_kesit, agac, araba, cevre, sokak_esyasi

PARCALAR = {"water_heater":water_heater,"blok_duvar":blok_duvar,"beton_zemin":beton_zemin,"window_well":window_well,"sliding_window_rail":sliding_window_rail,"basement_stair":basement_stair,"ev_kirma":ev_kirma,"ev_besik":ev_besik,"sokak":sokak,"parsel":parsel,"yan_bahce_bantlari":yan_bahce_bantlari,"isaret":isaret,"bahce_ogesi":bahce_ogesi,"sira_evler":sira_evler,"yangin_duvari":yangin_duvari,"cati_numune":cati_numune,"kiremit":kiremit,"makas":makas,"yagmur":yagmur,"carport":carport,"insan":insan,"duvar_iskeleti":duvar_iskeleti,"kamyon":kamyon,"makasli_cati":makasli_cati,"cetvel":cetvel,"saz_kesit":saz_kesit,"agac":agac,"araba":araba,"cevre":cevre,"sokak_esyasi":sokak_esyasi}
ORTAMLAR = ("bodrum","studyo","aksam","gece")

def sayi(v, ad, alt=-10000, ust=10000):
    if type(v) not in (int,float) or not math.isfinite(v) or not alt <= v <= ust:
        raise ValueError("geçersiz sayı: "+ad)
    return v

def vektor(v, ad):
    if not isinstance(v,list) or len(v)!=3:
        raise ValueError("3 bileşen gerekli: "+ad)
    return [sayi(x,ad) for x in v]

def anahtarlar(v, izin, ad):
    if not isinstance(v,dict):
        raise ValueError("nesne gerekli: "+ad)
    fazla = set(v)-set(izin)
    if fazla:
        raise ValueError(ad+" desteklenmeyen alan: "+", ".join(sorted(fazla)))

def parametreler(mod, prm):
    anahtarlar(prm,mod.SEMA,"prm")
    sonuc = {}
    for ad,s in mod.SEMA.items():
        v = prm.get(ad,s.get("varsayilan"))
        if s["tur"]=="sayi":
            v = sayi(v,ad,s["enAz"],s["enCok"])
        elif s["tur"]=="secenek":
            if type(v) is bool or v not in s["secenek"]:
                raise ValueError("geçersiz seçenek: "+ad)
        else:
            raise ValueError("bilinmeyen şema türü")
        sonuc[ad]=v
    return sonuc

def animasyon(ham, fps, n):
    """Parça kökü anahtarları: k (konum), olcek (tek sayı), gorunur; ani=True o anahtara geçişi sıçratır."""
    if not isinstance(ham,list) or len(ham)>40:
        raise ValueError("anim en çok 40 anahtarlı liste olmalı")
    sonuc=[]
    for a in ham:
        anahtarlar(a,("t","k","olcek","gorunur","ani"),"anim")
        t=sayi(a.get("t"),"anim.t",0,(n-1)/fps)
        f=1+round(t*fps)
        if sonuc and f<=sonuc[-1]["kare"]:
            raise ValueError("anim anahtarları sıralı ve ayrı karelerde olmalı")
        x=dict(kare=f)
        if "k" in a: x["k"]=vektor(a["k"],"anim.k")
        if "olcek" in a: x["olcek"]=sayi(a["olcek"],"anim.olcek",0,20)
        if "gorunur" in a:
            if type(a["gorunur"]) is not bool: raise ValueError("anim.gorunur true/false olmalı")
            x["gorunur"]=a["gorunur"]
        if "ani" in a:
            if type(a["ani"]) is not bool: raise ValueError("anim.ani true/false olmalı")
            x["ani"]=a["ani"]
        if not {"k","olcek","gorunur"}&set(x):
            raise ValueError("anim anahtarı k, olcek ya da gorunur taşımalı")
        sonuc.append(x)
    return sonuc

def dogrula(plan):
    anahtarlar(plan,("ortam","parcalar","kamera","fps","kareSayisi"),"sahne")
    ortam = plan.get("ortam","bodrum")
    if ortam not in ORTAMLAR:
        raise ValueError("desteklenmeyen ortam")
    fps,n = plan.get("fps",30),plan.get("kareSayisi",30)
    if type(fps) is not int or not 1<=fps<=120 or type(n) is not int or not 1<=n<=999999:
        raise ValueError("fps/kareSayisi geçersiz")
    ps = plan.get("parcalar")
    if not isinstance(ps,list) or not 1<=len(ps)<=100:
        raise ValueError("1–100 parça gerekli")
    ids,parcalar,capalar = set(),[],set()
    for p in ps:
        anahtarlar(p,("id","parca","k","don","prm","anim"),"parça")
        id,ad = p.get("id"),p.get("parca")
        if not isinstance(id,str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}",id) or id in ids:
            raise ValueError("geçersiz veya tekrar eden parça id")
        if not isinstance(ad,str) or ad not in PARCALAR:
            raise ValueError("blender parçası yok: "+str(ad))
        mod = PARCALAR[ad]
        ids.add(id)
        capalar.update(id+"."+c for c in mod.CAPALAR)
        parcalar.append(dict(id=id,parca=ad,k=vektor(p.get("k",[0,0,0]),"k"),
            don=sayi(p.get("don",0),"don",-360,360),prm=parametreler(mod,p.get("prm",{})),
            anim=animasyon(p.get("anim",[]),fps,n)))
    kam = plan.get("kamera")
    if not isinstance(kam,list) or not kam:
        raise ValueError("kamera anahtarları gerekli")
    once=-1
    kameralar=[]
    for k in kam:
        anahtarlar(k,("t","p","h","lens"),"kamera")
        t=sayi(k.get("t"),"t",0,(n-1)/fps)
        if t<=once or not kameralar and t!=0:
            raise ValueError("kamera zamanı sıralı ve ilk t=0 olmalı")
        # Blender'ın 1 tabanlı kaynak karelerine dönüştür.
        f=1+round(t*fps)
        if kameralar and f<=kameralar[-1]["kare"]:
            raise ValueError("kamera anahtarları aynı kareye düşüyor")
        p,h=vektor(k.get("p"),"kamera.p"),vektor(k.get("h"),"kamera.h")
        if p==h:
            raise ValueError("kamera hedefi ile konum eşit")
        kameralar.append(dict(kare=f,p=p,h=h,lens=sayi(k.get("lens",30),"lens",12,200)))
        once=t
    return dict(ortam=ortam,parcalar=parcalar,kamera=kameralar,fps=fps,kareSayisi=n,capalar=sorted(capalar))
