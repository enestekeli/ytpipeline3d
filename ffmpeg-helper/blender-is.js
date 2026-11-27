// Job-scoped Blender approval. Source files stay in the channel job directory.
// Render reads only the approved snapshot; edits invalidate the approval.
const fs=require("fs");
const fsp=require("fs/promises");
const path=require("path");
const net=require("net");
const {createHash}=require("crypto");
const {pathToFileURL}=require("url");
const oku=p=>JSON.parse(fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""));
const sabit=v=>Array.isArray(v)?v.map(sabit):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sabit(v[k])])):v;
const hash=v=>createHash("sha256").update(JSON.stringify(sabit(v))).digest("hex");
const sha=async p=>{const h=createHash("sha256");for await(const b of fs.createReadStream(p))h.update(b);return h.digest("hex");};
const idOk=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id);
const sahneler=plan=>(plan?.sahneler||[]).filter(s=>s.tip==="blender");
const niyet=(s,fps)=>hash({sahne:s.p?.sahne,kamera:s.p?.kamera,fps,kare:Math.round(s.sure*fps)});
const guvenli=async(kok,p)=>{
  const real=await fsp.realpath(p),root=await fsp.realpath(kok);
  if(!real.startsWith(root+path.sep)||real!==path.resolve(p)||!(await fsp.stat(real)).isFile())throw Error("Blender dosyası iş klasörü dışında: "+p);
  return real;
};
const yaz=async(p,v)=>{await fsp.mkdir(path.dirname(p),{recursive:true});const t=p+".tmp";await fsp.writeFile(t,JSON.stringify(v,null,2));await fsp.rename(t,p);};
function niyetler(plan,kok){
  const ids=new Set();
  return sahneler(plan).map(s=>{
    if(!idOk(s.id)||ids.has(s.id))throw Error("Blender sahne ID geçersiz: "+s.id);
    ids.add(s.id);
    return {id:s.id,niyetSha:niyet(s,plan.fps),fps:plan.fps,kare:Math.round(s.sure*plan.fps),sure:s.sure,
      sahne:s.p?.sahne,kamera:s.p?.kamera,etiketler:s.p?.etiketler||[],
      blend:path.join(kok,s.id+".blend"),manifest:path.join(kok,s.id+".json"),preview:path.join(kok,s.id+"-onizleme","preview.json")};
  });
}
async function girdiler(plan,kok){
  const ds=niyetler(plan,kok),dosyalar=[];
  const ekle=async p=>{const real=await guvenli(kok,p);const h=await sha(real);dosyalar.push({ad:path.relative(kok,p),sha:h});return h;};
  for(const s of ds){
    const mh=await ekle(s.manifest),m=oku(s.manifest);
    if(m.blend!==s.id+".blend"||m.niyetSha!==s.niyetSha||m.fps!==s.fps||m.bas!==1||m.son!==s.kare)throw Error(s.id+": manifest eski niyet/FPS/süre veya dosya adı");
    if(await ekle(s.blend)!==m.sha256)throw Error(s.id+": .blend değişmiş");
    for(const e of s.etiketler)if(!Object.hasOwn(m.capalar||{},e.n))throw Error(s.id+": çapa eksik "+e.n);
    await ekle(s.preview);const v=oku(s.preview);
    if(v.manifestSha!==mh||v.fps!==s.fps||v.bas!==1||v.son!==s.kare||!Array.isArray(v.kareler))throw Error(s.id+": viewport eski manifest/FPS/süre");
    const seen=new Set();
    for(const k of v.kareler){
      if(typeof k.dosya!=="string"||!/^[-A-Za-z0-9_.]+\.jpg$/i.test(k.dosya)||k.dosya.startsWith(".")||seen.has(k.dosya))throw Error(s.id+": viewport JPEG adı geçersiz");
      seen.add(k.dosya);await ekle(path.join(path.dirname(s.preview),k.dosya));
    }
  }
  return {dosyalar,imza:hash({plan,dosyalar})};
}
function mcpPortAcik(port=9876){
  if(!Number.isInteger(port)||port<1||port>65535)return Promise.resolve(false);
  return new Promise(resolve=>{const s=net.createConnection({host:"127.0.0.1",port});const bit=v=>{s.destroy();resolve(v);};s.setTimeout(800);s.once("connect",()=>bit(true));s.once("error",()=>bit(false));s.once("timeout",()=>bit(false));});
}
function ayar(paket){
  const a={...(paket.tanim.blender||{}),...(paket.secenekler?.blender||{})};
  return {exe:a.yol||process.env.YT_BLENDER_EXE||"blender",port:Number(a.mcpPort??9876)};
}
const planOku=d=>oku(path.join(d,"plan.json"));
const onayYol=d=>path.join(d,"blender-onay.json");
const finalOnayYol=d=>path.join(d,"blender-final-onay.json");
const finalOnaySil=d=>fsp.rm(finalOnayYol(d),{force:true});
const snapshotYol=(d,imza)=>path.join(d,"blender-kilit",imza);
const mapYol=(d,imza,t)=>path.join(snapshotYol(d,imza),t+".json");
async function durum(d,kok,paket,{port=mcpPortAcik}={}){
  const plan=planOku(d),liste=niyetler(plan,kok);
  if(!liste.length)return {gerekli:false,sahneler:[]};
  const a=ayar(paket),acik=await port(a.port);
  let imza=null,hata=null,onay=null;
  try{imza=(await girdiler(plan,kok)).imza;onay=oku(onayYol(d));}catch(e){hata=e.message;}
  const gecerli=!!imza&&onay?.imza===imza;
  return {gerekli:true,blenderAcik:acik,port:a.port,kok,sahneler:liste.map(s=>({...s,manifestVar:fs.existsSync(s.manifest),blendVar:fs.existsSync(s.blend),previewVar:fs.existsSync(s.preview)})),
    imza,hazir:gecerli&&onay.onayli===true,provaHazir:gecerli,rapor:gecerli?onay.rapor:undefined,hata};
}
async function snapshot(d,kok,plan,g){
  const hedef=snapshotYol(d,g.imza);
  await fsp.mkdir(path.dirname(hedef),{recursive:true});
  // Existing snapshot must still match every approved byte.
  if(fs.existsSync(hedef)){
    if((await girdiler(plan,hedef)).imza!==g.imza)throw Error("Blender kilit kopyası değişmiş; silip yeniden doğrula");
  }else{
    const tmp=await fsp.mkdtemp(hedef+".tmp-");
    try{
      for(const x of g.dosyalar){const src=await guvenli(kok,path.join(kok,x.ad)),dst=path.join(tmp,x.ad);await fsp.mkdir(path.dirname(dst),{recursive:true});await fsp.copyFile(src,dst);if(await sha(dst)!==x.sha)throw Error("Blender dosyası kopyalama sırasında değişti");}
      if((await girdiler(plan,tmp)).imza!==g.imza)throw Error("Blender snapshot uyuşmuyor");
      await fsp.rename(tmp,hedef);
    }finally{await fsp.rm(tmp,{recursive:true,force:true});}
  }
  const ss=niyetler(plan,hedef);
  await yaz(mapYol(d,g.imza,"manifestler"),Object.fromEntries(ss.map(s=>[s.id,s.manifest])));
  await yaz(mapYol(d,g.imza,"onizlemeler"),Object.fromEntries(ss.map(s=>[s.id,s.preview])));
  return hedef;
}
async function provaHashleri(plan,rapor){
  const out=[];
  for(const s of sahneler(plan)){
    const r=rapor.sahneler?.find(x=>x.id===s.id),p=r?.provalar;
    const beklenen=[...new Set([.15,.5,.85].map(x=>1+Math.round((Math.round(s.sure*plan.fps)-1)*x)))];
    if(!Array.isArray(p)||p.length!==beklenen.length||p.some((x,i)=>x.k!==beklenen[i]||typeof x.dosya!=="string"))throw Error("Blender prova kareleri eksik: "+s.id);
    for(const x of p){const b=await fsp.readFile(x.dosya);if(b.length<4||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)throw Error("Blender prova JPEG geçersiz");out.push({id:s.id,k:x.k,sha:createHash("sha256").update(b).digest("hex")});}
  }
  return out;
}
async function kilitle(d,kok,paket,{onayImzasi,preflight,medya,port=mcpPortAcik}={}){
  const plan=planOku(d);
  if(!sahneler(plan).length)throw Error("Blender sahnesi yok");
  const a=ayar(paket);
  if(!await port(a.port))throw Error("Blender açık değil veya MCP portu kapalı");
  const g=await girdiler(plan,kok);
  if(onayImzasi!==undefined){
    const r=oku(onayYol(d));
    if(onayImzasi!==g.imza||r.imza!==g.imza||!r.rapor?.ok||!r.rapor.provaUretildi)throw Error("Blender prova onayı eski/eksik");
    await kilitDogrula(d,kok,paket,g.imza,{onayGerekli:false});
    if(hash(await provaHashleri(plan,r.rapor))!==hash(r.provaHashleri))throw Error("Blender prova dosyaları değişmiş");
    await yaz(onayYol(d),{...r,onayli:true});
    return {hazir:true,imza:g.imza,rapor:r.rapor};
  }
  await fsp.rm(onayYol(d),{force:true});
  await finalOnaySil(d);
  await snapshot(d,kok,plan,g);
  const base=p=>pathToFileURL(path.join(paket.proje,"araclar",p)).href;
  preflight=preflight||(await import(base("blender-preflight.mjs"))).blenderPreflight;
  medya=medya||(await import(base("blender-medya.mjs"))).blenderMedyaHazirla;
  // Validate viewport coverage before expensive proof; preview only, never Eevee final.
  const v=await medya(plan,{profil:"taslak",haritaYolu:mapYol(d,g.imza,"onizlemeler"),publicKok:path.join(paket.proje,"public")});
  await v.temizle();
  const guvenliAlanlar=paket.tanim.renderProfilleri?.taslak?.tarama?.storyboardQc?.guvenliAlanlar||[];
  const rapor=await preflight(plan,{haritaYolu:mapYol(d,g.imza,"manifestler"),blender:a.exe,guvenliAlanlar,prova:true});
  if(!rapor.ok||!rapor.provaUretildi)return {hazir:false,rapor};
  if((await girdiler(planOku(d),kok)).imza!==g.imza)throw Error("Blender kaynakları prova sırasında değişti");
  const provalar=await provaHashleri(plan,rapor);
  await yaz(onayYol(d),{imza:g.imza,onayli:false,rapor,provaHashleri:provalar});
  return {hazir:false,provaHazir:true,imza:g.imza,rapor,not:"Prova JPEG dosyalarını görsel olarak incele; temizse onay_imzasi ile tekrar çağır."};
}
async function kilitDogrula(d,kok,paket,imza,{onayGerekli=true}={}){
  const plan=planOku(d);
  if(!sahneler(plan).length)return null;
  const r=oku(onayYol(d)),g=await girdiler(plan,kok);
  if(!imza||imza!==g.imza||r.imza!==g.imza||onayGerekli&&r.onayli!==true||!r.rapor?.ok||!r.rapor.provaUretildi)throw Error("Blender kurulumu/onayı güncel değil");
  const snap=snapshotYol(d,imza);
  if((await girdiler(plan,snap)).imza!==imza)throw Error("Blender kilit kopyası değişmiş");
  // Map paths are generated, never accept user-selected paths. Recreate on validation.
  await snapshot(d,kok,plan,g);
  return {imza,manifestler:mapYol(d,imza,"manifestler"),onizlemeler:mapYol(d,imza,"onizlemeler"),exe:ayar(paket).exe};
}
// Helper-side receipt: a proof approval alone never permits a full Eevee final.
async function taslakOnayla(d,kok,paket,{imza,girdiImzasi,revizyon},sonuc){
  await kilitDogrula(d,kok,paket,imza);
  if(!revizyon||!girdiImzasi||sonuc?.asama!=="bitti"||sonuc.profil!=="taslak"||
    sonuc.blenderImza!==imza||sonuc.girdiImzasi!==girdiImzasi||sonuc.revizyon!==revizyon||
    sonuc.rapor?.ok!==true||sonuc.rapor?.tamamlandi!==true||!sonuc.video||!fs.existsSync(sonuc.video))
    throw Error("Blender taslak video onayı için güncel ve temiz taslak gerekli");
  await yaz(finalOnayYol(d),{imza,girdiImzasi,revizyon});
}
function finalDogrula(d,{imza,girdiImzasi}){
  let r;try{r=oku(finalOnayYol(d));}catch{throw Error("Blender final için taslak video onayı gerekli");}
  if(!imza||!girdiImzasi||r.imza!==imza||r.girdiImzasi!==girdiImzasi||!r.revizyon)throw Error("Blender taslak video onayı eski");
  return r;
}
function cli(k,profil){
  if(!k)return [];
  if(profil==="preflight")return ["--blender-manifestler",k.manifestler,"--blender-onizlemeler",k.onizlemeler,"--blender",k.exe];
  if(profil==="kare")return ["--profil","taslak","--blender-onizlemeler",k.onizlemeler,"--blender",k.exe];
  return [profil==="final"?"--blender-manifestler":"--blender-onizlemeler",profil==="final"?k.manifestler:k.onizlemeler,"--blender",k.exe];
}
module.exports={sahneler,niyetler,girdiler,durum,kilitle,kilitDogrula,cli,mcpPortAcik,taslakOnayla,finalDogrula,finalOnaySil};
