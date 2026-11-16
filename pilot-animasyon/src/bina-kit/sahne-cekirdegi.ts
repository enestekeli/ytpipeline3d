/**
 * Bütün 3B sahnelerin paylaştığı kamera ve ekran-çapa davranışları.
 * Sahne dosyaları yalnız kadrajın neye bakacağını tarif eder; bekleme, örnekleme,
 * sahne sonuna uzatma ve kadraj dışı solma burada tek biçimde uygulanır.
 */
import type {Anahtar} from '../noki/kamera';

export const TUVAl = {genislik: 1920, yukseklik: 1080} as const;

export const kameraTamamla = (kamera: Anahtar[], sure: number): Anahtar[] => {
	if (!kamera.length) throw new Error('3B sahne en az bir kamera anahtarı gerektirir');
	const sirali = [...kamera].sort((a, b) => a.t - b.t);
	if (sirali.length === 1) sirali.push({...sirali[0], t: Math.max(sirali[0].t + 0.01, sure || 1)});
	const son = sirali[sirali.length - 1];
	if (sure > son.t) sirali.push({...son, t: sure});
	return sirali;
};

/** Uzun kamera aralıklarında kadrajı tutar; yalnız sonraki anahtardan hemen önce hareket eder. */
export const kameraBeklet = (kamera: Anahtar[], hareketSuresi = 1.6, esik = 2.2): Anahtar[] => {
	const sonuc: Anahtar[] = [];
	for (const an of [...kamera].sort((a, b) => a.t - b.t)) {
		const onceki = sonuc[sonuc.length - 1];
		if (onceki && an.t - onceki.t > esik) sonuc.push({...onceki, t: an.t - hareketSuresi});
		sonuc.push(an);
	}
	return sonuc;
};

/** Catmull-Rom taşmasını engellemek için tasarlanmış kamera yolunu düzenli, yumuşak örneklere böler. */
export const kameraOrnekle = (kamera: Anahtar[], adim = 0.25): Anahtar[] => {
	if (kamera.length < 2) return kamera;
	const A = [...kamera].sort((a, b) => a.t - b.t);
	const bitis = A[A.length - 1].t;
	const sonuc: Anahtar[] = [];
	for (let t = A[0].t; t <= bitis + 1e-6; t += adim) {
		let i = 0;
		while (i < A.length - 2 && t >= A[i + 1].t) i++;
		const a = A[i];
		const b = A[i + 1];
		const u0 = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t)));
		const u = u0 * u0 * (3 - 2 * u0);
		const karistir = (x: [number, number, number], y: [number, number, number]): [number, number, number] => [x[0] + (y[0] - x[0]) * u, x[1] + (y[1] - x[1]) * u, x[2] + (y[2] - x[2]) * u];
		sonuc.push({t, p: karistir(a.p, b.p), h: karistir(a.h, b.h), fov: (a.fov ?? 30) + ((b.fov ?? 30) - (a.fov ?? 30)) * u});
	}
	if (sonuc[sonuc.length - 1].t < bitis - 1e-6) sonuc.push({...A[A.length - 1]});
	return sonuc;
};

/** Çapa kenara yaklaşırken etiketi soldurur; tamamen kadraj dışında kılavuz ve metin görünmez. */
export const capaKadrajOpakligi = (x: number, y: number, pay = 40, altGuvenliBaslangic = 1000): number => {
	const rampa = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / Math.max(1e-6, b - a)));
	return Math.min(
		rampa(x, -pay, pay),
		1 - rampa(x, TUVAl.genislik - pay, TUVAl.genislik + pay),
		rampa(y, -pay, pay),
		1 - rampa(y, altGuvenliBaslangic, TUVAl.yukseklik),
	);
};

export const capaKadrajda = (x: number, y: number) => x >= 0 && x <= TUVAl.genislik && y >= 0 && y <= TUVAl.yukseklik;
