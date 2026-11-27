"""Gazlı tank: kaynak denemenin yerel koordinatlı, yaklaşık oranlı uyarlaması."""
import math
from ortak import yardim as y

SEMA = {
    "galon":{"tur":"sayi","enAz":30,"enCok":80,"varsayilan":40},
    "yakit":{"tur":"secenek","secenek":["gaz"],"varsayilan":"gaz"},
}
ACIKLAMA = "American gas tank water heater: jacket, drain pan, burner door, gas valve, T&P valve, draft hood and supply stubs. Approximate educational proportions, not installation instructions."
CAPALAR = ["ust","valf","tp","baca","soguk","sicak","dip","kapak","tahliye"]

def kur(ctx, prm):
    m = ctx["malzeme"]
    once = y.grup_baslat()
    # Orijinal 40 galon modelinin çap/yükseklik oranını yaklaşık koru.
    s = (prm["galon"]/40)**(1/3)
    r,h,z0 = .28*s,1.45*s,.06
    ust = z0+.06+h
    on = math.radians(32)
    def yuz(a,z,c=0):
        return ((r+c)*math.sin(a),(r+c)*math.cos(a),z)
    def plaka(ad,b,a,z,c,mat,pah=.004):
        o = y.kutu(ad,b,yuz(a,z,c),m[mat],pah)
        o.rotation_euler = (0,0,-a)
        return o
    def kadran(ad,rr,hh,a,z,c,mat):
        o = y.silindir(ad,rr,hh,yuz(a,z,c),m[mat],pah=.003)
        o.rotation_euler = (math.pi/2,0,-a)
        return o
    y.silindir("tava",r+.09,.05,(0,0,.025),m["tava"])
    y.silindir("tavaIc",r+.075,.04,(0,0,.04),m["tankKoyu"],pah=.002)
    y.silindir("kaide",r+.005,.06,(0,0,z0+.03),m["tankKoyu"])
    govde = y.silindir("govde",r,h,(0,0,z0+.06+h/2),m["tank"],pah=.02)
    kap = y.kubbe("ustKapak",r,(0,0,ust),m["tank"])
    for i,z in enumerate((z0+.25*s,ust-.06)):
        y.halka("sacDikisi"+str(i),r+.001,.004,(0,0,z),m["tankKoyu"])
    door = plaka("brulorKapak",(.2,.01,.13),on,z0+.2*s,.004,"valf")
    valf = plaka("gazValf",(.13,.09,.15),on,z0+.5*s,.05,"valf",.01)
    dugme = kadran("dugme",.028,.025,on,z0+.53*s,.10,"kirmizi")
    kadran("kadran",.022,.02,on,z0+.46*s,.098,"etiketBeyaz")
    tahliye = kadran("tahliye",.016,.06,on+math.radians(35),z0+.16*s,.03,"pirinc")
    plaka("etiket",(.16,.004,.28),on-math.radians(40),z0+.95*s,.003,"etiket")
    plaka("etiketIc",(.13,.002,.2),on-math.radians(40),z0+.95*s,.006,"etiketBeyaz")
    # Bina tesisatı parçaya gömülmez: yerel bağlantı uçları bırakılır.
    g = yuz(on,z0+.5*s,.10)
    y.boru("gazBoru",[g,(g[0]+.14,g[1]+.06,g[2])],.014,m["siyahBoru"])
    su = {}
    for ad,dx,renk in (("soguk",-.14*s,"mavi"),("sicak",.14*s,"kirmizi")):
        by = -.06
        y.baglanti(ad+"Baglanti",(dx,by,ust+.04),.022,.06,m["galvaniz"])
        y.boru(ad+"Boru",[(dx,by,ust+.04),(dx,by,ust+.35)],.013,m["bakir"])
        su[ad] = y.halka(ad+"Halka",.017,.006,(dx,by,ust+.12),m[renk])
    bh = ust+.02
    y.silindir("bacaAyak",.06,.05,(0,0,bh+.02),m["galvaniz"])
    y.koni("bacaBaslik",.12,.065,.07,(0,0,bh+.09),m["galvaniz"])
    y.boru("baca",[(0,0,bh+.12),(0,0,bh+.40),(0,-.08,bh+.52)],.065,m["galvaniz"],False)
    baca = y.baglanti("bacaUc",(0,-.08,bh+.52),.07,.035,m["galvaniz"])
    a = on+math.radians(75)
    tp = plaka("tpVana",(.05,.05,.06),a,ust-.12,.02,"pirinc")
    p,q = yuz(a,ust-.12,.02),yuz(a,ust-.12,.08)
    y.kutu("tpKol",(.04,.008,.012),(p[0],p[1],p[2]+.045),m["pirinc"],.002)
    y.boru("tpBoru",[p,q,(q[0],q[1],.15)],.012,m["bakir"])
    kok = y.grup_bitir("water_heater",once)
    return {"kok":kok,"capalar":{
        "ust":y.capa(kap,(0,0,r*.16)), "valf":y.capa(dugme,(0,0,.0125)),
        "tp":y.capa(tp,(0,.025,0)), "baca":y.capa(baca,(0,0,.0175)),
        "soguk":y.capa(su["soguk"],(0,.023,0)), "sicak":y.capa(su["sicak"],(0,.023,0)),
        "dip":y.capa(govde,(0,r,-h/2+.04)), "kapak":y.capa(door,(0,.005,0)),
        "tahliye":y.capa(tahliye,(0,0,.03))
    },"alt":{"kapak":door,"valf":valf}}
