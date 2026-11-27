import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {metadataDenetle,blenderPreflight} from './blender-preflight.mjs';
const c={x:960,y:400,derinlik:2,gorunur:true};
const m=()=>({fps:30,genislik:1920,yukseklik:1080,bas:1,son:30,kareler:Array.from({length:30},(_,i)=>({k:i+1,capalar:{'a.b':{...c}}}))});
const s=()=>({id:'s1',tip:'blender',sure:1,p:{etiketler:[{n:'a.b',metin:'Valve',t:0,yon:'sag'}]}});
test('metadata tüm kareleri denetler, yalnız etkin etiketi ölçer',()=>{
  const v=m(),a=s();assert.deepEqual(metadataDenetle(a,v),[]);
  v.kareler[10].capalar['a.b'].gorunur=false;
  assert.equal(metadataDenetle(a,v)[0].tur,'capa_gorunurlugu');
  v.kareler[10].capalar['a.b'].gorunur=true;v.kareler[11].capalar['a.b'].x=1900;
  assert.equal(metadataDenetle(a,v)[0].tur,'metin_tasmasi');
});
test('etiket çakışması ve güvenli alan',()=>{
  const v=m(),a=s();a.p.etiketler.push({...a.p.etiketler[0],metin:'Other'});
  const r=metadataDenetle(a,v,{guvenliAlanlar:[{ad:'test',x:.5,y:.1,w:.5,h:.5}]});
  assert.ok(r.some(x=>x.tur==='etiket_cakismasi'));assert.ok(r.some(x=>x.tur==='guvenli_alan'));
});
test('metadata yolu render çağırmaz; prova ayrı ve hatada engelli',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yt-blender-pf-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const haritaYolu=path.join(root,'map.json'),manifest=path.join(root,'s.json'),capalar=path.join(root,'c.json');
  await fs.writeFile(haritaYolu,JSON.stringify({s1:'s.json'}));await fs.writeFile(manifest,JSON.stringify({fps:30,bas:1,son:30,capalar:{'a.b':{nesne:'a'}}}));
  let v=m(),calls=[];
  const opts={haritaYolu,kimlik:{surum:'5.2.3',build:'abc'},run:async a=>{calls.push(a.profil);await fs.writeFile(capalar,JSON.stringify(v));return {capalar,dizin:root,anahtar:'x'};}};
  const plan={fps:30,sahneler:[s()]};
  assert.equal((await blenderPreflight(plan,opts)).ok,true);assert.deepEqual(calls,['metadata']);
  calls=[];const prova=await blenderPreflight(plan,{...opts,prova:true});assert.equal(prova.sahneler[0].provalar.length,3);assert.equal(prova.provaUretildi,true);assert.equal(prova.gorselOnay,false);assert.deepEqual(calls,['metadata','kare','kare','kare']);
  calls=[];v.kareler[10].capalar['a.b'].gorunur=false;const r=await blenderPreflight(plan,{...opts,prova:true});
  assert.equal(r.ok,false);assert.deepEqual(calls,['metadata']);assert.equal(r.provaUretildi,false);
});
