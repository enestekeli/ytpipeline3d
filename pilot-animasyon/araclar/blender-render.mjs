#!/usr/bin/env node
// Blender'ın ham görüntü cache'i; Remotion planı/etiket/altyazı burada hash'lenmez.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {jpegDogrula,jpegCozDogrula} from './blender-jpeg.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLENDER = path.resolve(KOK, '../blender');
// Varsayılan üretim kökü korunur; test yardımcısı YT_BLENDER_CACHE ya da cacheKok ile ayrı köke yazar.
const CACHE = path.join(KOK, '.render-cache', 'blender');
const varsayilanCache = () => process.env.YT_BLENDER_CACHE ? path.resolve(process.env.YT_BLENDER_CACHE) : CACHE;
const SURUM = 1;
const sha = async (yol) => {
  const h = createHash('sha256');
  for await (const buf of createReadStream(yol)) h.update(buf);
  return h.digest('hex');
};
const oku = async yol => JSON.parse((await fs.readFile(yol,'utf8')).replace(/^\uFEFF/,''));
const sabit = v => Array.isArray(v) ? v.map(sabit) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,sabit(v[k])])) : v;
const hash = v => createHash('sha256').update(JSON.stringify(sabit(v))).digest('hex');
const tamsayi = (v,alt,ust,ad) => {
  if (!Number.isInteger(v) || v<alt || v>ust) throw new Error('geçersiz '+ad);
  return v;
};
const bekle = ms => new Promise(r=>setTimeout(r,ms));
const guvenliAd = v => typeof v==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
const varMi = async p => { try { await fs.access(p); return true; } catch(e) { if(e.code==='ENOENT') return false; throw e; } };

export function calistir(exe,args,{timeoutMs=30*60_000,log=()=>{}}={}) {
  return new Promise((resolve,reject)=>{
    const p=spawn(exe,args,{cwd:KOK,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let cikti='',hata='',zamanAsimi=false;
    const timer=setTimeout(()=>{zamanAsimi=true;p.kill('SIGKILL');},timeoutMs);
    const izle=(data,kanal)=>{
      const s=data.toString();
      if(kanal==='out') cikti=(cikti+s).slice(-128_000);
      else hata=(hata+s).slice(-32_000);
      log(s);
    };
    p.stdout.on('data',d=>izle(d,'out'));
    p.stderr.on('data',d=>izle(d,'err'));
    p.on('error',e=>{clearTimeout(timer);reject(e);});
    p.on('close',(kod,sinyal)=>{
      clearTimeout(timer);
      if(zamanAsimi||kod!==0) reject(new Error('Blender '+(zamanAsimi?'zaman aşımı':kod??sinyal)+': '+(hata||cikti).slice(-4000)));
      else resolve(cikti);
    });
  });
}

export async function blenderKimligi(exe,run=calistir) {
  const cikti=await run(exe,['--version'],{timeoutMs:60_000});
  const surum=cikti.match(/^Blender\s+(\d+\.\d+\.\d+[^\r\n]*)/m)?.[1]?.trim();
  const build=cikti.match(/^\s*build hash:\s*(\S+)/mi)?.[1];
  if(!surum||!build) throw new Error('Blender sürüm/derleme kimliği okunamadı');
  return {surum,build};
}

async function kaynaklar(kok,mod) {
  const adlar=['kos.py','sozlesme.py','ortak/capa.py','ortak/__init__.py'];
  if(mod==='parametrik') {
    for(const d of ['ortak','parcalar']) {
      for(const ad of (await fs.readdir(path.join(kok,d))).sort()) {
        if(ad.endsWith('.py')) adlar.push(d+'/'+ad);
      }
    }
  }
  // Kilitli modda parça betikleri hash'e girmez; yalnız gerçekten çalışan runner kodu.
  const out={};
  for(const ad of [...new Set(adlar)].sort()) out[ad]=await sha(path.join(kok,ad));
  out['node-runner']=await sha(fileURLToPath(import.meta.url));
  // Çıktı doğrulaması kuralları değişince cache yeniden kurulur.
  out['node-jpeg']=await sha(fileURLToPath(new URL('./blender-jpeg.mjs',import.meta.url)));
  return out;
}

async function hdriKaynaklari(kok) {
  const dir = path.join(kok, 'local', 'hdri');

  try {
    const info = await fs.stat(dir);
    if (!info.isDirectory()) throw new Error('Invalid HDRI directory');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }

  const out = {};
  for (const name of ['courtyard.exr', 'interior.exr', 'studio.exr']) {
    out[name] = await sha(path.join(dir, name));
  }

  return out;
}

function capalarDogrula(c) {
  if(!c||typeof c!=='object'||Array.isArray(c)||!Object.keys(c).length) throw new Error('manifest çapa eksik');
  for(const [ad,v] of Object.entries(c)) {
    if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(ad)||!v||typeof v.nesne!=='string'||!v.nesne.trim()
      ||(v.yerel!==undefined&&(!Array.isArray(v.yerel)||v.yerel.length!==3||!v.yerel.every(Number.isFinite))))
      throw new Error('manifest çapa geçersiz: '+ad);
  }
}
export async function cacheGirdisi({manifest,sahne,profil='final',bas,son,genislik,yukseklik,ornek=8,kimlik,kaynakKok=BLENDER}) {
  if(Boolean(manifest)===Boolean(sahne)) throw new Error('manifest veya sahne (yalnız biri) gerekli');
  if(!['final','kare','metadata','taslak'].includes(profil)||manifest&&profil==='taslak') throw new Error('profil geçersiz');
  if(!kimlik?.surum||!kimlik?.build) throw new Error('Blender derleme kimliği gerekli');
  const mod=manifest?'kilitli':'parametrik';
  const dosya=await fs.realpath(path.resolve(manifest||sahne));
  const veri=await oku(dosya);
  let blend,icerik,alt,ust,fps,capalar;
  if(manifest) {
    if(veri.surum!==1||!Array.isArray(veri.disVarliklar)||veri.disVarliklar.length)
      throw new Error('v1 yalnız paketli kilitli sahne destekler');
    if(typeof veri.blend!=='string'||!veri.blend.endsWith('.blend')||/[\\/:]/.test(veri.blend)||veri.blend==='..blend')
      throw new Error('manifest .blend adı geçersiz');
    const aday=path.join(path.dirname(dosya),veri.blend);
    blend=await fs.realpath(aday);
    if(path.dirname(blend)!==path.dirname(dosya)) throw new Error('.blend manifest klasörü dışında');
    const blendSha=await sha(blend);
    if(blendSha!==veri.sha256) throw new Error('.blend değişmiş: yeniden kilitle');
    if(typeof veri.kamera!=='string'||!veri.kamera||typeof veri.blenderSurumu!=='string'||!veri.blenderSurumu)
      throw new Error('manifest kamera/sürüm eksik');
    // Blender Python version_string bazen LTS ekini içermez; tam build ayrıca anahtardadır.
    if(veri.blenderSurumu.split(/\s+/)[0]!==kimlik.surum.split(/\s+/)[0]) throw new Error('manifest Blender sürümü farklı');
    capalarDogrula(veri.capalar);
    alt=tamsayi(veri.bas,1,999999,'bas');
    ust=tamsayi(veri.son,alt,999999,'son');
    fps=tamsayi(veri.fps,1,120,'fps');
    capalar=Object.keys(veri.capalar).sort();
    icerik={blendSha,manifest:veri};
  } else {
    alt=1;ust=tamsayi(veri.kareSayisi??30,1,999999,'kareSayisi');
    fps=tamsayi(veri.fps??30,1,120,'fps');
    // Python doğrulayıcı tam şemayı denetler. Parametrik cache yalnız başarılı koşudan yayımlanır.
    icerik={sahne:veri,hdri:await hdriKaynaklari(kaynakKok)};
  }
  const b=tamsayi(bas??alt,alt,ust,'bas');
  const s=tamsayi(son??(profil==='kare'?b:ust),b,ust,'son');
  if(profil==='kare'&&b!==s) throw new Error('kare profili tek kare olmalı');
  const ayar={profil,bas:b,son:s,fps,genislik:tamsayi(genislik??(profil==='taslak'?960:1920),16,7680,'genislik'),
    yukseklik:tamsayi(yukseklik??(profil==='taslak'?540:1080),16,4320,'yukseklik'),ornek:tamsayi(ornek,1,1024,'ornek'),
    bicim:'JPEG',kalite:92};
  const girdi={surum:SURUM,mod,icerik,ayar,kimlik,kaynak:await kaynaklar(kaynakKok,mod)};
  return {anahtar:hash(girdi),ayar,capalar,mod,dosya,blend};
}
const kareAdi=k=>'k_'+String(k).padStart(4,'0')+'.jpg';

async function ciktiDogrula(dizin,girdi,{cozDogrula=true}={}) {
  const {ayar,capalar}=girdi;
  const c=await oku(path.join(dizin,'capalar.json'));
  if(c.fps!==ayar.fps||c.genislik!==ayar.genislik||c.yukseklik!==ayar.yukseklik
    ||!Array.isArray(c.kareler)||c.kareler.length!==ayar.son-ayar.bas+1) throw new Error('çapa çıktı profili/aralığı hatalı');
  const adlar=capalar||Object.keys(c.kareler[0]?.capalar||{}).sort();
  if(!adlar.length) throw new Error('çapa çıktısı boş');
  const dosyalar={'capalar.json':await sha(path.join(dizin,'capalar.json'))},coz=[];
  for(let k=ayar.bas;k<=ayar.son;k++){
    const r=c.kareler[k-ayar.bas];
    if(r?.k!==k||!r.capalar||JSON.stringify(Object.keys(r.capalar).sort())!==JSON.stringify(adlar))
      throw new Error('çapa kare sırası/adları hatalı: '+k);
    for(const v of Object.values(r.capalar)) {
      if(!v||![v.x,v.y,v.derinlik].every(Number.isFinite)||typeof v.gorunur!=='boolean')
        throw new Error('çapa koordinatı hatalı: '+k);
    }
    if(ayar.profil!=='metadata'){
      const ad=kareAdi(k),yol=path.join(dizin,ad);
      // İmza + gerçek piksel boyutu; hash doğrulanan baytlardan.
      const b=await jpegDogrula(yol,ayar.genislik,ayar.yukseklik,ad);
      dosyalar[ad]=createHash('sha256').update(b).digest('hex');
      // Keep only paths; long shots need not retain all JPEG buffers in RAM.
      if(cozDogrula)coz.push({yol,ad});
    }
  }
  // Gerçek çözme: bütün kareler tek FFmpeg sürecinde (yalnız başlığı geçerli kabuklar cache'e giremez).
  if(coz.length)await jpegCozDogrula(coz);
  return dosyalar;
}
async function gecerli(dizin,girdi){
  try {
    const m=await oku(path.join(dizin,'cache.json'));
    if(m.anahtar!==girdi.anahtar||m.surum!==SURUM) return null;
    // A published cache has already passed full decoding. Exact byte hashes
    // plus dimensions/anchor checks are enough to detect subsequent changes.
    const dosyalar=await ciktiDogrula(dizin,girdi,{cozDogrula:false});
    return hash(m.dosyalar)===hash(dosyalar)?dosyalar:null;
  } catch {return null;}
}
// Publish a nonempty owner directory atomically; never reclaim a live PID.
// A dead Node runner cannot publish its private temporary render directory.
function pidCanli(pid){
  try{process.kill(pid,0);return true;}
  catch(e){return e.code!=='ESRCH';}
}
async function kilitBirak(yol,ad){
  try{await fs.unlink(path.join(yol,ad));}
  catch(e){if(e.code==='ENOENT')return;throw e;}
  // Nonrecursive removal cannot delete a new owner's nonempty directory.
  try{await fs.rmdir(yol);}
  catch(e){if(!['ENOENT','ENOTEMPTY','EEXIST'].includes(e.code))throw e;}
}
async function kilitAl(yol,timeoutMs){
  const bas=Date.now(),ad='pid-'+process.pid+'-'+randomUUID();
  const aday=await fs.mkdtemp(yol+'.aday-');
  try{
    await fs.writeFile(path.join(aday,ad),'');
    while(true){
      try{
        // Old empty lock directories have no owner information. Leave them alone;
        // an older runner might still own one. The new format is recoverable.
        try{
          const adlar=await fs.readdir(yol);
          const eski=adlar.length===1&&/^pid-(\d+)-[a-f0-9-]{36}$/.exec(adlar[0]);
          if(eski&&!pidCanli(Number(eski[1])))await kilitBirak(yol,adlar[0]);
          else {
            if(Date.now()-bas>=timeoutMs)throw Error('Blender cache kilidi zaman aşımı: '+yol+' (aktif işlem yoksa elle temizle)');
            await bekle(250);continue;
          }
        }catch(e){if(e.code!=='ENOENT')throw e;}
        await fs.rename(aday,yol);
        return ()=>kilitBirak(yol,ad);
      }catch(e){
        if(!['EEXIST','ENOTEMPTY','EPERM','EACCES','EBUSY','ENOENT'].includes(e.code))throw e;
        if(!await varMi(yol)&&!['ENOENT'].includes(e.code))throw e;
      }
      if(Date.now()-bas>=timeoutMs)throw Error('Blender cache kilidi zaman aşımı: '+yol);
      await bekle(250);
    }
  }finally{await fs.rm(aday,{recursive:true,force:true});}
}

// A long, actively rendering shot must not hit the fixed 30-minute ceiling.
// Override in milliseconds for unusually heavy scenes; short proofs retain 30 min.
export function sahneSureSiniri(ayar,override=process.env.YT_BLENDER_SCENE_TIMEOUT_MS){
  const n=Number(override);
  if(Number.isFinite(n)&&n>0)return Math.max(1000,Math.min(n,2_147_000_000));
  return ayar.profil==='final'?Math.max(30*60_000,Math.min(6*60*60_000,(ayar.son-ayar.bas+1)*10_000)):30*60_000;
}
export async function blenderSahneRender(secenekler) {
  const {blender=process.env.YT_BLENDER_EXE||'blender',cacheKok=varsayilanCache(),kaynakKok=BLENDER,
    run=calistir,timeoutMs,kilitTimeoutMs,log=()=>{},onProgress=()=>{}}=secenekler;
  const kimlik=secenekler.kimlik||await blenderKimligi(blender,run);
  const opts={...secenekler,kimlik,kaynakKok};
  const girdi=await cacheGirdisi(opts);
  await fs.mkdir(cacheKok,{recursive:true});
  const dizin=path.resolve(cacheKok,girdi.anahtar);
  const kilit=dizin+'.lock';
  const sonuc=(hit,dosyalar)=>({hit,anahtar:girdi.anahtar,dizin,capalar:path.join(dizin,'capalar.json'),dosyalar,...girdi.ayar});
  const sureSiniri=timeoutMs??sahneSureSiniri(girdi.ayar);
  const kilitKapat=await kilitAl(kilit,kilitTimeoutMs??sureSiniri);
  let tmp;
  try{
    if((await cacheGirdisi(opts)).anahtar!==girdi.anahtar) throw new Error('cache kilidi beklenirken kaynak değişti');
    const gecerliDosyalar=await gecerli(dizin,girdi);
    if(gecerliDosyalar) {
      if((await cacheGirdisi(opts)).anahtar!==girdi.anahtar) throw new Error('cache okunurken kaynak değişti');
      onProgress(1);
      return sonuc(true,gecerliDosyalar);
    }
    if(await varMi(dizin)) await fs.rm(dizin,{recursive:true,force:true});
    tmp=await fs.mkdtemp(dizin+'.tmp-');
    const a=girdi.ayar;
    const args=['--disable-autoexec','-b',...(girdi.blend?[girdi.blend]:['--factory-startup']),
      '--python-exit-code','1','-P',path.join(kaynakKok,'kos.py'),'--',
      girdi.mod==='kilitli'?'--manifest':'--sahne',girdi.dosya,'--profil',a.profil,'--cikti',tmp,
      '--bas',String(a.bas),'--son',String(a.son),'--genislik',String(a.genislik),
      '--yukseklik',String(a.yukseklik),'--ornek',String(a.ornek)];
    let yarim='',sonKare=a.bas-1;
    const ilerlemeLog=s=>{
      log(s);
      const satirlar=(yarim+s).split(/\r?\n/);yarim=satirlar.pop().slice(-8192);
      for(const satir of satirlar){
        const m=/^BLENDER_KARE\s+(\d+)\s*$/.exec(satir);
        const k=Number(m?.[1]);
        if(k>sonKare&&k>=a.bas&&k<=a.son){sonKare=k;onProgress(0.95*(k-a.bas+1)/(a.son-a.bas+1));}
      }
    };
    const out=await run(blender,args,{timeoutMs:sureSiniri,log:ilerlemeLog});
    const satir=out.split(/\r?\n/).filter(s=>s.startsWith('SONUC:')).at(-1);
    const rapor=satir?JSON.parse(satir.slice(6)):null;
    if(!rapor?.ok||rapor.kare!==a.son-a.bas+1||rapor.profil!==a.profil) throw new Error('Blender SONUC doğrulanamadı');
    const dosyalar=await ciktiDogrula(tmp,girdi);
    if((await cacheGirdisi(opts)).anahtar!==girdi.anahtar) throw new Error('render sırasında kaynak değişti');
    await fs.writeFile(path.join(tmp,'cache.json'),JSON.stringify({surum:SURUM,anahtar:girdi.anahtar,dosyalar}));
    await fs.rename(tmp,dizin);tmp=null;
    onProgress(1);
    return sonuc(false,dosyalar);
  }finally{
    try{if(tmp)await fs.rm(tmp,{recursive:true,force:true});}
    finally{await kilitKapat();}
  }
}

// Gelecek Remotion bağlantısı için plan adaptörü. Henüz plan-render çağırmaz.
// Kararlı sahne ID -> kilitli manifest yolu eşleşmesi çağıran tarafından sağlanır.
// Tek GPU: sahneler sıralı. Remotion overlay alanları cache girdisi değildir.
export async function blenderSahneleriniHazirla(plan,{manifestler={},...opts}={}){
  const sahneler=(plan.sahneler||[]).filter(s=>s.tip==='blender');
  const ids=new Set();
  for(const s of sahneler){
    if(!guvenliAd(s.id)||ids.has(s.id)||!Object.hasOwn(manifestler,s.id)||typeof manifestler[s.id]!=='string')
      throw new Error('Blender sahne id/manifest eşleşmesi geçersiz: '+s.id);
    ids.add(s.id);
  }
  if(!sahneler.length)return {sahneler:{},hit:0,miss:0};
  const kimlik=opts.kimlik||await blenderKimligi(opts.blender||process.env.YT_BLENDER_EXE||'blender',opts.run||calistir);
  const sonuclar=[];
  let hit=0;
  for(const s of sahneler){
    const r=await blenderSahneRender({...opts,kimlik,manifest:manifestler[s.id],sahne:undefined});
    sonuclar.push([s.id,r]);if(r.hit)hit++;
  }
  return {sahneler:Object.fromEntries(sonuclar),hit,miss:sahneler.length-hit};
}

async function main(){
  const argv=process.argv.slice(2),p={};
  const izin=new Set(['manifest','sahne','blender','profil','bas','son','genislik','yukseklik','ornek','cacheKok','timeoutMs']);
  for(let i=0;i<argv.length;i+=2){
    const k=argv[i].slice(2);
    if(!argv[i].startsWith('--')||!izin.has(k)||argv[i+1]===undefined||Object.hasOwn(p,k))throw new Error('geçersiz argüman: '+argv[i]);
    p[k]=['bas','son','genislik','yukseklik','ornek','timeoutMs'].includes(k)?Number(argv[i+1]):argv[i+1];
  }
  const r=await blenderSahneRender({...p,log:s=>process.stderr.write(s)});
  console.log('BLENDER_CACHE '+(r.hit?'HIT':'MISS')+' '+r.anahtar);
  console.log('SONUC:'+JSON.stringify({ok:true,...r}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
