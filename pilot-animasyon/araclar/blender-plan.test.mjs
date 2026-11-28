import test from 'node:test';
import assert from 'node:assert/strict';
import {derle} from './plan-derle.mjs';
import {parametrikPlan,gorselAile} from './blender-plan.mjs';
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
  const t=taslak();t.sahneler[0].p.sahne.parcalar[0].parca='missing_demo_part';
  const r=kos(t);assert.equal(r.ok,false);assert.equal(r.plan,null);assert.match(r.kitIhtiyaclari[0].eksik,/missing_demo_part/);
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

test('new reusable parts compile with default parameters and anchor IDs',()=>{
  const t=taslak();
  const a=[['window_well','drenaj'],['sliding_window_rail','ray'],['basement_stair','basamak']];
  t.sahneler.forEach((s,i)=>{
    s.p.sahne.parcalar=[{id:'parca',parca:a[i][0]}];
    s.p.etiketler=[{n:'parca.'+a[i][1],t:1,metin:'Test'}];
  });
  const r=kos(t);assert.equal(r.ok,true,r.hatalar.join('\n'));assert.equal(r.ozet.tipSayisi,3);
  assert.equal(r.plan.sahneler[2].p.sahne.parcalar[0].prm.basamak,14);
});
test('Blender diversity ignores filler and distinguishes main mechanisms',()=>{
  const t=taslak(),s=t.sahneler[0];
  s.p.sahne.parcalar.unshift({id:'zemin',parca:'beton_zemin'});
  assert.equal(gorselAile(s),'blender:water_heater');
  assert.equal(gorselAile({tip:'kapak'}),'kapak');
  assert.notEqual(gorselAile(s),gorselAile(t.sahneler[1]));
});
test('Blender-first is opt-in, old 3D scene rejected in strict mode',()=>{
  const t=taslak();t.sahneler[1]={tip:'sokak',birim:1,gecis:'kesme',p:{evler:['kutu','kutu','kutu']}};
  assert.equal(kos(t).ok,true);
  const r=derle(t,zaman,{kimlik:'referans',kitTur:true,basBosluk:0,blender3D:true});
  assert.equal(r.ok,false);assert.ok(r.hatalar.some(x=>x.includes('Blender-first')));
});

test('legacy architectural replacement contracts compile',()=>{
  for(const [part,anchor] of [["ev_kirma","sacak"],["ev_besik","mahya"],["sokak","yol"],["parsel","yanMesafe"],["yan_bahce_bantlari","bant03"]]){
    const t=taslak(),s=t.sahneler[0];
    s.p.sahne.parcalar=[{id:'parca',parca:part}];
    s.p.etiketler=[{n:'parca.'+anchor,t:1,metin:'Test'}];
    const r=kos(t);assert.equal(r.ok,true,r.hatalar.join('\n'));
    assert.equal(r.plan.sahneler[0].p.sahne.parcalar[0].parca,part);
  }
});
