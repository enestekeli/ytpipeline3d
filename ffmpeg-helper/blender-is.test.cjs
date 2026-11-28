const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("fs/promises");
const path=require("path");
const os=require("os");
const net=require("net");
const {createHash}=require("crypto");
const b=require("./blender-is.js");
const hash=v=>createHash("sha256").update(v).digest("hex");
const {execFileSync}=require("child_process");
// Gerçek JPEG fixture: boyut başına bir kez FFmpeg ile üretilir (piksel verisi çözülebilir).
// ek baytlar geçerli bir COM segmentine yazılır: içerik/hash benzersiz olur, görüntü çözülebilir kalır.
const _jpgTaban=new Map();
const jpg=(w=640,h=360,ek=[])=>{
  const k=w+'x'+h;
  if(!_jpgTaban.has(k))_jpgTaban.set(k,execFileSync(process.env.FFMPEG||'ffmpeg',['-v','error','-f','lavfi','-i','color=c=gray:s='+k,'-frames:v','1','-f','image2pipe','-c:v','mjpeg','-'],{maxBuffer:64<<20}));
  const t=_jpgTaban.get(k),c=Buffer.from(ek.map(x=>x&255));
  return Buffer.concat([t.subarray(0,2),Buffer.from([255,254,(c.length+2)>>8,(c.length+2)&255]),c,t.subarray(2)]);
};
// Yalnız başlık (SOF/EOI) taşıyan, piksel verisi olmayan kabuk: reddedilmeli.
const jpgKabuk=(w,h)=>Buffer.from([255,216,255,192,0,17,8,h>>8,h&255,w>>8,w&255,3,1,34,0,2,17,1,3,17,1,255,217]);
const yaz=(p,v)=>fs.writeFile(p,JSON.stringify(v));
const PROJE=path.resolve(__dirname,"..","pilot-animasyon");
const {ortamAyari}=require("./ortam.js");
// Tarama verisi bozulmuş JPEG: başlık/yapı geçer, gerçek çözme düşmeli.
const jpgBozuk=(w,h)=>{const x=Buffer.from(jpg(w,h,[42]));const s=x.indexOf(Buffer.from([255,218]));const L=x.readUInt16BE(s+2);for(let i=s+2+L+8;i<x.length-2;i++)x[i]=(i*37)&0xfe;return x;};
const capa={x:10,y:20,gorunur:true,derinlik:3};
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"blender-is-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const d=path.join(root,"job"),kok=path.join(root,"blender");await fs.mkdir(d);await fs.mkdir(kok);
 const plan={fps:30,sahneler:[{id:"s1",tip:"blender",sure:1,p:{sahne:{parcalar:[{id:"a",parca:"water_heater"}]},kamera:[{t:0}],etiketler:[{n:"a.valf",t:0,metin:"Valve"}]}}]};
 await yaz(path.join(d,"plan.json"),plan);
 const n=b.niyetler(plan,kok)[0];await fs.mkdir(path.dirname(n.preview));
 const blend=Buffer.from("fake locked blend");await fs.writeFile(n.blend,blend);
 const m={surum:1,blend:"s1.blend",sha256:hash(blend),niyetSha:n.niyetSha,fps:30,bas:1,son:30,capalar:{"a.valf":{nesne:"a"}}};await yaz(n.manifest,m);
 const preview={surum:1,manifestSha:hash(await fs.readFile(n.manifest)),fps:30,genislik:640,yukseklik:360,bas:1,son:30,
  kareler:[{k:1,dosya:"pb1.jpg",capalar:{"a.valf":capa}},{k:16,dosya:"pb16.jpg",capalar:{"a.valf":capa}}]};
 await yaz(n.preview,preview);
 const img=path.join(path.dirname(n.preview),"pb16.jpg");
 await fs.writeFile(path.join(path.dirname(n.preview),"pb1.jpg"),jpg());await fs.writeFile(img,jpg());
 const provalar=[];for(const k of [5,16,26]){const dosya=path.join(root,"p"+k+".jpg");await fs.writeFile(dosya,jpg(1920,1080));provalar.push({k,dosya});}
 const paket={proje:PROJE,tanim:{blender:{mcpPort:9876}},secenekler:{}};
 let calls=[];
 const opts={port:async()=>true,medya:async(p,o)=>{assert.equal(o.profil,"taslak");calls.push("viewport");return {temizle:async()=>{}};},preflight:async(p,o)=>{assert.equal(o.prova,true);calls.push("metadata+proof");return {ok:true,provaUretildi:true,sahneler:[{id:"s1",provalar}]};}};
 const prova=()=>b.kilitle(d,kok,paket,opts);
 // Görsel onay belirteci prova kilitle yanıtının onayImzasi'sıdır (kaynak imzası değil).
 const onay=belirtec=>b.kilitle(d,kok,paket,{...opts,onayImzasi:belirtec});
 const onayKaydi=()=>path.join(d,"blender-onay.json");
 const dogrula=imza=>b.kilitDogrula(d,kok,paket,imza);
 const snapProva=imza=>path.join(d,"blender-kilit",imza,"prova","s1_k0005.jpg");
 return {root,d,kok,plan,n,m,preview,img,provalar,paket,opts,calls,prova,onay,dogrula,snapProva,onayKaydi};
}
test("missing files or closed MCP fail before proof",async t=>{
 const f=await fixture(t);
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,port:async()=>false}),/Blender açık değil/);
 await fs.rm(f.n.blend);await assert.rejects(f.prova(),e=>e.kod===409&&/Blender dosyası eksik: s1\.blend/.test(e.message));assert.deepEqual(f.calls,[]);
});
test("two-stage lock; viewport-only and final maps are distinct",async t=>{
 const f=await fixture(t),p=await f.prova();assert.equal(p.hazir,false);assert.equal(p.provaHazir,true);
 await assert.rejects(f.dogrula(p.imza),/güncel değil/);assert.deepEqual(f.calls,["viewport","metadata+proof"]);
 // Prova kareleri iş snapshot'ında, rapor da onları gösteriyor.
 assert.equal(p.rapor.sahneler[0].provalar[0].dosya,f.snapProva(p.imza));
 assert.match(p.onayImzasi,/^[a-f0-9]{64}$/);assert.notEqual(p.onayImzasi,p.imza);
 const a=await f.onay(p.onayImzasi);assert.equal(a.hazir,true);assert.equal(a.onayImzasi,p.onayImzasi);
 const k=await f.dogrula(p.imza);assert.deepEqual(b.cli(k,"taslak"),["--blender-onizlemeler",k.onizlemeler,"--blender",k.exe]);assert.deepEqual(b.cli(k,"final"),["--blender-manifestler",k.manifestler,"--blender",k.exe]);
 assert.equal((await b.durum(f.d,f.kok,f.paket,{port:async()=>false})).hazir,true);
});
test("changed blend, viewport, plan and snapshot are rejected",async t=>{
 const f=await fixture(t),p=await f.prova();await f.onay(p.onayImzasi);
 await fs.writeFile(f.n.blend,"changed");await assert.rejects(f.dogrula(p.imza),/blend değişmiş/);
 await fs.writeFile(f.n.blend,"fake locked blend");await fs.writeFile(f.img,jpg(640,360,[1]));await assert.rejects(f.dogrula(p.imza),/güncel değil/);
 await fs.writeFile(f.img,jpg());f.plan.sahneler[0].p.etiketler[0].metin="Other";await yaz(path.join(f.d,"plan.json"),f.plan);await assert.rejects(f.dogrula(p.imza),/güncel değil/);
 f.plan.sahneler[0].p.etiketler[0].metin="Valve";await yaz(path.join(f.d,"plan.json"),f.plan);
 const k=await f.dogrula(p.imza);const map=JSON.parse(await fs.readFile(k.manifestler,"utf8"));await fs.writeFile(path.join(path.dirname(map.s1),"s1.blend"),"tampered");
 await assert.rejects(f.dogrula(p.imza),/kilit kopyası değişmiş: s1\.blend/);
 // durum() bozuk snapshot'ta hazır demez
 const dur=await b.durum(f.d,f.kok,f.paket,{port:async()=>true});assert.equal(dur.hazir,false);assert.equal(dur.provaHazir,false);assert.match(dur.hata,/kilit kopyası değişmiş/);
});
test("stale manifest, old preview, traversal and invalid IDs rejected",async t=>{
 const f=await fixture(t);await yaz(f.n.manifest,{...f.m,niyetSha:"bad"});await assert.rejects(f.prova(),/eski niyet/);
 await yaz(f.n.manifest,f.m);await yaz(f.n.preview,{...f.preview,manifestSha:"bad"});await assert.rejects(f.prova(),/viewport eski/);
 await yaz(f.n.preview,{...f.preview,kareler:[{...f.preview.kareler[0],dosya:"../outside.jpg"},f.preview.kareler[1]]});await assert.rejects(f.prova(),/JPEG adı/);
 assert.throws(()=>b.niyetler({fps:30,sahneler:[{id:"../x",tip:"blender",sure:1}]},f.kok),/ID/);
});
test("preview real resolution, coverage and anchors are validated before signing",async t=>{
 const f=await fixture(t);
 // Faz 10D T11 FAIL vakası: geçerli ama yanlış çözünürlüklü JPEG
 await fs.writeFile(f.img,jpg(320,180));
 await assert.rejects(f.prova(),e=>e.kod===409&&/çözünürlüğü 320x180, beklenen 640x360/.test(e.message));
 assert.equal((await b.durum(f.d,f.kok,f.paket,{port:async()=>true})).imza,null);
 await fs.writeFile(f.img,Buffer.from("not a jpeg"));await assert.rejects(f.prova(),/JPEG geçersiz/);
 await fs.writeFile(f.img,jpg());
 await yaz(f.n.preview,{...f.preview,kareler:[f.preview.kareler[0]]});await assert.rejects(f.prova(),/kapsam/);
 await yaz(f.n.preview,{...f.preview,kareler:f.preview.kareler.map(k=>({...k,capalar:{"b.yok":capa}}))});await assert.rejects(f.prova(),/çapa/);
 await yaz(f.n.preview,f.preview);assert.equal((await f.prova()).provaHazir,true);
});
test("failed metadata and tampered proof cannot be approved",async t=>{
 const f=await fixture(t);let p=await f.prova();
 await fs.writeFile(f.snapProva(p.imza),jpg(1920,1080,[3]));
 await assert.rejects(f.onay(p.onayImzasi),e=>e.kod===409&&/prova dosyaları değişmiş/.test(e.message));
 const fail=await b.kilitle(f.d,f.kok,f.paket,{...f.opts,preflight:async()=>({ok:false,provaUretildi:false})});
 assert.equal(fail.hazir,false);await assert.rejects(f.dogrula(p.imza),/güncel değil/);
});
test("proof changed or deleted after approval invalidates the approval",async t=>{
 // Faz 10D T10 FAIL vakası
 const f=await fixture(t),p=await f.prova();await f.onay(p.onayImzasi);await f.dogrula(p.imza);
 const yol=f.snapProva(p.imza),asil=await fs.readFile(yol);
 await fs.writeFile(yol,jpg(1920,1080,[7]));
 await assert.rejects(f.dogrula(p.imza),/prova dosyaları değişmiş/);
 let dur=await b.durum(f.d,f.kok,f.paket,{port:async()=>true});assert.equal(dur.hazir,false);
 await fs.rm(yol);await assert.rejects(f.dogrula(p.imza),/prova dosyası eksik/);
 dur=await b.durum(f.d,f.kok,f.paket,{port:async()=>true});assert.equal(dur.hazir,false);
 await fs.writeFile(yol,asil);assert.equal((await f.dogrula(p.imza)).imza,p.imza);
 // asıl (cache) prova kopyasının değişmesi onaylı snapshot'ı etkilemez
 await fs.writeFile(f.provalar[0].dosya,jpg(1920,1080,[9]));assert.equal((await f.dogrula(p.imza)).imza,p.imza);
 // render cache'indeki prova kaynakları tamamen silinse de snapshot'taki onaylı provalar geçerli kalır
 for(const x of f.provalar)await fs.rm(x.dosya);
 assert.equal((await f.dogrula(p.imza)).imza,p.imza);
 const dur2=await b.durum(f.d,f.kok,f.paket,{port:async()=>true});assert.equal(dur2.hazir,true);assert.equal(dur2.onayImzasi,p.onayImzasi);
});
test("Faz 10D.2 P1: A provası için verilen belirteç B provasını onaylayamaz",async t=>{
 const f=await fixture(t),a=await f.prova();
 // Aynı kaynaklar, farklı prova baytları (Eevee deterministik değil): kaynak imzası aynı, belirteç farklı
 for(const x of f.provalar)await fs.writeFile(x.dosya,jpg(1920,1080,[x.k,77]));
 const bb=await f.prova();
 assert.equal(bb.imza,a.imza);assert.notEqual(bb.onayImzasi,a.onayImzasi);
 await assert.rejects(f.onay(a.onayImzasi),e=>e.kod===409&&/prova onayı eski/.test(e.message));
 // eski sözleşme: kaynak imzası onay belirteci olarak kabul edilmez
 await assert.rejects(f.onay(a.imza),e=>e.kod===409&&/kaynak imzası değil/.test(e.message));
 assert.equal((await b.durum(f.d,f.kok,f.paket,{port:async()=>true})).hazir,false);
 assert.equal((await f.onay(bb.onayImzasi)).hazir,true);
 // onay kaydındaki belirteç elle değiştirilirse onay geçersiz
 const r=JSON.parse(await fs.readFile(f.onayKaydi(),"utf8"));await yaz(f.onayKaydi(),{...r,onayImzasi:"0".repeat(64)});
 await assert.rejects(f.dogrula(bb.imza),/prova onay imzası uyuşmuyor/);
});
test("Faz 10D.2 P2: eksik, tekrarlanan ya da raporla uyuşmayan prova kaydı reddedilir",async t=>{
 const f=await fixture(t),p=await f.prova();
 const asil=JSON.parse(await fs.readFile(f.onayKaydi(),"utf8"));
 const dene=async(degistir,re)=>{const r=JSON.parse(JSON.stringify(asil));degistir(r);await yaz(f.onayKaydi(),r);
  await assert.rejects(f.onay(p.onayImzasi),e=>e.kod===409&&re.test(e.message));
  assert.equal((await b.durum(f.d,f.kok,f.paket,{port:async()=>true})).provaHazir,false);};
 await dene(r=>r.provaHashleri.splice(1,2),/eksik\/fazla: 1\/3/);
 await dene(r=>{r.provaHashleri[2]={...r.provaHashleri[0]};},/tekrarlanıyor/);
 await dene(r=>{r.provaHashleri[1]={...r.provaHashleri[1],k:17};},/beklenen karelerle uyuşmuyor/);
 await dene(r=>{r.provaHashleri[1]={...r.provaHashleri[1],dosya:"s1_k0099.jpg"};},/beklenen karelerle uyuşmuyor/);
 await dene(r=>{r.rapor.sahneler[0].provalar.pop();},/raporla uyuşmuyor/);
 await yaz(f.onayKaydi(),asil);assert.equal((await f.onay(p.onayImzasi)).hazir,true);
 // preflight eksik prova dönerse saklama aşamasında reddedilir
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,preflight:async()=>({ok:true,provaUretildi:true,sahneler:[{id:"s1",provalar:f.provalar.slice(0,2)}]})}),/prova kareleri eksik/);
});
test("Faz 10D.2 P2: başlığı geçerli, piksel verisi olmayan ya da çözülemeyen JPEG reddedilir",async t=>{
 const f=await fixture(t);
 await fs.writeFile(f.img,jpgKabuk(640,360));
 await assert.rejects(f.prova(),e=>e.kod===409&&/JPEG geçersiz \(JPEG tarama verisi yok\)/.test(e.message));
 await fs.writeFile(f.img,jpgBozuk(640,360));
 await assert.rejects(f.prova(),e=>e.kod===409&&/JPEG çözülemedi/.test(e.message));
 await fs.writeFile(f.img,jpg());
 // prova karesi kabuksa saklanmaz
 await fs.writeFile(f.provalar[1].dosya,jpgKabuk(1920,1080));
 await assert.rejects(f.prova(),e=>e.kod===409&&/prova JPEG geçersiz/.test(e.message));
 await fs.writeFile(f.provalar[1].dosya,jpgBozuk(1920,1080));
 await assert.rejects(f.prova(),e=>e.kod===409&&/çözülemedi/.test(e.message));
});
test("medya katmanının iç hataları 409 değil (500), girdi hataları 409",async t=>{
 const f=await fixture(t);
 const ic=Object.assign(new Error("EACCES: permission denied, open 'C:\\x'"),{code:"EACCES"});
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,medya:async()=>{throw ic;}}),e=>e===ic&&e.kod===undefined);
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,medya:async()=>{throw new Error("Blender kare sırası/çapa kapsamı geçersiz");}}),e=>e.kod===409);
 const disari=Object.assign(new Error("ENOENT"),{code:"ENOENT",path:path.join(os.tmpdir(),"baska-yer","x.jpg")});
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,medya:async()=>{throw disari;}}),e=>e.kod===undefined);
});
test("final requires a separate current clean draft video receipt",async t=>{
 const f=await fixture(t),p=await f.prova();await f.onay(p.onayImzasi);
 const on={imza:p.imza,girdiImzasi:"input-1",revizyon:"rev-1"};
 await assert.rejects(b.finalDogrula(f.d,on),e=>e.kod===409&&/taslak video onayı gerekli/.test(e.message));
 const video=path.join(f.root,"draft.mp4");await fs.writeFile(video,"test");
 const r={asama:"bitti",profil:"taslak",blenderImza:p.imza,girdiImzasi:on.girdiImzasi,revizyon:on.revizyon,video,videoSha:hash("test"),rapor:{ok:true,tamamlandi:true}};
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,{...r,profil:"final"}),/güncel ve temiz/);
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,{...r,rapor:{ok:false,tamamlandi:true}}),/güncel ve temiz/);
 await b.taslakOnayla(f.d,f.kok,f.paket,on,r);assert.equal((await b.finalDogrula(f.d,on)).revizyon,"rev-1");
 await assert.rejects(b.finalDogrula(f.d,{...on,girdiImzasi:"other"}),/onayı eski/);
 await f.prova();await assert.rejects(b.finalDogrula(f.d,on),/onayı gerekli/);
});
test("Faz 10D.2 P1: taslak MP4 içeriği QC ve kullanıcı onayına bağlı; aynı yolda değişen video reddedilir",async t=>{
 const f=await fixture(t),p=await f.prova();await f.onay(p.onayImzasi);
 const on={imza:p.imza,girdiImzasi:"input-1",revizyon:"rev-1"};
 const video=path.join(f.root,"draft.mp4");await fs.writeFile(video,"QC yapılan taslak");
 const r={asama:"bitti",profil:"taslak",blenderImza:p.imza,girdiImzasi:on.girdiImzasi,revizyon:on.revizyon,video,videoSha:hash("QC yapılan taslak"),rapor:{ok:true,tamamlandi:true}};
 // QC kaydında içerik imzası yoksa (eski durum dosyası) onay verilmez
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,{...r,videoSha:undefined}),e=>e.kod===409&&/QC içerik imzası yok/.test(e.message));
 // QC sonrası aynı yolda değiştirilmiş MP4
 await fs.writeFile(video,"sonradan değişen");
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,r),e=>e.kod===409&&/QC'den sonra değişmiş/.test(e.message));
 await fs.writeFile(video,"QC yapılan taslak");
 // kullanıcının izlediği dosyanın imzası verildiyse eşleşmeli
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,{...on,videoSha:hash("başka")},r),/QC yapılan dosya değil/);
 await b.taslakOnayla(f.d,f.kok,f.paket,{...on,videoSha:r.videoSha},r);
 const kayit=JSON.parse(await fs.readFile(path.join(f.d,"blender-final-onay.json"),"utf8"));
 assert.equal(kayit.videoSha,r.videoSha);assert.equal(kayit.video,video);
 assert.equal((await b.finalDogrula(f.d,on)).videoSha,r.videoSha);
 // onaydan sonra taslak değişirse ya da silinirse final yetkisi düşer
 await fs.writeFile(video,"onaydan sonra değişti");
 await assert.rejects(b.finalDogrula(f.d,on),e=>e.kod===409&&/onaydan sonra değişmiş/.test(e.message));
 await fs.rm(video);
 await assert.rejects(b.finalDogrula(f.d,on),e=>e.kod===409&&/bulunamadı/.test(e.message));
 // içerik imzası taşımayan eski final onay kaydı kabul edilmez
 await yaz(path.join(f.d,"blender-final-onay.json"),{imza:on.imza,girdiImzasi:on.girdiImzasi,revizyon:on.revizyon});
 await assert.rejects(b.finalDogrula(f.d,on),/içerik imzası taşımıyor/);
});
test("sahneBilgisi is read-only intent listing without approval fields",async t=>{
 const f=await fixture(t);const s=await b.sahneBilgisi(f.d,f.kok,f.paket,{port:async()=>true});
 assert.equal(s.gerekli,true);assert.equal(s.sahneler[0].id,"s1");assert.equal(s.sahneler[0].niyetSha,f.n.niyetSha);
 assert.equal("imza" in s,false);assert.equal("hazir" in s,false);
});
test("cacheKok comes from package settings relative to project; default unset",()=>{
 assert.equal(b.ayar({proje:PROJE,tanim:{},secenekler:{}}).cacheKok,undefined);
 assert.equal(b.ayar({proje:PROJE,tanim:{blender:{cacheKok:"../blender/local/test-cache"}},secenekler:{}}).cacheKok,path.resolve(PROJE,"../blender/local/test-cache"));
});
async function sunucu(t,cevap){
 const s=net.createServer(c=>{c.on("data",()=>{if(cevap!==null)c.end(cevap);});});
 await new Promise(r=>s.listen(0,"127.0.0.1",r));t.after(()=>s.close());return s.address().port;
}
test("MCP health needs a real protocol answer, not just an open port",async t=>{
 const ok=await sunucu(t,JSON.stringify({status:"success",result:{addon_version:[2,0],protocol_version:16}}));
 const r=await b.mcpSaglik(ok);assert.equal(r.acik,true);assert.equal(r.protokol,16);
 const yanlis=await sunucu(t,JSON.stringify({status:"error",message:"x"}));assert.equal((await b.mcpSaglik(yanlis)).acik,false);
 const sessiz=await sunucu(t,null);assert.equal((await b.mcpSaglik(sessiz,{timeoutMs:300})).acik,false);
 const cop=await sunucu(t,"HTTP/1.1 200 OK\r\n\r\n");assert.equal((await b.mcpPortAcik(cop)),false);
 assert.equal((await b.mcpSaglik(1)).acik,false);
});
test("Faz 10D.2 P2: yanlış MCP protokolü veya eklenti sürümü reddedilir (kimlik doğrulama değildir)",async t=>{
 const cevap=(surum,protokol)=>JSON.stringify({status:"success",result:{addon_version:surum,protocol_version:protokol}});
 const p15=await sunucu(t,cevap([2,0],15));let r=await b.mcpSaglik(p15);
 assert.equal(r.acik,false);assert.equal(r.protokol,15);assert.match(r.sebep,/uyumsuz.*beklenen \[2,0\] \/ 16/);
 const s19=await sunucu(t,cevap([1,9],16));assert.equal((await b.mcpSaglik(s19)).acik,false);
 const bos=await sunucu(t,JSON.stringify({status:"success",result:{}}));assert.equal((await b.mcpSaglik(bos)).acik,false);
 const yeni=await sunucu(t,cevap([2,0,1],16));assert.equal((await b.mcpSaglik(yeni)).acik,true);
 // beklenen değerler paket ayarından değiştirilebilir (eklenti güncellemesi + yeniden doğrulama sonrası)
 const a=b.ayar({proje:PROJE,tanim:{blender:{mcpProtokol:15}},secenekler:{}});assert.deepEqual(a.mcp,{surum:[2,0],protokol:15});
 assert.equal((await b.mcpSaglik(p15,{beklenen:a.mcp})).acik,true);
 assert.deepEqual(b.MCP_BEKLENEN,{surum:[2,0],protokol:16});
});
test("Faz 10D.2 P2: test helper profili paket ayarı olmadan ayrı cache ve çıktı kökü kullanır",()=>{
 const o={homedir:path.join(os.tmpdir(),"ev"),platform:"win32",tmpdir:os.tmpdir(),dirname:__dirname,varMi:()=>true};
 // üretim varsayılanı korunur
 const u=ortamAyari({PORT:"8766"},o);
 assert.equal(u.test,false);assert.equal(u.blenderCache,null);assert.equal(u.ciktiDir,path.join(o.homedir,"Downloads","yt-pipeline"));assert.equal(u.yuklemeDir,"C:\\ytp");
 // test profili: her şey test kökü altında
 const kok=path.join(os.tmpdir(),"yt-test-kok"),tst=ortamAyari({PORT:"8771",YT_TEST_KOK:kok},o);
 assert.equal(tst.test,true);assert.equal(tst.ciktiDir,path.join(kok,"cikti"));assert.equal(tst.yuklemeDir,kok);assert.equal(tst.blenderCache,path.join(kok,"blender-cache"));
 // açık değerler önceliklidir
 const acik=ortamAyari({PORT:"8771",YT_TEST_KOK:kok,YUKLEME_DIR:"Y",CIKTI_DIR:path.join(kok,"c2"),YT_BLENDER_CACHE:path.join(kok,"bc2")},o);
 assert.equal(acik.yuklemeDir,"Y");assert.equal(acik.ciktiDir,path.join(kok,"c2"));assert.equal(acik.blenderCache,path.join(kok,"bc2"));
 // test profili üretim portlarında açılamaz
 assert.throws(()=>ortamAyari({PORT:"8766",YT_TEST_KOK:kok},o),/üretim portunda/);
 assert.throws(()=>ortamAyari({PORT:"8768",YT_TEST_KOK:kok},o),/üretim portunda/);
 // paket cacheKok yoksa helper alt süreçlere cache kökü vermez → süreç ortamındaki YT_BLENDER_CACHE geçerli olur
 assert.equal(b.ayar({proje:PROJE,tanim:{},secenekler:{}}).cacheKok,undefined);
});
