# detayPafta — genel 2B detay paftası (2026-11-17)

Sorun: her mekanizma detayı (`kacakDetay`, `dugmeDetay`, `sifonDetay`) elle yazılmış tek kullanımlık sahne tipiydi. `detayPafta` aynı paftayı plan JSON'undan **ilkellerle** çizer; yeni bir mekanizma için yeni kod değil, yeni yerleşim yazılır. Eski tipler yerinde ve dokunulmadan çizmeye devam eder.

## Dosyalar

| dosya | iş |
|---|---|
| `detay/geometri.mjs` (+ `.d.mts`) | **tek kaynak** SAF JS: ızgara, ilkel tanımları (`TURLER`), kutular, çapalar, yol örnekleme, yazı ölçüsü ve `detayDenetle` (derleyici denetimi). Sahne de derleyici de bunu kullanır |
| `detay-pafta.tsx` | sahne bileşeni `DetayPafta`: SVG ilkeller (liste sırasıyla), HTML yazılar, `KenarEtiketleri`, delta üçgeni; yazı kutularını `DENETIM2D` ile preflight'a bildirir |
| `katalog.sema.json → tipler.detayPafta` | şema; öğe alanları bütün ilkellerin birleşimi (testte `ALANLAR` ile eşitliği denetlenir), ilkele özgü uygunluk `detayDenetle`'de |
| `araclar/plan-derle.mjs` | `detayPafta` sahnesinde `detayDenetle` çağrılır; hatalar `sahneler[i].p.ogeler[k] …` biçiminde LLM'e döner |
| `araclar/gorsel-sozluk.json` | gösterenler: `detayPafta:tur=kontak/vida/halka/toprak/olcu`, `detayPafta:renk=ip/notr`, `detayPafta:kesikli=true`, `detayPafta:dis` |
| `test/detay-pafta.test.js` | şema–modül eşliği, kaçak şemasının temizliği, binme/bant/antet/başvuru hataları, derleyici, sözlük |

## Izgara ve kurallar

- x 0..100 soldan, y 0..56,25 yukarıdan; 1 birim = 19,2 px, iki eksende aynı ölçek (halka yuvarlak kalır).
- Öğeler listedeki sırayla çizilir (sonraki üstte). Her öğe: `tur`, `id`, `t` (belirir; yoksa sahneyle çizilir), `bitis` (söner), `vurgu {t, bitis}` (kırmızı), `kaydir {t, dx, dy, bitis}` (kayar, geri gelir; kabloda yalnız son nokta: çekilen ip).
- İlkeller: `tarama` (kesit, `delikler`), `kutu` (kasa/çerçeve/boru, içinde yazı), `halka` (halka/elips, `dis` dişli kam, `don` döner), `vida`, `toprak`, `kablo` (faz/nötr/toprak/…; kesikli = gizli), `kontak` (`bicak` | `kopru`; `acik`, `ac`, `kapa`), `akis` (yol ya da kablo boyunca noktalar; bağlı `kontak` açılınca durur; `dur`, `seyrel`), `olcu` (oklu, yazılı), `yazi` (`baslik | mono | kalin | vurgu | not`).
- **Denetim (derleyici, `detayDenetle`)** — aynı anda ekrandaki öğeler için:
  - gövdeler (kutu, tarama parçaları, halka, vida, toprak, yazı, ölçü yazısı) ya ayrık ya biri ötekinin tamamen içinde; kısmi binme hata. Kenarlar geometrik (çizgi kalınlığı hariç): dokunmak binmek değil.
  - yazı: altyazı bandına (y ≥ 822 px = 42,81 birim) ve sol üst antet köşesine (x < 32, y < 6,75) girmez; başka yazıya binmez (biri `bitis`'te biterken öteki `t`'de başlarsa aynı yer serbest: çapraz geçiş); kablo/kontak/ölçü çizgisini kesmez; kutu yazısı kutuya sığar.
  - kâğıdın dışına taşma, ilkele uymayan alan, eksik zorunlu alan, bilinmeyen `id`/çapa, akışın `kablo`/`kontak` başvurusu, etiketin hedefinden önce gelmesi, aynı anda 4'ten fazla etiket, ilk öğenin 1,5 sn'den geç gelmesi.
- Etiketler `KenarEtiketleri` düzeniyle (hedef `"id"` ya da `"id.capa"`; `yon` verilebilir). Sütunlar boydan boya taramayı saymadan çizimin yanına dizilir. Preflight etiket–etiket ve etiket–yazı çakışmasını kare üstünde ayrıca denetler.

## Kanıt (çekme ip videosu, 2026-11-17)

Çekme ip taslağının (v9, `nesne-kutuphanesi/taslak-ip-oda.json`) üç 2B sahnesi — 17 (`kacakDetay`, GFCI), 24 (`dugmeDetay`), 32 (`kacakDetay`, RCD) — yalnız `detayPafta` ile yeniden kuruldu (dönüştürücü ve kareler ortak not klasöründe `detay-pafta/`). Aynı anlarda (sahne başına 5 an) tam çözünürlükte yan yana karşılaştırıldı: çizim, zamanlama (kontak açılır, akım durur, kaçak yolu belirir, halka kızarır; ip çekilir, kam döner, köprü kapanır) aynı. Bilinçli farklar:

- "Leak through a wet hand" / "Power cut" eskide altyazı bandına iniyordu (üst kenarı 790 px, kutusu ~838'e); yenide bandın üstünde.
- Düğmede kapanan kontağın kırmızı halkası eskide kamın üstüne biniyordu; yenide yassı elips, binme yok.
- Düğmenin ağırlığı damla yerine yuvarlak köşeli kutu; tavan kesitinin delik kenarları çizgili (kesit kuralı).
- Etiketler eskide elle konumlanıyordu ve preflight'a görünmüyordu; yenide kenar etiketi düzeni + `DENETIM2D`.

## Bilinen sınırlar

- Yazı genişliği karakter sayısından tahmin (kit oranı 0,55 em); dar harfli metinde kutu gerçekten biraz geniştir (güvenli tarafta).
- Halka gövdesi sınır kutusuyla denetlenir: halkanın içinden geçen tel/çizgi serbest, halkanın kutusunu kısmen kesen bir gövde hata sayılır.
- Eğik yazı yok; ölçü yazısı her zaman yatay.
- `sifonDetay` henüz yeniden kurulmadı: borular ve su seviyesi için dolu `boru` ilkeli (kalın, içi su dolu yol) gerekir — sıradaki aday.
