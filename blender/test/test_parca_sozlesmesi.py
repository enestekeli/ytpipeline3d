import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from katalog import katalog

class ParcaSozlesmesi(unittest.TestCase):
    def test_node_schema_parity(self):
        beklenen=katalog()
        dosya=Path(__file__).resolve().parents[1]/"parca-sozlesmesi.json"
        self.assertEqual(json.loads(dosya.read_text(encoding="utf-8")),beklenen)
