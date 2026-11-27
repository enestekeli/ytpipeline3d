const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("fs/promises");
const path=require("path");
const os=require("os");
const {createHash}=require("crypto");
const b=require("./blender-is.js");
const hash=v=>createHash("sha256").update(v).digest("hex");
const jpg=Buffer.from([255,216,1,2,255,217]);
const yaz=(p,v)=>fs.writeFile(p,JSON.stringify(v));
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"blender-is-"));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const d=path.join(root,"job"),kok=path.join(root,"blender");await fs.mkdir(d);await fs.mkdir(kok);
 const plan={fps:30,sahneler:[{id:"s1",tip:"blender",sure:1,p:{sahne:{parcalar:[{id:"a",parca:"water_heater"}]},kamera:[{t:0}],etiketler:[{n:"a.valf",t:0,metin:"Valve"}]}}]};
 await yaz(path.join(d,"plan.json"),plan);
 const n=b.niyetler(plan,kok)[0];await fs.mkdir(path.dirname(n.preview));
 const blend=Buffer.from("fake locked blend");await fs.writeFile(n.blend,blend);
 const m={surum:1,blend:"s1.blend",sha256:hash(blend),niyetSha:n.niyetSha,fps:30,bas:1,son:30,capalar:{"a.valf":{nesne:"a"}}};await yaz(n.manifest,m);
 const preview={surum:1,manifestSha:hash(await fs.readFile(n.manifest)),fps:30,bas:1,son:30,kareler:[{k:1,dosya:"pb.jpg"}]};await yaz(n.preview,preview);const img=path.join(path.dirname(n.preview),"pb.jpg");await fs.writeFile(img,jpg);
 const provalar=[];for(const k of [5,16,26]){const dosya=path.join(root,"p"+k+".jpg");await fs.writeFile(dosya,jpg);provalar.push({k,dosya});}
 const paket={proje:root,tanim:{blender:{mcpPort:9876}},secenekler:{}};
 let calls=[];
 const opts={port:async()=>true,medya:async(p,o)=>{assert.equal(o.profil,"taslak");calls.push("viewport");return {temizle:async()=>{}};},preflight:async(p,o)=>{assert.equal(o.prova,true);calls.push("metadata+proof");return {ok:true,provaUretildi:true,sahneler:[{id:"s1",provalar}]};}};
 const prova=()=>b.kilitle(d,kok,paket,opts);
 const onay=imza=>b.kilitle(d,kok,paket,{...opts,onayImzasi:imza});
 const dogrula=imza=>b.kilitDogrula(d,kok,paket,imza);
 return {root,d,kok,plan,n,m,preview,img,provalar,paket,opts,calls,prova,onay,dogrula};
}
test("missing files or closed MCP fail before proof",async t=>{
 const f=await fixture(t);
 await assert.rejects(b.kilitle(f.d,f.kok,f.paket,{...f.opts,port:async()=>false}),/Blender açık değil/);
 await fs.rm(f.n.blend);await assert.rejects(f.prova(),/ENOENT/);assert.deepEqual(f.calls,[]);
});
test("two-stage lock; viewport-only and final maps are distinct",async t=>{
 const f=await fixture(t),p=await f.prova();assert.equal(p.hazir,false);assert.equal(p.provaHazir,true);
 await assert.rejects(f.dogrula(p.imza),/güncel değil/);assert.deepEqual(f.calls,["viewport","metadata+proof"]);
 const a=await f.onay(p.imza);assert.equal(a.hazir,true);
 const k=await f.dogrula(p.imza);assert.deepEqual(b.cli(k,"taslak"),["--blender-onizlemeler",k.onizlemeler,"--blender",k.exe]);assert.deepEqual(b.cli(k,"final"),["--blender-manifestler",k.manifestler,"--blender",k.exe]);
 assert.equal((await b.durum(f.d,f.kok,f.paket,{port:async()=>false})).hazir,true);
});
test("changed blend, viewport, plan and snapshot are rejected",async t=>{
 const f=await fixture(t),p=await f.prova();await f.onay(p.imza);
 await fs.writeFile(f.n.blend,"changed");await assert.rejects(f.dogrula(p.imza),/blend değişmiş/);
 await fs.writeFile(f.n.blend,"fake locked blend");await fs.writeFile(f.img,Buffer.concat([jpg,Buffer.from("changed")]));await assert.rejects(f.dogrula(p.imza),/güncel değil/);
 await fs.writeFile(f.img,jpg);f.plan.sahneler[0].p.etiketler[0].metin="Other";await yaz(path.join(f.d,"plan.json"),f.plan);await assert.rejects(f.dogrula(p.imza),/güncel değil/);
 f.plan.sahneler[0].p.etiketler[0].metin="Valve";await yaz(path.join(f.d,"plan.json"),f.plan);
 const k=await f.dogrula(p.imza);const map=JSON.parse(await fs.readFile(k.manifestler,"utf8"));await fs.writeFile(path.join(path.dirname(map.s1),"s1.blend"),"tampered");
 await assert.rejects(f.dogrula(p.imza),/blend değişmiş/);
});
test("stale manifest, old preview, traversal and invalid IDs rejected",async t=>{
 const f=await fixture(t);await yaz(f.n.manifest,{...f.m,niyetSha:"bad"});await assert.rejects(f.prova(),/eski niyet/);
 await yaz(f.n.manifest,f.m);await yaz(f.n.preview,{...f.preview,manifestSha:"bad"});await assert.rejects(f.prova(),/viewport eski/);
 await yaz(f.n.preview,{...f.preview,kareler:[{k:1,dosya:"../outside.jpg"}]});await assert.rejects(f.prova(),/JPEG adı/);
 assert.throws(()=>b.niyetler({fps:30,sahneler:[{id:"../x",tip:"blender",sure:1}]},f.kok),/ID/);
});
test("failed metadata and tampered proof cannot be approved",async t=>{
 const f=await fixture(t);let p=await f.prova();await fs.writeFile(f.provalar[0].dosya,Buffer.from([255,216,3,255,217]));
 await assert.rejects(f.onay(p.imza),/prova dosyaları değişmiş/);
 const fail=await b.kilitle(f.d,f.kok,f.paket,{...f.opts,preflight:async()=>({ok:false,provaUretildi:false})});
 assert.equal(fail.hazir,false);await assert.rejects(f.dogrula(p.imza),/ENOENT/);
});
test("final requires a separate current clean draft video receipt",async t=>{
 const f=await fixture(t),p=await f.prova();await f.onay(p.imza);
 const on={imza:p.imza,girdiImzasi:"input-1",revizyon:"rev-1"};
 assert.throws(()=>b.finalDogrula(f.d,on),/taslak video onayı gerekli/);
 const video=path.join(f.root,"draft.mp4");await fs.writeFile(video,"test");
 const r={asama:"bitti",profil:"taslak",blenderImza:p.imza,girdiImzasi:on.girdiImzasi,revizyon:on.revizyon,video,rapor:{ok:true,tamamlandi:true}};
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,{...r,profil:"final"}),/güncel ve temiz/);
 await assert.rejects(b.taslakOnayla(f.d,f.kok,f.paket,on,{...r,rapor:{ok:false,tamamlandi:true}}),/güncel ve temiz/);
 await b.taslakOnayla(f.d,f.kok,f.paket,on,r);assert.equal(b.finalDogrula(f.d,on).revizyon,"rev-1");
 assert.throws(()=>b.finalDogrula(f.d,{...on,girdiImzasi:"other"}),/onayı eski/);
 await f.prova();assert.throws(()=>b.finalDogrula(f.d,on),/onayı gerekli/);
});
