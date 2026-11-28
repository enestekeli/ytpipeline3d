import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sozlesme import capalari_dogrula, kare_araligi, manifest_dogrula, sha256

class SozlesmeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.kok = Path(self.tmp.name)
        self.blend = self.kok / "s01.blend"
        self.blend.write_bytes(b"test blend")
        self.yol = self.kok / "s01.json"
        self.m = dict(surum=1, blend="s01.blend", sha256=sha256(self.blend),
                      fps=30, bas=1, son=30, kamera="Camera", blenderSurumu="5.2.3",
                      disVarliklar=[], capalar={"a.b": {"nesne": "valf", "yerel": [0,0,0]}})
    def test_gecerli(self):
        self.assertIs(manifest_dogrula(self.m, self.yol, self.blend), self.m)
    def test_degisen_blend(self):
        self.blend.write_bytes(b"degisti")
        with self.assertRaises(ValueError):
            manifest_dogrula(self.m, self.yol, self.blend)
    def test_yol_kacisi(self):
        for ad in ("../s01.blend", "a\\s01.blend", "/s01.blend"):
            with self.subTest(ad=ad), self.assertRaises(ValueError):
                manifest_dogrula(dict(self.m, blend=ad), self.yol, self.blend)
    def test_harici_varlik(self):
        with self.assertRaises(ValueError):
            manifest_dogrula(dict(self.m, disVarliklar=["external.png"]), self.yol, self.blend)
    def test_capa(self):
        for c in ({}, {"a": {"nesne":"x"}}, {"a.b":{"nesne":"", "yerel":[0,0,0]}},
                  {"a.b":{"nesne":"x", "yerel":[0,0,float("nan")]}}):
            with self.subTest(c=c), self.assertRaises(ValueError):
                capalari_dogrula(c)
    def test_aralik(self):
        self.assertEqual(list(kare_araligi(2, 4, 1, 5)), [2,3,4])
        for a,b in [(0,2),(4,2),(1,6),(True,2)]:
            with self.subTest(a=a,b=b), self.assertRaises(ValueError):
                kare_araligi(a,b,1,5)

if __name__ == "__main__":
    unittest.main()
