import zamanlama from './zamanlama.json';

export const FPS = 30;
export const ONCE = 0.4; // sahne başında, sesten önceki sessizlik (sn)
export const SONRA = 0.9; // ses bittikten sonra sahnenin sürdüğü süre (sn)
export const ORTUSME = 10; // ardışık sahnelerin üst üste bindiği kare (geçiş)
export const BASLIK_SN = 3.6;
export const KATMAN_SN = 3.2;

export const KATMAN_ADLARI = ['', 'Herkesin bildikleri', 'Barajların yuttukları', 'Denizin aldıkları', 'En derindekiler'];

export type Bolum = (typeof zamanlama.bolumler)[number];
export type Parca =
	| {tur: 'anlatim'; bolum: Bolum; bas: number; kare: number}
	| {tur: 'baslik'; bas: number; kare: number}
	| {tur: 'katman'; katman: number; bas: number; kare: number};

// Birleşim tipinde her üyeden ayrı ayrı 'bas' çıkarılır.
type BasSiz<T> = T extends unknown ? Omit<T, 'bas'> : never;
type Girdi = BasSiz<Parca>;

export const saniye = (sn: number) => Math.round(sn * FPS);

export const bolum = (id: string) => zamanlama.bolumler.find((b) => b.id === id)!;

// Bölümdeki i. cümlenin sahne başına göre başladığı ve bittiği kare.
export const cumleKaresi = (b: Bolum, i: number) => saniye(ONCE + b.cumleler[i].bas);
export const cumleSonu = (b: Bolum, i: number) => saniye(ONCE + b.cumleler[i].son);

// Giriş → başlık → (her yeni katmanda katman geçişi) → duraklar → kapanış.
const parcalariKur = () => {
	const liste: Parca[] = [];
	let t = 0;
	const ekle = (p: Girdi) => {
		liste.push({...p, bas: t} as Parca);
		t += p.kare - ORTUSME;
	};
	let sonKatman = 0;
	for (const b of zamanlama.bolumler) {
		if (b.katman && b.katman !== sonKatman) {
			ekle({tur: 'katman', katman: b.katman, kare: saniye(KATMAN_SN)});
			sonKatman = b.katman;
		}
		ekle({tur: 'anlatim', bolum: b, kare: saniye(ONCE + b.sure + SONRA)});
		if (b.id === 'giris') ekle({tur: 'baslik', kare: saniye(BASLIK_SN)});
	}
	return {liste, toplam: t + ORTUSME};
};

export const {liste: PARCALAR, toplam: TOPLAM_KARE} = parcalariKur();

// Duraklar, buz dağındaki sıralarıyla (etiketler için).
export const DURAKLAR = zamanlama.bolumler.filter((b) => b.katman > 0);
