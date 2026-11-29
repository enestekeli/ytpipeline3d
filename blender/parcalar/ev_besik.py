"""ev_besik: modular static architectural illustration."""
import math
from ortak import yardim as y
from ortak.ev import ev_kur
SEMA = {"genislik":{"tur":"sayi","enAz":4,"enCok":12,"varsayilan":6.6},"derinlik":{"tur":"sayi","enAz":4,"enCok":12,"varsayilan":6.2},"duvarYuksekligi":{"tur":"sayi","enAz":3,"enCok":8,"varsayilan":5.7},"egim":{"tur":"sayi","enAz":15,"enCok":45,"varsayilan":24},"sacak":{"tur":"sayi","enAz":0,"enCok":1.2,"varsayilan":0.9},"kaplama":{"tur":"secenek","secenek":["siding","tugla"],"varsayilan":"siding"},"on":{"tur":"secenek","secenek":["normal","az","yok","cok","camDuvar"],"varsayilan":"normal"},"sag":{"tur":"secenek","secenek":["normal","az","yok","cok","camDuvar"],"varsayilan":"normal"},"sol":{"tur":"secenek","secenek":["normal","az","yok","cok","camDuvar"],"varsayilan":"az"},"arka":{"tur":"secenek","secenek":["normal","az","yok","cok","camDuvar"],"varsayilan":"yok"},"baca":{"tur":"secenek","secenek":["var","yok"],"varsayilan":"yok"},"yanKapi":{"tur":"secenek","secenek":["yok","var"],"varsayilan":"yok"},"kalkanSacak":{"tur":"sayi","enAz":0,"enCok":0.9,"varsayilan":0.4}}
ACIKLAMA = "Gable-roof house, default 6.6 x 6.2 m, front +Y, ridge along X; facade window layouts, independent gable overhang and optional chimney and optional right-side door. Static exterior."
CAPALAR = ["cephe","sag","sol","arka","sacak","mahya","temel","onPencere","sagPencere"]

def kur(ctx, prm):
    return ev_kur(ctx,prm,"besik")
