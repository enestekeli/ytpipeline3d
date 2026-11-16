// Flow çizimlerini potrace ile vektöre çevirir ve çizim sırasını hesaplar.
// Çıktı: src/vektor/<sahne>.json → [{d, l}] (çizim sırasına göre alt yollar ve uzunlukları)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import potrace from 'potrace';
import {getBoundingBox, getLength} from '@remotion/paths';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAHNELER = ['s1', 's2', 's3', 's4', 's5'];
const BUYUK = 60; // köşegeni bundan büyük alt yollar önce çizilir (ana hatlar)

const izle = (dosya) =>
	new Promise((ok, hata) =>
		potrace.trace(dosya, {threshold: 125, turdSize: 10, optTolerance: 0.4}, (e, svg) => (e ? hata(e) : ok(svg))),
	);

// Potrace tek bir <path> verir; her "M" yeni bir alt yol başlatır.
const altYollar = (svg) => {
	const d = svg.match(/ d="([^"]+)"/)[1];
	return d.split(/(?=M )/).map((s) => s.trim()).filter(Boolean);
};

// En yakın komşu turu: kalemin sayfada mantıklı gezmesi için.
const tur = (ogeler) => {
	if (!ogeler.length) return [];
	const kalan = [...ogeler];
	kalan.sort((a, b) => a.x - b.x);
	const sonuc = [kalan.shift()];
	while (kalan.length) {
		const son = sonuc[sonuc.length - 1];
		let eniyi = 0;
		let mesafe = Infinity;
		for (let i = 0; i < kalan.length; i++) {
			const m = Math.hypot(kalan[i].x - son.x, kalan[i].y - son.y);
			if (m < mesafe) {
				mesafe = m;
				eniyi = i;
			}
		}
		sonuc.push(kalan.splice(eniyi, 1)[0]);
	}
	return sonuc;
};

fs.mkdirSync(path.join(KOK, 'src', 'vektor'), {recursive: true});
for (const s of SAHNELER) {
	const svg = await izle(path.join(KOK, 'public', 'gorsel', `${s}.jpg`));
	const ogeler = altYollar(svg).map((d) => {
		const k = getBoundingBox(d);
		return {d, l: getLength(d), x: (k.x1 + k.x2) / 2, y: (k.y1 + k.y2) / 2, kosegen: Math.hypot(k.x2 - k.x1, k.y2 - k.y1)};
	});
	const sirali = [...tur(ogeler.filter((o) => o.kosegen >= BUYUK)), ...tur(ogeler.filter((o) => o.kosegen < BUYUK))];
	const cikti = sirali.map((o) => ({d: o.d, l: Math.round(o.l * 10) / 10}));
	fs.writeFileSync(path.join(KOK, 'src', 'vektor', `${s}.json`), JSON.stringify(cikti));
	console.log(s, cikti.length, 'alt yol, toplam uzunluk', Math.round(cikti.reduce((a, o) => a + o.l, 0)));
}
