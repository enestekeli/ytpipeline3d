import {test, grup, dogru, esit} from './yardimci.js';
import {globalGorselGirdi} from '../pilot-animasyon/araclar/render-cache-girdi.mjs';
import {ornekleriHazirla, telemetriSorunlari} from '../pilot-animasyon/araclar/preflight-ornek.mjs';
import {tipSurumleri} from '../pilot-animasyon/araclar/kaynak-surum.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default async function() {
  grup('Render cache / preflight regresyonları');
  await test('global renkler ve ileri bölüm bağlamı cache girdisinde, sıradan sahne parametresi değil', () => {
    const p={gorselDil:{su:'#111111'},sahneler:[{tip:'kesit',p:{a:1}},{tip:'asBuilt',bolum:{ust:'A'}}]};
    const a=JSON.stringify(globalGorselGirdi(p));
    p.sahneler[0].p.a=2; esit(JSON.stringify(globalGorselGirdi(p)),a);
    p.gorselDil.su='#222222'; dogru(JSON.stringify(globalGorselGirdi(p))!==a);
    p.gorselDil.su='#111111'; p.sahneler[1].bolum.ust='B'; dogru(JSON.stringify(globalGorselGirdi(p))!==a);
  });
  await test('üst cache model klasörünü içeriyor, sahne hash dinamik modeli de izliyor', () => {
    const cfg=JSON.parse(fs.readFileSync(new URL('../pilot-animasyon/uretici.json',import.meta.url),'utf8'));
    dogru(cfg.cacheDosyalari.includes('public/modeller'));
    const d=fs.mkdtempSync(path.join(os.tmpdir(),'cache-src-'));
    try {
      fs.mkdirSync(path.join(d,'src/bina-kit'),{recursive:true}); fs.mkdirSync(path.join(d,'public/modeller'),{recursive:true});
      fs.writeFileSync(path.join(d,'src/bina-kit/BinaVideo.tsx'),"import {Foo} from './foo';\nimport {Shared} from './shared';\n  foo: Foo,\n");
      fs.writeFileSync(path.join(d,'src/bina-kit/shared.ts'),"export const Shared = 1;");
      fs.writeFileSync(path.join(d,'src/bina-kit/foo.tsx'),"export const Foo = 1;");
      const m=path.join(d,'public/modeller/x.glb'); fs.writeFileSync(m,'a');
      const a=tipSurumleri(d,['a']).tip('foo');
      fs.writeFileSync(m,'b'); const b=tipSurumleri(d,['b']).tip('foo'); dogru(a!==b);
      fs.writeFileSync(path.join(d,'src/bina-kit/shared.ts'),'export const Shared = 2;');
      dogru(tipSurumleri(d,['c']).tip('foo')!==b);
    } finally {fs.rmSync(d,{recursive:true,force:true});}
  });
  await test('preflight kare yuvarlaması, olay örnekleri ve kamera ortası', () => {
    const p={fps:30,sahneler:[{tip:'kesit',sure:10.01,p:{etiket:{t:3.2}},kamera:[{t:4},{t:6}]},{tip:'kapak',sure:3.02,gecis:'karisma'}]};
    const {sahneler,kareler}=ornekleriHazirla(p,[.15,.5,.85]);
    esit(sahneler[1].basFrame,282);
    const a=kareler.filter(k=>k.i===0);
    dogru(a.some(k=>k.yerelFrame===96)); dogru(a.some(k=>k.yerelFrame===150));
    dogru(a.every(k=>k.frame<282)); dogru(kareler.filter(k=>k.i===1).every(k=>k.frame>=300));
  });
  await test('boş veya yanlış kare telemetrisi temiz geçmez; 2D sahne 3D gerektirmez', () => {
    const k={i:0,tip:'kesit',yerelFrame:30};
    esit(telemetriSorunlari(k,{}).map(s=>s.tur),['sahne_telemetrisi_eksik','3d_telemetrisi_eksik']);
    const kayit={sahneLog:[{i:0,tip:'kesit',frame:30}],ucD:[{frame:30,parca:0,carpisma:[],kameraIcinde:[]}]};
    esit(telemetriSorunlari(k,kayit),[]);
    dogru(telemetriSorunlari({...k,yerelFrame:31},kayit).length);
    esit(telemetriSorunlari({...k,tip:'kapak'},{sahneLog:[{i:0,tip:'kapak',frame:30}]}),[]);
  });
}
