import test from 'node:test';
import assert from 'node:assert/strict';
import {derle} from './plan-derle.mjs';
import {parametrikPlan} from './blender-plan.mjs';
const taslak=()=>({sahneler:[
  {id:'s01',tip:'blender',birim:0,gecis:'kesme',p:{sahne:{parcalar:[{id:'isitici',parca:'water_heater',prm:{galon:40}}]},kamera:[{t:0,p:[2,3,1.6],h:[0,0,1]},{t:'b0+2',p:[2,2,1.6],h:[0,0,1]}],etiketler:[{n:'isitici.valf',t:'b0+0.5',metin:'Valve'}]}},
  {tip:'blender',id:'s02',birim:1,gecis:'kesme',p:{sahne:{parcalar:[{id:'zemin',parca:'beton_zemin'}]},kamera:[{t:0,p:[2,3,1.6],h:[0,0,1]}]}},
  {tip:'blender',id:'s03',birim:2,gecis:'kesme',p:{sahne:{parcalar:[{id:'duvar',parca:'blok_duvar'}]},kamera:[{t:0,p:[2,3,1.6],h:[0,0,1]}]}}
]});
const zaman={sure:12,birimler:[0,4,8].map(b=>({bas:b,bit:b+3.9,metin:'Test narration'}))};
const kos=t=>derle(t,zaman,{kimlik:'referans',kitTur:true,basBosluk:0});
test('Blender taslağı saniye ve kararlı ID ile derlenir',()=>{
  const r=kos(taslak());assert.equal(r.ok,true,r.hatalar.join('\n'));
  const s=r.plan.sahneler[0];assert.equal(s.id,'s01');assert.equal(s.p.etiketler[0].t,.5);
  assert.equal(s.p.kamera[1].t,2);assert.equal(s.p.sahne.parcalar[0].prm.yakit,'gaz');
  assert.equal(parametrikPlan(s,30).kareSayisi,Math.round(s.sure*30));
});
test('eksik parça kit ihtiyacı döndürür ve plan yazılmaz',()=>{
  const t=taslak();t.sahneler[0].p.sahne.parcalar[0].parca='window_well';
  const r=kos(t);assert.equal(r.ok,false);assert.equal(r.plan,null);assert.match(r.kitIhtiyaclari[0].eksik,/window_well/);
});
test('hatalı parametre, çapa, ID, kamera, desteklenmeyen katman reddedilir',()=>{
  for(const boz of [
    t=>t.sahneler[0].p.sahne.parcalar[0].prm.galon=999,
    t=>t.sahneler[0].p.etiketler[0].n='isitici.yok',
    t=>t.sahneler[1].id='s01',
    t=>t.sahneler[0].p.kamera[0].t=.1,
    t=>t.sahneler[0].p.sahne.katmanlar=[],
    t=>t.sahneler[0].p._blender={},
    t=>t.sahneler[0].p.sahne.parcalar[0].prm.yakit='elektrik'
  ]){const t=taslak();boz(t);assert.equal(kos(t).ok,false);}
});
