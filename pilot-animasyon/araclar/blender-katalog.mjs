#!/usr/bin/env node
// Python registry -> JSON used by compiler + generated Markdown, no bpy.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const json=path.join(root,'blender/parca-sozlesmesi.json'),md=path.join(root,'pilot-animasyon/src/bina-kit/KATALOG.md');
const arg=k=>process.argv.includes('--'+k)?process.argv[process.argv.indexOf('--'+k)+1]:undefined;
const exe=arg('python')||process.env.YT_PYTHON_EXE||(process.platform==='win32'?'python':'python3');
const r=spawnSync(exe,[path.join(root,'blender/katalog.py')],{cwd:root,encoding:'utf8',windowsHide:true,timeout:30000});
if(r.status!==0)throw Error('Blender katalog okunamadı: '+(r.error||r.stderr));
const d=JSON.parse(r.stdout);
const bas='<!-- BLENDER-PARCALAR:BAS -->',son='<!-- BLENDER-PARCALAR:SON -->';
const escape=v=>String(v).replaceAll('|','\\|').replace(/[\r\n]/g,' ');
const code=v=>'\x60'+escape(v)+'\x60';
const lines=Object.entries(d).map(([n,v])=>'| '+code(n)+' | '+escape(v.ACIKLAMA)+' | '+Object.entries(v.SEMA).map(([k,s])=>code(k)+': '+(s.tur==='sayi'?s.enAz+'..'+s.enCok:s.secenek.map(escape).join(', '))+' (default '+escape(s.varsayilan)+')').join('; ')+' | '+v.CAPALAR.map(code).join(', ')+' |');
const block=[bas,'| Part | Description | Parameters (metres unless noted) | Anchors |','|---|---|---|---|',...lines,son].join('\n');
const old=fs.readFileSync(md,'utf8'),a=old.indexOf(bas),b=old.indexOf(son);
if(a<0||b<a||old.indexOf(bas,a+1)!==-1||old.indexOf(son,b+1)!==-1)throw Error('Blender katalog işaretleri eksik/tekrar');
const next=old.slice(0,a)+block+old.slice(b+son.length),j=JSON.stringify(d,null,2)+'\n';
if(process.argv.includes('--yaz')){
  fs.writeFileSync(json,j);fs.writeFileSync(md,next);
}else if(fs.readFileSync(json,'utf8').replace(/\r\n/g,'\n')!==j||old.replace(/\r\n/g,'\n')!==next.replace(/\r\n/g,'\n')){
  console.error('Blender katalog eski: node pilot-animasyon/araclar/blender-katalog.mjs --yaz');process.exitCode=1;
}
console.log('Blender parça kataloğu: '+Object.keys(d).length+' parça');
