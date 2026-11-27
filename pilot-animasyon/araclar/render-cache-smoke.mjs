#!/usr/bin/env node
/** Sahne cache seçiciliği: tek sahne değişince komşu geçiş parçaları dışında cache korunmalı. */
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ci = process.argv.includes('--ci');
// Hosted Linux runners have no dedicated GPU. Keep the real WebGL path,
// but use explicit software GL and a single render worker to avoid contention.
const env = ci ? {...process.env, YT_RENDER_GL:process.env.YT_RENDER_GL || 'swangle', YT_RENDER_TIMEOUT_MS:'120000', YT_PREFLIGHT_CONCURRENCY:'1'} : process.env;
const kaynak = path.resolve(ci ? path.join(KOK, 'deneme-pafta', 'plan.json') : process.argv[2] || path.join(KOK, 'deneme-pafta', 'plan.json'));
const plan = ci ? {fps: 10, sahneler: [
  {tip:'baslikKarti', sure:2, gecis:'kesme',p:{ust:'SMOKE',baslik:'Opening',alt:'CI',numara:'01'}},
  {tip:'veriIzgara', sure:0.5, gecis:'kesme',p:{satir:2,sutun:2,adimlar:[{t:0.2,oran:0.2,yil:'2000',etiket:'20%'}]}},
  {tip:'baslikKarti', sure:2, gecis:'kesme',p:{ust:'SMOKE',baslik:'Closing',alt:'CI',numara:'02'}}
]} : JSON.parse(fs.readFileSync(kaynak, 'utf8').replace(/^\uFEFF/, ''));
plan.sahneler = plan.sahneler.slice(0, 3);
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-cache-smoke-'));

function kos(planYol, cikti) {
	return new Promise((resolve) => {
		const args = ['araclar/plan-render.mjs', '--plan', planYol, '--cikti', cikti, '--profil', 'taslak', '--genislik', ci ? '480' : '960', '--yukseklik', ci ? '270' : '540', '--fps', ci ? '10' : '15', '--ao', 'medium', '--crf', '25', '--es', ci ? '1' : '4'];
		const p = spawn(process.execPath, args, {cwd: KOK, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
		let out = '', err = '';
		p.stdout.on('data', (v) => { out += v.toString(); });
		p.stderr.on('data', (v) => { err += v.toString(); });
		p.on('close', (kod) => resolve({kod: kod ?? 1, out, err}));
	});
}

try {
	const a = path.join(d, 'a.json'), b = path.join(d, 'b.json');
	fs.writeFileSync(a, JSON.stringify(plan));
	if (ci) {
		const ayar = path.join(d,'ayar.json');
		fs.writeFileSync(ayar, JSON.stringify({scale:0.25,ornekler:[0.15,0.5,0.85]}));
		console.log('CI: real 2D/3D preflight (ANGLE + SwiftShader (swangle), single worker)');
		const pf = spawnSync(process.execPath, ['araclar/plan-preflight.mjs','--plan',a,'--cikti',path.join(d,'preflight'),'--ayar',ayar], {cwd:KOK,env,encoding:'utf8',timeout:600000});
		if (!fs.existsSync(path.join(d,'preflight','manifest.json'))) throw new Error('preflight manifest missing: '+(pf.error?.message || '')+' '+pf.stderr+' '+pf.stdout);
		const rapor = JSON.parse(fs.readFileSync(path.join(d,'preflight','manifest.json'),'utf8'));
		if (pf.status !== 0 || rapor.hatalar.length || rapor.kareler.length < 9) throw new Error('preflight smoke: '+JSON.stringify(rapor.hatalar)+' '+pf.stderr);
		console.log('CI: preflight passed, frames='+rapor.kareler.length);
	}
	console.log('CI: first render');
	const ilk = await kos(a, path.join(d, 'a.mp4'));
	if (ilk.kod !== 0) throw new Error(ilk.err || ilk.out);
	if (ci && !/CACHE_SAHNE hit=0 miss=3 toplam=3/.test(ilk.out)) throw new Error('cold cache not proven: '+ilk.out);
	const degisen = structuredClone(plan);
	degisen.sahneler[2] = {...degisen.sahneler[2], p: {...(degisen.sahneler[2].p || {}), ...(ci ? {numara:'03'} : {_cacheSmoke:1})}};
	fs.writeFileSync(b, JSON.stringify(degisen));
	console.log('CI: second render (cache reuse)');
	const ikinci = await kos(b, path.join(d, 'b.mp4'));
	if (ikinci.kod !== 0) throw new Error(ikinci.err || ikinci.out);
	if (ci) {
		const probe = spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',path.join(d,'b.mp4')],{encoding:'utf8'});
		if (probe.status!==0 || probe.stdout.trim()!=='480,270') throw new Error('smoke MP4 çözünürlüğü: '+probe.stdout+' '+probe.stderr);
		for (const ad of ['a.mp4','b.mp4']) {
			const p = spawnSync('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',path.join(d,ad)],{encoding:'utf8'});
			if(p.status!==0 || Number(p.stdout.trim())!==45) throw new Error('smoke MP4 frame count '+ad+': '+p.stdout+' '+p.stderr);
		}
	}
	const ozet = ikinci.out.match(/CACHE_SAHNE hit=(\d+) miss=(\d+) toplam=(\d+)/);
	if (ci && (!ozet || Number(ozet[1]) !== 2 || Number(ozet[2]) !== 1 || Number(ozet[3]) !== 3)) throw new Error('CI expected 2 hits and 1 miss: '+ikinci.out);
	if (!ozet || Number(ozet[1]) < 1 || Number(ozet[2]) < 1) throw new Error('seçici cache kanıtlanamadı: ' + ikinci.out);
	console.log('SONUC ' + JSON.stringify({ok: true, ikinciTur: {hit: Number(ozet[1]), miss: Number(ozet[2]), toplam: Number(ozet[3])}}));
} finally {
	fs.rmSync(d, {recursive: true, force: true});
}
