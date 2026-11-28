"""Gerçek Blender çapa görünürlüğü (Faz 10D T1 / P2-2).

Gerçek Blender ve kilitli su ısıtıcısı sahnesi gerektirir; yoksa atlanır (CI'da Blender yok).
  YT_BLENDER_EXE  Blender yürütülebilir dosyası
  YT_CAPA_BLEND   kilitli su ısıtıcısı .blend kopyası (zorunlu; varsayılan yol yok — geçici iş klasörüne bağlanmaz)
Görünür valf çapası bütün karelerde görünür, gövdenin arkasındaki duvar noktası hiçbir karede görünmez olmalı.
"""
import json
import os
import subprocess
import unittest
from pathlib import Path

KOK = Path(__file__).resolve().parents[2]
BLENDER = os.environ.get("YT_BLENDER_EXE", "")
BLEND = Path(os.environ["YT_CAPA_BLEND"]) if os.environ.get("YT_CAPA_BLEND") else None


@unittest.skipUnless(BLENDER and Path(BLENDER).is_file() and BLEND is not None and BLEND.is_file(), "YT_BLENDER_EXE ve YT_CAPA_BLEND verilmedi")
class GercekCapa(unittest.TestCase):
    def test_gorunur_valf_ve_gercek_ortulme(self):
        p = subprocess.run([BLENDER, "-b", str(BLEND), "--disable-autoexec", "--python-exit-code", "1",
                            "-P", str(KOK / "blender/test/gercek_capa.py"), "--", str(KOK / "blender/test/water_heater.capalar.json")],
                           capture_output=True, text=True, timeout=300)
        self.assertEqual(p.returncode, 0, p.stderr[-2000:])
        satir = [s for s in p.stdout.splitlines() if s.startswith("SONUC:")][-1]
        r = json.loads(satir[6:])
        self.assertTrue(r["capalar"]["isitici.valf"]["hepsi"], r["capalar"]["isitici.valf"])
        for ad in ("isitici.tp", "isitici.tahliye", "isitici.kapak"):
            self.assertTrue(r["capalar"][ad]["hepsi"], ad)
        self.assertTrue(r["ortulu"].get("hicbiri"), r["ortulu"])


if __name__ == "__main__":
    unittest.main()
