// Render'a özel statik medya; planın üst katmanları Blender cache girdisi değildir.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {blenderSahneRender,blenderKimligi} from './blender-render.mjs';
import {jpegDogrula,jpegCozDogrula} from './blender-jpeg.mjs';

const oku=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,''));
const sha=async p=>{const h=createHash('sha256');for await(const b of createReadStream(p))h.update(b);return h.digest('hex');};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tam=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const kareAdi=k=>'k_'+String(k).padStart(4,'0')+'.jpg';
const idGecerli=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);

export function medyaDogrula(v,sure,profil){
  if(!v||!tam(v.fps,1,120)||!tam(v.genislik,16,7680)||!tam(v.yukseklik,16,4320)||
    Math.abs(v.genislik/v.yukseklik-16/9)>.001||!tam(v.bas,1,999999)||!tam(v.son,v.bas,999999)||
    !Number.isFinite(sure)||sure<=0||v.son-v.bas+1!==Math.round(sure*v.fps)||
    !Array.isArray(v.kareler)||!v.kareler.length)throw Error('Blender medya boyutu/süresi geçersiz');
  let once=v.bas-1;
  const adlar=Object.keys(v.kareler[0]?.capalar||{}).sort();
  if(!adlar.length)throw Error('Blender çapa verisi boş');
  const bosluk=profil==='final'?1:Math.max(1,Math.ceil(v.fps/2));
  for(const k of v.kareler){
    if(!tam(k.k,v.bas,v.son)||k.k<=once||k.k-once>bosluk||
      JSON.stringify(Object.keys(k.capalar||{}).sort())!==JSON.stringify(adlar))throw Error('Blender kare sırası/çapa kapsamı geçersiz');
    for(const c of Object.values(k.capalar))
      if(!c||![c.x,c.y,c.derinlik].every(Number.isFinite)||typeof c.gorunur!=='boolean')throw Error('Blender çapa koordinatı geçersiz');
    once=k.k;
  }
  if(v.kareler[0].k!==v.bas||v.son-once>=bosluk)throw Error('Blender medya başlangıç/bitiş kapsamı eksik');
  return adlar;
}

function etiketDogrula(s,adlar){
  const et=s.p?.etiketler??[];
  if(!Array.isArray(et))throw Error('Blender etiketler dizi olmalı');
  for(const e of et){
    if(!e||!adlar.includes(e.n)||typeof e.metin!=='string'||!e.metin.trim()||
      !Number.isFinite(e.t)||e.t<0||e.t>=s.sure||
      (e.bitis!==undefined&&(!Number.isFinite(e.bitis)||e.bitis<=e.t||e.bitis>s.sure))||
      (e.yon!==undefined&&!['sol','sag','ust'].includes(e.yon))||
      (e.boy!==undefined&&(!Number.isFinite(e.boy)||e.boy<28||e.boy>96))||
      (e.uzak!==undefined&&(!Number.isFinite(e.uzak)||e.uzak<0||e.uzak>500)))
      throw Error('Blender etiket geçersiz: '+s.id);
  }
}

// Kopya, doğrulanan baytların kendisinden yazılır: boyut kontrolü ile kopya arasında dosya değişemez.
async function resimKopyala(kaynak,hedef,genislik,yukseklik){
  const stat=await fs.stat(kaynak);
  if(!stat.isFile()||stat.size<4)throw Error('Blender kare eksik: '+kaynak);
  const b=await jpegDogrula(kaynak,genislik,yukseklik,kaynak);
  await fs.writeFile(hedef,b);
  return createHash('sha256').update(b).digest('hex');
}

/** Viewport önizlemesi: kapsam/sıra/çapa (medyaDogrula) + her JPEG'in gerçek boyutu.
 *  Yardımcı (blender-is.js) imza üretmeden önce de aynı kontrolü kullanır. */
export async function onizlemeDogrula(v,kok,sure,{capalar}={}){
  const adlar=medyaDogrula(v,sure,'taslak');
  if(capalar&&JSON.stringify([...capalar].sort())!==JSON.stringify(adlar))throw Error('viewport çapaları manifestle uyuşmuyor');
  const gor=new Set(),ogeler=[];
  for(const k of v.kareler){
    const ad=k.dosya;
    if(typeof ad!=='string'||!/^[-A-Za-z0-9_.]+\.jpg$/i.test(ad)||ad.startsWith('.')||gor.has(ad))throw Error('viewport JPEG adı geçersiz');
    gor.add(ad);
    const yol=path.join(kok,ad);
    await jpegDogrula(yol,v.genislik,v.yukseklik,ad);
    ogeler.push({yol,ad});
  }
  // Başlık/yapı her karede; gerçek çözme bütün kareler için tek FFmpeg sürecinde.
  await jpegCozDogrula(ogeler);
  return adlar;
}

async function onizlemeOku(yol){
  const p=await fs.realpath(yol),v=await oku(p);
  if(v.surum!==1)throw Error('viewport manifest sürümü geçersiz');
  return {v,kok:path.dirname(p)};
}

// Girdi haritası CLI tarafından sağlanan güvenilir yerel JSON'dur.
// Göreli yollar haritanın dizinine göre çözülür; plan dosyası keyfi dosya yolları veremez.
export async function blenderMedyaHazirla(plan,{profil='final',haritaYolu,publicKok,
  blender=process.env.YT_BLENDER_EXE||'blender',genislik=1920,yukseklik=1080,
  run=blenderSahneRender,kimlik,kimlikOku=blenderKimligi,cacheKok,log=()=>{},onProgress=()=>{}}={}){
  const sahneler=plan.sahneler.filter(s=>s.tip==='blender');
  if(!sahneler.length)return {plan,publicDir:undefined,temizle:async()=>{},hit:0,miss:0};
  if(!['taslak','final'].includes(profil)||!haritaYolu||!publicKok)throw Error('Blender medya haritası gerekli');
  const harita=await oku(haritaYolu);
  if(!harita||typeof harita!=='object'||Array.isArray(harita))throw Error('Blender medya haritası nesne olmalı');
  const ids=new Set();
  for(const s of sahneler){
    if(!idGecerli(s.id)||ids.has(s.id)||!Object.hasOwn(harita,s.id)||typeof harita[s.id]!=='string'||!harita[s.id].trim())
      throw Error('Blender sahne id/medya eşleşmesi geçersiz: '+s.id);
    if(s.p?._blender!==undefined)throw Error('Blender çalışma zamanı alanı dışarıdan verilemez');
    ids.add(s.id);
  }
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'yt-blender-media-'));
  const publicDir=path.join(tmp,'public');
  const temizle=()=>fs.rm(tmp,{recursive:true,force:true});
  try{
    await fs.cp(publicKok,publicDir,{recursive:true});
    const medyaKok=path.join(publicDir,'__yt_blender');
    await fs.mkdir(medyaKok);
    let hit=0,miss=0;
    const map=new Map();
    if(profil==='final')kimlik=kimlik||await kimlikOku(blender);
    const toplamSure=sahneler.reduce((n,s)=>n+s.sure,0);
    let tamamlananSure=0;
    for(const s of sahneler){
      const yol=path.resolve(path.dirname(path.resolve(haritaYolu)),harita[s.id]);
      let v,kok,cacheAnahtari,dogrulanmisDosyalar;
      if(profil==='final'){
        const m=await oku(yol);
        if(!tam(m.fps,1,120)||m.fps!==plan.fps||!tam(m.bas,1,999999)||!tam(m.son,m.bas,999999)||
          m.son-m.bas+1!==Math.round(s.sure*m.fps))throw Error('Blender kilit süresi/FPS planla eşleşmiyor: '+s.id);
        etiketDogrula(s,Object.keys(m.capalar||{}));
        const r=await run({manifest:yol,profil:'final',blender,kimlik,genislik,yukseklik,log,
          onProgress:p=>onProgress(Math.min(1,(tamamlananSure+s.sure*0.9*p)/toplamSure),s.id),...(cacheKok?{cacheKok}:{})});
        if(r.hit)hit++;else miss++;
        const c=await oku(r.capalar);
        v={...c,bas:r.bas,son:r.son};kok=await fs.realpath(r.dizin);cacheAnahtari=r.anahtar;
        // Only the built-in runner publishes decoded, hash-verified files.
        if(run===blenderSahneRender)dogrulanmisDosyalar=r.dosyalar;
      }else{
        ({v,kok}=await onizlemeOku(yol));
      }
      const adlar=medyaDogrula(v,s.sure,profil);
      etiketDogrula(s,adlar);
      const d=path.join(medyaKok,s.id);
      await fs.mkdir(d);
      const hashes=[];
      const kareler=[],kopyalar=[];
      for(const k of v.kareler){
        const ad=profil==='final'?kareAdi(k.k):k.dosya;
        if(typeof ad!=='string'||!/^[-A-Za-z0-9_.]+\.jpg$/i.test(ad)||ad.startsWith('.'))throw Error('viewport JPEG adı geçersiz');
        const kaynak=await fs.realpath(path.join(kok,ad));
        if(path.dirname(kaynak)!==kok)throw Error('Blender kare medya klasörü dışında');
        const hedef=path.join(d,kareAdi(k.k));
        const h=await resimKopyala(kaynak,hedef,v.genislik,v.yukseklik);
        hashes.push(h);
        if(dogrulanmisDosyalar){
          if(dogrulanmisDosyalar[ad]!==h)throw Error('Blender cache karesi kopyalama sırasında değişti: '+ad);
        }else kopyalar.push({yol:hedef,ad});
        kareler.push({k:k.k,capalar:k.capalar});
      }
      await jpegCozDogrula(kopyalar);
      const meta={fps:v.fps,genislik:v.genislik,yukseklik:v.yukseklik,bas:v.bas,son:v.son,kareler};
      await fs.writeFile(path.join(d,'capalar.json'),JSON.stringify(meta));
      const ozet=hash({cacheAnahtari,meta,hashes});
      map.set(s.id,{...s,p:{...s.p,_blender:{dizin:'__yt_blender/'+s.id,ozet}}});
      tamamlananSure+=s.sure;
      onProgress(Math.min(1,tamamlananSure/toplamSure),s.id);
    }
    return {plan:{...plan,sahneler:plan.sahneler.map(s=>s.tip==='blender'?map.get(s.id):s)},publicDir,temizle,hit,miss};
  }catch(e){await temizle();throw e;}
}
