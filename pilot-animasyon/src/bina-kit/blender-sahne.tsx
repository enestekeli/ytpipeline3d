import React from 'react';
import {AbsoluteFill, Img, staticFile, delayRender, continueRender, cancelRender, useCurrentFrame} from 'remotion';
import {Etiket, ara, yumusat} from './temel';
import {RevizyonBulutu} from './pafta';
import {denetimAcik} from './denetim';

type Capa = {x:number;y:number;derinlik:number;gorunur:boolean};
type Kare = {k:number;capalar:Record<string,Capa>};
type Meta = {fps:number;genislik:number;yukseklik:number;bas:number;son:number;kareler:Kare[]};
type EtiketP = {n:string;metin:string;t:number;bitis?:number;yon?:'sol'|'sag'|'ust';boy?:number;uzak?:number;halka?:number};
type P = {_blender?:{dizin:string;ozet:string};etiketler?:EtiketP[]};

// Viewport seyrek örnekliyse resim ve çapa birlikte tutulur; görüntü ile
// etiket arasında farklı interpolasyon yapılmaz. Final her kaynak kareyi içerir.
export function kaynakKare(m:Meta,sn:number):Kare {
  const hedef=Math.min(m.son,Math.max(m.bas,m.bas+Math.floor(sn*m.fps+1e-7)));
  let a=0,b=m.kareler.length-1;
  while(a<b){const mid=Math.ceil((a+b)/2);if(m.kareler[mid].k<=hedef)a=mid;else b=mid-1;}
  return m.kareler[a];
}

const metadataCache=new Map<string,Promise<Meta>>();
function metaAl(dizin:string,ozet:string){
  const key=dizin+'|'+ozet;
  let p=metadataCache.get(key);
  if(!p){
    p=fetch(staticFile(dizin+'/capalar.json')).then(r=>{
      if(!r.ok)throw Error('Blender çapa dosyası okunamadı: '+r.status);
      return r.json() as Promise<Meta>;
    }).then(m=>{
      if(!m.kareler?.length||!m.fps||!m.genislik||!m.yukseklik)throw Error('Blender metadata geçersiz');
      return m;
    });
    metadataCache.set(key,p);
    p.catch(()=>metadataCache.delete(key));
  }
  return p;
}

const Medya:React.FC<{sn:number;sure:number;dizin:string;ozet:string;etiketler:EtiketP[]}>=({sn,sure,dizin,ozet,etiketler})=>{
  const frame=useCurrentFrame();
  const [m,setM]=React.useState<Meta|null>(null);
  const [h]=React.useState(()=>delayRender('Blender çapa metadata: '+dizin));
  React.useEffect(()=>{
    let aktif=true;
    metaAl(dizin,ozet).then(v=>{if(aktif)setM(v);}).catch(e=>{if(aktif)cancelRender(e);});
    return()=>{aktif=false;continueRender(h);};
  },[dizin,ozet,h]);
  React.useLayoutEffect(()=>{if(m)continueRender(h);},[m,h]);
  if(!m)return null;
  const k=kaynakKare(m,sn);
  const aktif=etiketler.filter(e=>sn>=e.t&&sn<(e.bitis??sure));
  if(denetimAcik())console.log('DENETIMCAPA '+JSON.stringify(aktif.map(e=>{
    const c=k.capalar[e.n];
    if(!c)throw Error('Blender çapa eksik: '+e.n);
    const kadrajda=c.derinlik>0&&c.x>=0&&c.x<=m.genislik&&c.y>=0&&c.y<=m.yukseklik;
    return {ad:e.n,frame,kadrajda,gorunur:c.gorunur,ortulu:kadrajda&&!c.gorunur};
  })));
  return <AbsoluteFill>
    <Img src={staticFile(dizin+'/k_'+String(k.k).padStart(4,'0')+'.jpg')} style={{width:'100%',height:'100%',objectFit:'fill'}}/>
    {aktif.map((e,i)=>{
      const c=k.capalar[e.n];
      if(!c)throw Error('Blender çapa eksik: '+e.n);
      const op=Math.min(ara(sn,[e.t,e.t+.15],[0,1]),ara(sn,[(e.bitis??sure)-.15,e.bitis??sure],[1,0]));
      const x=c.x/m.genislik*1920,y=c.y/m.yukseklik*1080;
      // halka: çapanın çevresine kanalın kırmızı revizyon bulutu (pafta dili); yazı halkanın dışından çıkar
      return <React.Fragment key={i}>
        {e.halka?<RevizyonBulutu x={x} y={y} r={e.halka} u={yumusat(ara(sn,[e.t,e.t+.6],[0,1]))} op={c.gorunur?op:0}/>:null}
        <Etiket x={x} y={y} metin={e.metin}
          op={op} yon={e.yon??'sol'} boy={Math.max(28,e.boy??34)} uzak={e.halka?Math.max(e.uzak??130,e.halka+40):e.uzak} kutu
          capaId={e.n} capaGorunur={c.gorunur}/>
      </React.Fragment>;
    })}
  </AbsoluteFill>;
};

export const BlenderSahne:React.FC<{sn:number;sure:number;p:P}>=({sn,sure,p})=>{
  const b=p._blender;
  if(!b||!/^__yt_blender\/[A-Za-z0-9_-]+$/.test(b.dizin)||!/^[a-f0-9]{64}$/.test(b.ozet))
    throw Error('Blender medya hazırlanmamış; plan-render medya haritası gerekli');
  return <Medya key={b.dizin+'|'+b.ozet} sn={sn} sure={sure} dizin={b.dizin} ozet={b.ozet} etiketler={p.etiketler??[]}/>;
};
