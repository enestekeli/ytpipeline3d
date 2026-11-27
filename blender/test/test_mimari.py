"""Pure structural smoke tests, not a replacement for bpy geometry/visual QC."""
import collections
import itertools
import math
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from ortak import yardim as y
from ortak.plan import PARCALAR, parametreler

class Mimari(unittest.TestCase):
    def build(self,ad,params=None):
        obs=[];meshes=[];cubes=[]
        def obj(n,k=(0,0,0)):
            o=SimpleNamespace(name=n+str(len(obs)),location=k,rotation_euler=SimpleNamespace(z=0))
            obs.append(o)
            return o
        def cube(n,b,k,m,pah=0):
            self.assertTrue(all(math.isfinite(x) and x>0 for x in b),(n,b))
            self.assertTrue(all(math.isfinite(x) for x in k))
            cubes.append((n,b,k))
            return obj(n,k)
        def mesh(n,v,f,m,malz=None):
            edges=collections.Counter()
            for face in f:
                self.assertGreaterEqual(len(set(face)),3)
                self.assertTrue(all(0<=i<len(v) for i in face))
                for a,b in zip(face,face[1:]+face[:1]):
                    self.assertNotEqual(a,b);edges[tuple(sorted((a,b)))]+=1
            self.assertTrue(all(x==2 for x in edges.values()),(n,edges))
            self.assertTrue(all(math.isfinite(x) for p in v for x in p))
            meshes.append((n,v,f))
            return obj(n)
        mod=PARCALAR[ad]
        with patch.multiple(y,kutu=cube,ag=mesh,grup_baslat=lambda:None,grup_bitir=lambda n,o:obj(n)):
            r=mod.kur({"malzeme":collections.defaultdict(object)},parametreler(mod,params or {}))
        self.assertEqual(set(r["capalar"]),set(mod.CAPALAR))
        self.assertTrue(all(c["nesne"] in [o.name for o in obs] and len(c["yerel"])==3 for c in r["capalar"].values()))
        return cubes,meshes

    def test_roof_shapes_and_closed_meshes(self):
        for ad in ("ev_kirma","ev_besik"):
            for w,d in ((4,12),(12,4),(6,6),(6.6,6.2)):
                with self.subTest(ad=ad,w=w,d=d):
                    _,meshes=self.build(ad,{"genislik":w,"derinlik":d})
                    self.assertTrue(meshes)
        c,_=self.build("ev_kirma",{"on":"yok","sag":"yok","sol":"yok","arka":"yok"})
        self.assertFalse(any("Cam" in n for n,b,k in c))

    def test_street_counts_and_positive_dimensions(self):
        for n in (2,5):
            c,_=self.build("sokak",{"adet":n,"karsi":"var"})
            self.assertEqual(sum(x[0]=="evGovde" for x in c),n*2)
        self.build("parsel",{"genislik":6.6,"derinlik":7.4,"pay":1.2})
        self.build("yan_bahce_bantlari",{"genislik":1.6,"aUzaklik":.3,"bUzaklik":6})
