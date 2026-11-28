#!/usr/bin/env node
/**
 * Bina kiti plan renderi. Tam video sahne zaman aralıklarına bölünür; değişmeyen aralıklar
 * içerik hash'iyle önbellekten alınır. Taslak profili daha düşük çözünürlük/fps/AO kullanır.
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tipSurumleri} from './kaynak-surum.mjs';
import {globalGorselGirdi} from './render-cache-girdi.mjs';
import {blenderMedyaHazirla} from './blender-medya.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(KOK, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
const KOMPOZISYON = 'KanalVideo';
const ORTUSME = {karisma: 0.6, aydinger: 0.8};

function arg(ad) {
	const i = process.argv.indexOf(`--${ad}`);
	return i >= 0 ? process.argv[i + 1] : undefined;
}
const sayi = (ad, yoksa) => {
	const n = Number(arg(ad));
	return Number.isFinite(n) && n > 0 ? n : yoksa;
};
const hash = (deger) => createHash('sha256').update(typeof deger === 'string' || Buffer.isBuffer(deger) ? deger : JSON.stringify(deger)).digest('hex');

const planYol = arg('plan');
const cikti = arg('cikti');
const kare = arg('kare');
const profil = arg('profil') || 'final';
if (!planYol || !cikti) {
	console.error('kullanım: plan-render.mjs --plan plan.json --cikti video.mp4 [--profil taslak|final] [--kare saniye]');
	process.exit(2);
}
if (!fs.existsSync(CLI)) {
	console.error(`Remotion kurulu değil: ${CLI} yok (pilot-animasyon içinde "npm install")`);
	process.exit(3);
}

const kaynakPlan = JSON.parse(fs.readFileSync(planYol, 'utf8').replace(/^\uFEFF/, ''));
const fps = sayi('fps', kaynakPlan.fps ?? 30);
const genislik = sayi('genislik', 1920);
const yukseklik = sayi('yukseklik', 1080);
if (Math.abs(genislik / yukseklik - 16 / 9) > 0.001 || genislik > 1920 || yukseklik > 1080) {
	console.error(`desteklenmeyen çıktı boyutu: ${genislik}x${yukseklik}; 16:9 ve en çok 1920x1080 olmalı`);
	process.exit(2);
}
const olcek = genislik / 1920;
const ao = arg('ao') || (profil === 'taslak' ? 'medium' : 'ultra');
const crf = Math.min(40, Math.max(0, Math.round(sayi('crf', profil === 'taslak' ? 25 : 18))));
const es = Math.max(0, Math.round(Number(arg('es')) || 0));
let plan = {...kaynakPlan, fps, _render: {profil, ao}};
let blenderMedya = null;
let blenderBundle = null;
const blenderPayi = kaynakPlan.sahneler.some(s=>s.tip==='blender') ? (profil==='final'?0.6:0.1) : 0;
const montajIlerleme = p => blenderPayi+(1-blenderPayi)*p;
let acikTarayici = null;
const gl = process.env.YT_RENDER_GL || 'angle';
const timeoutInMilliseconds = Math.max(30000, Number(process.env.YT_RENDER_TIMEOUT_MS) || 30000);

fs.mkdirSync(path.dirname(path.resolve(cikti)), {recursive: true});
const propsYol = `${path.resolve(cikti)}.props.json`;


function kaynakSurumu() {
	const h = createHash('sha256');
	const kokler = [path.join(KOK, 'src', 'bina-kit'), path.join(KOK, 'src', 'noki'), path.join(KOK, 'public', 'modeller')];
	for (const kok of kokler) {
		if (!fs.existsSync(kok)) continue;
		const gez = (d) => {
			for (const ad of fs.readdirSync(d).sort()) {
				const y = path.join(d, ad);
				const st = fs.statSync(y);
				if (st.isDirectory()) gez(y);
				else if (/\.(ts|tsx|json|mjs|glb|gltf|bin)$/.test(ad)) { h.update(path.relative(KOK, y)); h.update(fs.readFileSync(y)); }
			}
		};
		gez(kok);
	}
	for (const ad of ['package-lock.json', 'remotion.config.ts', 'src/index.tsx', 'araclar/plan-render.mjs']) {
		const y = path.join(KOK, ad);
		if (fs.existsSync(y)) h.update(fs.readFileSync(y));
	}
	return h.digest('hex');
}

const tipSurumu = (tip) => tipSurumleri(KOK, ['araclar/plan-render.mjs', 'araclar/blender-medya.mjs']).tip(tip);

function calistir(exe, args, ilerleme = null) {
	return new Promise((resolve) => {
		const p = spawn(exe, args, {cwd: KOK, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
		let stderr = '';
		const izle = (v) => { if (ilerleme) ilerleme(v.toString()); };
		p.stdout.on('data', izle);
		p.stderr.on('data', (v) => { izle(v); stderr = (stderr + v.toString()).slice(-10000); });
		p.on('error', (e) => resolve({kod: -1, stderr: e.message}));
		p.on('close', (kod) => resolve({kod: kod ?? 1, stderr}));
	});
}

const ortak = ['src/index.tsx', KOMPOZISYON, '', `--props=${propsYol}`, `--scale=${olcek}`, `--gl=${gl}`, `--timeout=${timeoutInMilliseconds}`, '--overwrite'];
const remotionArgs = (hedef, ek = []) => {
	const a = [...ortak];
	a[2] = hedef;
	return ['render', ...a, `--crf=${crf}`, '--log=info', ...(es > 0 ? [`--concurrency=${es}`] : []), ...ek];
};

async function tekKare() {
	const hedef = path.resolve(cikti);
	if (blenderMedya?.publicDir) {
		const m = await motor();
		await m.renderStill({composition:m.composition,serveUrl:m.serveUrl,inputProps:m.inputProps,output:hedef,frame:Math.max(0,Math.min(m.composition.durationInFrames-1,Math.round(Number(kare)*fps))),scale:olcek,puppeteerInstance:m.tarayici,chromiumOptions:{gl},timeoutInMilliseconds});
		return {kod:0,stderr:''};
	}
	const a = [...ortak];
	a[2] = hedef;
	return calistir(process.execPath, [CLI, 'still', ...a, `--frame=${Math.max(0, Math.round(Number(kare) * fps))}`, '--log=error']);
}

function sahneAraliklari() {
	let bas = 0;
	const baslar = [];
	for (let i = 0; i < plan.sahneler.length; i++) {
		const s = plan.sahneler[i];
		if (i > 0 && s.gecis && ORTUSME[s.gecis]) bas -= Math.round(ORTUSME[s.gecis] * fps);
		baslar.push(bas);
		bas += Math.round(s.sure * fps);
	}
	return baslar.map((b, i) => ({i, bas: b, bit: (baslar[i + 1] ?? bas) - 1})).filter((x) => x.bit >= x.bas);
}

function bolumBaglami(i) {
	const b = [];
	for (let n = 0; n <= i; n++) {
		const s = plan.sahneler[n];
		if (s.tip === 'pafta' || s.bolum !== undefined) b.push({i: n, tip: s.tip, p: s.tip === 'pafta' ? s.p : undefined, bolum: s.bolum});
	}
	return b;
}

let motorSoz = null;
const motor = () => {
	if (!motorSoz) motorSoz = (async () => {
		const [{bundle}, renderer] = await Promise.all([import('@remotion/bundler'), import('@remotion/renderer')]);
		const serveUrl = await bundle({entryPoint: path.join(KOK, 'src', 'index.tsx'), ...(blenderMedya?.publicDir ? {publicDir:blenderMedya.publicDir} : {})});
		if (blenderMedya?.publicDir) blenderBundle = serveUrl;
		const tarayici = await renderer.openBrowser('chrome', {chromiumOptions: {gl}, logLevel: 'error'});
		acikTarayici = tarayici;
		const inputProps = {plan};
		const composition = await renderer.selectComposition({serveUrl, id: KOMPOZISYON, inputProps, puppeteerInstance: tarayici, chromiumOptions: {gl}, timeoutInMilliseconds, logLevel: 'error'});
		return {serveUrl, composition, inputProps, tarayici, renderMedia: renderer.renderMedia, renderStill: renderer.renderStill};
	})();
	return motorSoz;
};
const motorKapat = async () => {
	if (motorSoz) try { await motorSoz; } catch {}
	if (acikTarayici) try { await acikTarayici.close({silent:true}); } catch {}
};

async function videoRender() {
	const araliklar = sahneAraliklari();
	if (!araliklar.length) return {kod: -1, stderr: 'planda render edilecek sahne yok'};
	const global = globalGorselGirdi(plan);
	const cacheDizin = path.join(KOK, '.render-cache', 'sahneler');
	fs.mkdirSync(cacheDizin, {recursive: true});
	const cacheDosyalari = fs.readdirSync(cacheDizin).map((ad) => {
		const yol = path.join(cacheDizin, ad);
		try { const s = fs.statSync(yol); return s.isFile() && /^[a-f0-9]{64}\.mp4$/.test(ad) ? {yol, boyut: s.size, tarih: s.mtimeMs} : null; } catch { return null; }
	}).filter(Boolean).sort((a, b) => a.tarih - b.tarih);
	let cacheBoyutu = cacheDosyalari.reduce((s, x) => s + x.boyut, 0);
	for (const x of cacheDosyalari) if (Date.now() - x.tarih > 45 * 86400000 || cacheBoyutu > 20 * 1024 ** 3) {
		try { fs.rmSync(x.yol, {force: true}); cacheBoyutu -= x.boyut; } catch {}
	}
	const parcalar = [];
	let cacheHit = 0;
	for (let n = 0; n < araliklar.length; n++) {
		const a = araliklar[n];
		const surum = {onceki: tipSurumu(plan.sahneler[a.i - 1]?.tip), bu: tipSurumu(plan.sahneler[a.i].tip), motor: 'api1'};
		const anahtar = hash({surum, profil, fps, genislik, yukseklik, ao, crf,
			global, gl,
			sahneler: [plan.sahneler[a.i - 1] || null, plan.sahneler[a.i], {sonrakiGecis: plan.sahneler[a.i + 1]?.gecis}],
			bolum: bolumBaglami(a.i), aralik: {uzunluk: a.bit - a.bas + 1},
		});
		const cache = path.join(cacheDizin, `${anahtar}.mp4`);
		if (!fs.existsSync(cache) || fs.statSync(cache).size < 1024) {
			const gecici = path.join(cacheDizin, `${anahtar}.${process.pid}.tmp.mp4`);
			let son = -1;
			try {
				const m = await motor();
				await m.renderMedia({
					composition: m.composition, serveUrl: m.serveUrl, codec: 'h264', outputLocation: gecici, inputProps: m.inputProps,
					frameRange: [a.bas, a.bit], scale: olcek, crf, concurrency: es > 0 ? es : null, chromiumOptions: {gl},
					puppeteerInstance: m.tarayici, timeoutInMilliseconds, logLevel: 'error', overwrite: true,
					onProgress: ({progress}) => {
						const yuzde = Math.floor(montajIlerleme((n + progress) / araliklar.length) * 100);
						if (yuzde !== son) { son = yuzde; console.log(`ILERLEME ${(yuzde / 100).toFixed(2)}`); }
					},
				});
			} catch (e) {
				try { fs.rmSync(gecici,{force:true}); } catch {}
				return {kod: 1, stderr: `sahne ${a.i + 1} render edilemedi: ${String((e && e.stack) || e).slice(0, 4000)}`};
			}
			if (!fs.existsSync(gecici)) return {kod: 1, stderr: `sahne ${a.i + 1} render edilemedi`};
			try { fs.renameSync(gecici, cache); }
			catch (e) {
				if (!fs.existsSync(cache)) throw e;
				fs.rmSync(gecici, {force: true});
			}
		} else { cacheHit++; try { const now=new Date(); fs.utimesSync(cache,now,now); } catch {} console.log(`ILERLEME ${montajIlerleme((n + 1) / araliklar.length).toFixed(2)}`); }
		parcalar.push(cache);
	}
	console.log(`CACHE_SAHNE hit=${cacheHit} miss=${araliklar.length - cacheHit} toplam=${araliklar.length}`);
 	const liste = path.join(os.tmpdir(), `yt-render-concat-${process.pid}-${Date.now()}.txt`);
	const kacir = (y) => y.replace(/'/g, "'\\''");
	fs.writeFileSync(liste, parcalar.map((y) => `file '${kacir(path.resolve(y).replace(/\\/g, '/'))}'`).join('\n'));
	try {
		return await calistir('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', liste, '-c', 'copy', '-movflags', '+faststart', path.resolve(cikti)]);
	} finally { fs.rmSync(liste, {force: true}); }
}

let sonuc;
let sonBlenderYuzde=-1,sonBlenderId;
try {
	if (plan.sahneler.some(s=>s.tip==='blender')) {
		if(kare!==undefined&&profil!=='taslak') throw new Error('Blender tek kare için taslak/viewport kullan; final tam sahne renderı başlatılmaz');
		blenderMedya = await blenderMedyaHazirla(plan,{profil,haritaYolu:arg(profil==='taslak'?'blender-onizlemeler':'blender-manifestler'),publicKok:path.join(KOK,'public'),blender:arg('blender'),genislik,yukseklik,log:s=>process.stderr.write(s),onProgress:(p,id)=>{if(id!==sonBlenderId){console.log('BLENDER_SAHNE '+id);sonBlenderId=id;} const yuzde=Math.floor(p*blenderPayi*100);if(yuzde>sonBlenderYuzde){sonBlenderYuzde=yuzde;console.log(`ILERLEME ${(yuzde/100).toFixed(2)}`);}}});
		plan = blenderMedya.plan;
		console.log('BLENDER_CACHE hit='+blenderMedya.hit+' miss='+blenderMedya.miss);
	}
	fs.writeFileSync(propsYol, JSON.stringify({plan}));
	sonuc = kare !== undefined ? await tekKare() : await videoRender();
} catch(e) {
	sonuc={kod:1,stderr:String(e?.stack||e)};
} finally {
	await motorKapat();
	if(blenderBundle) fs.rmSync(blenderBundle,{recursive:true,force:true});
	if(blenderMedya) await blenderMedya.temizle();
	fs.rmSync(propsYol, {force: true});
}
if (sonuc.kod !== 0) console.error(sonuc.stderr.trim() || `render ${sonuc.kod} koduyla çıktı`);
else if (kare === undefined) console.log('ILERLEME 1.00');
process.exit(sonuc.kod);
