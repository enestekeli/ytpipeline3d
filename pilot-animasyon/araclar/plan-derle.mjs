#!/usr/bin/env node
/**
 * Bina kiti — plan derleyici (üretici paketinin "derle" komutu).
 *
 * Girdi : --taslak taslak.json     LLM'in yazdığı sahne taslağı (KATALOG.md biçimi)
 *         --zamanlama zaman.json   {sure, birimler:[{bas,bit,metin}], altyazi?:[{bas,bit,metin}]}  (saniye, ses dosyasına göre)
 *         --secenekler s.json      (ops.) {fps, altyazi, kimlik, basBosluk, sonBosluk, baslik}
 *         --cikti plan.json        BinaVideo'nun okuduğu plan
 * Çıktı : stdout son satır  "SONUC {json}"  →  {ok, hatalar[], uyarilar[], ozet{sure,kare,sahne,sesGecikme,...}}
 *         ok:false ise plan yazılmaz; hatalar LLM'e geri verilecek kadar açık yazılır (İngilizce).
 *
 * Zaman kuralı: sahne i, kendi ilk biriminin sesinden GIRIS[gecis] sn önce başlar, sonraki sahnenin başında biter.
 * Üst üste binen geçişte (aydinger) ÖNCEKİ sahne ORTUSME kadar uzatılır; toplam süre sesle kare kare aynı kalır.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {blenderIdGecerli, blenderPlanDogrula, gorselAile, BLENDER_2D_TIPLER} from './blender-plan.mjs';
import {planDenetle, sozlukOku} from './gorsel-denetim.mjs';
import {hedefDenetle, odaKur} from '../src/bina-kit/nesneler/yerlesim.mjs';
import {detayDenetle} from '../src/bina-kit/detay/geometri.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMA = JSON.parse(fs.readFileSync(path.join(KOK, 'src/bina-kit/katalog.sema.json'), 'utf8'));
/** Nesne kütüphanesi (tek kaynak): odaKesit'in nesne adları ve nesneye özgü durum alanları şemaya buradan girer. */
export const NESNELER = JSON.parse(fs.readFileSync(path.join(KOK, 'src/bina-kit/nesneler/nesneler.json'), 'utf8')).nesneler;
{
	const alanlar = SEMA.tipler.odaKesit?.p?.odalar?.oge?.alanlar?.nesneler?.oge?.alanlar;
	if (alanlar) {
		alanlar.nesne.secenek = Object.keys(NESNELER);
		for (const [ad, kat] of Object.entries(NESNELER))
			for (const [alan, sema] of Object.entries(kat.durumlar ?? {})) {
				const {aciklama, ...temiz} = sema;
				if (alanlar[alan] && JSON.stringify(alanlar[alan]) !== JSON.stringify(temiz)) throw new Error(`nesneler.json: "${ad}.${alan}" başka bir nesnede farklı türle tanımlı`);
				alanlar[alan] = temiz;
			}
	}
}

export const ORTUSME = {aydinger: 0.8};
export const GIRIS = {aydinger: 0.5, beyaz: 0.45, kesme: 0.1};
const KALIPLAR = ['supheliler', 'takip', 'zaman', 'sokum', 'ikiBina', 'olcek'];
const ALTYAZI_UST = 822; // altyazı bandının üst sınırı (px); yazılar/kaşeler bunun altına inmez

// Yarım değerler hep yukarı yuvarlanır (+1e-6): 0,085 gibi bir fark kayan nokta gürültüsüyle bazen 0,08 bazen
// 0,09 çıkıyordu; ses yeniden alınıp bütün zamanlar aynı miktarda kayınca sahnenin kendi zamanları değişmediği
// hâlde derlenen sahne farklı görünüyor, render önbelleği ıskalıyordu (ölçüldü 2026-11-18: 46 sahnede 2).
const yuvarla = (x, n = 3) => Math.round(x * 10 ** n + 1e-6) / 10 ** n;
/** Süreler aşağı yuvarlanır: yukarı yuvarlanmış başlangıç + yukarı yuvarlanmış süre sahne sonunu aşmasın. */
const asagi = (x, n = 2) => Math.floor(x * 10 ** n + 1e-6) / 10 ** n;

/** "b7", "b7+0.5", "son", "son-1" ya da sayı → sahne içi saniye. */
function zamanCoz(deger, yol, b, hatalar) {
	if (typeof deger === 'number' && Number.isFinite(deger)) return deger;
	if (typeof deger === 'string') {
		const m = deger.trim().match(/^(b(\d+)|son)\s*([+-]\s*\d+(?:\.\d+)?)?$/);
		if (m) {
			const ek = m[3] ? Number(m[3].replace(/\s/g, '')) : 0;
			if (m[1] === 'son') return b.gorunur + ek;
			const n = Number(m[2]);
			if (n < b.ilkBirim || n > b.sonBirim) {
				hatalar.push(`${yol}: "${deger}" refers to unit b${n}, but this scene only covers b${b.ilkBirim}..b${b.sonBirim}`);
				return null;
			}
			return b.birimBas[n] - b.bas + ek;
		}
	}
	hatalar.push(`${yol}: time must be a number (seconds inside the scene), "bN", "bN+1.5", "son" or "son-1"; got ${JSON.stringify(deger)}`);
	return null;
}

function dogrula(deger, sema, yol, b, hatalar) {
	const tur = sema.tur;
	if (tur === 'herhangi') return deger;
	if (tur === 'sayi') {
		if (typeof deger !== 'number' || !Number.isFinite(deger)) return hatalar.push(`${yol}: expected a number, got ${JSON.stringify(deger)}`), undefined;
		if (sema.enAz !== undefined && deger < sema.enAz) hatalar.push(`${yol}: ${deger} is below the minimum ${sema.enAz}`);
		if (sema.enCok !== undefined && deger > sema.enCok) hatalar.push(`${yol}: ${deger} is above the maximum ${sema.enCok}`);
		return deger;
	}
	if (tur === 'metin') {
		if (typeof deger !== 'string') return hatalar.push(`${yol}: expected text, got ${JSON.stringify(deger)}`), undefined;
		const m = deger.trim();
		if (sema.zorunlu && !m) hatalar.push(`${yol}: must not be empty`);
		if (sema.enFazla && m.length > sema.enFazla) hatalar.push(`${yol}: "${m}" is ${m.length} characters; the limit is ${sema.enFazla} (it would overflow its box)`);
		return m;
	}
	if (tur === 'mantik') {
		if (typeof deger !== 'boolean') return hatalar.push(`${yol}: expected true/false`), undefined;
		return deger;
	}
	if (tur === 'renk') {
		if (typeof deger !== 'string' || !/^#[0-9a-f]{6}$/i.test(deger)) return hatalar.push(`${yol}: expected a colour like "#e2a36b"`), undefined;
		return deger;
	}
	if (tur === 'secenek') {
		if (!sema.secenek.includes(deger)) return hatalar.push(`${yol}: ${JSON.stringify(deger)} is not allowed; use one of ${sema.secenek.join(' | ')}`), undefined;
		return deger;
	}
	if (tur === 'zaman') {
		const t = zamanCoz(deger, yol, b, hatalar);
		if (t === null) return undefined;
		if (t < -0.001 || t > b.gorunur + 0.001) hatalar.push(`${yol}: ${JSON.stringify(deger)} resolves to ${yuvarla(t, 2)} s, outside this scene (0..${yuvarla(b.gorunur, 2)} s)`);
		return yuvarla(Math.max(0, t), 2);
	}
	if (tur === 'nokta') {
		if (typeof deger === 'string') {
			const aile = sema.capa;
			const tablo = aile === 'ev' ? SEMA.capalar.ev[b.ev ?? 'kutu'] : aile ? SEMA.capalar[aile] : null;
			if (!tablo) return hatalar.push(`${yol}: named anchors are not available here; give [x, y, z]`), undefined;
			if (!tablo[deger]) return hatalar.push(`${yol}: unknown anchor "${deger}"; available: ${Object.keys(tablo).join(', ')}`), undefined;
			// iki evli kesitte ana ev sola kayar (KesitSahne solX = -5,3): çapalar da onunla kayar, yoksa ikinci eve düşer
			if (aile === 'kesit' && b.ikinciEv) return [tablo[deger][0] - 5.3, tablo[deger][1], tablo[deger][2]];
			return tablo[deger];
		}
		if (!Array.isArray(deger) || deger.length !== 3 || deger.some((x) => typeof x !== 'number' || !Number.isFinite(x)))
			return hatalar.push(`${yol}: expected [x, y, z]${sema.capa ? ' or an anchor name' : ''}, got ${JSON.stringify(deger)}`), undefined;
		return deger;
	}
	if (tur === 'dizi') {
		if (!Array.isArray(deger)) return hatalar.push(`${yol}: expected a list`), undefined;
		if (sema.enAzOge !== undefined && deger.length < sema.enAzOge) hatalar.push(`${yol}: needs at least ${sema.enAzOge} item(s), has ${deger.length}`);
		if (sema.enFazlaOge !== undefined && deger.length > sema.enFazlaOge) hatalar.push(`${yol}: at most ${sema.enFazlaOge} item(s) fit, has ${deger.length}`);
		return deger.map((x, i) => dogrula(x, sema.oge, `${yol}[${i}]`, b, hatalar));
	}
	if (tur === 'nesne') return nesne(deger, sema.alanlar, yol, b, hatalar);
	throw new Error(`şema hatası: bilinmeyen tür ${tur} (${yol})`);
}

/** Doğrulanmış p içindeki bütün zaman alanları (sn) — ilk olayın ne zaman geldiğini bulmak için. */
function zamanlar(deger, sema, out = []) {
	if (deger === undefined || deger === null || !sema) return out;
	if (sema.tur === 'zaman' && typeof deger === 'number') out.push(deger);
	else if (sema.tur === 'dizi' && Array.isArray(deger)) for (const x of deger) zamanlar(x, sema.oge, out);
	else if ((sema.tur === 'nesne' || sema.alanlar) && typeof deger === 'object') for (const [a, s] of Object.entries(sema.alanlar ?? {})) zamanlar(deger[a], s, out);
	return out;
}

/** Bu tiplerde ekran ilk olaya kadar boş/durgun kalır: ilk olay en geç İLK_OLAY_SN'de gelmeli. */
const ILK_OLAY_TIPLERI = new Set(['sayac', 'abKiyas', 'zamanRayi', 'malzemeBloklari', 'veriIzgara', 'noktaHarita', 'grafikLevha', 'belge', 'oranCubugu']);
const ILK_OLAY_SN = 2.5;
/** Ekranda yeni bir şey belirmeden geçebilecek en uzun süre (sn). Akışta parçacıklar sürekli hareket eder. */
const DURGUN_SN = 15;
const DURGUN_SERBEST = new Set(['akis']);
const SAKIN_TIPLER = ['kapak', 'pafta', 'asBuilt', 'belge', 'grafikLevha', 'oranCubugu', 'zamanRayi', 'veriIzgara', 'malzemeBloklari'];
/** Kartın ekranda kalabileceği en uzun süre (sn): fazlası durgun ekran. */
const KART_EN_COK = {pafta: 6.5, kapak: 7.5, asBuilt: 12};
/** Tip başına en çok pay (varsayılan %30). */
const CESIT_SINIR = {temelKesit: 0.5, tesisatKesit: 0.5, banyoElektrik: 0.65, odaKesit: 0.65, aciklikSistemi: 0.5};
const SOGUK_ACILIS_YASAK = new Set(['kapak', 'pafta', 'asBuilt', 'sayac', 'veriIzgara', 'grafikLevha', 'oranCubugu', 'zamanRayi', 'malzemeBloklari', 'belge']);

function nesne(deger, alanlar, yol, b, hatalar) {
	if (!deger || typeof deger !== 'object' || Array.isArray(deger)) return hatalar.push(`${yol}: expected an object`), undefined;
	const cikti = {};
	for (const a of Object.keys(deger)) {
		if (!alanlar[a]) hatalar.push(`${yol}.${a}: unknown field; allowed: ${Object.keys(alanlar).join(', ')}`);
	}
	for (const [a, s] of Object.entries(alanlar)) {
		if (deger[a] === undefined || deger[a] === null) {
			if (s.zorunlu) hatalar.push(`${yol}.${a}: required`);
			continue;
		}
		const d = dogrula(deger[a], s, `${yol}.${a}`, b, hatalar);
		if (d !== undefined) cikti[a] = d;
	}
	return cikti;
}

/** Uzun altyazıyı kelime sınırından böler; süre karakter sayısıyla orantılı paylaşılır. */
function altyaziBol(c, enFazla = 68) {
	const metin = String(c.metin || '').replace(/\s+/g, ' ').trim();
	if (!metin) return [];
	if (metin.length <= enFazla) return [{bas: c.bas, bit: c.bit, metin}];
	const parca = Math.ceil(metin.length / enFazla);
	const hedef = metin.length / parca;
	const kelimeler = metin.split(' ');
	const satirlar = [];
	let s = '';
	for (const k of kelimeler) {
		if (s && `${s} ${k}`.length > hedef + 8 && satirlar.length < parca - 1) {
			satirlar.push(s);
			s = k;
		} else s = s ? `${s} ${k}` : k;
	}
	if (s) satirlar.push(s);
	const toplam = satirlar.reduce((n, x) => n + x.length, 0);
	let t = c.bas;
	return satirlar.map((x) => {
		const d = ((c.bit - c.bas) * x.length) / toplam;
		const o = {bas: t, bit: t + d, metin: x};
		t += d;
		return o;
	});
}

export function derle(taslak, zamanlama, secenekler = {}) {
	const hatalar = [];
	const uyarilar = [];
	const kitIhtiyaclari = [];
	const fps = secenekler.fps ?? 30;
	const kimlik = secenekler.kimlik ?? 'pafta';
	const altyaziAcik = secenekler.altyazi !== false;
	const gecikme = secenekler.basBosluk ?? 0.5;
	const ritim = {
		ilkPencere: Math.max(0, Number(secenekler.ritim?.ilkPencere ?? 30)),
		bilgiAraligi: Math.max(2, Number(secenekler.ritim?.bilgiAraligi ?? 5)),
		durgunEnCok: Math.max(5, Number(secenekler.ritim?.durgunEnCok ?? DURGUN_SN)),
		sakinArdisik: secenekler.ritim?.sakinArdisik ?? 'uyari',
		ilkPencereSeviye: secenekler.ritim?.ilkPencereSeviye ?? 'uyari',
		sakinTipler: new Set(Array.isArray(secenekler.ritim?.sakinTipler) ? secenekler.ritim.sakinTipler : SAKIN_TIPLER),
	};
	const ritimBildir = (seviye, metin) => (seviye === 'hata' ? hatalar : uyarilar).push(metin);
	const son = (ok, plan, ozet) => ({ok, hatalar, uyarilar, kitIhtiyaclari, plan: ok ? plan : null, ozet: ozet ?? null});

	const birimler = Array.isArray(zamanlama?.birimler) ? zamanlama.birimler : [];
	if (!birimler.length || typeof zamanlama.sure !== 'number') {
		hatalar.push('timing: "birimler" (narration units) and "sure" (audio length) are required');
		return son(false);
	}
	if (!taslak || !Array.isArray(taslak.sahneler) || taslak.sahneler.length < 3) {
		hatalar.push('draft: "sahneler" must be a list of at least 3 scenes');
		return son(false);
	}
	const varliklar = taslak.varliklar && typeof taslak.varliklar === 'object' && !Array.isArray(taslak.varliklar) ? taslak.varliklar : {};
	if (taslak.varliklar !== undefined && varliklar !== taslak.varliklar) hatalar.push('draft.varliklar: expected an object keyed by stable asset name');
	for (const [ad, v] of Object.entries(varliklar)) {
		if (!/^[A-Za-z0-9_-]{1,32}$/.test(ad)) hatalar.push(`draft.varliklar.${ad}: asset name must use 1..32 letters, numbers, _ or -`);
		if (!v || typeof v !== 'object' || Array.isArray(v) || !v.tipler || typeof v.tipler !== 'object' || Array.isArray(v.tipler)) hatalar.push(`draft.varliklar.${ad}: expected {"tipler":{"sceneType":{...parameter defaults...}}}`);
	}
	const sahneler = taslak.sahneler.map((ham, i) => {
		if (!ham || typeof ham !== 'object' || !ham.varlik) return ham;
		const v = varliklar[ham.varlik];
		if (!v) return hatalar.push(`sahneler[${i}].varlik: unknown stable asset ${JSON.stringify(ham.varlik)}; available: ${Object.keys(varliklar).join(', ') || '(none)'}`), ham;
		const varsayilan = v.tipler?.[ham.tip];
		if (!varsayilan || typeof varsayilan !== 'object' || Array.isArray(varsayilan)) return hatalar.push(`sahneler[${i}].varlik: asset "${ham.varlik}" has no defaults for scene type "${ham.tip}"`), ham;
		return {...ham, p: {...varsayilan, ...(ham.p ?? {})}};
	});
	const N = birimler.length;

	// ---- 1. sahne başlıkları: tip, birim, geçiş
	const sahneIds = new Set();
	sahneler.forEach((s, i) => {
		const yol = `sahneler[${i}]`;
		if (!s || typeof s !== 'object') return hatalar.push(`${yol}: expected an object`);
		if (secenekler.blender3D === true && !BLENDER_2D_TIPLER.has(s.tip)) hatalar.push(`${yol}.tip: Blender-first mode requires blender for physical 3D scenes`);
		if (s.tip === 'blender' && !blenderIdGecerli(s.id)) hatalar.push(`${yol}.id: stable Blender scene id required`);
		if (s.id !== undefined) { if (!blenderIdGecerli(s.id) || sahneIds.has(s.id)) hatalar.push(`${yol}.id: invalid or duplicate scene id`); sahneIds.add(s.id); }
		if (s.tip === 'blender' && s.kamera !== undefined) hatalar.push(`${yol}.kamera: use p.kamera for Blender camera keys`);
		if (!SEMA.tipler[s.tip]) hatalar.push(`${yol}.tip: unknown scene type ${JSON.stringify(s.tip)}; available: ${Object.keys(SEMA.tipler).join(', ')}`);
		if (!Number.isInteger(s.birim) || s.birim < 0 || s.birim >= N) hatalar.push(`${yol}.birim: must be a unit index 0..${N - 1}, got ${JSON.stringify(s.birim)}`);
		else if (i === 0 && s.birim !== 0) hatalar.push(`${yol}.birim: the first scene must start at unit 0`);
		else if (i > 0 && Number.isInteger(sahneler[i - 1]?.birim) && s.birim <= sahneler[i - 1].birim)
			hatalar.push(`${yol}.birim: ${s.birim} must be greater than the previous scene's unit (${sahneler[i - 1].birim})`);
		for (const a of Object.keys(s)) if (!SEMA.sahne[a] && a !== 'p' && a !== 'not') hatalar.push(`${yol}.${a}: unknown field; allowed: ${[...Object.keys(SEMA.sahne), 'p', 'not'].join(', ')}`);
	});
	if (hatalar.length) return son(false);

	// ---- 2. zaman ekseni (kare doğruluğunda)
	// aydınger (kâğıt kayması) yalnız kart sahnelerine girerken: 3D sahnenin üstüne kayan yarı çizilmiş gri model
	// izleyiciye render hatası gibi göründü (2026-11-13 izleyici testi) → 3D sahneler arası beyaz geçiş
	const kartTip = (t) => !!SEMA.tipler[t]?.kart;
	// 3D → 3D (aynı pafta içinde) düz kesme: sık beyaz solma "ucuz sunum" gibi okundu (2026-11-13, 2. izleyici testi);
	// beyaz yalnız karttan çıkarken ve videonun başında
	const gecis = sahneler.map((s, i) => s.gecis ?? (i === 0 ? 'beyaz' : kimlik === 'pafta' && kartTip(s.tip) ? 'aydinger' : (s.tip === 'temelKesit' || s.tip === 'tesisatKesit') && sahneler[i - 1]?.tip === s.tip ? 'kesme' : 'beyaz'));
	// (kesme yalnız iki kesit arasında: harita/grafik/ray/kadran kendi içinde sıfırdan belirir, düz kesmede ilk yarım saniye boş kalıyordu)
	if (gecis[0] === 'aydinger') gecis[0] = 'beyaz';
	// Kart sahneleri (kapak, pafta) tek kısa cümleyle geçer; kartın oynaması için sesin arkasına SESSİZLİK eklenir.
	// Eklenen boşluklar özet.sesBosluklari ile yardımcıya bildirilir (ses birleştirilirken uygulanır).
	const bosluklar = [];
	sahneler.forEach((s, i) => {
		const sema = SEMA.tipler[s.tip];
		const sonraki = sahneler[i + 1];
		if (!sema.kart || !sonraki) return;
		const bas = i === 0 ? -gecikme : birimler[s.birim].bas - GIRIS[gecis[i]];
		const dogal = birimler[sonraki.birim].bas - GIRIS[gecis[i + 1]] - bas;
		const eksik = sema.enAzSure - dogal;
		if (eksik > 0.03) bosluklar.push({t: yuvarla((birimler[sonraki.birim - 1].bit + birimler[sonraki.birim].bas) / 2, 3), sure: yuvarla(Math.min(eksik, 5), 3)});
	});
	/** Ses dosyasındaki an → videodaki an (baş boşluğu + o ana kadar eklenen sessizlikler). */
	const kaydir = (t) => t + gecikme + bosluklar.reduce((n, x) => (x.t <= t + 1e-6 ? n + x.sure : n), 0);
	const birimBas = birimler.map((u) => kaydir(u.bas));
	const sonSahne = sahneler[sahneler.length - 1];
	const sonSema = SEMA.tipler[sonSahne.tip];
	const sesSonu = kaydir(zamanlama.sure);
	// sonBosluk (kanal: uretici.secenekler): son sözden sonra kapanış görüntüsü bu kadar sn kalır; YouTube bitiş
	// ekranı son 5–20 sn'ye oturur (2026-11-20: kanal kuralı 15–20 sn; ses apad ile uzar)
	const kuyruk = Math.max(sonSahne.tip === 'asBuilt' ? 2.8 : 0.9, Math.min(25, Number(secenekler.sonBosluk) || 0), sonSema.kart ? sonSema.enAzSure - (sesSonu - birimBas[sonSahne.birim]) : 0);
	const toplamKare = Math.round((sesSonu + kuyruk) * fps);
	const F = sahneler.map((s, i) => (i === 0 ? 0 : Math.max(0, Math.round((birimBas[s.birim] - GIRIS[gecis[i]]) * fps))));
	F.push(toplamKare);
	const ort = sahneler.map((_, i) => (i > 0 && ORTUSME[gecis[i]] ? Math.round(ORTUSME[gecis[i]] * fps) : 0));
	ort.push(0);

	// ---- 3. sahneler
	const cikti = [];
	const paftaNo = new Set();
	sahneler.forEach((s, i) => {
		const yol = `sahneler[${i}]`;
		const tipSema = SEMA.tipler[s.tip];
		const gorunur = (F[i + 1] - F[i]) / fps;
		const sure = (F[i + 1] - F[i] + ort[i + 1]) / fps;
		const b = {bas: F[i] / fps, gorunur, ilkBirim: s.birim, sonBirim: (sahneler[i + 1]?.birim ?? N) - 1, birimBas, ev: s.p?.ev, ikinciEv: s.tip === 'kesit' && !!s.p?.ikinci};
		const etiket = `${yol} (${s.tip}, b${b.ilkBirim}${b.sonBirim > b.ilkBirim ? `..b${b.sonBirim}` : ''})`;
		if (gorunur < tipSema.enAzSure - 0.07)
			hatalar.push(`${etiket}: lasts ${yuvarla(gorunur, 1)} s but a "${s.tip}" scene needs at least ${tipSema.enAzSure} s to play; give it more units or merge it with a neighbour`);
		else if (gorunur > 60) hatalar.push(`${etiket}: lasts ${yuvarla(gorunur, 1)} s; split it (no scene may hold the screen longer than 60 s)`);
		else if (gorunur > 32 && !tipSema.kart) uyarilar.push(`${etiket}: ${yuvarla(gorunur, 1)} s on one scene; consider splitting or adding timed events`);
		// bitiş ekranı kuyruğu (sonBosluk) son kartın süre sınırına sayılmaz
		const kartGorunur = i === sahneler.length - 1 ? gorunur - Math.max(0, kuyruk - (sonSahne.tip === 'asBuilt' ? 2.8 : 0.9)) : gorunur;
		if (KART_EN_COK[s.tip] && kartGorunur > KART_EN_COK[s.tip] + 0.07)
			hatalar.push(`${etiket}: a "${s.tip}" card would hold the screen for ${yuvarla(kartGorunur, 1)} s (limit ${KART_EN_COK[s.tip]} s); start the next scene earlier so the card only covers its own short sentence`);
		else if (s.tip === 'pafta' && gorunur > 5.8) uyarilar.push(`${etiket}: a sheet card held for ${yuvarla(gorunur, 1)} s; full-screen cards should stay around 4–6 s`);

		const p = nesne(s.p ?? {}, tipSema.p, `${yol}.p`, b, hatalar) ?? {};
		if (!tipSema.kart && !DURGUN_SERBEST.has(s.tip)) {
			// durgun ekran: iki olay arası (ve son olaydan sahne sonuna) DURGUN_SN'den uzun olamaz
			const olaylar = zamanlar(p, {tur: 'nesne', alanlar: tipSema.p});
			// kendini çizen öğeler çizim boyunca hareketlidir: bitiş anı da olay sayılır
			if (s.tip === 'grafikLevha') {
				if (p.seriler) for (const sr of [...p.seriler, ...(p.ikinci?.seriler ?? [])]) { if (typeof sr?.t === 'number') olaylar.push(sr.t + (sr.sure ?? 2.5)); }
				else olaylar.push((p.t0 ?? 0.8) + (p.sure ?? 3));
			}
			if (s.tip === 'sayac') for (const kd of p.kadranlar ?? []) if (typeof kd?.t === 'number') olaylar.push(kd.t + 2.2);
			const ts = [0, ...olaylar, gorunur].sort((x, y) => x - y);
			let enUzun = 0;
			let nerede = 0;
			for (let k = 1; k < ts.length; k++) if (ts[k] - ts[k - 1] > enUzun) (enUzun = ts[k] - ts[k - 1]), (nerede = ts[k - 1]);
			if (enUzun > ritim.durgunEnCok)
				hatalar.push(`${etiket}: nothing new appears on screen for ${yuvarla(enUzun, 1)} s (from ${yuvarla(nerede, 1)} s); add a timed event for what the narration says in between (a label, a mark, a value, a column), or split the scene so the picture follows the narration`);
		}
		if (ILK_OLAY_TIPLERI.has(s.tip)) {
			const ts = zamanlar(p, {tur: 'nesne', alanlar: tipSema.p});
			const ilk = ts.length ? Math.min(...ts) : 0;
			if (ilk > ILK_OLAY_SN + 0.01)
				hatalar.push(`${etiket}: the first timed event comes at ${yuvarla(ilk, 1)} s, so the screen sits still until then; make the first event of a "${s.tip}" scene happen within ${ILK_OLAY_SN} s (use the scene's first unit, e.g. "b${b.ilkBirim}+0.5"), or start the scene later`);
		}
		const o = {tip: s.tip, sure: yuvarla(sure, 5), gecis: gecis[i]};
		if (Object.keys(p).length) o.p = p;
		for (const a of ['id', 'varlik', 'ortam', 'rol', 'bolum', 'sfx', 'kase', 'kamera']) {
			if (s[a] === undefined || s[a] === null) continue;
			const d = dogrula(s[a], SEMA.sahne[a], `${yol}.${a}`, b, hatalar);
			if (d !== undefined) o[a] = d;
		}
		if (s.tip === 'blender') blenderPlanDogrula(o,{yol,birim:s.birim,iddia:birimler[s.birim]?.metin,fps,sure,hatalar,kitIhtiyaclari,uyarilar});
		if (o.kamera) {
			for (let k = 1; k < o.kamera.length; k++) if (o.kamera[k]?.t <= o.kamera[k - 1]?.t) hatalar.push(`${yol}.kamera[${k}].t: camera keys must be in increasing time order`);
			if (tipSema.kart) hatalar.push(`${yol}.kamera: card scenes (${s.tip}) have no camera`);
		}
		// kaşe konumu sabit (sağ üst köşe, küçük): verilen x/y yok sayılır
		for (const ks of o.kase ?? []) if (ks) (delete ks.x, delete ks.y);
		if (s.tip === 'pafta' && p.no) {
			if (paftaNo.has(p.no)) hatalar.push(`${yol}.p.no: sheet number "${p.no}" is used twice`);
			paftaNo.add(p.no);
		}
		if (o.bolum?.ust) {
			if (paftaNo.has(o.bolum.ust)) hatalar.push(`${yol}.bolum.ust: sheet number "${o.bolum.ust}" is used twice`);
			paftaNo.add(o.bolum.ust);
		}
		if (s.tip === 'grafikLevha' && p.xler && p.degerler && p.xler.length !== p.degerler.length) hatalar.push(`${yol}.p: "xler" and "degerler" must have the same length`);
		if (s.tip === 'grafikLevha') {
			if (!p.degerler && !p.seriler) hatalar.push(`${yol}.p: give "degerler" (one series) or "seriler" (1–3 named series)`);
			if (p.degerler && p.seriler) hatalar.push(`${yol}.p: use either "degerler" or "seriler", not both`);
			if (p.ikinci && !p.seriler) hatalar.push(`${yol}.p.ikinci: a second panel needs "seriler" on the first panel too`);
			for (const [ad, liste] of [['seriler', p.seriler], ['ikinci.seriler', p.ikinci?.seriler]])
				for (const [k, sr] of (liste ?? []).entries())
					if (p.xler && sr?.degerler && sr.degerler.length !== p.xler.length) hatalar.push(`${yol}.p.${ad}[${k}].degerler: one value per x label (${p.xler.length})`);
			if (p.ikinci && p.seriler) {
				const ilkSon = Math.max(...p.seriler.map((sr) => (sr?.t ?? 0) + (sr?.sure ?? 2.5)));
				if (Number.isFinite(p.ikinci.t) && p.ikinci.t < ilkSon + 1) hatalar.push(`${yol}.p.ikinci.t: the first panel is still drawing; switch at ${yuvarla(ilkSon + 1, 1)} s or later`);
				for (const [k, sr] of p.ikinci.seriler.entries()) if (Number.isFinite(sr?.t) && sr.t < p.ikinci.t) hatalar.push(`${yol}.p.ikinci.seriler[${k}].t: draws before its panel appears (${p.ikinci.t} s)`);
			}
			if (p.nitel && p.esik) hatalar.push(`${yol}.p.esik: a qualitative chart (nitel) has no values, so it cannot carry a threshold line`);
		}
		if (s.tip === 'zamanRayi' && p.bas !== undefined && p.son !== undefined) {
			if (p.son <= p.bas) hatalar.push(`${yol}.p: "son" must be greater than "bas"`);
			for (const [k, e] of (p.olaylar ?? []).entries()) if (e && (e.yil < p.bas || e.yil > p.son)) hatalar.push(`${yol}.p.olaylar[${k}].yil: ${e.yil} is outside the rail (${p.bas}..${p.son})`);
		}
		if (s.tip === 'sayac' && p.kadranlar) {
			// kadran 2,2 sn'de dolar: sahne bitmeden dolmalı ve dolu hâli en az 1 sn görünmeli
			for (const [k, kd] of p.kadranlar.entries())
				if (kd && typeof kd.t === 'number' && kd.t > gorunur - 3.2)
					hatalar.push(`${yol}.p.kadranlar[${k}].t: the dial starts filling at ${yuvarla(kd.t, 1)} s but the scene ends at ${yuvarla(gorunur, 1)} s, so it would sit near zero; start it by ${yuvarla(Math.max(0, gorunur - 3.2), 1)} s or give the scene more units`);
		}
		if (s.tip === 'tesisatKesit' && p.kolonlar) {
			const n = p.kolonlar.length;
			for (const [k, e] of (p.etiketler ?? []).entries()) {
				if (!e) continue;
				if (e.kolon !== undefined && (!Number.isInteger(e.kolon) || e.kolon >= n)) hatalar.push(`${yol}.p.etiketler[${k}].kolon: house ${e.kolon} does not exist; houses are 0..${n - 1}`);
				const kol = p.kolonlar[e.kolon ?? 0];
				if (e.n === 'gully' && kol && !kol.gully) hatalar.push(`${yol}.p.etiketler[${k}].n: "gully" needs that house to have gully: true`);
				if (e.n === 'alt-banyo' && kol && !kol.altBanyo) hatalar.push(`${yol}.p.etiketler[${k}].n: "alt-banyo" needs altBanyo: true`);
				if (e.n === 'dus' && kol && kol.dus === false) hatalar.push(`${yol}.p.etiketler[${k}].n: "dus" but that house has dus: false`);
			}
			for (const [k, y] of (p.yakin ?? []).entries()) if (y?.kolon !== undefined && y.kolon >= n) hatalar.push(`${yol}.p.yakin[${k}].kolon: house ${y.kolon} does not exist`);
			const ilk = Math.min(...p.kolonlar.map((k) => k?.t ?? 0));
			if (ilk > 1.5) hatalar.push(`${yol}.p.kolonlar: the first house appears at ${yuvarla(ilk, 1)} s; it must draw within 1.5 s`);
		}
		if (s.tip === 'banyoElektrik' && p.odalar) {
			const n = p.odalar.length;
			const odaVar = (k, alan, v) => { if (v !== undefined && (!Number.isInteger(v) || v >= n)) hatalar.push(`${yol}.p.${alan}: room ${v} does not exist; rooms are 0..${n - 1}`); };
			for (const [k, x] of (p.isik ?? []).entries()) odaVar(k, `isik[${k}].oda`, x?.oda);
			odaVar(0, 'bolgeler.oda', p.bolgeler?.oda);
			odaVar(0, 'kablo.oda', p.kablo?.oda);
			for (const ad of ['erisim', 'kuvetAlani', 'plan']) odaVar(0, `${ad}.oda`, p[ad]?.oda);
			for (const [k, e] of (p.etiketler ?? []).entries()) {
				if (!e) continue;
				odaVar(k, `etiketler[${k}].oda`, e.oda);
				const o = p.odalar[e.oda ?? 0];
				if (!o) continue;
				if (['ip', 'ip-ucu', 'tavan-dugme'].includes(e.n) && o.ulke !== 'uk') hatalar.push(`${yol}.p.etiketler[${k}].n: "${e.n}" is the UK pull cord; that room is "${o.ulke}" (use "dugme")`);
				if (e.n === 'priz' && o.ulke === 'uk' && !o.tiras) hatalar.push(`${yol}.p.etiketler[${k}].n: "priz" in a UK room needs tiras: true (a UK bathroom has no ordinary socket)`);
				if (/^bolge/.test(e.n) && (!p.bolgeler || (p.bolgeler.oda ?? 0) !== (e.oda ?? 0))) hatalar.push(`${yol}.p.etiketler[${k}].n: "${e.n}" needs bolgeler on that room`);
				if (/^bolge/.test(e.n) && p.bolgeler && e.t < p.bolgeler.t) hatalar.push(`${yol}.p.etiketler[${k}].t: the zone label comes before the zones appear (${yuvarla(p.bolgeler.t, 1)} s)`);
				if (e.n === 'erisim' && (!p.erisim || (p.erisim.oda ?? 0) !== (e.oda ?? 0))) hatalar.push(`${yol}.p.etiketler[${k}].n: "erisim" needs erisim on that room`);
				if (e.n === 'kuvet-alani' && (!p.kuvetAlani || (p.kuvetAlani.oda ?? 0) !== (e.oda ?? 0))) hatalar.push(`${yol}.p.etiketler[${k}].n: "kuvet-alani" needs kuvetAlani on that room`);
			}
			for (const [k, y] of (p.yakin ?? []).entries()) odaVar(k, `yakin[${k}].oda`, y?.oda);
			const ilk = Math.min(...p.odalar.map((o) => o?.t ?? 0));
			if (ilk > 1.5) hatalar.push(`${yol}.p.odalar: the first room appears at ${yuvarla(ilk, 1)} s; it must draw within 1.5 s`);
		}
		if (s.tip === 'detayPafta' && p.ogeler) {
			// ilkeller üst üste binmez, yazı altyazı bandına inmez, hedefler var (detay/geometri.mjs — sahne de aynısını çizer)
			const r = detayDenetle(p);
			for (const h of r.hatalar) hatalar.push(`${yol}.p.${h}`);
			for (const u of r.uyarilar) uyarilar.push(`${etiket}: ${u}`);
		}
		if (s.tip === 'odaKesit' && p.odalar) {
			const n = p.odalar.length;
			const odaVar = (alan, v) => {
				if (v !== undefined && (!Number.isInteger(v) || v >= n)) hatalar.push(`${yol}.p.${alan}: room ${v} does not exist; rooms are 0..${n - 1}`);
			};
			const kurulu = p.odalar.map((o, k) => {
				if (!o) return null;
				const ky = `${yol}.p.odalar[${k}].kapi`;
				if (o.kapi !== undefined && o.kapi !== false) {
					if (!o.kapi || typeof o.kapi !== 'object' || Array.isArray(o.kapi)) hatalar.push(`${ky}: expected false (no door) or {duvar, x | z, genislik, yukseklik}`);
					else {
						for (const a of Object.keys(o.kapi)) if (!['duvar', 'x', 'z', 'genislik', 'yukseklik'].includes(a)) hatalar.push(`${ky}.${a}: unknown field; allowed: duvar, x, z, genislik, yukseklik`);
						if (o.kapi.duvar !== undefined && !['arka', 'sol', 'sag'].includes(o.kapi.duvar)) hatalar.push(`${ky}.duvar: use arka | sol | sag`);
						for (const [a, lo, hi] of [['genislik', 0.6, 1.4], ['yukseklik', 1.8, 2.4], ['x', -2.5, 2.5], ['z', 0, 4]])
							if (o.kapi[a] !== undefined && (typeof o.kapi[a] !== 'number' || o.kapi[a] < lo || o.kapi[a] > hi)) hatalar.push(`${ky}.${a}: expected a number ${lo}..${hi}`);
					}
				}
				const r = odaKur(o, NESNELER, `${yol}.p.odalar[${k}]`);
				hatalar.push(...r.hatalar);
				const {G, D, H, kapi} = r.olcu;
				if (kapi) {
					const boy = kapi.duvar === 'arka' ? G : D;
					const alt = kapi.duvar === 'arka' ? -G / 2 : 0;
					if (kapi.u0 < alt + 0.05 || kapi.u1 > alt + boy - 0.05) hatalar.push(`${ky}: the door (${yuvarla(kapi.u0, 2)}..${yuvarla(kapi.u1, 2)} m) does not fit on the ${kapi.duvar} wall`);
					if (kapi.h > H - 0.1) hatalar.push(`${ky}.yukseklik: the door is taller than the room`);
				}
				for (const pc of r.olcu.pencereler) {
					const boy = pc.duvar === 'arka' ? G : D;
					const alt = pc.duvar === 'arka' ? -G / 2 : 0;
					if (pc.u0 < alt + 0.05 || pc.u1 > alt + boy - 0.05) hatalar.push(`${yol}.p.odalar[${k}].pencere: the window does not fit on the ${pc.duvar} wall`);
					if (kapi && kapi.duvar === pc.duvar && pc.u0 < kapi.u1 && pc.u1 > kapi.u0) hatalar.push(`${yol}.p.odalar[${k}].pencere: the window overlaps the door`);
				}
				return r;
			});
			const hedefBak = (alan, ad, odaNo) => {
				const o = kurulu[Math.min(n - 1, Math.max(0, odaNo ?? 0))];
				if (!o || typeof ad !== 'string') return;
				const h = hedefDenetle(ad, o, p);
				if (h) hatalar.push(`${yol}.p.${alan}: "${ad}" — ${h}`);
			};
			const nesneBak = (alan, ad, odaNo) => {
				if (typeof ad === 'string' && ad.includes('.')) return hatalar.push(`${yol}.p.${alan}: "${ad}" — give the object id only (no anchor)`);
				hedefBak(alan, ad, odaNo);
			};
			for (const [k, x] of (p.isik ?? []).entries()) {
				odaVar(`isik[${k}].oda`, x?.oda);
				const o = kurulu[x?.oda ?? 0];
				if (o && !o.nesneler.some((q) => q.kat.isikKaynagi)) uyarilar.push(`${etiket}: isik[${k}] lights room ${x?.oda ?? 0}, which has no light (add "tavan-lambasi")`);
			}
			odaVar('plan.oda', p.plan?.oda);
			for (const [k, a] of (p.alanlar ?? []).entries()) {
				if (!a) continue;
				odaVar(`alanlar[${k}].oda`, a.oda);
				nesneBak(`alanlar[${k}].nesne`, a.nesne, a.oda);
			}
			for (const [k, y] of (p.yaylar ?? []).entries()) {
				if (!y) continue;
				odaVar(`yaylar[${k}].oda`, y.oda);
				hedefBak(`yaylar[${k}].merkez`, y.merkez, y.oda);
			}
			for (const [k, kb] of (p.kablolar ?? []).entries()) {
				if (!kb) continue;
				odaVar(`kablolar[${k}].oda`, kb.oda);
				nesneBak(`kablolar[${k}].bas`, kb.bas, kb.oda);
				nesneBak(`kablolar[${k}].bit`, kb.bit, kb.oda);
			}
			// etiket / yakın plan hedefi var mı; alan/yay etiketi o alan belirmeden gelmesin, başka odanın alanını göstermesin
			const olayaBagli = (alan, e) => {
				const m = /^(alan|yay)(\d+)$/.exec(e.n ?? '');
				if (!m) return;
				const o = (m[1] === 'alan' ? p.alanlar : p.yaylar)?.[Number(m[2])];
				if (!o) return;
				if ((o.oda ?? 0) !== (e.oda ?? 0)) hatalar.push(`${yol}.p.${alan}.n: "${e.n}" belongs to room ${o.oda ?? 0}; set oda: ${o.oda ?? 0}`);
				if (typeof e.t === 'number' && typeof o.t === 'number' && e.t < o.t - 0.05) hatalar.push(`${yol}.p.${alan}.t: the label comes before ${e.n} appears (${yuvarla(o.t, 1)} s)`);
			};
			for (const [k, e] of (p.etiketler ?? []).entries()) {
				if (!e) continue;
				odaVar(`etiketler[${k}].oda`, e.oda);
				hedefBak(`etiketler[${k}].n`, e.n, e.oda);
				olayaBagli(`etiketler[${k}]`, e);
			}
			for (const [k, y] of (p.yakin ?? []).entries()) {
				if (!y) continue;
				odaVar(`yakin[${k}].oda`, y.oda);
				if (y.n && y.n !== 'genel') hedefBak(`yakin[${k}].n`, y.n, y.oda);
			}
			const ilk = Math.min(...p.odalar.map((o) => o?.t ?? 0));
			if (ilk > 1.5) hatalar.push(`${yol}.p.odalar: the first room appears at ${yuvarla(ilk, 1)} s; it must draw within 1.5 s`);
		}
		if (s.tip === 'temelKesit' && p.kolonlar) {
			const n = p.kolonlar.length;
			const kolonBak = (k, yer) => {
				if (k !== undefined && (!Number.isInteger(k) || k >= n)) hatalar.push(`${yol}.p.${yer}: column ${k} does not exist; columns are 0..${n - 1}`);
			};
			kolonBak(p.olcu?.kolon, 'olcu.kolon');
			for (const [k, e] of (p.etiketler ?? []).entries()) {
				if (!e) continue;
				kolonBak(e.kolon, `etiketler[${k}].kolon`);
				const kol = p.kolonlar[e.kolon ?? 0];
				if (e.n === 'merdiven' && kol && (kol.tip !== 'bodrum' || !kol.merdiven)) hatalar.push(`${yol}.p.etiketler[${k}].n: "merdiven" needs a "bodrum" column with merdiven: true`);
				if (['komur', 'kapak', 'oluk'].includes(e.n) && kol && (kol.tip !== 'bodrum' || !kol.komur)) hatalar.push(`${yol}.p.etiketler[${k}].n: "${e.n}" needs a "bodrum" column with komur: true`);
				if (e.n === 'bosluk' && kol && kol.tip !== 'surunme') hatalar.push(`${yol}.p.etiketler[${k}].n: "bosluk" (the crawl gap) only exists in a "surunme" column`);
				if (e.n === 'don-hatti' && !p.donHatti && kol?.don === undefined) hatalar.push(`${yol}.p.etiketler[${k}].n: "don-hatti" needs p.donHatti or a "don" on that column`);
			}
			const ilkKolon = Math.min(...p.kolonlar.map((k) => k?.t ?? 0));
			if (ilkKolon > 1.5) hatalar.push(`${yol}.p.kolonlar: the first column appears at ${yuvarla(ilkKolon, 1)} s, so the scene opens on an empty frame; the first column must draw within 1.5 s (later columns may wait for their sentence)`);
			for (const [k, kol] of p.kolonlar.entries()) if (kol?.merdiven && kol.tip !== 'bodrum') hatalar.push(`${yol}.p.kolonlar[${k}].merdiven: stairs only go into a "bodrum"`);
			if (n === 3 && (p.etiketler ?? []).filter((e) => (e?.kolon ?? 0) === 1).length > 1) hatalar.push(`${yol}.p.etiketler: the middle of three columns has room for one label only`);
		}
		// kar örtüsü / buz sırtı yalnız beşik çatıda ve kulübede çizilir (kırma ve düz çatıda geometri yok)
		const karli = (ev) => ev === 'besik' || ev === 'kulube';
		if (s.tip === 'abKiyas')
			for (const yan of ['sol', 'sag']) {
				const e = p[yan];
				if (e && (e.kar || e.buz) && !karli(e.ev)) hatalar.push(`${yol}.p.${yan}: snow and ice (kar / buz) are drawn only on "besik" (gable house) and "kulube" (small shed) roofs; "${e.ev}" has none`);
			}
		if (s.tip === 'isaretliEv' && (p.kar || p.buz) && (p.ev ?? 'kutu') !== 'besik') hatalar.push(`${yol}.p: snow and ice (kar / buz) are drawn only on the "besik" (gable) house; set ev: "besik"`);
		if (s.tip === 'sokak' && (p.karsi ?? []).some((k) => k?.tip === 'teras')) {
			if (p.karsi.length !== 1) hatalar.push(`${yol}.p.karsi: a terrace ("teras") is one joined row; make it the only entry of karsi (set its length with adet)`);
			if ((p.etiketler ?? []).some((e) => /^karsi[2-4]-/.test(e?.n ?? ''))) hatalar.push(`${yol}.p.etiketler: a terrace row is one entry; label it as karsi1-on / karsi1-yan`);
		}
		if (s.tip === 'sokak' && (p.karsi ?? []).some((k) => k?.tip !== 'teras' && k?.adet !== undefined)) hatalar.push(`${yol}.p.karsi: adet is only for a terrace ("teras") row`);
		if (s.tip === 'katmanYakin' && p.ates && p.katmanlar) {
			const n = p.katmanlar.length;
			const d = p.ates.durak ?? ((p.katmanlar.findIndex((l) => /fire|rated|type\s*x/i.test(l?.ad ?? '')) + 1) || 0);
			if (!d) hatalar.push(`${yol}.p.ates: say which layer holds the fire back — name it (e.g. "Type X drywall") or set durak (1 = outer layer)`);
			else if (d >= n) hatalar.push(`${yol}.p.ates.durak: the fire must stop before the inner face; durak ${d} is the last of ${n} layers`);
			if (p.parcacik) hatalar.push(`${yol}.p: ates and parcacik in one scene would mix water/air flow with fire; use one`);
		}
		if (s.tip === 'noktaHarita' && p.bolgeler) {
			for (const [k, b] of p.bolgeler.entries()) {
				if (b?.halka && p.harita !== 'sehir') hatalar.push(`${yol}.p.bolgeler[${k}].halka: the ring road exists only on the city map; set harita: "sehir"`);
				if (b?.halka && (b.lon || b.lat || b.poligon)) hatalar.push(`${yol}.p.bolgeler[${k}]: halka already is the area inside the ring road; leave lon / lat / poligon out`);
			}
		}
		if (s.tip === 'parselPlan') {
			const modlar = ['siniflar', 'ortakAlan'].filter((k) => p[k]);
			if (modlar.length > 1) hatalar.push(`${yol}.p: use one mode — siniflar or ortakAlan, not both`);
			const tekAlanlari = ['daralma', 'parsel', 'yerine', 'olculer', 'ortaCizgi', 'pay', 'olcu', 'etiket'].filter((k) => p[k] !== undefined);
			if (modlar.length && tekAlanlari.length) hatalar.push(`${yol}.p: ${tekAlanlari.join(', ')} belong to the single-lot view; leave them out with ${modlar[0]}`);
			if ((p.incel || p.bahceParsel) && !p.siniflar) hatalar.push(`${yol}.p: incel / bahceParsel need siniflar (lots side by side)`);
			if (p.incel && p.siniflar && p.incel.parsel > p.siniflar.length) hatalar.push(`${yol}.p.incel.parsel: there are only ${p.siniflar.length} lot classes`);
			if (p.bahceParsel && p.siniflar && p.bahceParsel > p.siniflar.length) hatalar.push(`${yol}.p.bahceParsel: there are only ${p.siniflar.length} lot classes`);
			const dar = (g, dd) => g < 12 || dd < 20;
			if (p.bahceOgeleri && !p.siniflar && (!p.parsel || dar(p.parsel.genislik, p.parsel.derinlik))) hatalar.push(`${yol}.p.bahceOgeleri: a yard with a swing set, shed or side path needs a real-size lot — give parsel of at least 12 × 20 m`);
			if (p.bahceOgeleri && p.siniflar) { const b = p.siniflar[(p.bahceParsel ?? Math.ceil(p.siniflar.length / 2)) - 1]; if (b && dar(b.genislik, b.derinlik)) hatalar.push(`${yol}.p.bahceOgeleri: the yard lot is too small for them (at least 12 × 20 m)`); }
			if (p.daralma && !p.parsel && (p.daralma.genislik > 10 || p.daralma.derinlik > 12)) hatalar.push(`${yol}.p.daralma: the default lot is 10 × 12 m; to shrink a larger lot give its real size in parsel`);
			if (p.daralma && p.parsel && (p.daralma.genislik > p.parsel.genislik || p.daralma.derinlik > p.parsel.derinlik)) hatalar.push(`${yol}.p.daralma: the lot can only shrink (parsel is ${p.parsel.genislik} × ${p.parsel.derinlik} m)`);
			if (p.daralma?.olcu && !p.olcu) hatalar.push(`${yol}.p.daralma.olcu: give the starting size in olcu too, so the label changes from one to the other`);
			if (p.yerine && p.daralma && p.yerine.t < p.daralma.t + 2.5) hatalar.push(`${yol}.p.yerine.t: the townhouses rise while the lot is still shrinking; start them after ${yuvarla(p.daralma.t + 2.5, 1)} s`);
			if (p.yerine && (p.parsel?.genislik ?? 10) < 9) hatalar.push(`${yol}.p.yerine: the lot is too narrow for attached houses (at least 9 m wide)`);
		}
		if (s.tip === 'yanBahce') {
			if (p.bakis?.hedef === 'duvar' && !p.b) hatalar.push(`${yol}.p.bakis.hedef: the sight line ends on the neighbour's wall; give b (house B)`);
			if (p.bakis?.ac !== undefined && p.bakis.ac > p.bakis.t + 0.3) hatalar.push(`${yol}.p.bakis.ac: open the window before (or as) the sight line starts at ${p.bakis.t} s`);
			const yanVar = (tur) => tur === 'pencere' ? (p.a?.pencereler?.sag ?? 'normal') !== 'yok' : !!p.a?.yanAcikliklar?.[tur];
			for (const [k, x] of (p.iptal ?? []).entries()) if (x?.tur && !yanVar(x.tur)) hatalar.push(`${yol}.p.iptal[${k}]: house A's side wall has no ${x.tur} to strike out (add it to a.yanAcikliklar / a.pencereler.sag)`);
			if (new Set((p.iptal ?? []).map((x) => x?.tur)).size !== (p.iptal ?? []).length) hatalar.push(`${yol}.p.iptal: each opening type once`);
			for (const [k, b] of (p.bantlar ?? []).entries()) if (b?.sonra && b.sonra.t < b.t + 0.8) hatalar.push(`${yol}.p.bantlar[${k}].sonra.t: the band edge moves before the band has been drawn; start after ${yuvarla(b.t + 0.8, 1)} s`);
		}
		if (s.tip === 'oranCubugu' && p.parcalar) {
			const t = p.parcalar.reduce((n, x) => n + (x?.oran ?? 0), 0);
			if (Math.abs(t - 100) > 1.5) hatalar.push(`${yol}.p.parcalar: shares add up to ${t}, they must add up to 100`);
			if (p.sonra?.parcalar) {
				if (p.sonra.parcalar.length !== p.parcalar.length) hatalar.push(`${yol}.p.sonra.parcalar: give one share per segment (${p.parcalar.length}), in the same order as parcalar`);
				const t2 = p.sonra.parcalar.reduce((n, x) => n + (x?.oran ?? 0), 0);
				if (Math.abs(t2 - 100) > 1.5) hatalar.push(`${yol}.p.sonra.parcalar: shares add up to ${t2}, they must add up to 100`);
				const sonT = Math.max(...p.parcalar.map((x) => x?.t ?? 0));
				if (Number.isFinite(p.sonra.t) && p.sonra.t <= sonT + 0.8) hatalar.push(`${yol}.p.sonra.t: the change starts before the first bar has finished drawing; start it after ${yuvarla(sonT + 0.8, 1)} s`);
			}
		}
		o._bas = b.bas;
		o._gorunur = gorunur;
		cikti.push(o);
	});

	// ---- 4. iskelet ve çeşitlilik kuralları
	const tipler = sahneler.map((s) => s.tip);
	if (kimlik === 'pafta') {
		const kapak = tipler.map((t, i) => (t === 'kapak' ? i : -1)).filter((i) => i >= 0);
		if (kapak.length !== 1) hatalar.push(`structure: exactly one "kapak" (cover sheet) scene is required, found ${kapak.length}`);
		else if (kapak[0] === 0 || kapak[0] > 5) hatalar.push(`structure: "kapak" must come after the cold open (scene index 1..5), it is at ${kapak[0]}`);
		else {
			const kapakAni = birimler[sahneler[kapak[0]].birim]?.bas ?? 0;
			if (zamanlama.sure >= 180 && kapakAni < 25) hatalar.push(`structure: a ${Math.round(zamanlama.sure / 60)}-minute video reaches the cover at ${yuvarla(kapakAni, 1)} s; prove the concrete mystery for at least 25 s before the title card`);
			else if (kapakAni < 20) uyarilar.push(`structure: the cold open reaches the cover at ${yuvarla(kapakAni, 1)} s; the reference pacing proves the concrete mystery for roughly 20–60 s before showing a title card`);
			if (kapakAni > 75) uyarilar.push(`structure: the cover arrives at ${yuvarla(kapakAni, 1)} s; answer or sharpen the opening mystery before the setup feels stalled`);
		}
		if (tipler[0] === 'kapak' || tipler[0] === 'pafta') hatalar.push('structure: the video opens with a 3D cold-open scene, not a card');
		if (tipler[tipler.length - 1] !== 'asBuilt') hatalar.push('structure: the last scene must be "asBuilt"');
		if (tipler.filter((t) => t === 'asBuilt').length > 1) hatalar.push('structure: only one "asBuilt" scene (the last)');
		const pafta = tipler.filter((t) => t === 'pafta').length;
		const tamEkranEnCok = Math.min(7, Math.floor(zamanlama.sure / 150));
		if (pafta > tamEkranEnCok) hatalar.push(`structure: ${pafta} full-screen "pafta" cards in ${Math.round(zamanlama.sure)} s is too many (limit ${tamEkranEnCok}); put intermediate sheet changes on the first 3D scene as "bolum": {"ust":"A-2","ad":"SECTION","olcek":"1:50"}`);
		const bolumler = new Set();
		for (const s of sahneler) {
			if (s.tip === 'pafta' && s.p?.no) bolumler.add(s.p.no);
			if (s.bolum?.ust) bolumler.add(s.bolum.ust);
		}
		const bolumEnAz = zamanlama.sure < 180 ? 2 : zamanlama.sure < 480 ? 3 : 4;
		if (bolumler.size < bolumEnAz) hatalar.push(`structure: the drawing set needs at least ${bolumEnAz} sheet sections for a ${Math.round(zamanlama.sure)} s video, found ${bolumler.size}; use "bolum" on 3D scenes without interrupting the picture`);
		tipler.forEach((t, i) => {
			if (t === 'pafta' && tipler[i + 1] === 'pafta') hatalar.push(`sahneler[${i + 1}]: a sheet card directly after another sheet card; every sheet needs its own scenes`);
			if (t === 'pafta' && tipler[i + 1] === 'kapak') hatalar.push(`sahneler[${i + 1}]: the cover comes before the first sheet card`);
		});
		const kartIndisleri = tipler.map((t, i) => (SEMA.tipler[t].kart ? i : -1)).filter((i) => i >= 0);
		for (let k = 1; k < kartIndisleri.length; k++) {
			const onceki = kartIndisleri[k - 1], simdiki = kartIndisleri[k];
			if (simdiki - onceki < 3) hatalar.push(`structure: full-screen cards at scenes ${onceki} and ${simdiki} are too close; keep at least two uninterrupted content scenes between cards and use "bolum" for a lightweight sheet change`);
		}
		const kartSure = cikti.filter((s) => SEMA.tipler[s.tip].kart).reduce((n, s) => n + s._gorunur, 0);
		const kartOran = kartSure / Math.max(1, toplamKare / fps);
		if (kartOran > 0.2) hatalar.push(`structure: full-screen cards occupy ${Math.round(kartOran * 100)}% of the video (limit 20%); keep the explanation moving under lightweight sheet headers`);
		else if (kartOran > 0.12) uyarilar.push(`structure: full-screen cards occupy ${Math.round(kartOran * 100)}% of the video; 12% or less is the retention target`);
		const kahramanlar = sahneler.map((s, i) => (s.rol === 'kahraman' ? i : -1)).filter((i) => i >= 0);
		const kahramanEnAz = zamanlama.sure < 90 ? 1 : 2;
		if (kahramanlar.length < kahramanEnAz) hatalar.push(`structure: a ${Math.round(zamanlama.sure)} s video needs at least ${kahramanEnAz} topic-specific "kahraman" scenes, found ${kahramanlar.length}; mark the cold-open reveal and another memorable mechanism, section, flow or close detail with "rol":"kahraman"`);
		if (sahneler[0]?.rol !== 'kahraman') hatalar.push('structure: the cold-open scene must be a "kahraman" scene; lead with the concrete odd detail, not generic context');
		if (SOGUK_ACILIS_YASAK.has(sahneler[0]?.tip)) hatalar.push(`structure: "${sahneler[0]?.tip}" cannot open the video; start on a physical symptom, detail, room, section or street reveal before data and documents`);
		const ilkPlan = cikti[0];
		const ilkSema = SEMA.tipler[ilkPlan?.tip];
		const ilkOlaylar = zamanlar(ilkPlan?.p, {tur: 'nesne', alanlar: ilkSema?.p}).concat((ilkPlan?.kamera ?? []).map((x) => x.t));
		const ilkEsik = Math.min(15, ilkPlan?._gorunur ?? 15);
		const ilkVurus = new Set(ilkOlaylar.filter((t) => t >= 0.4 && t <= ilkEsik).map((t) => Math.round(t * 5) / 5));
		if (ilkVurus.size < 2) hatalar.push(`structure: the cold open has only ${ilkVurus.size} visual beat in its first ${yuvarla(ilkEsik, 1)} s; use at least two timed reveals or camera moves (odd detail → wider cause)`);
		const kahramanTipleri = new Set(kahramanlar.map((i) => gorselAile(cikti[i])));
		if (kahramanlar.length >= 2 && kahramanTipleri.size < 2) hatalar.push('structure: hero moments use the same scene type; choose at least two different visual mechanisms');
		for (const i of kahramanlar) if (SEMA.tipler[sahneler[i].tip].kart) hatalar.push(`sahneler[${i}].rol: a card cannot be a hero scene; the memorable moment must explain something visually`);
		const sfxSayisi = cikti.reduce((n, s) => n + (s.sfx?.length ?? 0), 0);
		const sfxEnCok = Math.max(4, Math.ceil(zamanlama.sure / 12));
		if (sfxSayisi > sfxEnCok) hatalar.push(`sound: ${sfxSayisi} effects in ${Math.round(zamanlama.sure)} s is too busy (limit ${sfxEnCok}); reserve pencil and tick sounds for structural reveals, measurements and stamps`);
	}
	if (taslak.kalip !== undefined && !KALIPLAR.includes(taslak.kalip)) hatalar.push(`kalip: ${JSON.stringify(taslak.kalip)} is not one of ${KALIPLAR.join(' | ')}`);
	const aileler = cikti.map(gorselAile);
	const serbest = aileler.filter((_,i) => !SEMA.tipler[tipler[i]].kart);
	tipler.forEach((t, i) => {
		if (i > 0 && aileler[i] === aileler[i - 1] && !SEMA.tipler[t].kart) uyarilar.push(`sahneler[${i}]: same scene type "${aileler[i]}" twice in a row; vary the picture`);
	});
	if (serbest.length >= 8) {
		const say = {};
		for (const t of serbest) say[t] = (say[t] ?? 0) + 1;
		// temel kesiti bu kanalın ana çizimi (her sahnede kolon/etiket farklı): yarıya kadar serbest
		for (const [t, n] of Object.entries(say)) {
			const sinir = CESIT_SINIR[t] ?? 0.3;
			if (n / serbest.length > sinir) hatalar.push(`variety: "${t}" is ${n} of ${serbest.length} scenes (over ${Math.round(sinir * 100)}%); use other scene types`);
		}
		if (Object.keys(say).length < Math.min(6, Math.ceil(serbest.length / 3))) uyarilar.push(`variety: only ${Object.keys(say).length} different scene types in ${serbest.length} scenes`);
	}

	// ---- 4a. anlatım–görsel sözlüğü (araclar/gorsel-sozluk.json): anlatılan nesneyi çizen sahne var mı,
	// söylendiği sahne gereken seçeneği açıyor mu, kitin çizemediği bir şey mi anlatılıyor. Uyarı; derlemeyi durdurmaz.
	for (const u of planDenetle(sozlukOku(), sahneler, birimler)) uyarilar.push(u);

	// ---- 4b. kanal ayarlı ritim kapısı
	// Sahne başlangıçları, zamanlı görsel olaylar ve kamera anahtarları birer görsel bilgi vuruşudur.
	// Varsayılan uyarıdır; kanal profili `ritim.*Seviye: "hata"` ile üretimi kesin durdurabilir.
	const pencere = Math.min(ritim.ilkPencere, toplamKare / fps);
	if (pencere > 0) {
		const vuruslar = [0, pencere];
		for (let i = 0; i < cikti.length; i++) {
			const s = cikti[i];
			if (s._bas <= pencere) vuruslar.push(s._bas);
			const sema = SEMA.tipler[s.tip];
			for (const t of zamanlar(s.p, {tur: 'nesne', alanlar: sema?.p})) if (s._bas + t <= pencere) vuruslar.push(s._bas + t);
			for (const a of s.kamera ?? []) if (s._bas + a.t <= pencere) vuruslar.push(s._bas + a.t);
		}
		const tekil = [...new Set(vuruslar.map((t) => yuvarla(Math.max(0, Math.min(pencere, t)), 2)))].sort((a, b) => a - b);
		for (let i = 1; i < tekil.length; i++) {
			const bos = tekil[i] - tekil[i - 1];
			if (bos > ritim.bilgiAraligi + 0.05) ritimBildir(ritim.ilkPencereSeviye, `rhythm: no new visual beat for ${yuvarla(bos, 1)} s in the opening window (${yuvarla(tekil[i - 1], 1)}..${yuvarla(tekil[i], 1)} s; target at most ${ritim.bilgiAraligi} s); add a timed reveal/camera move or start the next scene earlier`);
		}
	}
	for (let i = 1; i < cikti.length; i++) {
		const sakin = (s) => {
			if (!ritim.sakinTipler.has(s.tip)) return false;
			const sema = SEMA.tipler[s.tip];
			return zamanlar(s.p, {tur: 'nesne', alanlar: sema?.p}).length + (s.kamera?.length ?? 0) < 2;
		};
		if (sakin(cikti[i - 1]) && sakin(cikti[i])) ritimBildir(ritim.sakinArdisik, `rhythm: calm scenes "${cikti[i - 1].tip}" and "${cikti[i].tip}" run back-to-back at scenes ${i - 1}/${i}; insert an active physical, route, section or reveal scene between them`);
	}

	// ---- 5. altyazı
	const ham = (Array.isArray(zamanlama.altyazi) && zamanlama.altyazi.length ? zamanlama.altyazi : birimler).flatMap((c) => altyaziBol(c));
	if (altyaziAcik) {
		for (const c of ham) {
			const t0 = kaydir(c.bas);
			let i = cikti.length - 1;
			while (i > 0 && cikti[i]._bas > t0 + 0.05) i--;
			const sahne = cikti[i];
			const t = Math.max(0, t0 - sahne._bas);
			const bit = Math.min(kaydir(c.bit - 0.02) + 0.17, sahne._bas + sahne._gorunur) - sahne._bas;
			if (bit - t < 0.25) continue;
			const tY = yuvarla(t, 2);
			(sahne.altyazi ??= []).push({t: tY, sure: asagi(bit - tY), metin: c.metin});
		}
	}
	// Çok kısa satır ("Sheet one." 0,4 sn) okunmadan geçmesin: sonraki satıra ya da sahne sonuna kadar,
	// en çok 1,4 sn'ye uzatılır. Satırlar üst üste binmez.
	for (const s of cikti) {
		const satirlar = s.altyazi ?? [];
		satirlar.forEach((a, k) => {
			if (a.sure >= 1.4) return;
			const sinir = k + 1 < satirlar.length ? satirlar[k + 1].t - 0.04 : s._gorunur;
			a.sure = asagi(Math.max(a.sure, Math.min(1.4, sinir - a.t)));
		});
	}
	const sinirlar = cikti.map((s, i) => ({i, tip: s.tip, bas: yuvarla(s._bas, 2), bit: yuvarla(s._bas + s._gorunur, 2)}));
	for (const s of cikti) {
		delete s._bas;
		delete s._gorunur;
	}

	const ozet = {
		sure: yuvarla(toplamKare / fps, 3),
		kare: toplamKare,
		fps,
		ritim: {ilkPencere: ritim.ilkPencere, bilgiAraligi: ritim.bilgiAraligi, durgunEnCok: ritim.durgunEnCok},
		sahne: cikti.length,
		sesGecikme: gecikme,
		sesBosluklari: bosluklar,
		sesSure: zamanlama.sure,
		tipSayisi: new Set(aileler).size,
		sinirlar,
	};
	// Kit turu (araclar/kit-tur.mjs): her sahne tipinden bir örnek art arda çizilir. Videonun KURGU kuralları
	// (iskelet, çeşitlilik, ritim, durgun ekran, kart süresi) burada anlamsızdır ve atlanır; şema, çapa, nesne
	// yerleşimi ve tutarlılık hataları kalır.
	if (secenekler.kitTur === true) {
		const kurgu = /^(structure|variety|sound|rhythm):|nothing new appears on screen|the first timed event comes|would hold the screen|opens on an empty frame|must draw within|sheet number .* is used twice|directly after another sheet card|the cover comes before/;
		for (let i = hatalar.length - 1; i >= 0; i--) if (kurgu.test(hatalar[i])) hatalar.splice(i, 1);
	}
	if (hatalar.length) return son(false, null, ozet);
	const plan = {fps, altyazi: altyaziAcik, kimlik, baslik: secenekler.baslik ?? taslak.baslik ?? '', kalip: taslak.kalip ?? 'olcek', varliklar, gorselDil: secenekler.gorselDil ?? {}, sahneler: cikti, _derleme: ozet};
	return son(true, plan, ozet);
}

// ---------------------------------------------------------------- komut satırı
function arg(ad) {
	const i = process.argv.indexOf(`--${ad}`);
	return i >= 0 ? process.argv[i + 1] : undefined;
}
const dogrudan = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (dogrudan) {
	const oku = (yol, ad) => {
		try {
			return JSON.parse(fs.readFileSync(yol, 'utf8').replace(/^﻿/, ''));
		} catch (e) {
			console.log(`SONUC ${JSON.stringify({ok: false, hatalar: [`${ad}: cannot read JSON (${e.message})`], uyarilar: [], ozet: null})}`);
			process.exit(0);
		}
	};
	const taslakYol = arg('taslak');
	const zamanYol = arg('zamanlama');
	const ciktiYol = arg('cikti');
	if (!taslakYol || !zamanYol || !ciktiYol) {
		console.error('kullanım: plan-derle.mjs --taslak t.json --zamanlama z.json [--secenekler s.json] --cikti plan.json');
		process.exit(2);
	}
	const secYol = arg('secenekler');
	const secenekler = secYol && fs.existsSync(secYol) ? oku(secYol, 'options') : {};
	const r = derle(oku(taslakYol, 'draft'), oku(zamanYol, 'timing'), secenekler);
	if (r.ok) fs.writeFileSync(ciktiYol, JSON.stringify(r.plan, null, 1));
	console.log(`SONUC ${JSON.stringify({ok: r.ok, hatalar: r.hatalar, uyarilar: r.uyarilar, kitIhtiyaclari: r.kitIhtiyaclari, ozet: r.ozet})}`);
}
