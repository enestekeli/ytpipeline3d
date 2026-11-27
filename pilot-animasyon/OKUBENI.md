# Bina kiti — kodla video üretimi

Aktif üretici Remotion, React ve Three.js kullanır. Kanal üretimi `KanalVideo`
kompozisyonuna derlenmiş plan vererek gerçekleşir. Eski Flow/çizim pilotu,
buz dağı ve bağımsız bina prototipleri Git geçmişinde kalır; aktif pakete dahil değildir.

```bash
npm ci
npm run studio
node araclar/uretici-kontrol.mjs
node araclar/plan-preflight.mjs --plan deneme-pafta/plan.json --cikti cikti/preflight
npm run render -- --plan deneme-pafta/plan.json --cikti cikti/ornek.mp4 --profil taslak
npm run kit-tur -- --liste
```

- `src/bina-kit/`: aktif sahneler, şema, denetim ve marka bileşenleri.
- `src/noki/`: aktif kitin kullandığı ortak kamera, geometri ve malzeme bileşenleri.
- `public/modeller/`, `public/sfx/`: üretim varlıkları.
- `deneme-*/`, `BinaKatalog*`: geliştirme ve görsel regresyon örnekleri.
- `uretici.json`: helper'ın kullandığı üretici sözleşmesi.

Ayrıntılar: [URETICI.md](../URETICI.md) ve [sahne kataloğu](src/bina-kit/KATALOG.md).
