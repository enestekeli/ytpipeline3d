// Job-scoped Blender approval. Source files stay in the channel job directory.
// Render reads only the approved snapshot; edits invalidate the approval.
const fs=require("fs");
const fsp=require("fs/promises");
const path=require("path");
const net=require("net");
const {createHash}=require("crypto");
const {pathToFileURL}=require("url");
const oku=p=>JSON.parse(fs.readFileSync(p,"utf8").replace(/^﻿/,""));
const sabit=v=>Array.isArray(v)?v.map(sabit):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sabit(v[k])])):v;
const hash=v=>createHash("sha256").update(JSON.stringify(sabit(v))).digest("hex");
const sha=async p=>{const h=createHash("sha256");for await(const b of fs.createReadStream(p))h.update(b);return h.digest("hex");};
// Beklenen durum/onay uyuşmazlığı: yardımcı 409 döner. Etiketsiz hatalar gerçek iç hata sayılır (500).
const Uyusmazlik=m=>Object.assign(new Error(m),{kod:409});
// Medya katmanının girdi doğrulama hataları (Blender…/viewport… mesajları, iş klasöründeki eksik dosya) 409;
// geri kalanı (izin, disk, modül, programlama hatası) etiketlenmez → 500.
const girdiHatasi=(e,kok)=>{
  if(e&&typeof e==="object"&&e.kod===undefined&&(/^(Blender|viewport)\b/.test(String(e.message))||e.code==="ENOENT"&&typeof e.path==="string"&&path.resolve(e.path).startsWith(path.resolve(kok)+path.sep)))e.kod=409;
  return e;
};
const idOk=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id);
const sahneler=plan=>(plan?.sahneler||[]).filter(s=>s.tip==="blender");
const niyet=(s,fps)=>hash({sahne:s.p?.sahne,kamera:s.p?.kamera,fps,kare:Math.round(s.sure*fps)});
const guvenli=async(kok,p)=>{
  let real;
  try{real=await fsp.realpath(p);}catch(e){if(e.code==="ENOENT")throw Uyusmazlik("Blender dosyası eksik: "+path.relative(kok,p));throw e;}
  const root=await fsp.realpath(kok);
  if(!real.startsWith(root+path.sep)||real!==path.resolve(p)||!(await fsp.stat(real)).isFile())throw Uyusmazlik("Blender dosyası iş klasörü dışında: "+p);
  return real;
};
const yaz=async(p,v)=>{await fsp.mkdir(path.dirname(p),{recursive:true});const t=p+".tmp";await fsp.writeFile(t,JSON.stringify(v,null,2));await fsp.rename(t,p);};
function niyetler(plan,kok){
  const ids=new Set();
  return sahneler(plan).map(s=>{
    if(!idOk(s.id)||ids.has(s.id))throw Uyusmazlik("Blender sahne ID geçersiz: "+s.id);
    ids.add(s.id);
    return {id:s.id,niyetSha:niyet(s,plan.fps),fps:plan.fps,kare:Math.round(s.sure*plan.fps),sure:s.sure,
      sahne:s.p?.sahne,kamera:s.p?.kamera,etiketler:s.p?.etiketler||[],
      blend:path.join(kok,s.id+".blend"),manifest:path.join(kok,s.id+".json"),preview:path.join(kok,s.id+"-onizleme","preview.json")};
  });
}
// Remotion aracı modülleri (önizleme ve JPEG doğrulaması) paketin araclar klasöründen yüklenir.
const araclar=(paket,ad)=>import(pathToFileURL(path.join(paket.proje,"araclar",ad)).href);
async function onizlemeDogrulayici(paket,secenek){
  if(secenek?.onizleme)return secenek.onizleme;
  return (await araclar(paket,"blender-medya.mjs")).onizlemeDogrula;
}
async function girdiler(plan,kok,onizleme){
  if(typeof onizleme!=="function")throw new Error("önizleme doğrulayıcısı gerekli");
  const ds=niyetler(plan,kok),dosyalar=[];
  const ekle=async p=>{const real=await guvenli(kok,p);const h=await sha(real);dosyalar.push({ad:path.relative(kok,p),sha:h});return h;};
  for(const s of ds){
    const mh=await ekle(s.manifest),m=oku(s.manifest);
    if(m.blend!==s.id+".blend"||m.niyetSha!==s.niyetSha||m.fps!==s.fps||m.bas!==1||m.son!==s.kare)throw Uyusmazlik(s.id+": manifest eski niyet/FPS/süre veya dosya adı");
    if(await ekle(s.blend)!==m.sha256)throw Uyusmazlik(s.id+": .blend değişmiş");
    for(const e of s.etiketler)if(!Object.hasOwn(m.capalar||{},e.n))throw Uyusmazlik(s.id+": çapa eksik "+e.n);
    await ekle(s.preview);const v=oku(s.preview);
    if(v.manifestSha!==mh||v.fps!==s.fps||v.bas!==1||v.son!==s.kare||!Array.isArray(v.kareler))throw Uyusmazlik(s.id+": viewport eski manifest/FPS/süre");
    // Kapsam, kare sırası, çapa verisi, JPEG imzası ve gerçek çözünürlük: medya katmanıyla aynı kural.
    try{await onizleme(v,path.dirname(s.preview),s.sure,{capalar:Object.keys(m.capalar||{})});}
    catch(e){throw Uyusmazlik(s.id+": viewport geçersiz — "+e.message);}
    for(const k of v.kareler)await ekle(path.join(path.dirname(s.preview),k.dosya));
  }
  return {dosyalar,imza:hash({plan,dosyalar})};
}
// Doğrulanmış eklenti: blender_mcp.py bl_info 2.0, protokol 16 (blender/README.md §11).
const MCP_BEKLENEN=Object.freeze({surum:[2,0],protokol:16});
const surumEsit=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length>=b.length&&b.every((x,i)=>a[i]===x);
/** MCP sağlık/uyumluluk kontrolü: port açık olması yetmez; get_addon_info → success ve beklenen
 *  eklenti sürümü + protokol numarası gerekir. Bu bir KİMLİK DOĞRULAMASI DEĞİLDİR: eklenti hâlâ
 *  9876'ya bağlanan her yerel sürece kimlik sormadan komut çalıştırır (açık risk, README §11). */
function mcpSaglik(port=9876,{timeoutMs=2000,beklenen=MCP_BEKLENEN}={}){
  if(!Number.isInteger(port)||port<1||port>65535)return Promise.resolve({acik:false,sebep:"port geçersiz"});
  return new Promise(resolve=>{
    const s=net.createConnection({host:"127.0.0.1",port});let veri="",bitti=false;
    const bit=v=>{if(bitti)return;bitti=true;s.destroy();resolve(v);};
    s.setTimeout(timeoutMs);
    s.once("connect",()=>s.write(JSON.stringify({type:"get_addon_info",params:{}})));
    s.on("data",d=>{veri+=d;if(veri.length>65536)return bit({acik:false,sebep:"yanıt çok büyük"});
      let j;try{j=JSON.parse(veri);}catch{return;}
      if(!j||j.status!=="success")return bit({acik:false,sebep:"MCP protokol yanıtı başarısız"});
      const surum=j.result?.addon_version??j.result?.version,protokol=j.result?.protocol_version;
      if(protokol!==beklenen.protokol||!surumEsit(surum,beklenen.surum))
        return bit({acik:false,surum,protokol,sebep:"MCP eklentisi uyumsuz: sürüm "+JSON.stringify(surum)+" protokol "+protokol+", beklenen "+JSON.stringify(beklenen.surum)+" / "+beklenen.protokol});
      bit({acik:true,surum,protokol});});
    s.once("error",e=>bit({acik:false,sebep:e.code||e.message}));
    s.once("timeout",()=>bit({acik:false,sebep:"MCP yanıt vermedi"}));
    s.once("close",()=>bit({acik:false,sebep:"bağlantı yanıtsız kapandı"}));
  });
}
const mcpPortAcik=async(port)=>(await mcpSaglik(port)).acik; // geriye uyumlu ad; artık protokol yanıtına bağlı
function ayar(paket){
  const a={...(paket.tanim.blender||{}),...(paket.secenekler?.blender||{})};
  const ck=typeof a.cacheKok==="string"&&a.cacheKok.trim()?path.resolve(paket.proje,a.cacheKok):undefined;
  const mcp={surum:Array.isArray(a.mcpSurum)?a.mcpSurum:MCP_BEKLENEN.surum,protokol:Number.isInteger(a.mcpProtokol)?a.mcpProtokol:MCP_BEKLENEN.protokol};
  return {exe:a.yol||process.env.YT_BLENDER_EXE||"blender",port:Number(a.mcpPort??9876),cacheKok:ck,mcp};
}
const planOku=d=>oku(path.join(d,"plan.json"));
const onayYol=d=>path.join(d,"blender-onay.json");
const finalOnayYol=d=>path.join(d,"blender-final-onay.json");
const finalOnaySil=d=>fsp.rm(finalOnayYol(d),{force:true});
const snapshotYol=(d,imza)=>path.join(d,"blender-kilit",imza);
const mapYol=(d,imza,t)=>path.join(snapshotYol(d,imza),t+".json");
const provaKok=(d,imza)=>path.join(snapshotYol(d,imza),"prova");
const portKontrol=(port,beklenen)=>async p=>typeof port==="function"?{acik:!!(await port(p))}:mcpSaglik(p,{beklenen});
const provaAdi=(id,k)=>id+"_k"+String(k).padStart(4,"0")+".jpg";
/** Planın gerektirdiği prova kareleri (sahne × %15/%50/%85). Kayıt bu listeyle birebir eşleşmeli. */
function beklenenProvalar(plan){
  return sahneler(plan).flatMap(s=>[...new Set([.15,.5,.85].map(x=>1+Math.round((Math.round(s.sure*plan.fps)-1)*x)))]
    .map(k=>({id:s.id,k,dosya:provaAdi(s.id,k)})));
}
/** Görsel onay belirteci: kaynak imzası + beklenen prova kareleri + her karenin SHA-256'sı.
 *  Aynı kaynaktan yeniden üretilen farklı prova baytları farklı belirteç verir. */
const provaOnayImzasi=(imza,liste)=>hash({tur:"blender-prova-onayi",imza,provalar:liste.map(({id,k,dosya,sha})=>({id,k,dosya,sha}))});
/** Onaylı prova kareleri snapshot içinde; kayıtlı SHA-256 ile birebir aynı olmalı (eksik/değişmiş → hata). */
async function provaDogrula(d,imza,r,plan){
  const liste=r?.provaHashleri;
  if(!Array.isArray(liste)||!liste.length)throw Uyusmazlik("Blender prova kaydı eksik");
  const beklenen=beklenenProvalar(plan),gor=new Set();
  if(liste.length!==beklenen.length)throw Uyusmazlik("Blender prova kaydı eksik/fazla: "+liste.length+"/"+beklenen.length);
  for(const [i,x] of liste.entries()){
    const b=beklenen[i],anahtar=x?.id+"#"+x?.k;
    if(gor.has(anahtar)||gor.has(x?.dosya))throw Uyusmazlik("Blender prova kaydı tekrarlanıyor: "+anahtar);
    gor.add(anahtar);gor.add(x?.dosya);
    if(x?.id!==b.id||x.k!==b.k||x.dosya!==b.dosya||!/^[a-f0-9]{64}$/.test(x.sha||""))throw Uyusmazlik("Blender prova kaydı beklenen karelerle uyuşmuyor: "+b.dosya);
  }
  const raporlu=(r.rapor?.sahneler||[]).flatMap(s=>(s.provalar||[]).map(p=>s.id+"#"+p.k));
  if(JSON.stringify(raporlu)!==JSON.stringify(beklenen.map(b=>b.id+"#"+b.k)))throw Uyusmazlik("Blender prova kaydı raporla uyuşmuyor");
  const kok=provaKok(d,imza);
  for(const x of liste){
    if(typeof x.dosya!=="string"||path.isAbsolute(x.dosya)||x.dosya.includes(".."))throw Uyusmazlik("Blender prova yolu geçersiz");
    let h;try{h=await sha(await guvenli(kok,path.join(kok,x.dosya)));}catch(e){throw Uyusmazlik("Blender prova dosyası eksik: "+x.dosya);}
    if(h!==x.sha)throw Uyusmazlik("Blender prova dosyaları değişmiş: "+x.dosya);
  }
  return provaOnayImzasi(imza,liste);
}
async function snapshotDogrula(d,plan,imza,onizleme,beklenen){
  const snap=snapshotYol(d,imza);
  if(!fs.existsSync(snap))throw Uyusmazlik("Blender kilit kopyası yok");
  if(beklenen)for(const x of beklenen){let h;try{h=await sha(path.join(snap,x.ad));}catch{h=null;}if(h!==x.sha)throw Uyusmazlik("Blender kilit kopyası değişmiş: "+x.ad);}
  if((await girdiler(plan,snap,onizleme)).imza!==imza)throw Uyusmazlik("Blender kilit kopyası değişmiş");
}
async function durum(d,kok,paket,{port}={}){
  const plan=planOku(d),liste=niyetler(plan,kok);
  if(!liste.length)return {gerekli:false,sahneler:[]};
  const a=ayar(paket),saglik=await portKontrol(port,a.mcp)(a.port);
  let imza=null,hata=null,onay=null,provaGecerli=false;
  try{
    const onizleme=await onizlemeDogrulayici(paket,{});
    const g=await girdiler(plan,kok,onizleme);imza=g.imza;
    onay=fs.existsSync(onayYol(d))?oku(onayYol(d)):null;
    if(onay&&onay.imza!==imza)hata="Blender kaynakları prova/onaydan sonra değişti; yeniden prova gerekli";
    else if(onay){await snapshotDogrula(d,plan,imza,onizleme,g.dosyalar);
      if(await provaDogrula(d,imza,onay,plan)!==onay.onayImzasi)throw Uyusmazlik("Blender prova onay imzası uyuşmuyor");provaGecerli=true;}
  }catch(e){hata=e.message;}
  const gecerli=provaGecerli&&onay?.imza===imza;
  return {gerekli:true,blenderAcik:saglik.acik,mcp:saglik,port:a.port,kok,sahneler:liste.map(s=>({...s,manifestVar:fs.existsSync(s.manifest),blendVar:fs.existsSync(s.blend),previewVar:fs.existsSync(s.preview)})),
    imza,onayImzasi:gecerli?onay.onayImzasi:undefined,hazir:gecerli&&onay.onayli===true,provaHazir:gecerli,rapor:gecerli?onay.rapor:undefined,hata};
}
/** blendersahneleri: kurulacak sahne niyetleri ve dosya yolları (salt okunur; onay/imza hesabı yok). */
async function sahneBilgisi(d,kok,paket,{port}={}){
  const plan=planOku(d),liste=niyetler(plan,kok);
  if(!liste.length)return {gerekli:false,sahneler:[]};
  const a=ayar(paket),saglik=await portKontrol(port,a.mcp)(a.port);
  return {gerekli:true,blenderAcik:saglik.acik,mcp:saglik,port:a.port,kok,fps:plan.fps,
    sahneler:liste.map(s=>({...s,manifestVar:fs.existsSync(s.manifest),blendVar:fs.existsSync(s.blend),previewVar:fs.existsSync(s.preview)}))};
}
async function snapshot(d,kok,plan,g,onizleme){
  const hedef=snapshotYol(d,g.imza);
  await fsp.mkdir(path.dirname(hedef),{recursive:true});
  // Existing snapshot must still match every approved byte.
  if(fs.existsSync(hedef)){
    await snapshotDogrula(d,plan,g.imza,onizleme,g.dosyalar);
  }else{
    const tmp=await fsp.mkdtemp(hedef+".tmp-");
    try{
      for(const x of g.dosyalar){const src=await guvenli(kok,path.join(kok,x.ad)),dst=path.join(tmp,x.ad);await fsp.mkdir(path.dirname(dst),{recursive:true});await fsp.copyFile(src,dst);if(await sha(dst)!==x.sha)throw Uyusmazlik("Blender dosyası kopyalama sırasında değişti");}
      if((await girdiler(plan,tmp,onizleme)).imza!==g.imza)throw Uyusmazlik("Blender snapshot uyuşmuyor");
      await fsp.rename(tmp,hedef);
    }finally{await fsp.rm(tmp,{recursive:true,force:true});}
  }
  const ss=niyetler(plan,hedef);
  await yaz(mapYol(d,g.imza,"manifestler"),Object.fromEntries(ss.map(s=>[s.id,s.manifest])));
  await yaz(mapYol(d,g.imza,"onizlemeler"),Object.fromEntries(ss.map(s=>[s.id,s.preview])));
  return hedef;
}
/** Önizleme/preflight sonrası prova karelerini iş snapshot'ına kopyalar; kayıt göreli yol + SHA-256. */
async function provalariSakla(d,imza,plan,rapor,jpeg){
  const kok=provaKok(d,imza);
  const okunan=[],beklenen=beklenenProvalar(plan);
  for(const s of sahneler(plan)){
    const r=rapor.sahneler?.find(x=>x.id===s.id),p=r?.provalar,bk=beklenen.filter(x=>x.id===s.id).map(x=>x.k);
    if(!Array.isArray(p)||p.length!==bk.length||p.some((x,i)=>x.k!==bk[i]||typeof x.dosya!=="string"))throw Uyusmazlik("Blender prova kareleri eksik: "+s.id);
    for(const x of p){
      const b=await fsp.readFile(x.dosya),y=jpeg.jpegYapi(b);
      if(y.hata)throw Uyusmazlik("Blender prova JPEG geçersiz ("+y.hata+"): "+provaAdi(s.id,x.k));
      okunan.push({id:s.id,k:x.k,ad:provaAdi(s.id,x.k),b,yol:x.dosya});
    }
  }
  try{await jpeg.jpegCozDogrula(okunan.map(x=>({yol:x.yol,ad:x.ad,b:x.b})));}catch(e){throw Uyusmazlik(e.message);}
  await fsp.rm(kok,{recursive:true,force:true});await fsp.mkdir(kok,{recursive:true});
  const out=[];
  for(const x of okunan){await fsp.writeFile(path.join(kok,x.ad),x.b);out.push({id:x.id,k:x.k,dosya:x.ad,sha:createHash("sha256").update(x.b).digest("hex")});}
  return out;
}
async function kilitle(d,kok,paket,{onayImzasi,preflight,medya,onizleme,port}={}){
  const plan=planOku(d);
  if(!sahneler(plan).length)throw Uyusmazlik("Blender sahnesi yok");
  const a=ayar(paket);
  const saglik=await portKontrol(port,a.mcp)(a.port);
  if(!saglik.acik)throw Uyusmazlik("Blender açık değil veya MCP yanıt vermiyor ("+(saglik.sebep||"protokol yok")+")");
  onizleme=await onizlemeDogrulayici(paket,{onizleme});
  const g=await girdiler(plan,kok,onizleme);
  if(onayImzasi!==undefined){
    let r;try{r=oku(onayYol(d));}catch{throw Uyusmazlik("Blender prova kaydı yok; önce onay imzası olmadan kilitle");}
    // Görsel onay belirteci kaynak imzası DEĞİL: incelenen prova baytlarına bağlı (provaOnayImzasi).
    if(r.imza!==g.imza||!r.rapor?.ok||!r.rapor.provaUretildi||typeof r.onayImzasi!=="string"||onayImzasi!==r.onayImzasi)
      throw Uyusmazlik(onayImzasi===g.imza?"Blender prova onayı için kilitle yanıtındaki onayImzasi gerekli (kaynak imzası değil)":"Blender prova onayı eski/eksik");
    await kilitDogrula(d,kok,paket,g.imza,{onayGerekli:false,onizleme});
    await yaz(onayYol(d),{...r,onayli:true});
    return {hazir:true,imza:g.imza,onayImzasi:r.onayImzasi,rapor:r.rapor};
  }
  await fsp.rm(onayYol(d),{force:true});
  await finalOnaySil(d);
  await snapshot(d,kok,plan,g,onizleme);
  preflight=preflight||(await araclar(paket,"blender-preflight.mjs")).blenderPreflight;
  medya=medya||(await araclar(paket,"blender-medya.mjs")).blenderMedyaHazirla;
  const ck=a.cacheKok?{cacheKok:a.cacheKok}:{};
  // Validate viewport coverage before expensive proof; preview only, never Eevee final.
  let v;
  try{v=await medya(plan,{profil:"taslak",haritaYolu:mapYol(d,g.imza,"onizlemeler"),publicKok:path.join(paket.proje,"public"),...ck});}
  catch(e){throw girdiHatasi(e,kok);}
  await v.temizle();
  const guvenliAlanlar=paket.tanim.renderProfilleri?.taslak?.tarama?.storyboardQc?.guvenliAlanlar||[];
  const ham=await preflight(plan,{haritaYolu:mapYol(d,g.imza,"manifestler"),blender:a.exe,guvenliAlanlar,prova:true,...ck});
  if(!ham.ok||!ham.provaUretildi)return {hazir:false,rapor:ham};
  const rapor=JSON.parse(JSON.stringify(ham));
  if((await girdiler(planOku(d),kok,onizleme)).imza!==g.imza)throw Uyusmazlik("Blender kaynakları prova sırasında değişti");
  const provalar=await provalariSakla(d,g.imza,plan,rapor,await araclar(paket,"blender-jpeg.mjs"));
  const provaOnay=provaOnayImzasi(g.imza,provalar);
  // Görsel inceleme snapshot'taki kopyalardan yapılır; rapor da onları gösterir.
  const kokP=provaKok(d,g.imza);
  for(const s of rapor.sahneler||[])for(const x of s.provalar||[])x.dosya=path.join(kokP,s.id+"_k"+String(x.k).padStart(4,"0")+".jpg");
  await yaz(onayYol(d),{imza:g.imza,onayli:false,rapor,provaHashleri:provalar,onayImzasi:provaOnay});
  return {hazir:false,provaHazir:true,imza:g.imza,onayImzasi:provaOnay,rapor,not:"Prova JPEG dosyalarını görsel olarak incele; temizse onayImzasi değerini onay_imzasi olarak ver."};
}
async function kilitDogrula(d,kok,paket,imza,{onayGerekli=true,onizleme}={}){
  const plan=planOku(d);
  if(!sahneler(plan).length)return null;
  onizleme=await onizlemeDogrulayici(paket,{onizleme});
  let r;try{r=oku(onayYol(d));}catch{throw Uyusmazlik("Blender kurulumu/onayı güncel değil");}
  const g=await girdiler(plan,kok,onizleme);
  if(!imza||imza!==g.imza||r.imza!==g.imza||onayGerekli&&r.onayli!==true||!r.rapor?.ok||!r.rapor.provaUretildi)throw Uyusmazlik("Blender kurulumu/onayı güncel değil");
  await snapshotDogrula(d,plan,imza,onizleme,g.dosyalar);
  if(await provaDogrula(d,imza,r,plan)!==r.onayImzasi)throw Uyusmazlik("Blender prova onay imzası uyuşmuyor");
  // Map paths are generated, never accept user-selected paths. Recreate on validation.
  await snapshot(d,kok,plan,g,onizleme);
  return {imza,manifestler:mapYol(d,imza,"manifestler"),onizlemeler:mapYol(d,imza,"onizlemeler"),exe:ayar(paket).exe,cacheKok:ayar(paket).cacheKok};
}
// Helper-side receipt: a proof approval alone never permits a full Eevee final.
const videoShaOku=async p=>{try{return await sha(p);}catch(e){if(e.code==="ENOENT")return null;throw e;}};
async function taslakOnayla(d,kok,paket,{imza,girdiImzasi,revizyon,videoSha:izlenen},sonuc){
  await kilitDogrula(d,kok,paket,imza);
  if(!revizyon||!girdiImzasi||sonuc?.asama!=="bitti"||sonuc.profil!=="taslak"||
    sonuc.blenderImza!==imza||sonuc.girdiImzasi!==girdiImzasi||sonuc.revizyon!==revizyon||
    sonuc.rapor?.ok!==true||sonuc.rapor?.tamamlandi!==true||!sonuc.video||!fs.existsSync(sonuc.video))
    throw Uyusmazlik("Blender taslak video onayı için güncel ve temiz taslak gerekli");
  // QC'den geçen içerik = kullanıcının onayladığı içerik: aynı yolda değişen MP4 kabul edilmez.
  if(!/^[a-f0-9]{64}$/.test(sonuc.videoSha||""))throw Uyusmazlik("Blender taslak videosunun QC içerik imzası yok; taslağı yeniden üret");
  if(await videoShaOku(sonuc.video)!==sonuc.videoSha)throw Uyusmazlik("Blender taslak videosu QC'den sonra değişmiş");
  if(izlenen!==undefined&&izlenen!==sonuc.videoSha)throw Uyusmazlik("onaylanan taslak videosu QC yapılan dosya değil");
  await yaz(finalOnayYol(d),{imza,girdiImzasi,revizyon,video:sonuc.video,videoSha:sonuc.videoSha});
}
async function finalDogrula(d,{imza,girdiImzasi}){
  let r;try{r=oku(finalOnayYol(d));}catch{throw Uyusmazlik("Blender final için taslak video onayı gerekli");}
  if(!imza||!girdiImzasi||r.imza!==imza||r.girdiImzasi!==girdiImzasi||!r.revizyon)throw Uyusmazlik("Blender taslak video onayı eski");
  if(!r.video||!/^[a-f0-9]{64}$/.test(r.videoSha||""))throw Uyusmazlik("Blender taslak video onayı içerik imzası taşımıyor; yeniden onayla");
  const h=await videoShaOku(r.video);
  if(h===null)throw Uyusmazlik("onaylı Blender taslak videosu bulunamadı");
  if(h!==r.videoSha)throw Uyusmazlik("onaylı Blender taslak videosu onaydan sonra değişmiş");
  return r;
}
function cli(k,profil){
  if(!k)return [];
  if(profil==="preflight")return ["--blender-manifestler",k.manifestler,"--blender-onizlemeler",k.onizlemeler,"--blender",k.exe];
  if(profil==="kare")return ["--profil","taslak","--blender-onizlemeler",k.onizlemeler,"--blender",k.exe];
  return [profil==="final"?"--blender-manifestler":"--blender-onizlemeler",profil==="final"?k.manifestler:k.onizlemeler,"--blender",k.exe];
}
module.exports={sahneler,niyetler,girdiler,durum,sahneBilgisi,kilitle,kilitDogrula,cli,mcpPortAcik,mcpSaglik,MCP_BEKLENEN,taslakOnayla,finalDogrula,finalOnaySil,ayar,beklenenProvalar,provaOnayImzasi};
