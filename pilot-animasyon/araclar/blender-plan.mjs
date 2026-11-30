import fs from 'node:fs';
const PARCALAR=JSON.parse(fs.readFileSync(new URL('../../blender/parca-sozlesmesi.json',import.meta.url),'utf8'));
const idOk=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
export {idOk as blenderIdGecerli};
export function blenderPlanDogrula(s,{yol,birim,iddia,fps,sure,hatalar,kitIhtiyaclari,uyarilar=[]}){
  const hata=(alan,m)=>hatalar.push(yol+'.p.'+alan+': '+m);
  const ihtiyac=(eksik,onerilen)=>{kitIhtiyaclari.push({birim,iddia:iddia||'Blender scene',eksik,onerilen,kabul:['validated reusable part or capability']});hata('sahne',eksik);};
  const p=s.p||{},ids=new Set(),capalar=new Set();
  const ps=p.sahne?.parcalar||[];
  for(const [i,x] of ps.entries()){
    if(!x)continue;
    const a='sahne.parcalar['+i+']';
    if(!idOk(x.id)||ids.has(x.id))hata(a+'.id','invalid or duplicate part id');
    ids.add(x.id);
    if(!Object.hasOwn(PARCALAR,x.parca)){ihtiyac('blender parçası yok: '+x.parca,'add reusable Blender part '+x.parca);continue;}
    const kat=PARCALAR[x.parca],prm=x.prm??{};
    if(!prm||typeof prm!=='object'||Array.isArray(prm)){hata(a+'.prm','expected parameter object');continue;}
    for(const k of Object.keys(prm))if(!Object.hasOwn(kat.SEMA,k))hata(a+'.prm.'+k,'unknown parameter');
    const temiz={};
    for(const [k,v] of Object.entries(kat.SEMA)){
      const n=Object.hasOwn(prm,k)?prm[k]:v.varsayilan;
      if(v.tur==='sayi'&&(!Number.isFinite(n)||n<v.enAz||n>v.enCok))hata(a+'.prm.'+k,'expected number '+v.enAz+'..'+v.enCok);
      else if(v.tur==='secenek'&&!v.secenek.includes(n))hata(a+'.prm.'+k,'allowed: '+v.secenek.join(', '));
      else temiz[k]=n;
    }
    x.prm=temiz;
    for(const c of kat.CAPALAR)capalar.add(x.id+'.'+c);
    x.k=x.k??[0,0,0];x.don=x.don??0;
    if(x.k.some(v=>Math.abs(v)>10000))hata(a+'.k','position outside supported range');
    if(x.anim!==undefined){
      if(!Array.isArray(x.anim)||x.anim.length>40){hata(a+'.anim','expected at most 40 keys');continue;}
      let f0=-1;
      for(const [j,k] of x.anim.entries()){
        const b=a+'.anim['+j+']';
        if(!k||typeof k!=='object'){hata(b,'expected key object');continue;}
        const f=Math.round(k.t*fps);
        if(!Number.isFinite(k.t)||k.t<0||f<=f0||f>=Math.round(sure*fps))hata(b+'.t','animation keys must be in order, on distinct frames, inside the scene');
        f0=f;
        if(Number.isFinite(k.t))k.t=f/fps;
        if(k.k===undefined&&k.olcek===undefined&&k.gorunur===undefined)hata(b,'key needs k, olcek or gorunur');
        if(k.olcek!==undefined&&(!Number.isFinite(k.olcek)||k.olcek<0||k.olcek>20))hata(b+'.olcek','expected number 0..20');
        if(k.k?.some?.(v=>Math.abs(v)>10000))hata(b+'.k','position outside supported range');
      }
    }
  }
  if(p.sahne)p.sahne.ortam=p.sahne.ortam??'bodrum';
  // Dron yörüngesi: merkez çevresinde aci0→aci1 (derece; 90 = önden, +Y) dönen kamera; anahtarlar 0,5 sn'de bir üretilir.
  let yorungeli=false;
  if(p.yorunge){
    const o=p.yorunge;yorungeli=true;
    if(p.kamera?.length)hata('yorunge','give either kamera or yorunge, not both');
    else if(!(o.t1>o.t0))hata('yorunge','t1 must be after t0');
    else{
      const poz=a=>{const r=a*Math.PI/180;return [o.merkez[0]+o.yaricap*Math.cos(r),o.merkez[1]+o.yaricap*Math.sin(r),o.merkez[2]+o.yukseklik];};
      const son=Math.min(o.t1,(Math.round(sure*fps)-1)/fps),n=Math.max(2,Math.ceil((son-o.t0)/.5)+1),ks=[];
      if(o.t0>0)ks.push({t:0,p:poz(o.aci0),h:[...o.merkez],lens:o.lens??30});
      for(let i=0;i<n;i++){const t=o.t0+(son-o.t0)*i/(n-1);ks.push({t,p:poz(o.aci0+(o.aci1-o.aci0)*i/(n-1)),h:[...o.merkez],lens:o.lens??30});}
      p.kamera=ks;
    }
    delete p.yorunge;
  }
  if(!p.kamera?.length)hata('kamera','camera keys (or yorunge) required');
  let once=-1;
  for(const [i,k] of (p.kamera||[]).entries()){
    if(!k)continue;
    const f=Math.round(k.t*fps),a='kamera['+i+']';
    if(!Number.isFinite(k.t)||f<=once||(i===0&&k.t!==0)||f>=Math.round(sure*fps))hata(a+'.t','camera keys must start at 0 and occupy distinct source frames inside scene');
    once=f;
    // Ortak kare ızgarası: Python/JS yarım kare yuvarlaması farklı olmasın.
    if(Number.isFinite(k.t)) k.t=f/fps;
    if(k.p&&k.h&&k.p.every((v,j)=>v===k.h[j]))hata(a,'camera position equals target');
    for(const v of [...(k.p||[]),...(k.h||[])])if(Math.abs(v)>10000)hata(a,'camera outside supported range');
    k.lens=k.lens??30;
  }
  // hız: kamera hiç beklemeden baştan sona kayıyorsa her kare yeniden çizilir (bekleyen kareler kopyalanır)
  if(sure>6&&p.kamera?.length>1&&!yorungeli){
    const ks=p.kamera;let dur=ks[0].t;
    for(let i=1;i<ks.length;i++){const a=ks[i-1],b=ks[i];if(a.lens===b.lens&&a.p.every((v,j)=>v===b.p[j])&&a.h.every((v,j)=>v===b.h[j]))dur+=b.t-a.t;}
    dur+=Math.max(0,sure-ks[ks.length-1].t);
    if(dur/sure<.25)uyarilar.push(yol+': the Blender camera is moving for '+Math.round((1-dur/sure)*100)+'% of the scene; move it in 1-3 s and hold (held frames are copied, not re-rendered)');
  }
  for(const [i,e] of (p.etiketler||[]).entries()){
    if(!e)continue;
    if(!capalar.has(e.n))hata('etiketler['+i+'].n','unknown anchor '+e.n);
    if(!Number.isFinite(e.t)||e.t<0||e.t>=sure||e.bitis!==undefined&&e.bitis<=e.t)hata('etiketler['+i+']','invalid label time interval');
  }
}
export function parametrikPlan(s,fps){
  if(s.tip!=='blender'||!s.p?.sahne||!Array.isArray(s.p.kamera))throw Error('compiled Blender scene required');
  return {...s.p.sahne,kamera:s.p.kamera,fps,kareSayisi:Math.round(s.sure*fps)};
}

const DOLGU=new Set(['blok_duvar','beton_zemin']);
// Engine type is not a visual mechanism. Ordered first non-background part.
export function gorselAile(s){
  if(s.tip!=='blender')return s.tip;
  const p=s.p?.sahne?.parcalar||[];
  return 'blender:'+(p.find(x=>x&&!DOLGU.has(x.parca))?.parca??p[0]?.parca??'unknown');
}
export const BLENDER_2D_TIPLER=new Set(['blender','kapak','pafta','asBuilt','detayPafta','revizyonNotu','veriIzgara','noktaHarita','belge','oranCubugu','grafikLevha','zamanRayi','sayac']);
