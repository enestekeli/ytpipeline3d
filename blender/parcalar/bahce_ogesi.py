"""bahce_ogesi: one backyard item at house scale (swing set, garden shed or stepping-stone side path)."""
from ortak import yardim as y

SEMA = {"tur":{"tur":"secenek","secenek":["salincak","kulube","yanYol"],"varsayilan":"kulube"},
        "uzunluk":{"tur":"sayi","enAz":2,"enCok":20,"varsayilan":8}}
ACIKLAMA = "One backyard item at real scale: salincak (A-frame swing set, 3 m bar), kulube (2.4 x 1.8 m gable garden shed, door +Y) or yanYol (stepping-stone side path along Y, uzunluk metres). Static."
CAPALAR = ["oge"]

def _salincak(m):
    L, H, A = 3.0, 2.2, .9
    bar = y.boru("salincakUst", [(-L/2, 0, H), (L/2, 0, H)], .035, m["metalBoru"], dirsek=False)
    for sx in (-1, 1):
        x = sx*(L/2 - .1)
        for sy in (-1, 1):
            y.boru("salincakAyak", [(x, 0, H), (x + sx*.18, sy*A, 0)], .03, m["metalBoru"], dirsek=False)
    for i, x in enumerate((-.55, .55)):
        for dx in (-.2, .2):
            y.boru("zincir", [(x+dx, 0, H-.03), (x+dx, 0, .48)], .008, m["metalBoru"], dirsek=False)
        y.kutu("oturak", (.5, .2, .04), (x, 0, .46), m["oturak"], .01)
    return y.capa(bar, (0, 0, H + .045))

def _kulube(m):
    w, d, h, r = 2.4, 1.8, 2.0, .7
    govde = y.kutu("kulubeGovde", (w, d, h), (0, 0, h/2), m["ahsap"], .01)
    a, b = w/2 + .12, d/2 + .15
    v = [(-a,-b,h),(a,-b,h),(a,0,h+r),(-a,0,h+r),(-a,b,h),(a,b,h)]
    v += [(p, q, s + .06) for p, q, s in v]
    f = [(0,3,2,1),(3,4,5,2),(6,7,8,9),(9,8,11,10),(0,1,7,6),(1,2,8,7),(2,5,11,8),(5,4,10,11),(4,3,9,10),(3,0,6,9)]
    y.ag("kulubeCati", v, f, m["cati"])
    # gable ends above the wall plate (rafter infill)
    y.ag("kulubeKalkan", [(-w/2,-d/2,h),(w/2,-d/2,h),(w/2,d/2,h),(-w/2,d/2,h),(-w/2,0,h+r*.94),(w/2,0,h+r*.94)],
         [(0,3,2,1),(0,1,5,4),(2,3,4,5),(3,0,4),(1,2,5)], m["ahsap"])
    y.kutu("kulubeKapi", (.9, .05, 1.75), (0, d/2 + .02, .875), m["evTrim"], .006)
    return y.capa(govde, (0, d/2 + .05, .3))

def _yanYol(m, uzunluk):
    n = max(2, int(uzunluk / .75))
    orta = None
    for i in range(n):
        yy = -uzunluk/2 + (i + .5) * uzunluk / n
        t = y.kutu("basamakTas", (.62, .44, .05), (.05*(-1)**i, yy, .025), m["tasYol"], .01)
        if i == n // 2:
            orta = t
    return y.capa(orta, (0, 0, .026))

def kur(ctx, prm):
    m = ctx["malzeme"]; once = y.grup_baslat()
    t = prm["tur"]
    c = _salincak(m) if t == "salincak" else _kulube(m) if t == "kulube" else _yanYol(m, prm["uzunluk"])
    return {"kok": y.grup_bitir("bahce_" + t, once), "capalar": {"oge": c}, "alt": {}}
