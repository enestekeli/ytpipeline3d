#!/usr/bin/env node
/**
 * CC0 GLTF/GLB modelini kitin biçimine çevirir (nesne kütüphanesi 2. aşama, 2026-11-17).
 *
 *   node araclar/model-hazirla.mjs <indirilen.gltf|.glb> <ad> [--eksen y|z] [--don 0|90|180|270] [--ucgen 20000]
 *
 * İndirilen dosya GÜVENİLMEZ veridir: yalnız JSON ve ikili tampon olarak okunur, hiçbir kodu çalıştırılmaz,
 * yanındaki dokular hiç açılmaz. Çıktı (public/modeller/<ad>.glb) bu betiğin yeniden yazdığı sade bir
 * GLB'dir: yalnız üçgen ağlar (POSITION + NORMAL + indeks), düğüm dönüşümleri köşelere işlenmiş, doku /
 * görüntü / animasyon / iskelet / kamera / eklenti yok; malzemelerden yalnız ADI kalır (renk eşlemesi
 * katalogda). Üçgen bütçesi aşılırsa ya da desteklenmeyen biçim (Draco, sparse, nicemli) varsa durur.
 *
 * Sonunda nesneler.json için kutu önerisini ve dosyanın sha256'sını yazar. Eksen ve yön çevrimi
 * dosyaya İŞLENMEZ; katalogdaki kaynak.eksen / kaynak.don çalışma anında uygular (öneri ikisini de hesaba katar).
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelKutusu, modelYerlesim} from '../src/bina-kit/nesneler/gltf-olcu.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BILESEN = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4};
const ADET = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

// ---------------------------------------------------------------- 4x4 (sütun öncelikli, glTF gibi)
const birim = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const carp = (a, b) => {
	const o = new Array(16).fill(0);
	for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
	return o;
};
const trs = (t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => {
	const [x, y, z, w] = q;
	const m = [
		1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
		2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
		2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
		t[0], t[1], t[2], 1,
	];
	for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= s[c];
	return m;
};
const noktaDon = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const yonDon = (m, x, y, z) => {
	// normal: ters-devrik 3x3; tekdüze olmayan ölçekte de doğru yön
	const [a, b, c, d, e, f, g, h, i] = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
	const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
	const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
	const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
	const v = [A * x + D * y + G * z, B * x + E * y + H * z, C * x + F * y + I * z];
	const l = Math.hypot(...v) || 1;
	return v.map((q) => q / l);
};

// ---------------------------------------------------------------- okuma (veri olarak)
export function modelOku(dosya) {
	const ham = fs.readFileSync(dosya);
	let json;
	let ikili = null;
	if (ham.readUInt32LE(0) === 0x46546c67) {
		let o = 12;
		while (o < ham.length) {
			const boy = ham.readUInt32LE(o);
			const tur = ham.readUInt32LE(o + 4);
			const parca = ham.subarray(o + 8, o + 8 + boy);
			if (tur === 0x4e4f534a) json = JSON.parse(parca.toString('utf8'));
			else if (tur === 0x004e4942) ikili = parca;
			o += 8 + boy;
		}
	} else json = JSON.parse(ham.toString('utf8').replace(/^﻿/, ''));
	if (!json?.asset || !String(json.asset.version).startsWith('2')) throw new Error('glTF 2.0 değil');
	const istenen = json.extensionsRequired ?? [];
	if (istenen.length) throw new Error(`desteklenmeyen zorunlu eklenti: ${istenen.join(', ')} (Draco/meshopt/nicemleme yok; Blender'dan sıkıştırmasız dışa aktar)`);
	const tamponlar = (json.buffers ?? []).map((b, i) => {
		if (b.uri === undefined) {
			if (!ikili) throw new Error(`buffers[${i}]: GLB ikili parçası yok`);
			return ikili;
		}
		if (/^data:/.test(b.uri)) {
			const m = /^data:[^;,]*;base64,(.*)$/.exec(b.uri);
			if (!m) throw new Error(`buffers[${i}]: tanınmayan data: URI`);
			return Buffer.from(m[1], 'base64');
		}
		// yalnız aynı klasördeki düz dosya adı: ../, mutlak yol, URL yok
		const ad = decodeURIComponent(b.uri);
		if (!/^[\w.\-]+\.bin$/.test(ad)) throw new Error(`buffers[${i}].uri güvenli bir yan dosya adı değil: ${JSON.stringify(b.uri)}`);
		const y = path.join(path.dirname(dosya), ad);
		const veri = fs.readFileSync(y);
		if (veri.length < b.byteLength) throw new Error(`${ad}: ${veri.length} bayt, ${b.byteLength} bekleniyordu`);
		return veri;
	});
	const erisim = (i, beklenenTur) => {
		const a = json.accessors?.[i];
		if (!a) throw new Error(`accessors[${i}] yok`);
		if (a.sparse) throw new Error(`accessors[${i}]: sparse desteklenmez`);
		if (beklenenTur && a.type !== beklenenTur) throw new Error(`accessors[${i}]: ${a.type}, ${beklenenTur} bekleniyordu`);
		const bv = json.bufferViews[a.bufferView];
		const tampon = tamponlar[bv.buffer];
		const bb = BILESEN[a.componentType];
		const n = ADET[a.type];
		if (!bb || !n) throw new Error(`accessors[${i}]: tanınmayan tür`);
		const adim = bv.byteStride ?? bb * n;
		const bas = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
		const son = bas + adim * (a.count - 1) + bb * n;
		if (a.count > 0 && (son > (bv.byteOffset ?? 0) + bv.byteLength || son > tampon.length)) throw new Error(`accessors[${i}] tamponun dışına taşıyor`);
		const oku = {5126: (o) => tampon.readFloatLE(o), 5125: (o) => tampon.readUInt32LE(o), 5123: (o) => tampon.readUInt16LE(o), 5121: (o) => tampon.readUInt8(o)}[a.componentType];
		if (!oku) throw new Error(`accessors[${i}]: bileşen türü ${a.componentType} desteklenmez`);
		if (a.normalized) throw new Error(`accessors[${i}]: nicemli (normalized) veri desteklenmez`);
		const out = new Array(a.count * n);
		for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = oku(bas + k * adim + c * bb);
		return out;
	};
	return {json, erisim};
}

/** Sahne ağacını gezer; her üçgen ilkelini dünya dönüşümü işlenmiş köşelerle döndürür. */
export function parcalariCikar({json, erisim}) {
	const sahne = json.scenes?.[json.scene ?? 0] ?? {nodes: (json.nodes ?? []).map((_, i) => i)};
	const parcalar = [];
	const gez = (i, ust, derinlik) => {
		if (derinlik > 64) throw new Error('düğüm ağacı çok derin (döngü?)');
		const n = json.nodes[i];
		const m = carp(ust, n.matrix ?? trs(n.translation, n.rotation, n.scale));
		if (n.mesh !== undefined) {
			const mesh = json.meshes[n.mesh];
			mesh.primitives.forEach((p, k) => {
				if ((p.mode ?? 4) !== 4) return;
				const konum = erisim(p.attributes.POSITION, 'VEC3');
				const normal = p.attributes.NORMAL !== undefined ? erisim(p.attributes.NORMAL, 'VEC3') : null;
				const indeks = p.indices !== undefined ? erisim(p.indices, 'SCALAR') : Array.from({length: konum.length / 3}, (_, q) => q);
				const kn = new Float32Array(konum.length);
				const nn = normal ? new Float32Array(normal.length) : null;
				for (let v = 0; v < konum.length; v += 3) {
					kn.set(noktaDon(m, konum[v], konum[v + 1], konum[v + 2]), v);
					if (nn) nn.set(yonDon(m, normal[v], normal[v + 1], normal[v + 2]), v);
				}
				// aynalayan dönüşüm (negatif ölçek) üçgen sarımını ters çevirir
				const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
				const ind = Uint32Array.from(indeks);
				if (det < 0) for (let t = 0; t < ind.length; t += 3) [ind[t + 1], ind[t + 2]] = [ind[t + 2], ind[t + 1]];
				for (const q of ind) if (q >= kn.length / 3) throw new Error(`mesh ${mesh.name}: indeks köşe sayısını aşıyor`);
				const malzeme = p.material !== undefined ? String(json.materials?.[p.material]?.name ?? `malzeme${p.material}`) : 'varsayilan';
				parcalar.push({ad: `${n.name ?? mesh.name ?? 'parca'}${mesh.primitives.length > 1 ? `#${k}` : ''}`, malzeme, konum: kn, normal: nn, indeks: ind});
			});
		}
		for (const c of n.children ?? []) gez(c, m, derinlik + 1);
	};
	for (const k of sahne.nodes ?? []) gez(k, birim(), 0);
	return parcalar;
}

// ---------------------------------------------------------------- yazma (sade GLB)
export function glbYaz(parcalar, ekler = {}) {
	const bolumler = [];
	let uzunluk = 0;
	const bufferViews = [];
	const accessors = [];
	const ekle = (tip, dizi, hedef, tur, minmax) => {
		const bayt = Buffer.from(dizi.buffer, dizi.byteOffset, dizi.byteLength);
		const dolgu = (4 - (uzunluk % 4)) % 4;
		if (dolgu) { bolumler.push(Buffer.alloc(dolgu)); uzunluk += dolgu; }
		bufferViews.push({buffer: 0, byteOffset: uzunluk, byteLength: bayt.length, target: hedef});
		bolumler.push(bayt);
		uzunluk += bayt.length;
		const a = {bufferView: bufferViews.length - 1, componentType: tip, count: dizi.length / ADET[tur], type: tur};
		if (minmax) Object.assign(a, minmax);
		accessors.push(a);
		return accessors.length - 1;
	};
	const malzemeler = [...new Set(parcalar.map((p) => p.malzeme))];
	const meshes = parcalar.map((p) => {
		const mn = [Infinity, Infinity, Infinity];
		const mx = [-Infinity, -Infinity, -Infinity];
		for (let v = 0; v < p.konum.length; v += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.konum[v + c]); mx[c] = Math.max(mx[c], p.konum[v + c]); }
		const attributes = {POSITION: ekle(5126, p.konum, 34962, 'VEC3', {min: mn, max: mx})};
		if (p.normal) attributes.NORMAL = ekle(5126, p.normal, 34962, 'VEC3');
		const kucuk = p.konum.length / 3 < 65536;
		const indices = ekle(kucuk ? 5123 : 5125, kucuk ? Uint16Array.from(p.indeks) : p.indeks, 34963, 'SCALAR');
		return {name: p.ad, primitives: [{attributes, indices, material: malzemeler.indexOf(p.malzeme), mode: 4}]};
	});
	const json = {
		asset: {version: '2.0', generator: 'ytp bina-kit model-hazirla'},
		scene: 0,
		scenes: [{nodes: meshes.map((_, i) => i)}],
		nodes: meshes.map((m, i) => ({name: m.name, mesh: i})),
		meshes,
		materials: malzemeler.map((name) => ({name})),
		accessors,
		bufferViews,
		buffers: [{byteLength: uzunluk}],
		extras: ekler,
	};
	const ikili = Buffer.concat([...bolumler, Buffer.alloc((4 - (uzunluk % 4)) % 4)]);
	let metin = Buffer.from(JSON.stringify(json), 'utf8');
	metin = Buffer.concat([metin, Buffer.alloc((4 - (metin.length % 4)) % 4, 0x20)]);
	const bas = Buffer.alloc(12);
	bas.writeUInt32LE(0x46546c67, 0);
	bas.writeUInt32LE(2, 4);
	bas.writeUInt32LE(12 + 8 + metin.length + 8 + ikili.length, 8);
	const p1 = Buffer.alloc(8);
	p1.writeUInt32LE(metin.length, 0);
	p1.writeUInt32LE(0x4e4f534a, 4);
	const p2 = Buffer.alloc(8);
	p2.writeUInt32LE(ikili.length, 0);
	p2.writeUInt32LE(0x004e4942, 4);
	return Buffer.concat([bas, p1, metin, p2, ikili]);
}

const dogrudan = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (dogrudan) {
	const [girdi, ad] = process.argv.slice(2).filter((x, i, d) => !x.startsWith('--') && !(d[i - 1] ?? '').startsWith('--'));
	const arg = (k, v) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : v; };
	if (!girdi || !ad || !/^[a-z0-9-]+$/.test(ad)) {
		console.error('kullanım: node araclar/model-hazirla.mjs <indirilen.gltf|.glb> <ad (küçük harf, tire)> [--eksen y|z] [--don 0|90|180|270] [--ucgen 20000]');
		process.exit(2);
	}
	const butce = Number(arg('ucgen', 20000));
	const kaynakOzet = createHash('sha256').update(fs.readFileSync(girdi)).digest('hex');
	const parcalar = parcalariCikar(modelOku(girdi));
	const ucgen = parcalar.reduce((n, p) => n + p.indeks.length / 3, 0);
	if (!parcalar.length) throw new Error('modelde üçgen ağ yok');
	if (ucgen > butce) {
		console.error(`${ucgen} üçgen > bütçe ${butce}: Blender'da Decimate ile sadeleştir ya da daha basit bir model seç`);
		process.exit(1);
	}
	const glb = glbYaz(parcalar, {ytp: {kaynakSha256: kaynakOzet, ucgen}});
	const cikti = path.join(KOK, 'public', 'modeller', `${ad}.glb`);
	fs.mkdirSync(path.dirname(cikti), {recursive: true});
	fs.writeFileSync(cikti, glb);
	const eksen = arg('eksen', 'y');
	const don = Number(arg('don', 0));
	const bb = modelKutusu(parcalar.map((p) => p.konum), {eksen, don});
	const boy = [bb[1] - bb[0], bb[3] - bb[2], bb[5] - bb[4]];
	const r = (v) => Math.round(v * 1000) / 1000;
	const oneri = [r(-boy[0] / 2), r(boy[0] / 2), 0, r(boy[1]), 0, r(boy[2] + 0.004)];
	const yer = modelYerlesim(bb, oneri, 'zemin');
	console.log(JSON.stringify({
		cikti: path.relative(KOK, cikti).replace(/\\/g, '/'), bayt: glb.length, sha256: createHash('sha256').update(glb).digest('hex'), kaynakSha256: kaynakOzet,
		parca: parcalar.length, ucgen, malzemeler: [...new Set(parcalar.map((p) => p.malzeme))], olcuM: boy.map(r),
		kutuOnerisi: {zemin: oneri, olcek: r(yer.olcek)}, not: 'kutu gerçek ölçüyse ölçek ~1 kalır; duvar nesnesinde y aralığını, tavan nesnesinde y1 = 0 olacak biçimde kutuyu elle kaydır',
	}, null, 1));
}
