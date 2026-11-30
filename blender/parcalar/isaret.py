"""isaret: invisible anchor point for labels and marks in open space."""
from ortak import yardim as y

SEMA = {}
ACIKLAMA = "Invisible anchor point with no geometry, for a label or ring in open space (for example the gap between two houses); place it with k. It counts as hidden whenever a solid object stands in front of it."
CAPALAR = ["nokta"]

def kur(ctx, prm):
    once = y.grup_baslat()
    o = y.bos("isaretNokta")
    return {"kok": y.grup_bitir("isaret", once), "capalar": {"nokta": y.capa(o)}, "alt": {}}
