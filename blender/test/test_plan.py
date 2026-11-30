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
        self.assertEqual({x["parca"] for x in p["parcalar"]},{"water_heater","blok_duvar","beton_zemin"})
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

    def test_all_parts_in_tour(self):
        adlar=set()
        for dosya in [Path(__file__).with_name("tur.json"),*sorted(Path(__file__).parent.glob("*.json"))]:
            if dosya.name.endswith(".capalar.json"): continue
            ham=json.loads(dosya.read_text(encoding="utf-8"))
            if "parcalar" not in ham: continue
            r=dogrula(ham)
            adlar.update(x["parca"] for x in r["parcalar"])
        self.assertEqual(adlar,set(PARCALAR))

    def test_anim_keys(self):
        p=copy.deepcopy(self.p)
        p["parcalar"][0]["anim"]=[{"t":0,"olcek":0},{"t":.5,"olcek":1},{"t":.8,"gorunur":False,"ani":True}]
        r=dogrula(p)["parcalar"][0]["anim"]
        self.assertEqual([a["kare"] for a in r],[1,1+round(.5*p.get("fps",30)),1+round(.8*p.get("fps",30))])
        for kotu in ([{"t":.5,"olcek":1},{"t":.4,"olcek":0}],[{"t":.5}],[{"t":.5,"olcek":-1}],
                     [{"t":.5,"gorunur":1}],[{"t":.5,"k":[1,2]}],[{"t":.5,"renk":1}],[{"t":99,"olcek":1}]):
            q=copy.deepcopy(self.p); q["parcalar"][0]["anim"]=kotu
            with self.subTest(kotu=kotu),self.assertRaises(ValueError):
                dogrula(q)

    def test_new_parts_boundaries(self):
        for ad in ("window_well","sliding_window_rail","basement_stair","ev_kirma","ev_besik","sokak","parsel","yan_bahce_bantlari"):
            for k,s in PARCALAR[ad].SEMA.items():
                for v in ([s["enAz"],s["enCok"]] if s["tur"]=="sayi" else s["secenek"]):
                    p=json.loads(Path(__file__).with_name(ad+".json").read_text(encoding="utf-8"))
                    p["parcalar"][0]["prm"]={k:v}
                    self.assertEqual(dogrula(p)["parcalar"][0]["prm"][k],v)
