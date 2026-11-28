#!/usr/bin/env node
/**
 * Tam video renderinden ÖNCE planı tek kez bundle eder, her sahneden yapılandırılmış kareler alır
 * ve sahnenin kendi DENETIM2D / DENETIM3D kayıtlarını raporlar.
 */
import {bundle} from '@remotion/bundler';
import {blenderPreflight} from './blender-preflight.mjs';
import {blenderMedyaHazirla} from './blender-medya.mjs';
import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {tipSurumleri} from './kaynak-surum.mjs';
import {globalGorselGirdi} from './render-cache-girdi.mjs';
import {ornekleriHazirla, telemetriSorunlari} from './preflight-ornek.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (ad) => { const i = process.argv.indexOf(`--${ad}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const planYol = arg('plan');
const cikti = arg('cikti');
const ayarYol = arg('ayar');
if (!planYol || !cikti || !fs.existsSync(planYol)) {
	console.error('kullanım: plan-preflight.mjs --plan plan.json --cikti klasor [--ayar preflight.json]');
	process.exit(2);
}
const oku = (y, yoksa = {}) => y && fs.existsSync(y) ? JSON.parse(fs.readFileSync(y, 'utf8').replace(/^\uFEFF/, '')) : yoksa;
let plan = oku(planYol);
const ayar = oku(ayarYol, {});
const oranlar = Array.isArray(ayar.ornekler) && ayar.ornekler.length ? ayar.ornekler : [0.15, 0.5, 0.85];
const kurallar = new Set(Array.isArray(ayar.kurallar) && ayar.kurallar.length
	? ayar.kurallar.map(String)
	: ['etiket_cakismasi', 'altyazi_guvenli_alani', 'metin_tasmasi', 'kamera_geometrisi']);
const kuralAcik = (...adlar) => adlar.some((ad) => kurallar.has(ad));
const scale = Math.max(0.2, Math.min(1, Number(ayar.scale) || 0.5));
const fps = Number(plan.fps) || 30;
const gl = process.env.YT_RENDER_GL || 'angle';
const timeoutInMilliseconds = Math.max(30000, Number(process.env.YT_RENDER_TIMEOUT_MS) || 30000);
const es = Math.max(1, Math.min(4, Math.floor(Number(process.env.YT_PREFLIGHT_CONCURRENCY) || 4)));
fs.mkdirSync(cikti, {recursive: true});
for (const ad of fs.readdirSync(cikti)) if (/^(s\d+-o\d+\.png|manifest\.json)$/.test(ad)) fs.rmSync(path.join(cikti, ad), {force: true});

const {sahneler, kareler, uyarilar: ornekUyarilari} = ornekleriHazirla(plan, oranlar);
const guvenli = Array.isArray(ayar.guvenliAlanlar) ? ayar.guvenliAlanlar : [];
const kesisir = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const pxAlan = (a) => ({x0: Number(a.x) * 1920, y0: Number(a.y) * 1080, x1: (Number(a.x) + Number(a.w)) * 1920, y1: (Number(a.y) + Number(a.h)) * 1080});
const bulgular = [];
const hatalar = [];
const uyarilar = [...ornekUyarilari];

let tarayici = null, medya = null, blenderRapor = null, blenderBundle = null;
try {
	if(plan.sahneler.some(s=>s.tip==='blender')) {
		blenderRapor=await blenderPreflight(plan,{haritaYolu:arg('blender-manifestler'),blender:arg('blender'),guvenliAlanlar:guvenli});
		uyarilar.push(...blenderRapor.uyarilar);
		if(!blenderRapor.ok)throw Error(blenderRapor.hatalar.join(' · '));
		medya=await blenderMedyaHazirla(plan,{profil:'taslak',haritaYolu:arg('blender-onizlemeler'),publicKok:path.join(KOK,'public')});
		plan=medya.plan;
	}
	const serveUrl = await bundle({entryPoint: path.join(KOK, 'src/index.tsx'),...(medya?.publicDir?{publicDir:medya.publicDir}:{})});
	if(medya?.publicDir)blenderBundle=serveUrl;
	const inputProps = {plan: {...plan, _render: {profil: 'taslak', ao: 'medium'}}, denetim: true};
	tarayici = await openBrowser('chrome', {chromiumOptions: {gl}, logLevel: 'error'});
	const composition = await selectComposition({serveUrl, id: 'KanalVideo', inputProps, puppeteerInstance: tarayici, chromiumOptions: {gl}, timeoutInMilliseconds});
	// Kare önbelleği: sahne + komşusu + tip kaynak özeti + mutlak kare + bölüm bağlamı + o andaki
	// altyazı aynıysa kare ve denetim kayıtları yeniden üretilmez. Kareler 4'erli, tek tarayıcıda alınır.
	const surum = tipSurumleri(KOK, ['araclar/plan-preflight.mjs', 'araclar/preflight-ornek.mjs']);
	const onbDizin = path.join(KOK, '.render-cache', 'preflight');
	fs.mkdirSync(onbDizin, {recursive: true});
	const bolumBaglami = (i) => plan.sahneler.slice(0, i + 1).map((s, n) => (s.tip === 'pafta' || s.bolum !== undefined ? {n, tip: s.tip, p: s.tip === 'pafta' ? s.p : undefined, bolum: s.bolum} : null)).filter(Boolean);
	let isabet = 0;
	const kareIsle = async (k) => {
		const dosya = path.join(cikti, `s${String(k.i + 1).padStart(3, '0')}-o${k.ornek + 1}.png`);
		const frame = Math.max(0, Math.min(composition.durationInFrames - 1, k.frame));
		const anahtar = createHash('sha256').update(JSON.stringify({v: 3, gl, scale, fps, frame, global: globalGorselGirdi(plan),
			sahne: plan.sahneler[k.i], onceki: plan.sahneler[k.i - 1] || null, sonrakiGecis: plan.sahneler[k.i + 1]?.gecis,
			tip: [surum.tip(plan.sahneler[k.i - 1]?.tip), surum.tip(plan.sahneler[k.i].tip)], bolum: bolumBaglami(k.i)})).digest('hex');
		const png = path.join(onbDizin, anahtar + '.png');
		const kayit = path.join(onbDizin, anahtar + '.json');
		if (fs.existsSync(png) && fs.existsSync(kayit)) {
			try {
				const veri = JSON.parse(fs.readFileSync(kayit, 'utf8'));
				if (!telemetriSorunlari(k, veri).length && Array.isArray(veri.ikiD) && Array.isArray(veri.capa3D) && fs.statSync(png).size > 0) {
					isabet++; fs.copyFileSync(png, dosya); return {k, dosya, ...veri};
				}
			} catch { /* bozuk cache yeniden çizilir */ }
		}
		const ikiD = [];
		const ucD = [];
		const capa3D = [];
		const sahneLog = [];
		let logHatasi = false;
		await renderStill({
			composition, serveUrl, inputProps, output: dosya, frame, scale, puppeteerInstance: tarayici, chromiumOptions: {gl}, timeoutInMilliseconds,
			onBrowserLog: (log) => {
				const m = String(log.text ?? '').match(/^(DENETIM2D|DENETIM3D|DENETIMCAPA|DENETIMSAHNE)\s+(.+)$/);
				if (!m) return;
				try { (m[1] === 'DENETIM2D' ? ikiD : m[1] === 'DENETIM3D' ? ucD : m[1] === 'DENETIMSAHNE' ? sahneLog : capa3D).push(JSON.parse(m[2])); } catch { logHatasi = true; }
			},
		});
		const veri = {ikiD, ucD, capa3D, sahneLog, logHatasi};
		if (!telemetriSorunlari(k, veri).length) try { fs.copyFileSync(dosya, png); fs.writeFileSync(kayit, JSON.stringify(veri)); } catch {}
		return {k, dosya, ...veri};
	};
	const sonuclar = new Array(kareler.length);
	let sira = 0;
	const isci = async () => { while (sira < kareler.length) { const j = sira++; sonuclar[j] = await kareIsle(kareler[j]); } };
	const isciSonuclari = await Promise.allSettled(Array.from({length: Math.min(es, kareler.length)}, isci));
	const red = isciSonuclari.find(r => r.status === 'rejected');
	if (red) throw red.reason;
	console.error(`PREFLIGHT_ONBELLEK hit=${isabet} miss=${kareler.length - isabet}`);
	for (const sonuc of sonuclar) {
		const {k, dosya, ikiD, ucD, capa3D} = sonuc;
		const tumEtiketKayitlari = ikiD.flat().filter((x) => x);
		const etiketHam = tumEtiketKayitlari.filter((x) => Number(x.op) > 0.5);
		const etiketler = [...new Map(etiketHam.map((x) => [`${x.metin}|${[x.x0,x.y0,x.x1,x.y1].map((n)=>Number(n).toFixed(1)).join('|')}`, x])).values()];
		const sorun = telemetriSorunlari(k, sonuc);
		for (let a = 0; a < etiketler.length; a++) {
			const e = etiketler[a];
			if (kuralAcik('capa_gorunurlugu') && Number(e.hamOp ?? e.op) > 0.5 && e.capaKadrajda === false && Number(e.op) > 0.5) sorun.push({tur: 'capa_kadraj_disinda', metin: e.metin});
			if (kuralAcik('metin_tasmasi', 'tasmasiz_metin') && (e.x0 < 0 || e.y0 < 0 || e.x1 > 1920 || e.y1 > 1080)) sorun.push({tur: 'metin_tasmasi', metin: e.metin});
			if (kuralAcik('etiket_cakismasi')) for (let b = a + 1; b < etiketler.length; b++) if (kesisir(e, etiketler[b])) sorun.push({tur: 'etiket_cakismasi', a: e.metin, b: etiketler[b].metin});
			if (kuralAcik('altyazi_guvenli_alani', 'guvenli_alan')) for (const z of guvenli) if (kesisir(e, pxAlan(z))) sorun.push({tur: 'guvenli_alan', metin: e.metin, alan: z.ad || 'alan'});
		}
		const gecerli3D = ucD.filter(x => x?.frame === k.yerelFrame);
		const carpismalar = [...new Map(gecerli3D.flatMap((x) => Array.isArray(x?.carpisma) ? x.carpisma : []).map((x) => [JSON.stringify(x), x])).values()];
		const carpisma3d = carpismalar.length;
		if (carpisma3d) sorun.push({tur: 'geometri_kesismesi', adet: carpisma3d});
		const sonCapaDurumu = new Map();
		for (const x of capa3D.flat()) if (x?.ad && x.frame === k.yerelFrame) sonCapaDurumu.set(x.ad, x);
		if (kuralAcik('capa_gorunurlugu')) for (const x of sonCapaDurumu.values()) if (x && x.gorunur === false) {
			// Örtülü/kadraj dışı çapa kabul edilmez; fakat etiketi ortak katman gerçekten gizlediyse
			// ekranda asılı bir kılavuz kalmaz. hamOp görünmek istediğini, op son görünürlüğü taşır.
			// Kadraj dışı + gizli etiket serbest (yakın planda başka nesneye bakılırken etiket söner, tasarım gereği).
			// ÖRTÜLÜ çapa ise serbest değil: anlatım etiketi isterken ekranda hiçbir şey olmuyor. Çatı arası videosunda
			// (2026-11-17) çatı çapaları çatı levhasının içinde kaldı; etiketler ve hava yolları gizlendi, preflight temiz dedi.
			const bagli = [...tumEtiketKayitlari].reverse().find((e) => e.capaId === x.ad && Number(e.hamOp ?? e.op) > 0.5);
			const guvenleGizli = !!bagli && Number(bagli.op) <= 0.5 && !x.ortulu;
			if (!guvenleGizli) sorun.push({tur: x.ortulu ? (bagli ? 'etiket_gizlendi_capa_ortulu' : 'capa_ortulu') : 'capa_kadraj_disinda', metin: bagli?.metin ?? x.ad});
		}
		const kameraIcinde = gecerli3D.reduce((n, x) => n + (Array.isArray(x?.kameraIcinde) ? x.kameraIcinde.length : 0), 0);
		if (kuralAcik('kamera_geometrisi') && kameraIcinde) sorun.push({tur: 'kamera_geometri_icinde', adet: kameraIcinde});
		bulgular.push({sahne: k.i, tip: k.tip, ornek: k.ornek, oran: k.oran, t: +k.t.toFixed(3), dosya, etiket: etiketler.length,
			geometri: carpismalar.slice(0, 60), sorun});
		for (const x of sorun) {
			const metin = `scene ${k.i + 1} (${k.tip}) @ ${k.t.toFixed(2)} s: ${x.tur}` + (x.metin ? ` — ${x.metin}` : '') + (x.alan ? ` → ${x.alan}` : '');
			if (x.duzey === 'uyari') uyarilar.push(metin); else hatalar.push(metin);
		}
	}
} catch (e) {
	hatalar.push(`preflight render failed: ${e.message}`);
} finally {
	if (tarayici) await Promise.race([tarayici.close({silent: true}).catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
	if(blenderBundle)fs.rmSync(blenderBundle,{recursive:true,force:true});
	if(medya)await medya.temizle();
}

const manifest = {surum: 2, ...(blenderRapor?{blender:blenderRapor}:{}), plan: path.resolve(planYol), oranlar, kurallar: [...kurallar], guvenliAlanlar: guvenli, sahneler, kareler: bulgular, hatalar: [...new Set([...hatalar, ...(bulgular.length !== kareler.length || !kareler.length ? ['preflight kare kapsamı eksik'] : [])])], uyarilar: [...new Set(uyarilar)]};
const manifestYol = path.join(cikti, 'manifest.json');
fs.writeFileSync(manifestYol, JSON.stringify(manifest, null, 1));
console.log(`SONUC ${JSON.stringify({ok: manifest.hatalar.length === 0, hatalar: manifest.hatalar, uyarilar: manifest.uyarilar, ozet: {manifest: manifestYol, klasor: path.resolve(cikti), kare: bulgular.length, sahne: sahneler.length}})}`);
// Açık tarayıcı tutamakları süreci ayakta tutmasın.
process.exit(manifest.hatalar.length ? 1 : 0);
