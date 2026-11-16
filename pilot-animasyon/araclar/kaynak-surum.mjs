/**
 * Sahne tipi başına kaynak özeti (render ve preflight önbellek anahtarları için).
 * Tipin bileşen dosyası + yerel import kapanışı + çekirdek dosyalar (BinaVideo, giriş, paket kilidi)
 * özetlenir. Bütün kitin tek özeti, kite tek satır dokununca bütün sahneleri baştan render ettiriyordu.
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
		for (const u of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) if (fs.existsSync(y + u) && fs.statSync(y + u).isFile()) return y + u;
		return null;
	};
	const kapanisOnbellek = new Map();
	const kapanis = (dosya) => {
		if (kapanisOnbellek.has(dosya)) return kapanisOnbellek.get(dosya);
		const set = new Set();
		const gez = (f) => {
			if (set.has(f)) return;
			set.add(f);
			const metin = fs.readFileSync(f, 'utf8');
			for (const m of metin.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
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
	for (const ad of ['package-lock.json', 'remotion.config.ts', 'src/index.tsx', ...ekDosyalar]) {
		const y = path.join(KOK, ad);
		if (fs.existsSync(y)) ortak.update(fs.readFileSync(y));
	}
	const ortakOzet = ortak.digest('hex');
	const tipler = {};
	for (const m of bv.matchAll(/^\s*([a-zA-Z0-9]+):\s*([A-Z][A-Za-z0-9]*),/gm)) {
		const f = bilesenDosya.get(m[2]);
		if (!f) continue;
		const h = createHash('sha256');
		h.update(ortakOzet);
		for (const d of [...kapanis(f)].sort()) { h.update(path.relative(KOK, d)); h.update(fs.readFileSync(d)); }
		tipler[m[1]] = h.digest('hex');
	}
	const sonuc = {tipler, ortak: ortakOzet, tip: (t) => (t ? (tipler[t] ?? ortakOzet + ':' + t) : null)};
	onbellek.set(anahtar, sonuc);
	return sonuc;
}
