# Bina kiti — sahne planıyla video

Kodla 3D diyagram videosu (建物の深層 görsel dili). Senaryodaki her cümle bir **sahne**ye bağlanır; sahne planı JSON'dur.

## Plan biçimi

```json
{
  "fps": 30,
  "sahneler": [
    {"tip": "baslikKarti", "sure": 4, "p": {"ust": "LAYER 1", "baslik": "The Shadow of the Eaves", "numara": "01"}},
    {"tip": "kesit", "sure": 8, "bolum": {"ust": "CHAPTER 01", "ad": "The Shadow"}, "p": {"sacak": 0.6, "yagmur": {"t": 2}}, "kamera": [{"t": 0, "p": [0, 6, 27], "h": [0, 3.3, 0]}]}
  ]
}
```

- `sure` saniye; `kamera` anahtarları **sahne içi saniye** (`p` kamera konumu, `h` bakılan nokta, `fov` ops.). Kamera verilmezse tipin varsayılanı.
- `bolum` sağ üst etiket; sonraki sahnelere devreder, `null` gizler. Başlık kartında gösterilmez.
- `gecis` (sahneye giriş): `"beyaz"` (varsayılan, beyaza dip), `"kesme"`, `"karisma"` (önceki sahneyle 0,6 sn üst üste karışır; toplam süre kısalır).
- Kesintisiz akış için bir sahneyi uzun tut ve çok kamera anahtarı ver; tipin zamanlı olayları (`yagmur.t`, `olcu.t`, `adimlar[].t`…) sahne içinde sırayla çalışır.

## Sahne tipleri (`p` alanları)

| tip | ne gösterir | ana parametreler |
|---|---|---|
| `sokak` | ev sırası, yol, direk, araba | `evler: ["kutu"\|"egimli"\|"kirma"\|"besik"]`, `agac`, `araba`, `direk` |
| `kesit` | önü kesik ev, yağmur, ıslak duvar, ölçü | `sacak`, `ikinci:{sacak}`, `yagmur:{t}`, `islak:{t,kuru}`, `olcu:{t,metin}`, `etiket:{t,metin}` |
| `baslikKarti` | lacivert bölüm kartı | `ust`, `baslik`, `alt`, `numara` |
| `veriIzgara` | 10×10 mini ev, oran arttıkça kızaran evler | `adimlar:[{t,oran,yil,etiket,not}]`, `satir`, `sutun`, `renk`, `baslik` |
| `parselPlan` | tam tepeden parsel + evin taban alanı mavi | `pay` (duvar dışı ek bant, m), `etiket`, `olcu`, `t0` |
| `gunesAcisi` | kesit ev + güneş + ışın + döşemede ışık lekesi | `sacak`, `acilar:[{t,aci,etiket,not}]` |
| `sinirDuzlemi` | iki ev + kırmızı kesikli sınır ve eğik düzlem | `h0`, `egim`, `etiket`, `solSacak`, `t0` |
| `katmanYakin` | duvar katmanları + su/hava parçacığı | `katmanlar:[{ad,k,renk?}]` (renksiz = boşluk), `parcacik`, `olcek` |
| `isaretliEv` | evde kırmızı daire işaretleri | `ev`, `isaretler:[{t,n:[x,y,z],r,etiket,carpi}]` |
| `malzemeBloklari` | iki yıl kıyası, blok yığını, büyük çarpan | `sol:{etiket,adet}`, `sag:{etiket,adet}`, `carpan` |
| `noktaHarita` | ABD / Britanya nokta haritası, bölge bölge belirme | `harita: "abd"\|"britanya"`, `bolgeler:[{lon?:[min,max],lat?:[min,max],t,etiket,renk}]` (etiket bölgenin ortasına) |
| `vurguSira` | ev sırası, seçili evler turuncu/kırmızı/X/? | `evler:[{tip,vurgu,t}]`, `etiket` |

### İskelet (çizim seti) — ISKELET.md

| tip | ne gösterir | ana parametreler |
|---|---|---|
| `kapak` | kapak paftası: başlık + pafta dizini + kendini çizen ev | `baslik`, `seri` |
| `pafta` | bölüm kartı (pafta no, ad, ölçek, ölçek çubuğu, dizin) | `no`, `ad`, `olcek`, `alt`, `olcekEtiket` |
| `asBuilt` | kapanış: paftalar dizilir + cevap + ANSWER kaşesi | `cevap`, `kase` |

### Kütüphane 1. paket (sahneler-c.tsx, REFERANS-KATALOG.md)

| tip | ne gösterir | ana parametreler |
|---|---|---|
| `icMekan` | kesik oda + mobilya + manken (oturan/ayakta) | `oda: oturma\|yatak`, `insanlar:[{k,don,poz,t}]`, `isaretler:[{t,n,r,etiket,yon}]`, `pencere` |
| `akis` | kesit evde boru/yol boyunca su-ısı-hava parçacıkları | `yollar:[{noktalar,tur:su\|isi\|hava,boru,t,adet,hiz,etiket}]`, `kesit` |
| `belge` | masada belge, kamera satıra yaklaşır, kırmızı alt çizgi | `yil`, `baslik`, `alinti`, `kaynak`, `t`, `satir` |
| `abKiyas` | iki tabla üstünde iki ev (A/B) + başlık + değer | `sol/sag:{ev,baslik,deger,t}`, `tDeger` |
| `oranCubugu` | evin önünde parçalı yatay çubuk (% etiketli) | `ev`, `baslik`, `parcalar:[{ad,oran,renk,t}]` |
| `grafikLevha` | sahnede ayakta levha; çizgi/çubuk grafik çizilir | `baslik`, `xler`, `degerler`, `ymax`, `birim`, `tur`, `vurgu`, `t0`, `sure` |
| `zamanRayi` | yıl çentikli ahşap ray + olay direkleri + dönem bantları | `bas`, `son`, `adim`, `olaylar:[{yil,t,etiket,yukseklik}]`, `bantlar:[{bas,son,t,etiket,renk}]` |
| `sayac` | dolan kadran(lar) + değer | `kadranlar:[{deger,max,birim,etiket,t}]` |

Plan/sahne alanları: plan `kimlik:'pafta'` (bizim iskelet), `baslik`, `kalip`; sahne `ortam: gun\|aksam\|gece` (gece pencereler yanar), `kase:[{t,metin,alt,x,y,aci}]`, `gecis:'aydinger'` (0,8 sn silme geçişi).
Katalog 2: `npx remotion render src/index.tsx BinaKatalog2 cikti/kit/katalog2.mp4 --gl=angle` (plan `katalog2.json`).

## Kanal üretimi (üretici paketi, 2026-11-11)

Kit, video hattına **üretici paketi** olarak bağlıdır (`pilot-animasyon/uretici.json`; genel sözleşme repo kökünde `URETICI.md`). Hat sahne **planını** değil **taslağını** üretir:

| dosya | iş |
|---|---|
| `KATALOG.md` | modelin okuduğu sahne sözlüğü (İngilizce): taslak biçimi, iskelet, sahne tipleri, çapa adları |
| `katalog.sema.json` | aynı bilginin makine şeması: tip → alanlar, sınırlar, en kısa süre; adlandırılmış çapalar |
| `araclar/plan-derle.mjs` | taslak + ses zamanlaması → plan. Sahne süreleri sese kare kare bağlanır; kart sahneleri için sese sessizlik ekletir |
| `araclar/plan-render.mjs` | plan → sahne-cache'li mp4 (`KanalVideo`) ya da tek kare; taslak/final profili |
| `araclar/render-benchmark.mjs` | bu makinede taslak/final eşzamanlılık benchmark'ı |
| `araclar/render-cache-smoke.mjs` | tek sahne değişiminde yalnız komşu parçaların yeniden çizildiğini sınar |
| `araclar/uretici-kontrol.mjs` | kendini sınama: şema ↔ `SAHNE_TIPLERI` ↔ katalog uyumu, örnek taslak (`araclar/ornek/`) |

Taslakta süre yazılmaz: sahne `birim` numarasıyla başlar, zamanlar `"b7"`, `"b7+0.5"`, `"son-1"` biçimindedir. Elle deneme:

```
node araclar/plan-derle.mjs --taslak araclar/ornek/taslak.json --zamanlama araclar/ornek/zamanlama.json --cikti cikti/ornek-plan.json
node araclar/plan-render.mjs --plan cikti/ornek-plan.json --cikti cikti/ornek.mp4
node araclar/plan-render.mjs --plan cikti/ornek-plan.json --cikti cikti/ornek-taslak.mp4 --profil taslak --genislik 960 --yukseklik 540 --fps 15 --ao medium --crf 25 --es 4
node araclar/render-benchmark.mjs deneme-pafta/plan.json 1,2,4
node araclar/render-cache-smoke.mjs
```

Üretim hattı önce taslak profiliyle görsel QC yapar; onaydan sonra final profili bir kez üretir. Sahne cache'i `pilot-animasyon/.render-cache/sahneler/` altındadır, Git'e girmez ve 45 gün/20 GB sınırıyla temizlenir. Renderı etkileyen yeni kaynak klasörü eklenirse `uretici.json → cacheDosyalari` listesine de eklenmelidir.

**Yeni sahne tipi eklerken üç yer birlikte güncellenir:** `BinaVideo.tsx` (`SAHNE_TIPLERI`), `katalog.sema.json`, `KATALOG.md`. Biri eksikse `uretici-kontrol.mjs` ve `test/uretici.test.js` hata verir.

## Çalıştırma

- Katalog: `npx remotion render src/index.tsx BinaKatalog cikti/kit/katalog.mp4 --gl=angle` (plan: `katalog.json`).
- Yeni video: yeni JSON + `index.tsx`'te `BinaVideo` bileşeniyle bir Composition (`defaultProps={{plan}}`, `calculateMetadata={planSuresi}`).
- Tek kare: `npx remotion still src/index.tsx <Kimlik> out.jpg --frame=N --gl=angle`.

Kurallar: AO için `Sahne3D` içindeki TekrarCiz şart; instanced mesh güncellemesi R3F ağacındaki bir alt bileşende yapılır (DOM tarafında ref boş kalır); yan yana kutu evlerde ≥2,5 m boşluk.
