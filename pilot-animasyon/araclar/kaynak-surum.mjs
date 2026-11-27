/**
 * Sahne tipi başına kaynak özeti (render ve preflight önbellek anahtarları için).
 * Tipin bileşen dosyası + yerel import kapanışı + çekirdek dosyalar (BinaVideo, giriş, paket kilidi)
 * özetlenir. Bütün kitin tek özeti, kite tek satır dokununca bütün sahneleri baştan render ettiriyordu.
 * Kapanıştaki dosyaların andığı model dosyaları (public/modeller/*.glb; nesneler.json → kaynak.gltf) da
 * özete girer: model değişince yalnız onu kullanabilen tipler yeniden render edilir.
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const onbellek = new Map();

export function tipSurumleri(KOK, ekDosyalar = []) {
	const anahtar = KOK + '|' + ekDosyalar.join('|');
	if (onbellek.has(anahtar)) return onbellek.get(anahtar);
	const SRC = path.join(KOK, 'src');
	const coz = (taban, hedef) => {
		const y = path.resolve(path.dirname(taban), hedef);
		for (const u of ['', '.tsx', '.ts', '.mjs', '.js', '.json', '/index.tsx', '/index.ts', '/index.mjs', '/index.js']) if (fs.existsSync(y + u) && fs.statSync(y + u).isFile()) return y + u;
		return null;
	};
	// "public/modeller/x.glb" ya da "modeller/x.glb" biçimli dize: public/ altındaki varlık
	const VARLIK = /["'`](?:\.?\/?public\/)?(modeller\/[\w./-]+\.(?:glb|gltf|bin))["'`]/g;
	const PUBLIC = path.join(KOK, 'public');
	const varliklar = (metin) => {
		const out = [];
		for (const m of metin.matchAll(VARLIK)) {
			const y = path.resolve(PUBLIC, m[1]);
			if (y.startsWith(PUBLIC + path.sep) && fs.existsSync(y)) out.push(y);
		}
		return out;
	};
	const kapanisOnbellek = new Map();
	const kapanis = (dosya) => {
		if (kapanisOnbellek.has(dosya)) return kapanisOnbellek.get(dosya);
		const set = new Set();
		const gez = (f) => {
			if (set.has(f)) return;
			set.add(f);
			const metin = fs.readFileSync(f, 'utf8');
			for (const v of varliklar(metin)) set.add(v);
			for (const m of metin.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.[^'"]+)['"]/g)) {
				const h = coz(f, m[1]);
				if (h && h.startsWith(SRC)) gez(h);
			}
		};
		gez(dosya);
		kapanisOnbellek.set(dosya, set);
		return set;
	};
	const binaVideo = path.join(SRC, 'bina-kit', 'BinaVideo.tsx');
	const bv = fs.readFileSync(binaVideo, 'utf8');
	const bilesenDosya = new Map();
	for (const m of bv.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
		const f = coz(binaVideo, m[2]);
		if (!f) continue;
		for (const ad of m[1].split(',').map((x) => x.trim().replace(/^type\s+/, '')).filter(Boolean)) bilesenDosya.set(ad, f);
	}
	const ortak = createHash('sha256');
	ortak.update(bv);
	const sahneBilesenleri = new Set([...bv.matchAll(/^\s*[a-zA-Z0-9]+:\s*([A-Z][A-Za-z0-9]*),/gm)].map(m => m[1]));
	// BinaVideo'nun ortak importları (renk/marka/altyazı vb.) sahne bağımlılığından
	// bağımsız da değişebilir. Giriş dosyasının kendi içeriği yukarıdaki listeye girer.
	for (const m of bv.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
		const f = coz(binaVideo, m[2]);
		const adlar = m[1].split(',').map(x => x.trim().replace(/^type\s+/, '')).filter(Boolean);
		if (!f || adlar.every(ad => sahneBilesenleri.has(ad))) continue;
		for (const d of [...kapanis(f)].sort()) { ortak.update(path.relative(KOK, d)); ortak.update(fs.readFileSync(d)); }
	}
	// Model yolu dinamik oluşturulsa da yanlış cache kullanılmasın.
	const modelKok = path.join(PUBLIC, 'modeller');
	const modelGez = d => { for (const ad of fs.readdirSync(d).sort()) {
		const f = path.join(d, ad);
		if (fs.statSync(f).isDirectory()) modelGez(f);
		else { ortak.update(path.relative(KOK, f)); ortak.update(fs.readFileSync(f)); }
	} };
	if (fs.existsSync(modelKok)) modelGez(modelKok);
	for (const ad of ['package-lock.json', 'remotion.config.ts', 'src/index.tsx', 'araclar/kaynak-surum.mjs', 'araclar/render-cache-girdi.mjs', ...ekDosyalar]) {
		const y = path.join(KOK, ad);
		if (fs.existsSync(y)) ortak.update(fs.readFileSync(y));
	}
	const ortakOzet = ortak.digest('hex');
	const tipler = {};
	const dosyalar = {};
	for (const m of bv.matchAll(/^\s*([a-zA-Z0-9]+):\s*([A-Z][A-Za-z0-9]*),/gm)) {
		const f = bilesenDosya.get(m[2]);
		if (!f) continue;
		const h = createHash('sha256');
		h.update(ortakOzet);
		const liste = [...kapanis(f)].sort();
		for (const d of liste) { h.update(path.relative(KOK, d)); h.update(fs.readFileSync(d)); }
		tipler[m[1]] = h.digest('hex');
		dosyalar[m[1]] = liste.map((d) => path.relative(KOK, d).split(path.sep).join('/'));
	}
	const sonuc = {tipler, dosyalar, ortak: ortakOzet, tip: (t) => (t ? (tipler[t] ?? ortakOzet + ':' + t) : null)};
	onbellek.set(anahtar, sonuc);
	return sonuc;
}
