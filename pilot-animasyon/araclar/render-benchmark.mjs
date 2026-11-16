#!/usr/bin/env node
/** Bu makinede Remotion eşzamanlılığını kısa, gerçek 3D kare aralıklarıyla ölçer. */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(KOK, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
const planYol = path.resolve(process.argv[2] || path.join(KOK, 'deneme-pafta', 'plan.json'));
const adaylar = [...new Set((process.argv[3] || '1,2,4').split(',').map(Number).filter((n) => n > 0))];
const kaynak = JSON.parse(fs.readFileSync(planYol, 'utf8').replace(/^\uFEFF/, ''));
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-render-bench-'));

function calistir(args) {
	return new Promise((resolve) => {
		const t = performance.now();
		const p = spawn(process.execPath, [CLI, ...args], {cwd: KOK, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe']});
		let hata = '';
		p.stderr.on('data', (v) => { hata = (hata + v.toString()).slice(-3000); });
		p.on('error', (e) => resolve({kod: -1, saniye: (performance.now() - t) / 1000, hata: e.message}));
		p.on('close', (kod) => resolve({kod: kod ?? 1, saniye: (performance.now() - t) / 1000, hata}));
	});
}

const profiller = [
	{ad: 'taslak', fps: 15, scale: 0.5, ao: 'medium', crf: 25, kare: 120},
	{ad: 'final', fps: 30, scale: 1, ao: 'ultra', crf: 18, kare: 90},
];
const sonuclar = [];
try {
	for (const profil of profiller) {
		for (const es of adaylar) {
			const props = path.join(gecici, `${profil.ad}-${es}.json`);
			const cikti = path.join(gecici, `${profil.ad}-${es}.mp4`);
			fs.writeFileSync(props, JSON.stringify({plan: {...kaynak, fps: profil.fps, _render: {profil: profil.ad, ao: profil.ao}}}));
			const r = await calistir(['render', 'src/index.tsx', 'KanalVideo', cikti, `--props=${props}`, `--frames=0-${profil.kare - 1}`,
				`--scale=${profil.scale}`, `--crf=${profil.crf}`, `--concurrency=${es}`, '--gl=angle', '--overwrite', '--log=error']);
			const satir = {profil: profil.ad, es, kare: profil.kare, saniye: +r.saniye.toFixed(3), fpsGercek: +(profil.kare / r.saniye).toFixed(2), ok: r.kod === 0};
			sonuclar.push(satir);
			console.log(JSON.stringify(satir));
			if (r.kod !== 0) console.error(r.hata);
		}
	}
	const oneriler = Object.fromEntries(profiller.map((p) => {
		const basarili = sonuclar.filter((x) => x.profil === p.ad && x.ok).sort((a, b) => a.saniye - b.saniye);
		return [p.ad, basarili[0]?.es || 1];
	}));
	console.log('SONUC ' + JSON.stringify({ok: sonuclar.every((x) => x.ok), oneriler, sonuclar}));
} finally {
	fs.rmSync(gecici, {recursive: true, force: true});
}
