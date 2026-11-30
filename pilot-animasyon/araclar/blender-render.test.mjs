import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {cacheGirdisi,blenderSahneRender,blenderSahneleriniHazirla,blenderKimligi,sahneSureSiniri} from './blender-render.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
// Gerçek SOF0 başlıklı en küçük JPEG (boyut doğrulaması gerçek ayrıştırıcıdan geçer).
import {execFileSync,spawn} from 'node:child_process';
// Gerçek JPEG fixture: boyut başına bir kez FFmpeg ile üretilir (piksel verisi çözülebilir).
// ek baytlar geçerli bir COM segmentine yazılır: içerik/hash benzersiz olur, görüntü çözülebilir kalır.
const _jpgTaban=new Map();
const jpg=(w,h,ek=[])=>{
  const k=w+'x'+h;
  if(!_jpgTaban.has(k))_jpgTaban.set(k,execFileSync(process.env.FFMPEG||'ffmpeg',['-v','error','-f','lavfi','-i','color=c=gray:s='+k,'-frames:v','1','-f','image2pipe','-c:v','mjpeg','-'],{maxBuffer:64<<20}));
  const t=_jpgTaban.get(k),c=Buffer.from(ek.map(x=>x&255));
  return Buffer.concat([t.subarray(0,2),Buffer.from([255,254,(c.length+2)>>8,(c.length+2)&255]),c,t.subarray(2)]);
};
// Yalnız başlık (SOF/EOI) taşıyan, piksel verisi olmayan kabuk: reddedilmeli.
const jpgKabuk=(w,h)=>Buffer.from([255,216,255,192,0,17,8,h>>8,h&255,w>>8,w&255,3,1,34,0,2,17,1,3,17,1,255,217]);
// Tarama verisi bozulmuş JPEG: başlık/yapı geçer, gerçek çözme düşmeli.
const jpgBozuk=(w,h)=>{const x=Buffer.from(jpg(w,h,[42]));const s=x.indexOf(Buffer.from([255,218]));const L=x.readUInt16BE(s+2);for(let i=s+2+L+8;i<x.length-2;i++)x[i]=(i*37)&0xfe;return x;};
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
      if(profil!=='metadata')await fs.writeFile(path.join(c,'k_'+String(k).padStart(4,'0')+'.jpg'),jpg(Number(al('genislik')),Number(al('yukseklik')),[1,2]));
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
  assert.deepEqual(a.dosyalar,b.dosyalar);
  assert.equal(b.dosyalar['k_0001.jpg'],hash(await fs.readFile(path.join(b.dizin,'k_0001.jpg'))));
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
  await fs.writeFile(path.join(a.dizin,'k_0002.jpg'),jpg(1920,1080,[9,9]));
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

test('cache çıktısı gerçek JPEG boyutuyla doğrulanır (yanlış çözünürlük yayımlanmaz, HIT yeniden çizilir)',async t=>{
  const f=await fixture(t);
  // koşucu yanlış çözünürlüklü kare üretirse cache yayımlanmaz
  const kotu=async(exe,args)=>{const o=await f.run(exe,args);if(args[0]!=='--version'){const c=args[args.indexOf('--cikti')+1];await fs.writeFile(path.join(c,'k_0002.jpg'),jpg(960,540));}return o;};
  await assert.rejects(blenderSahneRender({...f.opts,run:kotu}),/çözünürlüğü 960x540, beklenen 1920x1080/);
  const a=await blenderSahneRender(f.opts);assert.equal(a.hit,false);
  // yayımlanmış cache'te kare yanlış boyuta dönerse HIT sayılmaz
  await fs.writeFile(path.join(a.dizin,'k_0002.jpg'),jpg(320,180));
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
});
test('Faz 10D.2: başlığı geçerli ama piksel verisi olmayan ya da çözülemeyen kare cache\'e girmez',async t=>{
  const f=await fixture(t);
  const bozan=b=>async(exe,args)=>{const o=await f.run(exe,args);if(args[0]!=='--version'){const c=args[args.indexOf('--cikti')+1];await fs.writeFile(path.join(c,'k_0002.jpg'),b);}return o;};
  await assert.rejects(blenderSahneRender({...f.opts,run:bozan(jpgKabuk(1920,1080))}),/JPEG geçersiz \(JPEG tarama verisi yok\)/);
  await assert.rejects(blenderSahneRender({...f.opts,run:bozan(jpgBozuk(1920,1080))}),/JPEG çözülemedi/);
  const a=await blenderSahneRender(f.opts);assert.equal(a.hit,false);
  // yayımlanmış cache'te kare çözülemez hale gelirse HIT sayılmaz, yeniden çizilir
  await fs.writeFile(path.join(a.dizin,'k_0002.jpg'),jpgBozuk(1920,1080));
  assert.equal((await blenderSahneRender(f.opts)).hit,false);
  assert.equal((await blenderSahneRender(f.opts)).hit,true);
});
test('YT_BLENDER_CACHE yalnız açıkça verilince ayrı köke yazar',async t=>{
  const f=await fixture(t),ayri=path.join(f.root,'test-cache');
  const {cacheKok,...opts}=f.opts;
  process.env.YT_BLENDER_CACHE=ayri;t.after(()=>{delete process.env.YT_BLENDER_CACHE;});
  const r=await blenderSahneRender(opts);
  assert.equal(path.dirname(r.dizin),path.resolve(ayri));
});

test('long final scenes get more time; frame progress is monotone and cache hit finishes immediately',async t=>{
  assert.equal(sahneSureSiniri({profil:'final',bas:1,son:300},0),3_000_000);
  assert.equal(sahneSureSiniri({profil:'metadata',bas:1,son:300},0),1_800_000);
  assert.equal(sahneSureSiniri({profil:'final',bas:1,son:300},12345),12345);
  const f=await fixture(t),p=[];
  const run=async(exe,args,opts)=>{opts.log('BLENDER_KA');opts.log('RE 1\nBLENDER_KARE 2\nBLENDER_KARE 1\n');return f.run(exe,args,opts);};
  await blenderSahneRender({...f.opts,run,onProgress:x=>p.push(x)});
  assert.equal(p.length,3);assert.ok(p[0]<p[1]&&p[1]<p[2]);assert.equal(p[2],1);
  p.length=0;await blenderSahneRender({...f.opts,run,onProgress:x=>p.push(x)});assert.deepEqual(p,[1]);
});

test('abruptly exited runner lock is recovered; a live owner is not removed',async t=>{
  const f=await fixture(t),g=await cacheGirdisi(f.opts);
  const lock=path.join(f.cacheKok,g.anahtar+'.lock');
  await fs.mkdir(lock,{recursive:true});
  const child=spawn(process.execPath,['-e',''],{stdio:'ignore'});
  await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
  const dead='pid-'+child.pid+'-12345678-1234-1234-1234-123456789abc';
  const live='pid-'+process.pid+'-12345678-1234-1234-1234-123456789abc';
  await fs.writeFile(path.join(lock,live),'');
  await assert.rejects(blenderSahneRender({...f.opts,kilitTimeoutMs:10}),/kilidi zaman aşımı/);
  assert.deepEqual(await fs.readdir(lock),[live]);
  await fs.unlink(path.join(lock,live));await fs.writeFile(path.join(lock,dead),'');
  assert.equal((await blenderSahneRender({...f.opts,kilitTimeoutMs:2000})).hit,false);
  await assert.rejects(fs.access(lock));
});
