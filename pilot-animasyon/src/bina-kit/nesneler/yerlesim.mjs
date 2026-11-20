/**
 * Nesne kütüphanesi — yerleşim matematiği (2026-11-16). SAF JS: hem Remotion sahnesi (oda-kesit.tsx)
 * hem derleyici (araclar/plan-derle.mjs) aynı hesabı kullanır; derleyicinin "çakışıyor / odanın dışında /
 * kapının önünde" dediği şey, renderda çizilenle birebir aynı kutulardır.
 *
 * Oda yerel eksenleri: x oda merkezinden sağa, y döşemeden yukarı, z kesit yüzünde 0, arka duvarın iç
 * yüzü z = -D. Duvar boyu koordinatı u: arka duvarda u = x; yan duvarlarda u = arka duvardan uzaklık.
 * Plan JSON'unda konum: x (arka duvar, tavan, zemin), z = arka duvardan uzaklık (yan duvar, tavan, zemin),
 * y = yerel başlangıcın döşemeden yüksekliği (verilmezse katalogdaki varsayilanY).
 */

export const DUVAR_KALINLIK = 0.18;
/** Köşeye yaslanan nesnenin komşu duvardan payı (m). */
export const PAY = 0.004;
export const ODA_VARSAYILAN = {genislik: 2.84, derinlik: 2.42, yukseklik: 2.5};
export const KAPI_VARSAYILAN = {duvar: 'sol', genislik: 0.9, yukseklik: 2.05};
const DONUS = {arka: 0, sol: Math.PI / 2, sag: -Math.PI / 2, zemin: 0, tavan: 0};

const yuv = (v) => Math.round(v * 1000) / 1000;

/** Yerel noktayı (nesne eksenleri) oda eksenlerine çevirir. */
export function yereldenOdaya(n, konum, duvar) {
	const [lx, ly, lz] = n;
	const [px, py, pz] = konum;
	if (duvar === 'sol') return [px + lz, py + ly, pz - lx];
	if (duvar === 'sag') return [px - lz, py + ly, pz + lx];
	return [px + lx, py + ly, pz + lz];
}

/** Yerel kutuyu [x0,x1,y0,y1,z0,z1] oda eksenlerinde eksen hizalı kutuya çevirir. */
export function kutuDonustur(k, konum, duvar) {
	const a = yereldenOdaya([k[0], k[2], k[4]], konum, duvar);
	const b = yereldenOdaya([k[1], k[3], k[5]], konum, duvar);
	return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[2], b[2])];
}

export function odaOlcu(oda = {}) {
	const G = oda.genislik ?? ODA_VARSAYILAN.genislik;
	const D = oda.derinlik ?? ODA_VARSAYILAN.derinlik;
	const H = oda.yukseklik ?? ODA_VARSAYILAN.yukseklik;
	let kapi = null;
	if (oda.kapi !== false) {
		const k = {...KAPI_VARSAYILAN, ...(oda.kapi && typeof oda.kapi === 'object' ? oda.kapi : {})};
		const yan = k.duvar === 'sol' || k.duvar === 'sag';
		// varsayılan: yan duvarda önden 0,65 m (kapı merkezi), arka duvarda sağ yarıda
		const u = yan ? (k.z ?? D - 0.2 - k.genislik / 2) : (k.x ?? G / 4);
		kapi = {duvar: k.duvar, u0: u - k.genislik / 2, u1: u + k.genislik / 2, h: k.yukseklik};
	}
	const pencereler = (oda.pencere ? [oda.pencere] : []).map((p) => {
		const yan = p.duvar === 'sol' || p.duvar === 'sag';
		const w = p.genislik ?? 0.9;
		const u = yan ? (p.z ?? D / 2) : (p.x ?? 0);
		const y0 = p.alt ?? 1.0;
		return {duvar: p.duvar ?? 'arka', u0: u - w / 2, u1: u + w / 2, y0, y1: Math.min(H - 0.15, y0 + (p.yukseklik ?? 0.9))};
	});
	// süpürgelik: duvar diplerinde boyalı şerit (yükseklik m); kapı boşluğunda kesilir. Hedef adı "supurgelik".
	const supurgelik = oda.supurgelik ? (typeof oda.supurgelik === 'number' ? Math.min(0.2, Math.max(0.06, oda.supurgelik)) : 0.1) : 0;
	return {G, D, H, T: DUVAR_KALINLIK, kapi, pencereler, supurgelik};
}

/** Nesnenin varsayılan duvarı katalogdaki yerinden gelir. */
export const varsayilanDuvar = (kat) => (kat.yer === 'tavan' ? 'tavan' : 'arka');

/** Bir nesne girdisini yerleştirir: {konum, duvar, don, kutu (oda eksenlerinde)}. */
export function yerlestir(kat, g, olcu) {
	const {G, D, H} = olcu;
	const duvar = g.duvar ?? varsayilanDuvar(kat);
	const [lx0, lx1] = kat.kutu;
	let px = 0;
	let pz = -D;
	let py = g.y ?? kat.varsayilanY ?? 0;
	if (duvar === 'arka') {
		px = g.x ?? (g.hiza === 'sol' ? -G / 2 - lx0 + PAY : g.hiza === 'sag' ? G / 2 - lx1 - PAY : 0);
		pz = -D;
	} else if (duvar === 'sol') {
		px = -G / 2;
		pz = g.z !== undefined ? -D + g.z : g.hiza === 'arka' ? -D + PAY + lx1 : g.hiza === 'on' ? lx0 - PAY : -D / 2;
	} else if (duvar === 'sag') {
		px = G / 2;
		pz = g.z !== undefined ? -D + g.z : g.hiza === 'arka' ? -D + PAY - lx0 : g.hiza === 'on' ? -PAY - lx1 : -D / 2;
	} else {
		px = g.x ?? 0;
		pz = -D + (g.z ?? D / 2);
		if (duvar === 'tavan') py = H;
	}
	const konum = [px, py, pz];
	const kutu = kutuDonustur(kat.kutu, konum, duvar);
	if (kat.sarkar) kutu[2] = Math.min(kutu[2], Number(g[kat.sarkar.alan] ?? kat.sarkar.varsayilan) - 0.04);
	return {konum, duvar, don: DONUS[duvar] ?? 0, kutu};
}

const kesisim = (a, b) => [Math.min(a[1], b[1]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[2], b[2]), Math.min(a[5], b[5]) - Math.max(a[4], b[4])];

/** Duvar açıklığının (kapı/pencere) oda eksenlerinde ince kutusu (duvarın iç yüzünün 5 cm önü). */
function acikKutusu(a, olcu, y0, y1) {
	const {G, D} = olcu;
	if (a.duvar === 'arka') return [a.u0, a.u1, y0, y1, -D, -D + 0.05];
	if (a.duvar === 'sol') return [-G / 2, -G / 2 + 0.05, y0, y1, -D + a.u0, -D + a.u1];
	return [G / 2 - 0.05, G / 2, y0, y1, -D + a.u0, -D + a.u1];
}

/**
 * Odayı kurar ve denetler. katalog: nesneler.json → nesneler. hatalar İngilizce (derleyici çıktısı), yol öneki verilir.
 * Dönüş: {olcu, nesneler:[{id, ad, kat, giris, konum, duvar, don, kutu}], hatalar[]}
 */
export function odaKur(oda, katalog, yol = 'oda') {
	const olcu = odaOlcu(oda);
	const hatalar = [];
	const nesneler = [];
	const idler = new Set();
	(oda.nesneler ?? []).forEach((g, k) => {
		const y = `${yol}.nesneler[${k}]`;
		const kat = katalog[g?.nesne];
		if (!kat) return hatalar.push(`${y}.nesne: unknown object ${JSON.stringify(g?.nesne)}; available: ${Object.keys(katalog).join(', ')}`);
		const id = g.id ?? g.nesne;
		if (idler.has(id)) hatalar.push(`${y}: two objects named "${id}" in one room; give the second one an "id"`);
		idler.add(id);
		const duvar = g.duvar ?? varsayilanDuvar(kat);
		if (kat.yer === 'tavan' && duvar !== 'tavan') hatalar.push(`${y}.duvar: "${g.nesne}" hangs from the ceiling; use "tavan"`);
		if (kat.yer === 'duvar' && !['arka', 'sol', 'sag'].includes(duvar)) hatalar.push(`${y}.duvar: "${g.nesne}" mounts on a wall; use arka | sol | sag`);
		if (kat.yer === 'zemin' && duvar === 'tavan') hatalar.push(`${y}.duvar: "${g.nesne}" stands on the floor; use arka | sol | sag | zemin`);
		for (const a of Object.keys(g)) if (!['nesne', 'id', 'duvar', 'x', 'z', 'y', 'hiza'].includes(a) && !(a in (kat.durumlar ?? {}))) hatalar.push(`${y}.${a}: "${g.nesne}" has no field "${a}"${Object.keys(kat.durumlar ?? {}).length ? `; its state fields: ${Object.keys(kat.durumlar).join(', ')}` : ''}`);
		if (g.hiza && ((duvar === 'arka' && !['sol', 'orta', 'sag'].includes(g.hiza)) || ((duvar === 'sol' || duvar === 'sag') && !['arka', 'orta', 'on'].includes(g.hiza))))
			hatalar.push(`${y}.hiza: on the ${duvar} wall use ${duvar === 'arka' ? 'sol | orta | sag' : 'arka | orta | on'}`);
		const yer = yerlestir(kat, g, olcu);
		nesneler.push({id, ad: g.nesne, kat, giris: g, ...yer});
	});
	const {G, D, H} = olcu;
	const e = 0.012;
	for (const n of nesneler) {
		const b = n.kutu;
		const y = `${yol}.nesneler[${nesneler.indexOf(n)}] (${n.id})`;
		if (b[0] < -G / 2 - e || b[1] > G / 2 + e) hatalar.push(`${y}: sticks out through the side wall (x ${yuv(b[0])}..${yuv(b[1])}, room ${yuv(-G / 2)}..${yuv(G / 2)}); move it with x/z or hiza`);
		if (b[4] < -D - e || b[5] > e) hatalar.push(`${y}: sticks out ${b[5] > e ? 'past the open front' : 'through the back wall'} (z ${yuv(b[4] + D)}..${yuv(b[5] + D)} m from the back wall, room depth ${yuv(D)})`);
		if (b[2] < -e || b[3] > H + e) hatalar.push(`${y}: sticks out through the ${b[2] < -e ? 'floor' : 'ceiling'} (y ${yuv(b[2])}..${yuv(b[3])}, room height ${yuv(H)})`);
		for (const a of [olcu.kapi, ...olcu.pencereler].filter(Boolean)) {
			const kapiMi = a === olcu.kapi;
			const ak = acikKutusu(a, olcu, kapiMi ? 0 : a.y0, kapiMi ? a.h : a.y1);
			const d = kesisim(b, ak);
			if (d.every((v) => v > 0.003)) hatalar.push(`${y}: stands in the ${kapiMi ? 'door' : 'window'} opening on the ${a.duvar} wall (${yuv(a.u0)}..${yuv(a.u1)} m); move it along the wall`);
		}
	}
	for (let i = 0; i < nesneler.length; i++)
		for (let j = i + 1; j < nesneler.length; j++) {
			const d = kesisim(nesneler[i].kutu, nesneler[j].kutu);
			if (d.every((v) => v > 0.003)) hatalar.push(`${yol}: "${nesneler[i].id}" and "${nesneler[j].id}" overlap (by ${yuv(Math.min(...d))} m); objects may not stand inside each other — move one with x / z / y / hiza`);
		}
	return {olcu, nesneler, hatalar};
}

// ---------------------------------------------------------------- alanlar (taramalı hacimler)
export const ALAN_KIPLERI = ['ic', 'ust', 'cevre', 'sutun'];

/** Alan hacimleri (oda eksenlerinde kutular) ve etiket çapası. */
export function alanKur(alan, oda) {
	const n = oda.nesneler.find((x) => x.id === alan.nesne);
	if (!n) return null;
	const {G, D} = oda.olcu;
	const b = n.kutu;
	const kip = alan.kip ?? 'ust';
	const kirp = (k) => [Math.max(k[0], -G / 2 + PAY), Math.min(k[1], G / 2 - PAY), k[2], k[3], Math.max(k[4], -D + PAY), Math.min(k[5], -PAY)];
	const ic = n.kat.icKutu ? kutuDonustur(n.kat.icKutu, n.konum, n.duvar) : [b[0] + 0.08, b[1] - 0.08, b[2] + 0.1, b[3] - 0.02, b[4] + 0.08, b[5] - 0.08];
	const cx = (b[0] + b[1]) / 2;
	if (kip === 'ic') return {kutular: [ic], capa: [(ic[0] + ic[1]) / 2, ic[3] - 0.01, (ic[4] + ic[5]) / 2]};
	if (kip === 'ust') {
		const y0 = (n.kat.icKutu ? ic[3] + 0.016 : b[3] + 0.006);
		const y1 = alan.yukseklik ?? 2.25;
		return {kutular: [kirp([b[0], b[1], y0, y1, b[4], b[5]])], capa: [cx + 0.175 * (b[1] - b[0]), y0 + 0.68 * (y1 - y0), b[5] - 0.05]};
	}
	if (kip === 'sutun') {
		const y1 = alan.yukseklik ?? 2.3;
		return {kutular: [kirp([b[0] - 0.01, b[1] + 0.01, 0.006, y1, b[4], b[5] + 0.01])], capa: [cx, Math.min(1.6, y1 - 0.4), b[5] + 0.02]};
	}
	// cevre: nesnenin duvara dayanmayan yanlarında 'pay' genişliğinde şerit
	const pay = alan.pay ?? 0.6;
	const y1 = alan.yukseklik ?? 2.25;
	const yakin = 0.03;
	const acik = {sol: b[0] > -G / 2 + yakin, sag: b[1] < G / 2 - yakin, arka: b[4] > -D + yakin, on: b[5] < -yakin};
	const kutular = [];
	const x0 = b[0] - (acik.sol ? pay : 0);
	const x1 = b[1] + (acik.sag ? pay : 0);
	if (acik.on) kutular.push(kirp([x0, x1, 0.006, y1, b[5] + PAY, b[5] + pay]));
	if (acik.arka) kutular.push(kirp([x0, x1, 0.006, y1, b[4] - pay, b[4] - PAY]));
	if (acik.sol) kutular.push(kirp([b[0] - pay, b[0] - PAY, 0.006, y1, b[4], b[5]]));
	if (acik.sag) kutular.push(kirp([b[1] + PAY, b[1] + pay, 0.006, y1, b[4], b[5]]));
	const capa = acik.sol && acik.on ? [b[0] - pay / 2, 0.53 * y1, b[5] + pay - 0.05] : acik.on ? [cx, 0.53 * y1, b[5] + pay - 0.05] : acik.sol ? [b[0] - pay / 2, 0.53 * y1, (b[4] + b[5]) / 2] : [b[1] + pay / 2, 0.53 * y1, (b[4] + b[5]) / 2];
	return {kutular: kutular.filter((k) => k[1] - k[0] > 0.02 && k[5] - k[4] > 0.02), capa};
}

/**
 * Hedef adı: "<id>" (nesnenin ilk çapası), "<id>.<çapa>", "alan<k>", "yay<k>", "kapi", "pencere", "supurgelik", "oda".
 * Geçerliyse null, değilse hata metni döner (derleyici kullanır).
 */
export function hedefDenetle(n, oda, sahne) {
	if (n === 'oda' || n === 'genel') return null;
	if (n === 'kapi') return oda.olcu.kapi ? null : 'this room has no door (kapi: false)';
	if (n === 'pencere') return oda.olcu.pencereler.length ? null : 'this room has no window; add "pencere"';
	if (n === 'supurgelik') return oda.olcu.supurgelik ? null : 'this room has no baseboard; add "supurgelik": true to the room';
	let m = /^alan(\d+)$/.exec(n);
	if (m) return Number(m[1]) < (sahne.alanlar ?? []).length ? null : `there is no alanlar[${m[1]}]`;
	m = /^yay(\d+)$/.exec(n);
	if (m) return Number(m[1]) < (sahne.yaylar ?? []).length ? null : `there is no yaylar[${m[1]}]`;
	const [id, capa] = n.split('.');
	const nes = oda.nesneler.find((x) => x.id === id);
	if (!nes) return `no object "${id}" in that room; objects there: ${oda.nesneler.map((x) => x.id).join(', ') || '(none)'}`;
	if (capa !== undefined && !(capa in nes.kat.capalar)) return `"${id}" has no anchor "${capa}"; its anchors: ${Object.keys(nes.kat.capalar).join(', ')}`;
	return null;
}
