import copy
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from ortak.plan import dogrula, PARCALAR

class PlanTest(unittest.TestCase):
    def setUp(self):
        self.p=json.loads(Path(__file__).with_name("tur.json").read_text(encoding="utf-8"))
    def test_tur(self):
        p=dogrula(self.p)
        self.assertEqual({x["parca"] for x in p["parcalar"]},set(PARCALAR))
        self.assertEqual(p["kamera"][-1]["kare"],30)
        self.assertIn("isitici.valf",p["capalar"])
        self.assertEqual(p["parcalar"][1]["prm"]["kalinlik"],.2)
    def test_eksik_parca(self):
        self.p["parcalar"][0]["parca"]="../water_heater"
        with self.assertRaisesRegex(ValueError,"blender parçası yok"):
            dogrula(self.p)
    def test_parametreler(self):
        for prm in ({"galon":True},{"galon":81},{"yakit":"elektrik"},{"yanlis":1},{"galon":float("nan")}):
            p=copy.deepcopy(self.p)
            p["parcalar"][0]["prm"]=prm
            with self.subTest(prm=prm),self.assertRaises(ValueError):
                dogrula(p)
    def test_tekrar_id(self):
        self.p["parcalar"][1]["id"]="isitici"
        with self.assertRaises(ValueError):
            dogrula(self.p)
    def test_desteklenmeyen_alan(self):
        self.p["katmanlar"]=[]
        with self.assertRaises(ValueError):
            dogrula(self.p)
    def test_kamera(self):
        for t in (.001,-1,1):
            p=copy.deepcopy(self.p)
            p["kamera"][1]["t"]=t
            with self.subTest(t=t),self.assertRaises(ValueError):
                dogrula(p)
    def test_saf_dogrulama(self):
        p=copy.deepcopy(self.p)
        dogrula(self.p)
        self.assertEqual(p,self.p)
