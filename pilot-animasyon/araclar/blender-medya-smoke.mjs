// Gerçek Remotion + FFmpeg; Blender yerine kontrollü viewport JPEG fixture.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const KOK=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'yt-blender-mixed-'));
const env={...process.env,YT_RENDER_GL:process.env.YT_RENDER_GL||'swangle',YT_RENDER_TIMEOUT_MS:'120000'};
const kos=(exe,args,encoding='utf8')=>{
  const r=spawnSync(exe,args,{cwd:KOK,env,encoding,timeout:600000,maxBuffer:32*1024*1024});
  if(r.status!==0)throw Error(String(r.error||r.stderr||r.stdout));
  return r.stdout;
};
const yaz=(ad,v)=>fs.writeFileSync(path.join(d,ad),JSON.stringify(v));
try{
  for(const [k,renk] of [[1,'red'],[11,'blue'],[21,'green']]){
    kos('ffmpeg',['-v','error','-y','-f','lavfi','-i','color=c='+renk+':s=640x360','-frames:v','1','-threads','1',path.join(d,'pb_'+k+'.jpg')]);
  }
  yaz('preview.json',{surum:1,fps:30,genislik:640,yukseklik:360,bas:1,son:30,
    kareler:[1,11,21].map(k=>({k,dosya:'pb_'+k+'.jpg',capalar:{'isitici.valf':{x:300+k*3,y:150,derinlik:2,gorunur:k!==21}}}))});
  yaz('map.json',{s1:'preview.json'});
  yaz('plan.json',{fps:10,sahneler:[
    {tip:'baslikKarti',sure:1,gecis:'kesme',p:{ust:'SMOKE',baslik:'Opening',alt:'2D',numara:'01'}},
    {tip:'blender',id:'s1',sure:1,gecis:'kesme',p:{etiketler:[{n:'isitici.valf',metin:'Gas valve',t:0,yon:'sag',boy:32}]}},
    {tip:'baslikKarti',sure:1,gecis:'kesme',p:{ust:'SMOKE',baslik:'Closing',alt:'2D',numara:'02'}}
  ]});
  const out=path.join(d,'mixed.mp4');
  const log=kos(process.execPath,['araclar/plan-render.mjs','--plan',path.join(d,'plan.json'),'--cikti',out,
    '--profil','taslak','--blender-onizlemeler',path.join(d,'map.json'),'--blender','DO_NOT_CALL_BLENDER',
    '--fps','10','--genislik','480','--yukseklik','270','--es','1']);
  assert.match(log,/BLENDER_CACHE hit=0 miss=0/);
  const probe=JSON.parse(kos('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames','-of','json',out])).streams[0];
  assert.deepEqual([probe.width,probe.height,Number(probe.nb_read_frames)],[480,270,30]);
  // Üst köşede etiketten bağımsız ham medya rengi; örnek kareler doğru tutulmuş mu?
  const px=t=>kos('ffmpeg',['-v','error','-ss',String(t),'-i',out,'-frames:v','1','-vf','crop=16:16:0:0,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'],null);
  const r=px(1.1),b=px(1.5),g=px(1.8);
  assert.ok(r[0]>r[1]+80&&r[0]>r[2]+80,'red source frame');
  assert.ok(b[2]>b[0]+80&&b[2]>b[1]+80,'blue source frame');
  assert.ok(g[1]>g[0]+60&&g[1]>g[2]+60,'green source frame');
  console.log('BLENDER_MIXED_SMOKE '+JSON.stringify({ok:true,kare:30,boyut:[480,270],kaynakRenkleri:[...r,...b,...g]}));
}finally{fs.rmSync(d,{recursive:true,force:true});}
