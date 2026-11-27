import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {cacheGirdisi,blenderSahneRender,blenderSahneleriniHazirla,blenderKimligi} from './blender-render.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const yaz=(p,v)=>fs.writeFile(p,JSON.stringify(v));
async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yt-blender-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const kaynakKok=path.join(root,'kod'),cacheKok=path.join(root,'cache');
  await fs.mkdir(path.join(kaynakKok,'ortak'),{recursive:true});
  await fs.mkdir(path.join(kaynakKok,'parcalar'),{recursive:true});
  for(const f of ['kos.py','sozlesme.py','ortak/capa.py','ortak/__init__.py','ortak/plan.py','parcalar/water_heater.py'])
    await fs.writeFile(path.join(kaynakKok,f),'# '+f);
  const blend=path.join(root,'s01.blend'),manifest=path.join(root,'s01.json');
  const m={surum:1,blend:'s01.blend',sha256:hash('blend1'),bas:1,son:3,fps:30,kamera:'Camera',blenderSurumu:'5.2.3',
    disVarliklar:[],capalar:{'isitici.valf':{nesne:'valf',yerel:[0,0,0]}}};
  await fs.writeFile(blend,'blend1');await yaz(manifest,m);
  let sayac=0;
  const run=async(_exe,args)=>{
    if(args[0]==='--version')return 'Blender 5.2.3 LTS\n  build hash: abc123\n';
    sayac++;
    const al=k=>args[args.indexOf('--'+k)+1];
    const c=al('cikti'),bas=Number(al('bas')),son=Number(al('son')),profil=al('profil');
    const kareler=[];
    for(let k=bas;k<=son;k++){
      kareler.push({k,capalar:{'isitici.valf':{x:100,y:200,derinlik:2,gorunur:true}}});
      if(profil!=='metadata')await fs.writeFile(path.join(c,'k_'+String(k).padStart(4,'0')+'.jpg'),Buffer.from([255,216,1,2,255,217]));
    }
    await yaz(path.join(c,'capalar.json'),{fps:30,genislik:Number(al('genislik')),yukseklik:Number(al('yukseklik')),kareler});
    return 'SONUC:'+JSON.stringify({ok:true,kare:son-bas+1,profil});
  };
  return {root,kaynakKok,cacheKok,blend,manifest,m,run,sayac:()=>sayac,
    opts:{manifest,kaynakKok,cacheKok,run,kimlik:{surum:'5.2.3 LTS',build:'abc123'}}};
}
test('Blender build kimliği sürümle beraber',async()=>{
  assert.deepEqual(await blenderKimligi('blender',async()=> 'Blender 5.2.3 LTS\n build hash: abc123'),{surum:'5.2.3 LTS',build:'abc123'});
  await assert.rejects(blenderKimligi('blender',async()=> 'Blender 5.2.3'),/kimliği/);
});
test('ilk miss, ikinci hit; koşucu tekrar çalışmaz',async t=>{
  const f=await fixture(t);
  const a=await blenderSahneRender(f.opts),b=await blenderSahneRender(f.opts);
  assert.equal(a.hit,false);assert.equal(b.hit,true);assert.equal(a.anahtar,b.anahtar);assert.equal(f.sayac(),1);
});
test('etiket ve altyazı değişikliği yalnız montajı etkiler',async t=>{
  const f=await fixture(t);
  const plan={sahneler:[{id:'s1',tip:'blender',p:{etiketler:[{metin:'a'}]}}],altyazilar:['a']};
  const opts={...f.opts,manifestler:{s1:f.manifest}};
  const a=await blenderSahneleriniHazirla(plan,opts);
  plan.sahneler[0].p.etiketler[0].metin='b';plan.altyazilar=['b'];
  const b=await blenderSahneleriniHazirla(plan,opts);
  assert.equal(a.miss,1);assert.equal(b.hit,1);assert.equal(f.sayac(),1);
});
test('kilitli mod parça değişiminden etkilenmez; runner, build, profil etkiler',async t=>{
  const f=await fixture(t);
  const a=await cacheGirdisi(f.opts);
  await fs.appendFile(path.join(f.kaynakKok,'parcalar/water_heater.py'),'\n# yeni');
  assert.equal((await cacheGirdisi(f.opts)).anahtar,a.anahtar);
  for(const p of [{ornek:16},{genislik:960},{kimlik:{...f.opts.kimlik,build:'b'}},{profil:'metadata'},{bas:2}])
    assert.notEqual((await cacheGirdisi({...f.opts,...p})).anahtar,a.anahtar);
  await fs.appendFile(path.join(f.kaynakKok,'ortak/capa.py'),'\n# yeni');
  assert.notEqual((await cacheGirdisi(f.opts)).anahtar,a.anahtar);
});
test('parametrik mod parça kaynak değişiminden etkilenir',async t=>{
  const f=await fixture(t),sahne=path.join(f.root,'test.json');
  await yaz(sahne,{fps:30,kareSayisi:3,parcalar:[{parca:'water_heater'}]});
  const opts={...f.opts,manifest:undefined,sahne};
  const a=await cacheGirdisi(opts);
  await fs.appendFile(path.join(f.kaynakKok,'parcalar/water_heater.py'),'\n# yeni');
  assert.notEqual((await cacheGirdisi(opts)).anahtar,a.anahtar);
});
test('değişen blend yeniden kilitlenmedikçe reddedilir',async t=>{
  const f=await fixture(t);
  const a=await blenderSahneRender(f.opts);
  await fs.writeFile(f.blend,'blend2');
  await assert.rejects(blenderSahneRender(f.opts),/yeniden kilitle/);
  await yaz(f.manifest,{...f.m,sha256:hash('blend2')});
  const b=await blenderSahneRender(f.opts);
  assert.equal(b.hit,false);assert.notEqual(a.anahtar,b.anahtar);
});
test('eksik ve bozuk kareler yeniden üretilir',async t=>{
  const f=await fixture(t),a=await blenderSahneRender(f.opts);
  await fs.unlink(path.join(a.dizin,'k_0002.jpg'));
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
  await fs.writeFile(path.join(a.dizin,'k_0002.jpg'),Buffer.from([255,216,9,9,255,217]));
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
  assert.equal(f.sayac(),3);
});
test('metadata profili JPEG istemez; final ile karışmaz',async t=>{
  const f=await fixture(t),a=await blenderSahneRender({...f.opts,profil:'metadata'});
  assert.deepEqual((await fs.readdir(a.dizin)).sort(),['cache.json','capalar.json']);
  assert.equal((await blenderSahneRender({...f.opts,profil:'metadata'})).hit,true);
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
});
test('eşzamanlı aynı anahtar tek koşucu',async t=>{
  const f=await fixture(t);
  const r=await Promise.all([blenderSahneRender(f.opts),blenderSahneRender(f.opts)]);
  assert.equal(r.filter(x=>x.hit).length,1);assert.equal(f.sayac(),1);
});
test('başarısız koşu cache yayımlamaz ve kilidi temizler',async t=>{
  const f=await fixture(t);
  await assert.rejects(blenderSahneRender({...f.opts,run:async()=>{throw new Error('GPU hata');}}),/GPU hata/);
  assert.deepEqual(await fs.readdir(f.cacheKok),[]);
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
});
test('render sırasında girdi değişirse cache yayımlanmaz',async t=>{
  const f=await fixture(t);
  await assert.rejects(blenderSahneRender({...f.opts,run:async(...a)=>{
    const r=await f.run(...a);await fs.appendFile(path.join(f.kaynakKok,'kos.py'),'\n# değişti');return r;
  }}),/kaynak değişti/);
  assert.deepEqual(await fs.readdir(f.cacheKok),[]);
});
test('yol kaçışı ve dış varlık reddedilir',async t=>{
  const f=await fixture(t);
  await yaz(f.manifest,{...f.m,blend:'../s01.blend'});
  await assert.rejects(cacheGirdisi(f.opts),/adı geçersiz/);
  await yaz(f.manifest,{...f.m,disVarliklar:['a.png']});
  await assert.rejects(cacheGirdisi(f.opts),/paketli/);
});
test('kararlı ID şartı ve 2D sahneler için sıfır Blender çağrısı',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await blenderSahneleriniHazirla({sahneler:[{tip:'pafta'}]},{run:async()=>{throw Error('çağrılmamalı')}}),{sahneler:{},hit:0,miss:0});
  await assert.rejects(blenderSahneleriniHazirla({sahneler:[{tip:'blender'}]},f.opts),/id\/manifest/);
});

test('manifest çapa değişikliği yeni anahtar üretir',async t=>{
  const f=await fixture(t),a=await cacheGirdisi(f.opts);
  await yaz(f.manifest,{...f.m,capalar:{'isitici.valf':{nesne:'valf',yerel:[1,0,0]}}});
  assert.notEqual((await cacheGirdisi(f.opts)).anahtar,a.anahtar);
});


test('HDRI asset cache invalidation', async t => {
  const f = await fixture(t);
  const sahne = path.join(f.root, 'hdri-test.json');

  await yaz(sahne, {
    fps: 30,
    kareSayisi: 3,
    parcalar: [{parca: 'ev_kirma'}]
  });

  const opts = {...f.opts, manifest: undefined, sahne};
  const fallback = await cacheGirdisi(opts);
  const locked = await cacheGirdisi(f.opts);

  const dir = path.join(f.kaynakKok, 'local', 'hdri');
  await fs.mkdir(dir, {recursive: true});

  await assert.rejects(cacheGirdisi(opts), /ENOENT/);

  for (const name of ['courtyard.exr', 'interior.exr', 'studio.exr']) {
    await fs.writeFile(path.join(dir, name), name);
  }

  const a = await cacheGirdisi(opts);

  assert.notEqual(a.anahtar, fallback.anahtar);
  assert.equal((await cacheGirdisi(opts)).anahtar, a.anahtar);

  await fs.appendFile(path.join(dir, 'courtyard.exr'), 'changed');

  const b = await cacheGirdisi(opts);
  assert.notEqual(a.anahtar, b.anahtar);

  assert.equal((await cacheGirdisi(f.opts)).anahtar, locked.anahtar);
});
