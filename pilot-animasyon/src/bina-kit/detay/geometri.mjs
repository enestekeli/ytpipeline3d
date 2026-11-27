/**
 * detayPafta — 2B detay paftası geometrisi (2026-11-17). SAF JS: hem Remotion sahnesi (detay-pafta.tsx)
 * hem derleyici (araclar/plan-derle.mjs) aynı kutuları kullanır; derleyicinin "üst üste biniyor / altyazı
 * bandına iniyor" dediği şey renderda çizilenle aynıdır.
 *
 * Izgara: x 0..100 birim soldan sağa, y 0..56.25 birim yukarıdan aşağı (1 birim = 19.2 px; 1920×1080 kâğıt,
 * iki eksende aynı ölçek: halka yuvarlak kalır). Altyazı bandı y ≥ 822 px = 42.81 birim: yazı oraya inmez.
 * Öğeler listedeki sırayla çizilir (sonraki üstte).
 */

export const BIRIM = 19.2;
export const GEN = 100;
export const YUK = 56.25;
export const ALTYAZI_UST_PX = 822;
export const ALTYAZI_UST = ALTYAZI_UST_PX / BIRIM;
/** Sol üst antet şeridi (bölüm başlığı) — preflight'ın güvenli alanı: x < 0.32·1920, y < 0.12·1080. Yazı buraya girmez. */
export const ANTET = {x1: (0.32 * 1920) / BIRIM, y1: (0.12 * 1080) / BIRIM};
/** Başlıklı paftada çizimin başlayabileceği en üst y (birim): başlık y 110–150 px'te durur. */
export const BASLIK_ALT = 7.5;
/** Kontak, kaydırma, vurgu geçişi (sn). */
export const GECIS = {belir: 0.6, son: 0.5, kontak: 0.3, kaydir: 0.4, geriKaydir: 0.45, dur: 0.35, seyrel: 0.8};

const ORTAK = ['tur', 'id', 't', 'bitis', 'vurgu', 'kaydir', 'boyut'];
/** Her ilkelin alanları (ORTAK hepsinde) ve zorunluları. Şemadaki birleşik alan listesi bunun birleşimidir. */
export const TURLER = {
	tarama: {alanlar: ['x', 'y', 'g', 'h', 'aci', 'aralik', 'delikler', 'renk', 'dolgu'], zorunlu: ['x', 'y', 'g', 'h'], aciklama: 'hatched section (cut material) with optional vertical gaps'},
	kutu: {alanlar: ['x', 'y', 'g', 'h', 'kose', 'kesikli', 'dolgu', 'renk', 'kalinlik', 'metin', 'stil', 'boy'], zorunlu: ['x', 'y', 'g', 'h'], aciklama: 'box, case, frame or pipe; optional text centred inside'},
	halka: {alanlar: ['x', 'y', 'rx', 'ry', 'renk', 'kalinlik', 'dolgu', 'dis', 'don'], zorunlu: ['x', 'y', 'rx'], aciklama: 'ring / ellipse / toothed cam (dis) that can turn (don)'},
	vida: {alanlar: ['x', 'y', 'g'], zorunlu: ['x', 'y'], aciklama: 'terminal block with a slotted screw'},
	toprak: {alanlar: ['x', 'y', 'g'], zorunlu: ['x', 'y'], aciklama: 'earth symbol (three bars), top bar at y'},
	kablo: {alanlar: ['yol', 'renk', 'kalinlik', 'kesikli'], zorunlu: ['yol'], aciklama: 'wire or cord along a polyline; dashed = hidden'},
	kontak: {alanlar: ['a', 'b', 'renk', 'kalinlik', 'bicim', 'acik', 'ac', 'kapa', 'aralik', 'sap'], zorunlu: ['a', 'b'], aciklama: 'switch contact a→b, opens/closes at ac/kapa'},
	akis: {alanlar: ['yol', 'kablo', 'renk', 'adet', 'hiz', 'geri', 'kontak', 'dur', 'seyrel'], zorunlu: [], aciklama: 'dots running along a path or wire (current, water, air)'},
	olcu: {alanlar: ['a', 'b', 'metin', 'kayma'], zorunlu: ['a', 'b', 'metin'], aciklama: 'dimension line with arrows and text'},
	yazi: {alanlar: ['x', 'y', 'metin', 'stil', 'boy', 'renk', 'hiza'], zorunlu: ['x', 'y', 'metin'], aciklama: 'free text (y = centre of the line)'},
	alev: {alanlar: ['x', 'y', 'g', 'h'], zorunlu: ['x', 'y', 'g', 'h'], aciklama: 'a burner flame flickering inside the box (base at the bottom edge)'},
	termometre: {alanlar: ['x', 'y', 'g', 'h', 'seviye', 'dusus'], zorunlu: ['x', 'y', 'g', 'h'], aciklama: 'thermometer in the box: red column at seviye (0..1, default 0.85); dusus {t, seviye} drops it and it turns blue'},
	damla: {alanlar: ['x', 'y', 'g', 'h', 'adet'], zorunlu: ['x', 'y', 'g', 'h'], aciklama: 'water drops forming at the top of the box and falling to its bottom (adet drops, default 3)'},
	ok: {alanlar: ['a', 'b', 'renk', 'kalinlik', 'adet', 'aralik'], zorunlu: ['a', 'b'], aciklama: 'arrow from a to b; adet parallel arrows (1–8) spaced aralik apart (default 1.6), e.g. heat leaving a wall'},
};
export const TUR_ADLARI = Object.keys(TURLER);
export const ALANLAR = [...new Set([...ORTAK, ...Object.values(TURLER).flatMap((x) => x.alanlar)])];

/** Yazı stilleri: yazı tipi (teknik = IBM Plex Sans Condensed, mono = Plex Mono), px boyu, kalınlık, harf aralığı, varsayılan renk. */
export const STILLER = {
	baslik: {font: 'teknik', boy: 32, kalin: 400, ls: 3, renk: 'grafitAcik'},
	mono: {font: 'mono', boy: 30, kalin: 400, ls: 2, renk: 'grafitAcik'},
	kalin: {font: 'teknik', boy: 38, kalin: 700, ls: 0, renk: 'grafit'},
	vurgu: {font: 'teknik', boy: 40, kalin: 700, ls: 0, renk: 'hata'},
	not: {font: 'teknik', boy: 30, kalin: 600, ls: 0, renk: 'grafit'},
};
export const RENKLER = {faz: '#a0522d', notr: '#2f5d8a', toprak: '#5f8a3a', hata: '#c8372d', su: '#4f86c6', grafit: '#34332f', grafitAcik: '#68665f', pirinc: '#b8862e', ip: '#cfc8b6', kagit: '#f3efe4'};
export const DOLGULAR = {yok: 'none', kagit: '#f3efe4', kagitKoyu: '#e7e1d2', beyaz: '#fbfaf6', pirinc: '#d9c27a', ip: '#ece6d6', acik: '#e9e5db', su: '#cfe0f1'};
/** Varsayılan çizgi kalınlıkları (px). */
export const KALINLIK = {kablo: 7, kontak: 7, kutu: 3, halka: 3, tarama: 2.4};
export const VIDA_G = 2.7;
export const TOPRAK_G = 5.2;
export const DIS_BOY = 10 / BIRIM;
export const AKIS_R = 7 / BIRIM;

const yuv = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const sayiMi = (v) => typeof v === 'number' && Number.isFinite(v);
const noktaMi = (v) => Array.isArray(v) && v.length === 2 && v.every(sayiMi);

/** Yazının yaklaşık kutusu (px): genişlik karakter sayısıyla, yükseklik satır boyuyla. Etiket kitindeki 0.55 oranı. */
export function yaziOlcu(metin, stil = 'not', boy) {
	const s = STILLER[stil] ?? STILLER.not;
	const b = boy ?? s.boy;
	const k = s.font === 'mono' ? 0.6 : 0.55;
	const n = String(metin ?? '').length;
	return {w: n * (b * k + s.ls) + 12, h: b * 1.25, boy: b, stil: s};
}

/** Yazı öğesinin kutusu (birim). */
export function yaziKutusu(o) {
	const {w, h} = yaziOlcu(o.metin, o.stil ?? 'not', o.boy);
	const W = w / BIRIM;
	const H = h / BIRIM;
	const x0 = o.hiza === 'sol' ? o.x : o.hiza === 'sag' ? o.x - W : o.x - W / 2;
	return {x0, y0: o.y - H / 2, x1: x0 + W, y1: o.y + H / 2};
}

export function yolUzunluk(yol) {
	let L = 0;
	for (let i = 1; i < yol.length; i++) L += Math.hypot(yol[i][0] - yol[i - 1][0], yol[i][1] - yol[i - 1][1]);
	return L;
}
/** Yol üzerinde baştan s uzaklıktaki nokta. */
export function yolNoktasi(yol, s) {
	let kalan = Math.max(0, s);
	for (let i = 1; i < yol.length; i++) {
		const [x0, y0] = yol[i - 1];
		const [x1, y1] = yol[i];
		const d = Math.hypot(x1 - x0, y1 - y0);
		if (kalan <= d || i === yol.length - 1) {
			const u = d > 0 ? Math.min(1, kalan / d) : 0;
			return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
		}
		kalan -= d;
	}
	return yol[yol.length - 1];
}

/** Ölçü çizgisinin hesapları: kaydırılmış çizgi uçları, birim normal, yazı merkezi. */
export function olcuGeo(o) {
	const [ax, ay] = o.a;
	const [bx, by] = o.b;
	const L = Math.hypot(bx - ax, by - ay) || 1;
	// normal: çizginin "üstü" (yatay çizgide −y)
	let nx = (by - ay) / L;
	let ny = -(bx - ax) / L;
	if (ny > 0 || (ny === 0 && nx < 0)) (nx = -nx), (ny = -ny);
	const k = o.kayma ?? 0;
	const a = [ax + nx * k, ay + ny * k];
	const b = [bx + nx * k, by + ny * k];
	const m = [(a[0] + b[0]) / 2 + nx * 1.1, (a[1] + b[1]) / 2 + ny * 1.1];
	return {a, b, nx, ny, yaziMerkez: m};
}
export const OLCU_BOY = 26;
export function olcuYaziKutusu(o) {
	const g = olcuGeo(o);
	return yaziKutusu({x: g.yaziMerkez[0], y: g.yaziMerkez[1], metin: o.metin, stil: 'mono', boy: OLCU_BOY});
}

/** Öğenin sınır kutusu (birim) — çizgi kalınlığı dahil (cizgisiz: geometrik kenar). Akış ve ölçünün kutusu yolundan. */
export function ogeKutusu(o, cizgisiz = false) {
	const yariK = cizgisiz ? 0 : ((o.kalinlik ?? KALINLIK[o.tur] ?? 3) / BIRIM) / 2;
	switch (o.tur) {
		case 'tarama':
		case 'kutu':
		case 'alev':
		case 'termometre':
		case 'damla':
			return {x0: o.x - yariK, y0: o.y - yariK, x1: o.x + o.g + yariK, y1: o.y + o.h + yariK};
		case 'ok': {
			const p = okParcalari(o).flat();
			return {x0: Math.min(...p.map((q) => q[0])) - 0.6, y0: Math.min(...p.map((q) => q[1])) - 0.6, x1: Math.max(...p.map((q) => q[0])) + 0.6, y1: Math.max(...p.map((q) => q[1])) + 0.6};
		}
		case 'halka': {
			const ry = o.ry ?? o.rx;
			const ek = (o.dis ? DIS_BOY : 0) + yariK;
			return {x0: o.x - o.rx - ek, y0: o.y - ry - ek, x1: o.x + o.rx + ek, y1: o.y + ry + ek};
		}
		case 'vida': {
			const g = o.g ?? VIDA_G;
			const h = (g * 36) / 52;
			return {x0: o.x - g / 2, y0: o.y - h / 2, x1: o.x + g / 2, y1: o.y + h / 2};
		}
		case 'toprak': {
			const g = o.g ?? TOPRAK_G;
			return {x0: o.x - g / 2, y0: o.y - 0.2, x1: o.x + g / 2, y1: o.y + (g * 36) / 100 + 0.2};
		}
		case 'yazi':
			return yaziKutusu(o);
		case 'olcu': {
			const g = olcuGeo(o);
			const t = olcuYaziKutusu(o);
			return {x0: Math.min(o.a[0], o.b[0], g.a[0], g.b[0], t.x0), y0: Math.min(o.a[1], o.b[1], g.a[1], g.b[1], t.y0), x1: Math.max(o.a[0], o.b[0], g.a[0], g.b[0], t.x1), y1: Math.max(o.a[1], o.b[1], g.a[1], g.b[1], t.y1)};
		}
		case 'kontak': {
			const ara = (o.bicim === 'kopru' ? o.aralik ?? 2.4 : Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) * 0.55) + yariK;
			const pts = [o.a, o.b, ...(o.sap ? [o.sap] : [])];
			return {x0: Math.min(...pts.map((p) => p[0])) - yariK, y0: Math.min(...pts.map((p) => p[1])) - ara, x1: Math.max(...pts.map((p) => p[0])) + yariK, y1: Math.max(...pts.map((p) => p[1])) + ara};
		}
		default: {
			const yol = o.yol ?? [];
			if (!yol.length) return null;
			return {x0: Math.min(...yol.map((p) => p[0])) - yariK, y0: Math.min(...yol.map((p) => p[1])) - yariK, x1: Math.max(...yol.map((p) => p[0])) + yariK, y1: Math.max(...yol.map((p) => p[1])) + yariK};
		}
	}
}

/** "Gövde" parçaları: alan kaplayan kutular, geometrik kenarlarla (dokunmak binmek sayılmaz; üst üste binme
 *  denetimi bunlarla). Tarama delikleriyle bölünür. */
export function govdeler(o) {
	if (o.tur === 'tarama') {
		const k = ogeKutusu(o, true);
		const delik = [...(o.delikler ?? [])].filter(noktaMi).map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0]);
		const out = [];
		let x = k.x0;
		for (const [a, b] of delik) {
			if (a > x) out.push({...k, x0: x, x1: Math.min(a, k.x1)});
			x = Math.max(x, b);
		}
		if (x < k.x1) out.push({...k, x0: x});
		return out;
	}
	if (['kutu', 'halka', 'vida', 'toprak', 'yazi', 'alev', 'termometre', 'damla'].includes(o.tur)) return [ogeKutusu(o, true)];
	if (o.tur === 'olcu') return [olcuYaziKutusu(o)];
	return [];
}

/** Ok ilkelinin paralel okları (birim): her biri [baş, uç]. */
export function okParcalari(o) {
	const n = Math.max(1, Math.min(8, o.adet ?? 1));
	const ara = o.aralik ?? 1.6;
	const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) || 1;
	const nx = -(o.b[1] - o.a[1]) / L;
	const ny = (o.b[0] - o.a[0]) / L;
	return Array.from({length: n}, (_, i) => {
		const k = (i - (n - 1) / 2) * ara;
		return [[o.a[0] + nx * k, o.a[1] + ny * k], [o.b[0] + nx * k, o.b[1] + ny * k]];
	});
}

/** Çizgi parçaları (yazının kesmemesi gereken). */
export function cizgiler(o) {
	if (o.tur === 'ok' && o.a && o.b) return okParcalari(o);
	if (o.tur === 'kablo' && o.yol) return o.yol.slice(1).map((p, i) => [o.yol[i], p]);
	if (o.tur === 'kontak') return [[o.a, o.b], ...(o.sap ? [[o.sap, [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]]] : [])];
	if (o.tur === 'olcu') {
		const g = olcuGeo(o);
		return [[g.a, g.b], [o.a, g.a], [o.b, g.b]];
	}
	return [];
}

/** Öğenin adlı çapaları (birim). İlki varsayılan. */
export function capalar(o, ogeler = []) {
	const orta = (k) => [(k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2];
	switch (o.tur) {
		case 'kutu':
		case 'tarama':
		case 'alev':
		case 'termometre':
		case 'damla': {
			const k = {x0: o.x, y0: o.y, x1: o.x + o.g, y1: o.y + o.h};
			const [mx, my] = orta(k);
			return {merkez: [mx, my], ust: [mx, k.y0], alt: [mx, k.y1], sol: [k.x0, my], sag: [k.x1, my]};
		}
		case 'halka': {
			const ry = o.ry ?? o.rx;
			return {merkez: [o.x, o.y], ust: [o.x, o.y - ry], alt: [o.x, o.y + ry], sol: [o.x - o.rx, o.y], sag: [o.x + o.rx, o.y]};
		}
		case 'ok':
			return {orta: [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], bas: o.a, bit: o.b};
		case 'vida':
			return {merkez: [o.x, o.y]};
		case 'toprak':
			return {merkez: [o.x, o.y]};
		case 'kablo':
			return o.yol?.length ? {orta: yolNoktasi(o.yol, yolUzunluk(o.yol) / 2), bas: o.yol[0], bit: o.yol[o.yol.length - 1]} : {};
		case 'kontak':
			return {merkez: [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], a: o.a, b: o.b};
		case 'akis': {
			const yol = akisYolu(o, ogeler);
			return yol ? {orta: yolNoktasi(yol, yolUzunluk(yol) / 2)} : {};
		}
		case 'olcu':
			return {orta: olcuGeo(o).yaziMerkez};
		default:
			return {};
	}
}

export function akisYolu(o, ogeler) {
	if (o.yol) return o.yol;
	const k = o.kablo ? ogeler.find((x) => x.id === o.kablo && x.tur === 'kablo') : null;
	return k?.yol ?? null;
}

/** Etiket hedefi "id" ya da "id.capa" → nokta (birim) ya da hata metni. */
export function hedefCoz(ad, ogeler) {
	const [id, capa] = String(ad).split('.');
	const o = ogeler.find((x) => x.id === id);
	if (!o) return {hata: `no item has id "${id}"; ids: ${ogeler.filter((x) => x.id).map((x) => x.id).join(', ') || '(none — give items an id)'}`};
	const c = capalar(o, ogeler);
	const adlar = Object.keys(c);
	if (!adlar.length) return {hata: `a ${o.tur} cannot carry a label`};
	if (capa && !c[capa]) return {hata: `${o.tur} "${id}" has no anchor "${capa}"; anchors: ${adlar.join(', ')}`};
	return {nokta: c[capa ?? adlar[0]], oge: o};
}

/** Öğenin görünür olduğu zaman aralığı [t0, t1) (t1 = bitis: sönmeye başladığı an). */
export function gorunurAralik(o) {
	return [o.t ?? 0, o.bitis ?? Infinity];
}

const kesisirAlan = (a, b, tol = 0.02) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > tol && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > tol;
const icinde = (ic, dis, tol = 0.02) => ic.x0 >= dis.x0 - tol && ic.y0 >= dis.y0 - tol && ic.x1 <= dis.x1 + tol && ic.y1 <= dis.y1 + tol;
/** Doğru parçası kutuyu kesiyor mu (Liang–Barsky). */
function parcaKutu([p, q], k) {
	let t0 = 0;
	let t1 = 1;
	const dx = q[0] - p[0];
	const dy = q[1] - p[1];
	for (const [pp, qq] of [[-dx, p[0] - k.x0], [dx, k.x1 - p[0]], [-dy, p[1] - k.y0], [dy, k.y1 - p[1]]]) {
		if (pp === 0) {
			if (qq < 0) return false;
		} else {
			const r = qq / pp;
			if (pp < 0) t0 = Math.max(t0, r);
			else t1 = Math.min(t1, r);
			if (t0 > t1) return false;
		}
	}
	return true;
}
const ad = (o, i) => `ogeler[${i}] (${o.tur}${o.id ? ` "${o.id}"` : ''})`;

/** Ekranda görünen bütün yazıların kutuları (birim): yazı öğeleri, kutu içi yazılar, ölçü yazıları. */
export function yazilar(ogeler) {
	const out = [];
	ogeler.forEach((o, i) => {
		if (!o) return;
		if (o.tur === 'yazi' && o.metin) out.push({i, kutu: yaziKutusu(o), metin: o.metin});
		if (o.tur === 'olcu' && o.metin) out.push({i, kutu: olcuYaziKutusu(o), metin: o.metin});
		if (o.tur === 'kutu' && o.metin) {
			const m = kutuYazisi(o);
			out.push({i, kutu: m.kutu, metin: o.metin, ic: true, boy: m.boy});
		}
	});
	return out;
}
/** Kutu içi yazı: boy kutuya sığacak kadar küçülür (en az 22 px). */
export function kutuYazisi(o) {
	const stil = o.stil ?? 'kalin';
	const s = STILLER[stil] ?? STILLER.kalin;
	const enCok = o.boy ?? s.boy;
	const n = Math.max(1, String(o.metin).length);
	const k = s.font === 'mono' ? 0.6 : 0.55;
	const sigan = ((o.g * BIRIM - 24) / n - s.ls) / k;
	const boy = Math.max(22, Math.min(enCok, sigan));
	return {boy, stil, kutu: yaziKutusu({x: o.x + o.g / 2, y: o.y + o.h / 2, metin: o.metin, stil, boy})};
}

/** Sahnenin içerik kutusu (px) — kenar etiketleri bunun dışına dizilir. */
export function icerikKutusu(ogeler) {
	const ks = ogeler.filter(Boolean).map(ogeKutusu).filter(Boolean);
	if (!ks.length) return {x0: 360, x1: 1560, y0: 200, y1: 760};
	return {x0: Math.min(...ks.map((k) => k.x0)) * BIRIM, x1: Math.max(...ks.map((k) => k.x1)) * BIRIM, y0: Math.min(...ks.map((k) => k.y0)) * BIRIM, y1: Math.max(...ks.map((k) => k.y1)) * BIRIM};
}

/**
 * Plan denetimi (derleyici). p: {baslik?, ogeler, etiketler?} (zamanlar saniyeye çözülmüş).
 * Dönüş: {hatalar, uyarilar} — yol öneki olmadan ("ogeler[3] ...").
 */
export function detayDenetle(p) {
	const hatalar = [];
	const uyarilar = [];
	const ogeler = (p?.ogeler ?? []).map((o) => o ?? null);
	const idler = new Map();
	ogeler.forEach((o, i) => {
		if (!o || !TURLER[o.tur]) return;
		const tanim = TURLER[o.tur];
		const izinli = new Set([...ORTAK, ...tanim.alanlar]);
		for (const a of Object.keys(o)) if (!izinli.has(a)) hatalar.push(`${ad(o, i)}.${a}: does not apply to ${o.tur}; a ${o.tur} takes ${[...izinli].filter((x) => x !== 'tur').join(', ')}`);
		for (const a of tanim.zorunlu) if (o[a] === undefined) hatalar.push(`${ad(o, i)}.${a}: required for ${o.tur}`);
		if (o.id) {
			if (idler.has(o.id)) hatalar.push(`${ad(o, i)}.id: "${o.id}" is used twice`);
			idler.set(o.id, o);
		}
		if (o.t !== undefined && o.bitis !== undefined && o.bitis <= o.t) hatalar.push(`${ad(o, i)}.bitis: must come after t`);
		if (o.vurgu?.bitis !== undefined && o.vurgu.bitis <= o.vurgu.t) hatalar.push(`${ad(o, i)}.vurgu.bitis: must come after vurgu.t`);
		if (o.kaydir?.bitis !== undefined && o.kaydir.bitis <= o.kaydir.t) hatalar.push(`${ad(o, i)}.kaydir.bitis: must come after kaydir.t`);
		for (const a of ['a', 'b', 'sap']) if (o[a] !== undefined && o[a] !== null && o[a][1] > YUK) hatalar.push(`${ad(o, i)}.${a}: y ${o[a][1]} is below the sheet (0..${YUK})`);
		for (const [k, q] of (o.yol ?? []).entries()) if (q && q[1] > YUK) hatalar.push(`${ad(o, i)}.yol[${k}]: y ${q[1]} is below the sheet (0..${YUK})`);
		if (o.tur === 'kablo' && o.yol && yolUzunluk(o.yol) < 0.3) hatalar.push(`${ad(o, i)}.yol: the wire is too short to see`);
		if (o.tur === 'kontak' && noktaMi(o.a) && noktaMi(o.b) && Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) < 1.5) hatalar.push(`${ad(o, i)}: a and b are closer than 1.5 units; the contact would not read`);
		if (o.tur === 'kontak' && o.ac !== undefined && o.kapa !== undefined && Math.abs(o.ac - o.kapa) < GECIS.kontak) hatalar.push(`${ad(o, i)}: ac and kapa are too close together`);
		if (o.tur === 'kontak' && o.acik === true && o.ac !== undefined && (o.kapa === undefined || o.kapa > o.ac)) uyarilar.push(`${ad(o, i)}: starts open (acik: true) and opens again at ac — did you mean kapa?`);
		if (o.tur === 'kontak' && !o.acik && o.kapa !== undefined && (o.ac === undefined || o.ac > o.kapa)) uyarilar.push(`${ad(o, i)}: starts closed and closes again at kapa — set acik: true`);
		if (o.tur === 'akis' && !o.yol && !o.kablo) hatalar.push(`${ad(o, i)}: give yol (a path) or kablo (the id of a wire to run along)`);
		if (o.tur === 'akis' && o.yol && o.kablo) hatalar.push(`${ad(o, i)}: give yol or kablo, not both`);
		if (o.tur === 'yazi' && (o.y - (yaziOlcu(o.metin, o.stil, o.boy).h / BIRIM) / 2) < 0) hatalar.push(`${ad(o, i)}: the text sticks out above the sheet`);
	});
	// başvurular
	ogeler.forEach((o, i) => {
		if (!o) return;
		if (o.tur === 'akis' && o.kablo && idler.get(o.kablo)?.tur !== 'kablo') hatalar.push(`${ad(o, i)}.kablo: "${o.kablo}" is not the id of a kablo`);
		if (o.tur === 'akis' && o.kontak && idler.get(o.kontak)?.tur !== 'kontak') hatalar.push(`${ad(o, i)}.kontak: "${o.kontak}" is not the id of a kontak`);
	});
	const gecerli = ogeler.map((o, i) => (o && TURLER[o.tur] && TURLER[o.tur].zorunlu.every((a) => o[a] !== undefined) ? {o, i} : null)).filter(Boolean);
	// kâğıdın içinde
	for (const {o, i} of gecerli) {
		const k = ogeKutusu(o);
		if (k && (k.x0 < -0.05 || k.y0 < -0.05 || k.x1 > GEN + 0.05 || k.y1 > YUK + 0.05)) hatalar.push(`${ad(o, i)}: reaches outside the sheet (x 0..${GEN}, y 0..${YUK}); it spans x ${yuv(k.x0, 1)}..${yuv(k.x1, 1)}, y ${yuv(k.y0, 1)}..${yuv(k.y1, 1)}`);
	}
	// başlık bandı: başlık y 110–150 px'te; tarama ya da kutu oraya uzanırsa başlığın üstü çizilmiş gibi okunur (2026-11-20)
	if (p?.baslik) {
		// bant yalnız başlık yazısının genişliği kadar (ortada); köşedeki mühür ya da boru engel değil
		const bw = yaziOlcu(p.baslik, 'baslik').w / BIRIM;
		const bx0 = GEN / 2 - bw / 2 - 0.6;
		const bx1 = GEN / 2 + bw / 2 + 0.6;
		for (const {o, i} of gecerli) {
			const k = ogeKutusu(o);
			if (k && k.y0 < BASLIK_ALT - 0.01 && k.x1 > bx0 && k.x0 < bx1) hatalar.push(`${ad(o, i)}: reaches y ${yuv(k.y0, 1)}, into the title band above the drawing (under the title "${p.baslik}", x ${yuv(bx0, 0)}..${yuv(bx1, 0)}, items start at y ${BASLIK_ALT} or lower); move it down`);
		}
	}
	// yazı: altyazı bandına inmez, kutusuna sığar, çizgi kesmez, başka yazıya binmez
	const yazi = yazilar(gecerli.map((x) => x.o)).map((y) => ({...y, i: gecerli[y.i].i, o: gecerli[y.i].o}));
	for (const y of yazi) {
		if (y.kutu.y1 > ALTYAZI_UST + 0.01) hatalar.push(`${ad(y.o, y.i)}: the text "${y.metin}" reaches y ${yuv(y.kutu.y1, 1)}, into the subtitle band (text must stay above y ${yuv(ALTYAZI_UST, 2)}); move it up`);
		if (y.kutu.x0 < ANTET.x1 && y.kutu.y0 < ANTET.y1) hatalar.push(`${ad(y.o, y.i)}: the text "${y.metin}" enters the top-left corner kept for the section strip (x < ${yuv(ANTET.x1, 1)}, y < ${yuv(ANTET.y1, 2)}); move it`);
		if (y.ic) {
			const o = y.o;
			if (y.kutu.x1 - y.kutu.x0 > o.g + 0.02 || y.kutu.y1 - y.kutu.y0 > o.h + 0.02) hatalar.push(`${ad(o, y.i)}.metin: "${y.metin}" does not fit inside the box (${yuv(o.g, 1)} × ${yuv(o.h, 1)} units); shorten it or widen the box`);
		}
	}
	const zamanKesisir = (a, b) => {
		const [a0, a1] = gorunurAralik(a);
		const [b0, b1] = gorunurAralik(b);
		return a0 < b1 - 0.01 && b0 < a1 - 0.01;
	};
	for (let a = 0; a < yazi.length; a++)
		for (let b = a + 1; b < yazi.length; b++) {
			const A = yazi[a];
			const B = yazi[b];
			if (zamanKesisir(A.o, B.o) && kesisirAlan(A.kutu, B.kutu)) hatalar.push(`${ad(A.o, A.i)} and ${ad(B.o, B.i)}: the texts "${A.metin}" and "${B.metin}" overlap; move one, or make the first end (bitis) when the second starts`);
		}
	for (const y of yazi)
		for (const {o, i} of gecerli) {
			if (o === y.o || !zamanKesisir(o, y.o)) continue;
			const c = cizgiler(o).find((s) => parcaKutu(s, y.kutu));
			if (c) hatalar.push(`${ad(y.o, y.i)}: the text "${y.metin}" sits on the line of ${ad(o, i)}; move the text clear of it`);
		}
	// gövdeler: ayrık ya da biri ötekinin tamamen içinde (vida kutunun içinde); kısmi binme hata
	for (let a = 0; a < gecerli.length; a++)
		for (let b = a + 1; b < gecerli.length; b++) {
			const A = gecerli[a];
			const B = gecerli[b];
			if (!zamanKesisir(A.o, B.o)) continue;
			if (A.o.tur === 'yazi' && B.o.tur === 'yazi') continue; // yukarıda
			if ((A.o.tur === 'yazi' || A.o.tur === 'olcu') && (B.o.tur === 'yazi' || B.o.tur === 'olcu')) continue;
			const ga = govdeler(A.o);
			const gb = govdeler(B.o);
			let sorun = false;
			for (const x of ga)
				for (const y of gb) if (kesisirAlan(x, y) && !icinde(x, y) && !icinde(y, x)) sorun = true;
			// yazı bir gövdenin içinde olabilir ama çerçevesine binemez (yukarıda kısmi binme olarak yakalanır)
			if (sorun) hatalar.push(`${ad(A.o, A.i)} and ${ad(B.o, B.i)} overlap; move one clear, or place one fully inside the other`);
		}
	// etiketler
	const et = p?.etiketler ?? [];
	et.forEach((e, k) => {
		if (!e || typeof e.n !== 'string') return;
		const h = hedefCoz(e.n, ogeler.filter(Boolean));
		if (h.hata) return hatalar.push(`etiketler[${k}].n: "${e.n}" — ${h.hata}`);
		if (typeof e.t === 'number' && h.oge.t !== undefined && e.t < h.oge.t - 0.05) hatalar.push(`etiketler[${k}].t: the label comes before "${e.n.split('.')[0]}" appears (${yuv(h.oge.t, 1)} s)`);
		if (typeof e.t === 'number' && h.oge.bitis !== undefined && e.t > h.oge.bitis) hatalar.push(`etiketler[${k}].t: "${e.n.split('.')[0]}" is gone by then (bitis ${yuv(h.oge.bitis, 1)} s)`);
		if (e.bitis !== undefined && e.bitis <= e.t) hatalar.push(`etiketler[${k}].bitis: must come after t`);
	});
	// aynı anda en çok 4 etiket
	for (const e of et) {
		if (!e || typeof e.t !== 'number') continue;
		const ayni = et.filter((f) => f && typeof f.t === 'number' && f.t <= e.t + 0.01 && (f.bitis ?? Infinity) > e.t + 0.01).length;
		if (ayni > 4) {
			hatalar.push(`etiketler: ${ayni} labels are on screen together at ${yuv(e.t, 1)} s; at most 4 (end some with bitis)`);
			break;
		}
	}
	const ilk = Math.min(...gecerli.map(({o}) => o.t ?? 0));
	if (gecerli.length && ilk > 1.5) hatalar.push(`ogeler: the first item appears at ${yuv(ilk, 1)} s; something must be drawn within 1.5 s`);
	return {hatalar, uyarilar};
}
