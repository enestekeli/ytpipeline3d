#!/usr/bin/env node
/** Sahne cache seçiciliği: tek sahne değişince komşu geçiş parçaları dışında cache korunmalı. */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kaynak = path.resolve(process.argv[2] || path.join(KOK, 'deneme-pafta', 'plan.json'));
const plan = JSON.parse(fs.readFileSync(kaynak, 'utf8').replace(/^\uFEFF/, ''));
plan.sahneler = plan.sahneler.slice(0, 3);
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-cache-smoke-'));

function kos(planYol, cikti) {
	return new Promise((resolve) => {
		const args = ['araclar/plan-render.mjs', '--plan', planYol, '--cikti', cikti, '--profil', 'taslak', '--genislik', '960', '--yukseklik', '540', '--fps', '15', '--ao', 'medium', '--crf', '25', '--es', '4'];
		const p = spawn(process.execPath, args, {cwd: KOK, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
		let out = '', err = '';
		p.stdout.on('data', (v) => { out += v.toString(); });
		p.stderr.on('data', (v) => { err += v.toString(); });
		p.on('close', (kod) => resolve({kod: kod ?? 1, out, err}));
	});
}

try {
	const a = path.join(d, 'a.json'), b = path.join(d, 'b.json');
	fs.writeFileSync(a, JSON.stringify(plan));
	const ilk = await kos(a, path.join(d, 'a.mp4'));
	if (ilk.kod !== 0) throw new Error(ilk.err || ilk.out);
	const degisen = structuredClone(plan);
	degisen.sahneler[1] = {...degisen.sahneler[1], p: {...(degisen.sahneler[1].p || {}), _cacheSmoke: 1}};
	fs.writeFileSync(b, JSON.stringify(degisen));
	const ikinci = await kos(b, path.join(d, 'b.mp4'));
	if (ikinci.kod !== 0) throw new Error(ikinci.err || ikinci.out);
	const ozet = ikinci.out.match(/CACHE_SAHNE hit=(\d+) miss=(\d+) toplam=(\d+)/);
	if (!ozet || Number(ozet[1]) < 1 || Number(ozet[2]) < 1) throw new Error('seçici cache kanıtlanamadı: ' + ikinci.out);
	console.log('SONUC ' + JSON.stringify({ok: true, ikinciTur: {hit: Number(ozet[1]), miss: Number(ozet[2]), toplam: Number(ozet[3])}}));
} finally {
	fs.rmSync(d, {recursive: true, force: true});
}
