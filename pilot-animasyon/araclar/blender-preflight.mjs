import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {blenderSahneRender,blenderKimligi} from './blender-render.mjs';
import {medyaDogrula} from './blender-medya.mjs';
import {blenderIdGecerli} from './blender-plan.mjs';
const oku=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,''));
const kes=(a,b)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
export function metadataDenetle(s,m,{guvenliAlanlar=[],altyazi=false}={}){
  medyaDogrula(m,s.sure,'final');
  const sorunlar=new Map();
  const ekle=(tur,metin,k)=>{const key=tur+'|'+metin;if(!sorunlar.has(key))sorunlar.set(key,{tur,metin,k,adet:0});sorunlar.get(key).adet++;};
  for(const r of m.kareler){
    const t=(r.k-m.bas)/m.fps,boxlar=[];
    for(const e of s.p?.etiketler??[]){
      const bit=e.bitis??s.sure;
      if(t<e.t||t>=bit)continue;
      const op=Math.min(1,(t-e.t)/.15,(bit-t)/.15);
      if(op<=.5)continue;
      const c=r.capalar[e.n];
      if(!c||!c.gorunur||c.derinlik<=0||c.x<0||c.x>m.genislik||c.y<0||c.y>m.yukseklik){ekle('capa_gorunurlugu',e.n,r.k);continue;}
      const x=c.x/m.genislik*1920,y=c.y/m.yukseklik*1080,yon=e.yon??'sol',u=e.uzak??130,boy=Math.max(28,e.boy??34);
      const tx=x+(yon==='sol'?-u:yon==='sag'?u:0),ty=y-(yon==='ust'?u:u*.45);
      const gen=e.metin.length*boy*.55+24,merkez=yon==='ust'?tx:yon==='sol'?tx-50-gen/2:tx+50+gen/2;
      const b={x0:merkez-gen/2,x1:merkez+gen/2,y0:ty-boy*(yon==='ust'?1.5:.85),y1:ty+boy*.45+6,metin:e.metin};
      if(b.x0<0||b.x1>1920||b.y0<0||b.y1>1080)ekle('metin_tasmasi',e.metin,r.k);
      const alanlar=[...guvenliAlanlar,...(altyazi?[{ad:'altyazi',x:.08,y:.82,w:.84,h:.16}]:[])];
      for(const z of alanlar)if(kes(b,{x0:z.x*1920,y0:z.y*1080,x1:(z.x+z.w)*1920,y1:(z.y+z.h)*1080}))ekle('guvenli_alan',e.metin+' / '+z.ad,r.k);
      for(const q of boxlar)if(kes(b,q))ekle('etiket_cakismasi',q.metin+' / '+e.metin,r.k);
      boxlar.push(b);
    }
  }
  return [...sorunlar.values()];
}
export async function blenderPreflight(plan,{haritaYolu,blender=process.env.YT_BLENDER_EXE||'blender',kimlik,run=blenderSahneRender,prova=false,guvenliAlanlar=[],cacheKok,log=()=>{}}={}){
  const ck=cacheKok?{cacheKok}:{};
  const sahneler=plan.sahneler.filter(s=>s.tip==='blender'),hatalar=[],uyarilar=[],rapor=[];
  if(!sahneler.length)return {ok:true,hatalar,uyarilar,sahneler:rapor};
  if(!haritaYolu)throw Error('Blender manifest haritası gerekli');
  const harita=await oku(haritaYolu),ids=new Set(),isler=[];
  for(const s of sahneler){
    if(!blenderIdGecerli(s.id)||ids.has(s.id)||!Object.hasOwn(harita,s.id)||typeof harita[s.id]!=='string')throw Error('Blender id/manifest geçersiz: '+s.id);
    ids.add(s.id);
    const manifest=path.resolve(path.dirname(path.resolve(haritaYolu)),harita[s.id]),m=await oku(manifest);
    if(m.fps!==plan.fps||!Number.isInteger(m.bas)||!Number.isInteger(m.son)||m.son-m.bas+1!==Math.round(s.sure*plan.fps))throw Error('Blender kilit süresi/FPS uyumsuz: '+s.id);
    for(const e of s.p?.etiketler??[])if(!Object.hasOwn(m.capalar||{},e.n))throw Error('Blender manifest çapa eksik: '+s.id+' / '+e.n);
    isler.push({s,manifest,m});
  }
  kimlik=kimlik||await blenderKimligi(blender);
  for(const {s,manifest,m} of isler){
    const r=await run({manifest,profil:'metadata',blender,kimlik,log,...ck});
    const veri={...await oku(r.capalar),bas:m.bas,son:m.son};
    const sorun=metadataDenetle(s,veri,{guvenliAlanlar,altyazi:plan.altyazi===true});
    rapor.push({id:s.id,metadata:r.capalar,anahtar:r.anahtar,kare:veri.kareler.length,sorun,provalar:[]});
    for(const x of sorun)hatalar.push(s.id+': '+x.tur+' — '+x.metin+' (kare '+x.k+', '+x.adet+' kare)');
  }
  uyarilar.push('Blender geometri kesişmesi/kamera içi kontrolü ve gerçek font ölçümü henüz yok; görsel onay gerekli.');
  // Prova yalnız bütün metadata kapıları temizse; açık --prova seçeneği.
  if(prova&&!hatalar.length)for(const [i,{manifest,m}] of isler.entries()){
    const ks=[...new Set([.15,.5,.85].map(x=>m.bas+Math.round((m.son-m.bas)*x)))];
    for(const k of ks){
      const r=await run({manifest,profil:'kare',bas:k,son:k,blender,kimlik,log,...ck});
      rapor[i].provalar.push({k,dosya:path.join(r.dizin,'k_'+String(k).padStart(4,'0')+'.jpg'),anahtar:r.anahtar});
    }
  }
  return {ok:!hatalar.length,hatalar,uyarilar,sahneler:rapor,provaUretildi:prova&&!hatalar.length,gorselOnay:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const arg=k=>process.argv[process.argv.indexOf('--'+k)+1];
  (async()=>{
    if(!process.argv.includes('--plan')||!process.argv.includes('--blender-manifestler')||!process.argv.includes('--cikti'))throw Error('kullanım: --plan plan.json --blender-manifestler map.json --cikti rapor.json [--prova]');
    const r=await blenderPreflight(await oku(arg('plan')),{haritaYolu:arg('blender-manifestler'),blender:process.argv.includes('--blender')?arg('blender'):undefined,prova:process.argv.includes('--prova')});
    await fs.writeFile(arg('cikti'),JSON.stringify(r,null,2));console.log('SONUC '+JSON.stringify(r));if(!r.ok)process.exitCode=1;
  })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
