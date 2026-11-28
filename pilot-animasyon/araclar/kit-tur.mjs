#!/usr/bin/env node
/**
 * KİT TURU: kitin her sahne tipini ve seçenek birleşimini (araclar/kit-tur.json) video dışında bir kez
 * çizer ve ön kontrolden (plan-preflight.mjs: 3B çarpışma, etiket çakışması, altyazı bandı, örtülü çapa,
 * taşan yazı) geçirir.
 *
 * Neden: çatı arası videosunda (2026-11-17) kar ile buzun iç içe çizilmesi, halının yatağa girmesi,
 * pencere bulutunun dolaba binmesi gibi kit kusurları VİDEO SIRASINDA çıktı; her biri bir render turu
 * (20-30 dk) yedi. Kit değiştiğinde (src/bina-kit, src/noki) video başlamadan bu tur koşulur.
 *
 *   node araclar/kit-tur.mjs                 hepsi
 *   node araclar/kit-tur.mjs --tip akis      yalnız bir sahne tipi (virgülle birkaç tip)
 *   node araclar/kit-tur.mjs --liste         turdaki sahneleri sayar, çizmez
 *
 * Kareler önbelleklidir (sahne + tipin kaynak sürümü): kit değişmediyse saniyeler, yalnız değişen tipin
 * sahneleri yeniden çizilir. Kareler ve manifest: .render-cache/kit-tur/. Çıkış kodu 0 = temiz.
 * Son stdout satırı: SONUC {ok, hatalar, uyarilar, ozet}
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {derle} from './plan-derle.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (ad) => { const i = process.argv.indexOf(`--${ad}`); return i >= 0 ? (process.argv[i + 1] ?? '') : undefined; };
const oku = (g) => JSON.parse(fs.readFileSync(path.join(KOK, g), 'utf8').replace(/^﻿/, ''));

/** Tur sahnelerinden derlenmiş plan kurar. Her sahne kendi biriminde, BIRIM sn ekranda kalır. */
export const BIRIM = 8;
export function turPlani(sahneler) {
	const taslak = {baslik: 'Kit tour', kalip: 'olcek', sahneler: sahneler.map(({ad, ...s}, i) => ({...s, birim: i, gecis: 'kesme'}))};
	const birimler = sahneler.map((s, i) => ({bas: i * BIRIM + 0.1, bit: i * BIRIM + BIRIM - 0.4, metin: `Kit tour line ${i + 1}: this subtitle checks the safe band under the picture.`}));
	const zamanlama = {sure: sahneler.length * BIRIM, birimler};
	// kitTur: iskelet/çeşitlilik/ritim kuralları (videonun kurgusu) atlanır; şema, çapa ve nesne denetimleri kalır
	return derle(taslak, zamanlama, {kitTur: true, altyazi: true, basBosluk: 0});
}

const dogrudan = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (dogrudan) {
	const tum = oku('araclar/kit-tur.json').sahneler;
	const tipler = arg('tip') ? new Set(String(arg('tip')).split(',').map((x) => x.trim()).filter(Boolean)) : null;
	const secilen = tipler ? tum.filter((s) => tipler.has(s.tip)) : tum;
	const manifestler = arg('blender-manifestler'), onizlemeler = arg('blender-onizlemeler');
	const blenderHazir = !!manifestler && !!onizlemeler;
	const blenderBekleyen = blenderHazir ? [] : secilen.filter(s=>s.tip==='blender');
	// Liste ve derleme kapsamı tamdır; eski kitin görsel turu yerel Blender
	// dosyaları olmadan da çalışır. Eksik Blender görsel testi açık raporlanır.
	const sahneler = blenderHazir || process.argv.includes('--liste') ? secilen : secilen.filter(s=>s.tip!=='blender');
	const sayim = {};
	for (const s of secilen) sayim[s.tip] = (sayim[s.tip] || 0) + 1;
	const semaTipleri = Object.keys(oku('src/bina-kit/katalog.sema.json').tipler);
	const eksikTip = tipler ? [] : semaTipleri.filter((t) => !sayim[t]);
	if (process.argv.includes('--liste')) {
		console.log(`${sahneler.length} sahne: ` + Object.entries(sayim).map(([t, n]) => `${t}×${n}`).join(' '));
		if (eksikTip.length) console.log('turda örneği olmayan tipler: ' + eksikTip.join(' '));
		process.exit(0);
	}
	const bitir = (sonuc, kod) => { console.log('SONUC ' + JSON.stringify(sonuc)); process.exit(kod); };
	if (blenderBekleyen.length && tipler?.has('blender')) bitir({ok:false, hatalar:['Blender görsel turu için --blender-manifestler ve --blender-onizlemeler gerekli'], uyarilar:[], ozet:{blenderBekleyen:blenderBekleyen.map(s=>s.id)}},2);
	if (!sahneler.length) bitir({ok: false, hatalar: ['turda sahne yok' + (tipler ? ` (tip: ${[...tipler].join(', ')})` : '')], uyarilar: []}, 2);

	const d = turPlani(sahneler);
	if (!d.ok || !d.plan) {
		// Tur sahnesi derlenmiyorsa şema değişmiş demektir: kit-tur.json güncellenmeli.
		const hatalar = (d.hatalar || []).map((h) => h.replace(/^sahneler\[(\d+)\]/, (_, i) => `${sahneler[+i]?.ad ?? 'sahne ' + i}`));
		for (const h of hatalar) console.error('  derleme: ' + h);
		bitir({ok: false, asama: 'derleme', hatalar, uyarilar: [], ozet: {sahne: sahneler.length}}, 1);
	}
	const klasor = path.join(KOK, '.render-cache', 'kit-tur');
	fs.mkdirSync(klasor, {recursive: true});
	const planYol = path.join(klasor, 'plan.json');
	fs.writeFileSync(planYol, JSON.stringify(d.plan));
	// Ön kontrol ayarı videonun taslak profilindekiyle aynı (uretici.json): tur, videonun göreceği denetimi görür.
	const paket = oku('uretici.json');
	const qc = paket.renderProfilleri?.taslak?.tarama?.storyboardQc ?? {};
	const ayarYol = path.join(klasor, 'ayar.json');
	fs.writeFileSync(ayarYol, JSON.stringify({...qc, scale: 0.5}));
	const t0 = Date.now();
	const r = spawnSync(process.execPath, [path.join(KOK, 'araclar', 'plan-preflight.mjs'), '--plan', planYol, '--cikti', klasor, '--ayar', ayarYol, ...(blenderHazir ? ['--blender-manifestler',path.resolve(manifestler),'--blender-onizlemeler',path.resolve(onizlemeler),...(arg('blender')?['--blender',arg('blender')]:[])] : [])],
		{cwd: KOK, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true});
	const satir = String(r.stdout || '').split(/\r?\n/).reverse().find((s) => s.startsWith('SONUC '));
	let s = null;
	try { s = satir ? JSON.parse(satir.slice(6)) : null; } catch {}
	if (!s) bitir({ok: false, asama: 'preflight', hatalar: ['ön kontrol sonuç vermedi: ' + String(r.stderr || r.stdout || '').slice(-400).replace(/\s+/g, ' ')], uyarilar: []}, 1);
	// "scene 12 (akis) @ 93.20 s: …" → tur sahnesinin adıyla
	const adla = (h) => h.replace(/^scene (\d+) \(([^)]+)\) @ ([\d.]+) s/, (_, n, tip, t) => {
		const i = Number(n) - 1;
		return `${sahneler[i]?.ad ?? tip} (sahne ${n}, ${(Number(t) - i * BIRIM).toFixed(1)} sn, kare s${String(n).padStart(3, '0')}-o*.png)`;
	});
	const hatalar = (s.hatalar || []).map(adla), uyarilar = (s.uyarilar || []).map(adla);
	if(blenderBekleyen.length){const u='Blender görsel turu bekliyor: '+blenderBekleyen.map(s=>s.id).join(', ')+' (yerel manifest/viewport gerekli)';uyarilar.push(u);console.warn(u);}
	const kusurlu = [...new Set(hatalar.map((h) => h.split(' (')[0]))];
	const onb = String(r.stderr || '').match(/PREFLIGHT_ONBELLEK hit=(\d+) miss=(\d+)/);
	console.log(`kit turu: ${sahneler.length} sahne, ${s.ozet?.kare ?? '?'} kare, ${Math.round((Date.now() - t0) / 1000)} sn`
		+ (onb ? ` (önbellekten ${onb[1]}, çizilen ${onb[2]})` : ''));
	if (eksikTip.length) console.log('turda örneği olmayan tipler: ' + eksikTip.join(' '));
	if (hatalar.length) { console.log(`${hatalar.length} bulgu, ${kusurlu.length} sahnede:`); for (const h of hatalar) console.log('  ' + h); }
	else console.log('çizilen sahnelerin mevcut denetimleri temiz'+(blenderBekleyen.length?'; Blender görsel turu henüz doğrulanmadı':''));
	bitir({ok: hatalar.length === 0, hatalar, uyarilar, ozet: {sahne: sahneler.length, kare: s.ozet?.kare, klasor, kusurluSahne: kusurlu, eksikTip, blenderBekleyen:blenderBekleyen.map(s=>s.id)}}, hatalar.length ? 1 : 0);
}
