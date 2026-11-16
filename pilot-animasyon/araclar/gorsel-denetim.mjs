/**
 * Anlatım–görsel denetimi (2026-11-16). Çekme ip videosunda anlatım "terrace", "the toilet", "dashed line",
 * "steam", "look closely at the plan" dedi; ekranda karşılığı yoktu ve bunu ancak render sonrası izleyici
 * ajanları yakaladı. Bu modül sözlükle (gorsel-sozluk.json) iki şeyi denetler:
 *   · senaryo (ses öncesi): kitin hiç çizemediği şeyler ve anlatılan nesnelerin listesi
 *   · plan (derleme): anlatılan nesneyi çizen sahne planda var mı; nesnenin söylendiği sahne o nesneyi
 *     çizebilecek tipteyse gereken seçenek açık mı (abKiyas ama ev ≠ teras, banyoElektrik ama plan yok…)
 * SAF: sözlük + metin/plan girer, bulgu listesi çıkar. Uyarıdır; derlemeyi durdurmaz.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NESNE_KATALOG_YOLU = path.join(KOK, 'src', 'bina-kit', 'nesneler', 'nesneler.json');

/**
 * Elle yazılan sözlük + nesne kütüphanesinin kendi kelimeleri (src/bina-kit/nesneler/nesneler.json).
 * Her nesne "odaKesit:nesne=<ad>" gösterenini getirir; durumSozlugu "odaKesit:<durum>=<değer>",
 * sahneSozlugu odaKesit özelliklerini. Aynı adlı ya da ortak kelimeli el girdisine eklenir (kelime +
 * gösteren birleşir), yoksa yeni girdi olur. Yeni nesne eklenince sözlüğe elle yazmak gerekmez.
 */
export function sozlukBirlestir(el, katalog) {
	const out = {...el, nesneler: (el.nesneler ?? []).map((n) => ({...n, kelimeler: [...(n.kelimeler ?? [])], gosteren: [...(n.gosteren ?? [])]})), cizilemez: el.cizilemez ?? []};
	const ekle = (ad, kelimeler, gosteren) => {
		const kl = (kelimeler ?? []).map((k) => String(k).toLowerCase());
		let hedef = out.nesneler.find((n) => n.ad === ad) ?? out.nesneler.find((n) => n.kelimeler.some((k) => kl.includes(k.toLowerCase())));
		if (!hedef) {
			if (!kl.length) return;
			hedef = {ad, kelimeler: [], gosteren: [], kaynak: 'nesneler.json'};
			out.nesneler.push(hedef);
		}
		for (const k of kl) if (!hedef.kelimeler.includes(k)) hedef.kelimeler.push(k);
		for (const g of gosteren) if (!hedef.gosteren.includes(g)) hedef.gosteren.push(g);
	};
	for (const [ad, kat] of Object.entries(katalog?.nesneler ?? {})) {
		ekle(kat.en ?? ad, kat.kelimeler, [`odaKesit:nesne=${ad}`]);
		for (const d of kat.durumSozlugu ?? []) ekle(d.ad, d.kelimeler, [`odaKesit:${d.durum}=${d.deger}`]);
	}
	for (const s of katalog?.sahneSozlugu ?? []) ekle(s.ad, s.kelimeler, s.gosteren ?? []);
	return out;
}

export function nesneKatalogOku(dosya = NESNE_KATALOG_YOLU) {
	try {
		return JSON.parse(fs.readFileSync(dosya, 'utf8'));
	} catch {
		return {nesneler: {}, sahneSozlugu: []};
	}
}

export function sozlukOku(dosya = path.join(KOK, 'araclar', 'gorsel-sozluk.json'), nesneDosya = NESNE_KATALOG_YOLU) {
	let el;
	try {
		el = JSON.parse(fs.readFileSync(dosya, 'utf8'));
	} catch {
		el = {nesneler: [], cizilemez: []};
	}
	return sozlukBirlestir(el, nesneKatalogOku(nesneDosya));
}

const kacis = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const desen = (kelimeler) => new RegExp('(^|[^\\p{L}\\p{N}])(' + kelimeler.map((k) => kacis(k.toLowerCase())).join('|') + ')(?=$|[^\\p{L}\\p{N}])', 'iu');

/** Metinde geçen sözlük kelimesi (ilk eşleşen) ya da null. */
export function gecenKelime(metin, kelimeler) {
	if (!kelimeler?.length) return null;
	const m = String(metin || '').match(desen(kelimeler));
	return m ? m[2].toLowerCase() : null;
}

/** "tip", "tip:anahtar", "tip:anahtar=deger" → {tip, anahtar?, deger?} */
export function gosterenCoz(g) {
	const [tip, kosul] = String(g).split(':');
	if (!kosul) return {tip};
	const [anahtar, deger] = kosul.split('=');
	return deger === undefined ? {tip, anahtar} : {tip, anahtar, deger};
}

// p içinde HERHANGİ bir derinlikte anahtar (değer verilmişse eşit) var mı
function derinde(o, anahtar, deger) {
	if (!o || typeof o !== 'object') return false;
	if (Array.isArray(o)) return o.some((x) => derinde(x, anahtar, deger));
	for (const [k, v] of Object.entries(o)) {
		if (k === anahtar) {
			if (deger === undefined ? v !== undefined && v !== null && v !== false : String(v) === deger) return true;
		}
		if (v && typeof v === 'object' && derinde(v, anahtar, deger)) return true;
	}
	return false;
}

export function sahneGosterir(sahne, g) {
	const c = typeof g === 'string' ? gosterenCoz(g) : g;
	if (!sahne || sahne.tip !== c.tip) return false;
	return c.anahtar ? derinde(sahne.p ?? {}, c.anahtar, c.deger) : true;
}

/** Senaryo metni: anlatılan nesneler ve kitin çizemediği ifadeler. */
export function senaryoDenetle(sozluk, senaryo) {
	const metin = String(senaryo || '');
	const nesneler = [];
	for (const n of sozluk.nesneler ?? []) {
		const k = gecenKelime(metin, n.kelimeler);
		if (k) nesneler.push({ad: n.ad, kelime: k, gosteren: n.gosteren});
	}
	const cizilemez = [];
	for (const c of sozluk.cizilemez ?? []) {
		const k = gecenKelime(metin, c.kelimeler);
		if (k) cizilemez.push({ad: c.ad, kelime: k, not: c.not});
	}
	return {nesneler, cizilemez};
}

/**
 * Plan: sahneler [{tip, birim, p}] + birimler [{metin}] → uyarı metinleri (İngilizce; derleyici çıktısıyla aynı dil).
 * Sahne i, kendi biriminden bir sonraki sahnenin birimine kadar olan anlatımı kapsar.
 */
export function planDenetle(sozluk, sahneler, birimler, enFazla = 10) {
	const uyarilar = [];
	const kapsam = sahneler.map((s, i) => {
		const bas = s.birim;
		const bit = i + 1 < sahneler.length ? sahneler[i + 1].birim : birimler.length;
		return birimler.slice(bas, bit).map((u) => u.metin || '').join(' ');
	});
	for (const n of sozluk.nesneler ?? []) {
		const gosterenler = (n.gosteren ?? []).map(gosterenCoz);
		const anilan = [];
		kapsam.forEach((metin, i) => {
			const k = gecenKelime(metin, n.kelimeler);
			if (k) anilan.push({i, k});
		});
		if (!anilan.length) continue;
		// yerel: nesnenin söylendiği sahne onu çizebilecek tipte ama gereken seçenek kapalı → "şunu aç" (en somut öneri)
		const yerel = [];
		for (const a of anilan) {
			const s = sahneler[a.i];
			const ayniTip = gosterenler.filter((g) => g.tip === s.tip);
			if (!ayniTip.length || ayniTip.some((g) => sahneGosterir(s, g))) continue;
			const oneri = ayniTip.map((g) => (g.anahtar === 'nesne' ? `add {"nesne": "${g.deger}"} to a room's nesneler` : g.deger !== undefined ? `set ${g.anahtar}: ${g.deger}` : `set ${g.anahtar}`));
			yerel.push(`narration–picture: sahneler[${a.i}] (${s.tip}, b${s.birim}) says "${a.k}" but the scene does not show ${n.ad}; ${oneri.join(' or ')}.`);
		}
		uyarilar.push(...yerel);
		// genel: planda bu nesneyi çizen hiçbir sahne yok ve yerel öneri de çıkmadı → sahne ekle ya da cümleyi değiştir
		const birYerde = sahneler.some((s) => gosterenler.some((g) => sahneGosterir(s, g)));
		if (!birYerde && !yerel.length) {
			const yer = anilan.slice(0, 3).map((a) => `sahneler[${a.i}] (b${sahneler[a.i].birim})`).join(', ');
			uyarilar.push(`narration–picture: the narration says "${anilan[0].k}" (${yer}) but no scene draws ${n.ad}; drawn by ${n.gosteren.join(' | ')}. Add such a scene where it is said, or change the sentence.`);
		}
	}
	for (const c of sozluk.cizilemez ?? []) {
		const anilan = [];
		kapsam.forEach((metin, i) => {
			const k = gecenKelime(metin, c.kelimeler);
			if (k) anilan.push({i, k});
		});
		if (anilan.length) uyarilar.push(`narration–picture: "${anilan[0].k}" is said under ${anilan.slice(0, 3).map((a) => `sahneler[${a.i}]`).join(', ')}; the kit cannot draw ${c.ad} — anchor the sentence on a drawn object.`);
	}
	return uyarilar.slice(0, enFazla);
}
