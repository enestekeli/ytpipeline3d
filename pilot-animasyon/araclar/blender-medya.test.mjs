import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {blenderMedyaHazirla,medyaDogrula} from './blender-medya.mjs';
const yaz=(p,v)=>fs.writeFile(p,JSON.stringify(v));
const c={x:320,y:180,derinlik:2,gorunur:true};
async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yt-medya-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const publicKok=path.join(root,'public'),haritaYolu=path.join(root,'map.json'),preview=path.join(root,'preview.json');
  await fs.mkdir(publicKok);await fs.writeFile(path.join(publicKok,'asset.txt'),'old asset');
  const v={surum:1,fps:30,genislik:640,yukseklik:360,bas:1,son:30,kareler:[1,11,21].map(k=>({k,dosya:'pb_'+k+'.jpg',capalar:{'a.b':{...c,x:k*10}}}))};
  for(const k of v.kareler)await fs.writeFile(path.join(root,k.dosya),Buffer.from([255,216,k.k,255,217]));
  await yaz(preview,v);await yaz(haritaYolu,{s1:'preview.json'});
  const plan={fps:15,sahneler:[{tip:'pafta',sure:1},{id:'s1',tip:'blender',sure:1,p:{etiketler:[{t:0,n:'a.b',metin:'Valve'}]}}]};
  return {root,preview,v,plan,opts:{profil:'taslak',haritaYolu,publicKok,run:async()=>{throw Error('taslakta Blender çalışmamalı')}}};
}
test('taslak yalnız playblast, mevcut public varlığı korunur, snapshot temizlenir',async t=>{
  const f=await fixture(t),a=await blenderMedyaHazirla(f.plan,f.opts);
  t.after(a.temizle);
  assert.equal(a.hit,0);assert.equal(a.miss,0);
  assert.equal(a.plan.sahneler[0],f.plan.sahneler[0]);
  const b=a.plan.sahneler[1].p._blender;
  assert.match(b.ozet,/^[a-f0-9]{64}$/);
  assert.equal(await fs.readFile(path.join(a.publicDir,'asset.txt'),'utf8'),'old asset');
  assert.equal((await fs.readdir(path.join(a.publicDir,b.dizin))).length,4);
  assert.equal(f.plan.sahneler[1].p._blender,undefined);
  const ikinci=await blenderMedyaHazirla(f.plan,f.opts);t.after(ikinci.temizle);
  assert.equal(ikinci.plan.sahneler[1].p._blender.ozet,b.ozet);
  await a.temizle();await assert.rejects(fs.access(a.publicDir));
});
test('medya değişikliği özeti değiştirir, etiket değişikliği ham medya özetini değiştirmez',async t=>{
  const f=await fixture(t),a=await blenderMedyaHazirla(f.plan,f.opts);t.after(a.temizle);
  f.plan.sahneler[1].p.etiketler[0].metin='New';
  const b=await blenderMedyaHazirla(f.plan,f.opts);t.after(b.temizle);
  assert.equal(a.plan.sahneler[1].p._blender.ozet,b.plan.sahneler[1].p._blender.ozet);
  await fs.writeFile(path.join(f.root,'pb_11.jpg'),Buffer.from([255,216,99,255,217]));
  const d=await blenderMedyaHazirla(f.plan,f.opts);t.after(d.temizle);
  assert.notEqual(a.plan.sahneler[1].p._blender.ozet,d.plan.sahneler[1].p._blender.ozet);
});
test('eksik preview, yanlış çapa, geçersiz ID ve yol kaçışı reddedilir',async t=>{
  const f=await fixture(t);
  await assert.rejects(blenderMedyaHazirla(f.plan,{...f.opts,haritaYolu:undefined}),/haritası/);
  f.plan.sahneler[1].p.etiketler[0].n='yok';
  await assert.rejects(blenderMedyaHazirla(f.plan,f.opts),/etiket geçersiz/);
  f.plan.sahneler[1].p.etiketler[0].n='a.b';
  f.v.kareler[0].dosya='../escape.jpg';await yaz(f.preview,f.v);
  await assert.rejects(blenderMedyaHazirla(f.plan,f.opts),/JPEG adı/);
  f.plan.sahneler[1].id='../escape';
  await assert.rejects(blenderMedyaHazirla(f.plan,f.opts),/id\/medya/);
});
test('kare aralığı, süre ve tüm final kareleri zorunlu',async t=>{
  const f=await fixture(t);
  assert.deepEqual(medyaDogrula(f.v,1,'taslak'),['a.b']);
  assert.throws(()=>medyaDogrula(f.v,1,'final'),/kare sırası/);
  assert.throws(()=>medyaDogrula(f.v,2,'taslak'),/süresi/);
  f.v.kareler.pop();assert.throws(()=>medyaDogrula(f.v,1,'taslak'),/kapsamı/);
});
test('final kilitli FPS/süreyi kontrol eder, sadece render cache çıktısını alır',async t=>{
  const f=await fixture(t);
  const m={fps:30,bas:1,son:3,capalar:{'a.b':{nesne:'valf'}}};
  await yaz(f.preview,m);
  const d=path.join(f.root,'final');await fs.mkdir(d);
  const kareler=[1,2,3].map(k=>({k,capalar:{'a.b':c}}));
  for(const k of kareler)await fs.writeFile(path.join(d,'k_'+String(k.k).padStart(4,'0')+'.jpg'),Buffer.from([255,216,k.k,255,217]));
  const capalar=path.join(d,'capalar.json');
  await yaz(capalar,{fps:30,genislik:640,yukseklik:360,kareler});
  const plan={fps:30,sahneler:[{id:'s1',tip:'blender',sure:.1,p:{etiketler:[]}}]};
  let calls=0;
  const opts={...f.opts,profil:'final',kimlik:{surum:'5.2.3',build:'abc'},run:async a=>{
    calls++;assert.equal(a.manifest,f.preview);assert.equal(a.profil,'final');
    return {hit:true,bas:1,son:3,anahtar:'abc',dizin:d,capalar};
  }};
  const a=await blenderMedyaHazirla(plan,opts);t.after(a.temizle);
  assert.equal(a.hit,1);assert.equal(calls,1);
  await assert.rejects(blenderMedyaHazirla({...plan,fps:15},opts),/FPS/);
  assert.equal(calls,1);
});
