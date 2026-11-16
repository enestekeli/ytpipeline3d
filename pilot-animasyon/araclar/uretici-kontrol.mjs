#!/usr/bin/env node
/**
 * Bina kiti — kendini sınama (üretici paketinin "kontrol" komutu).
 *
 * 1. Remotion kurulu mu, kompozisyon kayıtlı mı
 * 2. Şemadaki her sahne tipi BinaVideo'da kayıtlı mı (ve tersi), KATALOG.md'de anlatılmış mı
 * 3. Örnek taslak (araclar/ornek) derleniyor mu
 * 4. Bozuk taslak gerçekten reddediliyor mu (derleyici körleşmesin)
 *
 * Çıktı: stdout son satır "SONUC {ok, hatalar[], uyarilar[], ozet}".  --kare verilirse örnek plandan tek kare de çizer.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {derle} from './plan-derle.mjs';
import {katalogGuncelle} from './nesne-katalog.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hatalar = [];
const uyarilar = [];
const oku = (g) => fs.readFileSync(path.join(KOK, g), 'utf8');

// 1
if (!fs.existsSync(path.join(KOK, 'node_modules/@remotion/cli/remotion-cli.js'))) hatalar.push('Remotion kurulu değil (pilot-animasyon içinde npm install)');
if (!/id="KanalVideo"/.test(oku('src/index.tsx'))) hatalar.push('src/index.tsx içinde KanalVideo kompozisyonu yok');

// 2
const sema = JSON.parse(oku('src/bina-kit/katalog.sema.json'));
const kaynak = oku('src/bina-kit/BinaVideo.tsx');
const blok = kaynak.slice(kaynak.indexOf('SAHNE_TIPLERI'), kaynak.indexOf('};', kaynak.indexOf('SAHNE_TIPLERI')));
const kayitli = new Set([...blok.matchAll(/^\s*([a-zA-Z]+):/gm)].map((m) => m[1]));
const semada = Object.keys(sema.tipler);
for (const t of semada) if (!kayitli.has(t)) hatalar.push(`şemada var, BinaVideo'da kayıtlı değil: ${t}`);
for (const t of kayitli) if (!sema.tipler[t] && t !== 'baslikKarti') uyarilar.push(`BinaVideo'da var, şemada yok (LLM kullanamaz): ${t}`);
const katalog = oku('src/bina-kit/KATALOG.md');
for (const t of semada) if (!katalog.includes(`\`${t}\``)) hatalar.push(`KATALOG.md sahne tipini anlatmıyor: ${t}`);
for (const [aile, tablo] of Object.entries({kesit: sema.capalar.kesit, oda: sema.capalar.oda, ev: sema.capalar.ev.kutu})) {
	for (const ad of Object.keys(tablo)) if (!katalog.includes(ad)) uyarilar.push(`KATALOG.md çapayı anmıyor: ${aile}/${ad}`);
}

// 2b. nesne kütüphanesi: KATALOG.md'nin nesne tablosu nesneler.json'dan üretilmiş ve güncel mi
const nesneKatalog = JSON.parse(oku('src/bina-kit/nesneler/nesneler.json'));
try {
	if (katalogGuncelle(katalog, nesneKatalog) !== katalog) hatalar.push('KATALOG.md nesne tablosu eski: node araclar/nesne-katalog.mjs --yaz');
} catch (e) {
	hatalar.push(`KATALOG.md nesne tablosu: ${e.message}`);
}
const nesneKaydi = oku('src/bina-kit/nesneler/banyo.tsx');
for (const [ad, n] of Object.entries(nesneKatalog.nesneler)) {
	// GLTF nesnesi (kaynak) bileşensizdir: genel GltfNesne çizer; model dosyası public/ altında olmalı
	if (n.kaynak) {
		if (!fs.existsSync(path.join(KOK, n.kaynak.gltf))) hatalar.push(`nesne modeli yok: ${ad} → ${n.kaynak.gltf}`);
		if (n.kaynak.lisans !== 'CC0') hatalar.push(`nesne modeli CC0 değil: ${ad}`);
	} else if (!nesneKaydi.includes(`'${ad}': {Bilesen`) && !nesneKaydi.includes(`${ad}: {Bilesen`)) hatalar.push(`nesne kataloğunda var, bileşeni kayıtlı değil: ${ad}`);
}

// 3
const taslak = JSON.parse(oku('araclar/ornek/taslak.json'));
const zaman = JSON.parse(oku('araclar/ornek/zamanlama.json'));
const r = derle(taslak, zaman, {});
if (!r.ok) hatalar.push(...r.hatalar.map((h) => `örnek taslak derlenmedi: ${h}`));

// 4
const bozuk = JSON.parse(JSON.stringify(taslak));
bozuk.sahneler[0].tip = 'yokBoyleTip';
if (derle(bozuk, zaman, {}).ok) hatalar.push('derleyici bilinmeyen sahne tipini kabul etti');
const bozuk2 = JSON.parse(JSON.stringify(taslak));
bozuk2.sahneler = bozuk2.sahneler.filter((s) => s.tip !== 'asBuilt');
if (derle(bozuk2, zaman, {}).ok) hatalar.push('derleyici kapanışsız (asBuilt yok) taslağı kabul etti');

// isteğe bağlı: gerçek kare
let kare = null;
if (process.argv.includes('--kare') && r.ok && !hatalar.length) {
	const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'bina-kit-'));
	const planYol = path.join(gecici, 'plan.json');
	fs.writeFileSync(planYol, JSON.stringify(r.plan));
	kare = path.join(gecici, 'kare.jpg');
	const c = spawnSync(process.execPath, [path.join(KOK, 'araclar/plan-render.mjs'), '--plan', planYol, '--kare', '6', '--cikti', kare], {cwd: KOK, encoding: 'utf8', windowsHide: true});
	if (c.status !== 0 || !fs.existsSync(kare)) hatalar.push(`örnek kare çizilemedi: ${(c.stderr || '').trim().slice(-400)}`);
}

console.log(`SONUC ${JSON.stringify({ok: hatalar.length === 0, hatalar, uyarilar, ozet: {tip: semada.length, ornekSahne: r.ozet?.sahne ?? 0, ornekSure: r.ozet?.sure ?? 0, kare}})}`);
