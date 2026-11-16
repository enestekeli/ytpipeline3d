/**
 * Nesne kütüphanesi kaydı: katalog adı → bileşen + çapa işlevi. Yeni nesne: nesneler.json'a girdi +
 * aile dosyasına (banyo.tsx …) bileşen + buraya kayıt. Katalog ile kayıt uyuşmazsa modül yüklenirken
 * hata verir (preflight ilk karede yakalar). Ayrıntı: ../NESNELER.md
 */
import {BANYO_NESNELERI} from './banyo';
import {NESNE_KATALOGU, type NesneKaydi} from './ortak';

export * from './ortak';

export const NESNE_KAYDI: Record<string, NesneKaydi> = {...BANYO_NESNELERI};

const ornekBaglam = {durum: {}, olay: {isik: 0, cek: 0}, oda: {H: 2.5}};
for (const [ad, kat] of Object.entries(NESNE_KATALOGU)) {
	const k = NESNE_KAYDI[ad];
	if (!k) throw new Error(`nesne kütüphanesi: "${ad}" katalogda var, bileşeni kayıtlı değil (nesneler/index.ts)`);
	const capalar = Object.keys(k.capalar(ornekBaglam)).sort().join(',');
	const beklenen = Object.keys(kat.capalar).sort().join(',');
	if (capalar !== beklenen) throw new Error(`nesne kütüphanesi: "${ad}" çapaları uyuşmuyor: bileşen ${capalar} ≠ katalog ${beklenen}`);
}
for (const ad of Object.keys(NESNE_KAYDI)) if (!NESNE_KATALOGU[ad]) throw new Error(`nesne kütüphanesi: "${ad}" kayıtlı ama nesneler.json'da yok`);
