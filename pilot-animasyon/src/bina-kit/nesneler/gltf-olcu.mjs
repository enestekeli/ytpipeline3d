/**
 * GLTF nesnesinin ölçü ve yerleşim matematiği (2026-11-17, nesne kütüphanesi 2. aşama). SAF JS:
 * çalışma anı (gltf.tsx), hazırlık aracı (araclar/model-hazirla.mjs) ve test aynı hesabı kullanır;
 * böylece çizilen model ile derleyicinin çakışma denetimindeki katalog `kutu`su aynı kutudur.
 *
 * Eksen: glTF Y-yukarıdır (eksen "y", varsayılan). Z-yukarı dışa aktarılmış dosyada eksen "z":
 * (x, y, z) → (x, z, -y). Sonra `don` derece Y ekseni çevresinde döndürülür (önü +z'ye baksın).
 * Ölçek tekdüzedir: model kutunun içine sığar (en dar eksen belirler). Model ile kutu orantısı
 * uyuşmazsa diğer eksenlerde boşluk kalır; `dolu` bunu ölçer (test ≥ 0,97 ister).
 */

/** Duvar/tavan yüzünden pay (m): kütüphane nesnelerindeki 3–4 mm'lik pay gibi. */
export const GLTF_PAY = 0.004;

/** Bir noktayı (ya da yönü) eksen + dönüş çevriminden geçirir. Doğrusal; öteleme yok. */
export function eksenCevir(x, y, z, eksen = 'y', don = 0) {
	let px = x;
	let py = y;
	let pz = z;
	if (eksen === 'z') {
		py = z;
		pz = -y;
	}
	const a = ((Number(don) || 0) * Math.PI) / 180;
	if (!a) return [px, py, pz];
	const c = Math.round(Math.cos(a) * 1e12) / 1e12;
	const s = Math.round(Math.sin(a) * 1e12) / 1e12;
	return [px * c + pz * s, py, -px * s + pz * c];
}

/** Köşe dizilerinin ([x,y,z,x,y,z…]) çevrim sonrası eksen hizalı kutusu [x0,x1,y0,y1,z0,z1]. */
export function modelKutusu(diziler, {eksen = 'y', don = 0} = {}) {
	const k = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
	for (const d of diziler)
		for (let i = 0; i < d.length; i += 3) {
			const p = eksenCevir(d[i], d[i + 1], d[i + 2], eksen, don);
			for (let c = 0; c < 3; c++) {
				if (p[c] < k[2 * c]) k[2 * c] = p[c];
				if (p[c] > k[2 * c + 1]) k[2 * c + 1] = p[c];
			}
		}
	return k;
}

/**
 * Modeli katalog kutusuna yerleştirir: son = ham * olcek + kayma.
 * zemin: taban y0'da, arka yüz z0 + pay'da, x ortada. duvar: arka yüz z0 + pay'da, y ortada.
 * tavan: üst yüz y1 - pay'da (tavanın altı), x ve z ortada.
 */
export function modelYerlesim(bb, kutu, yer = 'zemin') {
	const P = GLTF_PAY;
	const kul = [
		[kutu[0], kutu[1]],
		yer === 'tavan' ? [kutu[2], kutu[3] - P] : [kutu[2], kutu[3]],
		yer === 'tavan' ? [kutu[4], kutu[5]] : [kutu[4] + P, kutu[5]],
	];
	const boy = [bb[1] - bb[0], bb[3] - bb[2], bb[5] - bb[4]];
	if (boy.some((b) => !(b > 1e-6))) throw new Error('model boyutsuz (boş ya da düz)');
	const olcek = Math.min(...kul.map(([a, b], i) => (b - a) / boy[i]));
	const ort = (i) => (kul[i][0] + kul[i][1]) / 2 - ((bb[2 * i] + bb[2 * i + 1]) / 2) * olcek;
	const kayma = [
		ort(0),
		yer === 'zemin' ? kul[1][0] - bb[2] * olcek : yer === 'tavan' ? kul[1][1] - bb[3] * olcek : ort(1),
		yer === 'tavan' ? ort(2) : kul[2][0] - bb[4] * olcek,
	];
	const dolu = boy.map((b, i) => (b * olcek) / (kul[i][1] - kul[i][0]));
	const son = [0, 1, 2].flatMap((i) => [bb[2 * i] * olcek + kayma[i], bb[2 * i + 1] * olcek + kayma[i]]);
	return {olcek, kayma, dolu, kutu: son};
}
