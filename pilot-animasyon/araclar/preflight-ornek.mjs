// BinaVideo ile aynı kare yuvarlaması. Komşu sahne geçişi sırasında iki sahnenin
// denetim logları karışabileceğinden tek sahnenin görünür olduğu aralığı örnekle.
const ORTUSME = {karisma: 0.6, aydinger: 0.8};
const ikiD = new Set(['baslikKarti','kapak','pafta','asBuilt','sayac','sifonDetay','kacakDetay','dugmeDetay','detayPafta','revizyonNotu']);
export const ucDBekleniyor = tip => tip!=='blender' && !ikiD.has(tip);
export function ornekleriHazirla(plan, oranlar) {
  const fps = Number(plan.fps) || 30;
  let bas = 0;
  const sahneler = (plan.sahneler || []).map((s,i) => {
    const giris = i ? Math.round((ORTUSME[s.gecis] || 0)*fps) : 0;
    bas -= giris;
    const uzunluk = Math.round(Number(s.sure)*fps);
    if (!Number.isFinite(uzunluk) || uzunluk < 1) throw Error('geçersiz sahne süresi: '+i);
    const x = {i, tip:s.tip, bas:bas/fps, bit:(bas+uzunluk)/fps, basFrame:bas, uzunluk, giris};
    bas += uzunluk;
    return x;
  });
  const uyarilar = [];
  const kareler = sahneler.flatMap((s,i) => {
    const sahne = plan.sahneler[i];
    const lo = Math.max(s.giris, (sahne.gecis ?? 'beyaz')==='beyaz' ? Math.ceil(0.45*fps) : 0);
    const hi = s.uzunluk-1-Math.max(sahneler[i+1]?.giris || 0, (plan.sahneler[i+1]?.gecis ?? 'beyaz')==='beyaz' ? Math.ceil(0.35*fps) : 0);
    if (hi < lo) throw Error('tek başına görünen kare yok: scene '+(i+1));
    const sabit = new Set(), olay = new Set();
    const ekle = (set,t) => { if (Number.isFinite(t)) set.add(Math.max(lo,Math.min(hi,Math.round(t)))); };
    for (const r of oranlar) if (Number.isFinite(r) && r>=0 && r<=1) ekle(sabit,r*(s.uzunluk-1));
    if (!sabit.size) throw Error('geçerli preflight örnek oranı yok');
    ekle(sabit,lo); ekle(sabit,hi);
    const olayEkle = t => { if (typeof t !== 'number' || !Number.isFinite(t) || t<0 || t>sahne.sure) return;
      for(const dt of [-0.1,0,0.35]) ekle(olay,(t+dt)*fps);
    };
    const gez = v => { if (!v || typeof v !== 'object') return; if (Array.isArray(v)) {v.forEach(gez);return;}
      for (const [k,x] of Object.entries(v)) { if (['t','bas','bit','baslangic','bitis'].includes(k)) olayEkle(x); else gez(x); }
    };
    gez(sahne.p); gez(sahne.kase); gez(sahne.kamera);
    const kamera = (sahne.kamera || []).filter(k=>Number.isFinite(k.t)).sort((a,b)=>a.t-b.t);
    for(let j=1;j<kamera.length;j++) olayEkle((kamera[j-1].t+kamera[j].t)/2);
    const ek = [...olay].filter(f=>!sabit.has(f)).sort((a,b)=>a-b);
    const limit = 32;
    if (ek.length>limit) uyarilar.push('scene '+(i+1)+': '+ek.length+' olay karesi '+limit+" kareye örneklendi");
    const sec = ek.length<=limit ? ek : Array.from({length:limit},(_,j)=>ek[Math.round(j*(ek.length-1)/(limit-1))]);
    return [...new Set([...sabit,...sec])].sort((a,b)=>a-b).map((f,ornek)=>({...s,ornek,oran:f/Math.max(1,s.uzunluk-1),frame:s.basFrame+f,yerelFrame:f,t:(s.basFrame+f)/fps}));
  });
  return {sahneler,kareler,uyarilar};
}
export function telemetriSorunlari(k, kayit) {
  const sorun = [];
  if (!Array.isArray(kayit.sahneLog) || !kayit.sahneLog.some(x=>x?.i===k.i && x?.tip===k.tip && x?.frame===k.yerelFrame)) sorun.push({tur:'sahne_telemetrisi_eksik'});
  if (ucDBekleniyor(k.tip) && (!Array.isArray(kayit.ucD) || !kayit.ucD.some(x=>x && x.frame===k.yerelFrame && Number.isFinite(x.parca) && Array.isArray(x.carpisma) && Array.isArray(x.kameraIcinde)))) sorun.push({tur:'3d_telemetrisi_eksik'});
  if(k.tip==='blender'&&(!Array.isArray(kayit.capa3D)||!kayit.capa3D.some(x=>Array.isArray(x)&&x.every(c=>c.frame===k.yerelFrame)))) sorun.push({tur:'blender_capa_telemetrisi_eksik'});
  if (kayit.logHatasi) sorun.push({tur:'telemetri_json_gecersiz'});
  return sorun;
}
