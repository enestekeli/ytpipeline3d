"""Saf Python: kayıtlı Blender parçalarının tek kaynaklı sözleşmesi."""
import json
from ortak.plan import PARCALAR
def katalog():
    return {ad:{"ACIKLAMA":mod.ACIKLAMA,"SEMA":mod.SEMA,"CAPALAR":mod.CAPALAR}
            for ad,mod in sorted(PARCALAR.items())}
if __name__=="__main__":
    print(json.dumps(katalog(),ensure_ascii=True,allow_nan=False))
