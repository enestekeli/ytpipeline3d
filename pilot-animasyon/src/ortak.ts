import zamanlama from './zamanlama.json';

export const FPS = 30;
export const EN = 1376; // Flow görsellerinin koordinat sistemi (1376x768)
export const BOY = 768;
export const ONCE = 0.2; // sahne başında, sesten önceki sessizlik (sn)
export const SONRA = 0.4; // ses bittikten sonra sahnenin sürdüğü süre (sn)
export const MUREKKEP = '#1d1a16';
export const KIRMIZI = '#c2362b'; // kırmızı kalem notları

export type SahneId = 's1' | 's2' | 's3' | 's4' | 's5';
export type Nokta = [number, number];

const sahneVerisi = (id: SahneId) => zamanlama.sahneler.find((s) => s.id === id)!;

export const sahneKareSayisi = (id: SahneId) => Math.ceil((ONCE + sahneVerisi(id).sure + SONRA) * FPS);

// Bir kelimenin sahne başına göre başladığı kare (aynı kelime birden çoksa sıra ile).
export const kelimeKaresi = (id: SahneId, kelime: string, sira = 0) => {
	const eslesen = sahneVerisi(id).kelimeler.filter((k) => k.kelime.toLocaleLowerCase('tr') === kelime.toLocaleLowerCase('tr'));
	if (!eslesen[sira]) throw new Error(`${id}: "${kelime}" kelimesi bulunamadı`);
	return Math.round((ONCE + eslesen[sira].bas) * FPS);
};

export const saniye = (sn: number) => Math.round(sn * FPS);
