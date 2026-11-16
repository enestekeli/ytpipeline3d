# Nesne kütüphanesi + genel sahne kurucu (1. aşama, 2026-11-16)

Sorun: her yeni konu video yolunda yeni sahne tipi istiyordu (banyoElektrik, kacakDetay, dugmeDetay…; çekme ip videosu 5 sa 15 dk). Hedef: yeni konu çoğu zaman **yeni kod değil, yeni yerleşim** istesin. Bu aşama banyoyu örnek alarak iki şey kurar:

- **Nesne kütüphanesi** (`nesneler/`): küçük, kendini tanımlayan 3B nesneler.
- **`odaKesit`** (`oda-kesit.tsx`): önü kesik oda; ölçü, kapı, pencere ve içindekiler plan JSON'undan. Nesneler adla yerleşir.

Eski tipler (banyoElektrik, tesisatKesit…) yerinde ve dokunulmadan çizmeye devam eder. Geçiş kademeli.

## Dosyalar

| dosya | iş |
|---|---|
| `nesneler/nesneler.json` | **tek kaynak** katalog: her nesnenin yeri, yerel sınır kutusu, çapa adları, durum alanları, İngilizce kelimeleri |
| `nesneler/yerlesim.mjs` | saf JS yerleşim matematiği: duvar/zemin/tavan, hiza, kutu dönüşümü, çakışma / oda dışı / kapı önü denetimi, alan (taramalı hacim) kutuları, hedef adı denetimi. Sahne de derleyici de bunu kullanır |
| `nesneler/ortak.tsx` | tipler, `kutuA`, `TaramaHacim`, malzeme renkleri |
| `nesneler/banyo.tsx` | banyo + banyo elektriği bileşenleri ve çapa işlevleri (yerel eksenlerde) |
| `nesneler/index.ts` | kayıt (ad → bileşen + çapa işlevi); katalogla uyuşmazsa modül yüklenirken hata verir |
| `oda-kesit.tsx` | genel sahne: oda kabuğu, kapı kanadı, nesneler, ışık, alanlar, yay, kablo, kat planı, yakın plan, kenar etiketleri |
| `araclar/nesne-katalog.mjs` | KATALOG.md'deki nesne tablosunu katalogdan üretir (`--yaz`); test ve `uretici-kontrol` güncelliğini denetler |
| `araclar/gorsel-denetim.mjs` | anlatım–görsel sözlüğü: elle yazılan sözlük + nesnelerin kelimeleri **okunurken birleşir** |

## Nesne tanım biçimi

Katalog girdisi (`nesneler.json → nesneler.<ad>`):

```json
"lavabo": {
  "en": "sink", "aile": "banyo", "sinif": "tesisat", "yer": "duvar",
  "aciklama": "a wall-hung basin with a tap and the U-shaped trap under it",
  "kutu": [-0.3, 0.3, 0.36, 1.03, 0, 0.48],
  "varsayilanY": 0,
  "kelimeler": ["sink", "basin", "washbasin", "wash basin"],
  "capalar": {"on": "front of the basin", "ust": "the basin bowl", "musluk": "the tap", "sifon": "the trap under the basin"},
  "durumlar": {"su": {"tur": "sayi", "enAz": 0, "enCok": 1, "aciklama": "water held in the trap 0..1 (default 1)"}}
}
```

- **Yerel eksenler:** x genişlik (sağa +), y yukarı, z dayandığı duvardan odaya (+z nesnenin önü). Duvar/zemin nesnesinde yerel z = 0 duvar yüzü; tavan nesnesinde y = 0 tavanın alt yüzü (nesne −y'ye sarkar). Duvara 3–4 mm pay geometrinin içindedir.
- **`yer`:** `zemin` (bir duvara sırtını verir ya da `zemin` serbest), `duvar` (asılı), `tavan`.
- **`kutu`:** yerel eksen hizalı sınır kutusu `[x0,x1,y0,y1,z0,z1]`. Derleyici bununla çakışma, oda dışı ve kapı/pencere önü denetimi yapar. Sarkan nesnede (`sarkar: {alan, varsayilan}`) kutu o alanın yüksekliğine uzar (çekme ipin ucu).
- **`capalar`:** ad → açıklama; konumlar bileşen dosyasındaki çapa işlevinde (oda yüksekliğine bağlı olabilir). İlki varsayılan çapadır. Plan hedefi `"<id>"` ya da `"<id>.<çapa>"`.
- **`durumlar`:** plan JSON'unda nesneye yazılabilen alanlar (şemaya derleyici ekler). `durumSozlugu` bir durumu sözlüğe bağlar (`bugu: true` → "fogged mirror").
- **`tepki`, `isikKaynagi`:** sahne olayına bağlı davranış (ışık olayında lamba yanar, düğme döner, ip çekilir; ışık kaynağının yanına pointLight konur).
- **`icKutu`:** `alanlar[].kip: "ic"` için nesnenin içi (küvetin su hacmi). Yoksa sınır kutusundan türetilir.
- **Denetim:** bileşen kendi kökünde `userData.denetim` koymaz; sahne her nesneyi `{montaj: true, sinif: <katalog sinif>}` köküyle sarar. Saydam/hacimsiz süsler (`su`, `buğu`) `disi: true`.

## Yeni nesne nasıl eklenir

1. `nesneler.json`'a girdi yaz (yukarıdaki biçim; kelimeler küçük harf).
2. Aile dosyasına (yoksa `nesneler/<aile>.tsx` aç) yerel eksenlerde bileşen + çapa işlevi yaz. `kutuA` ile çiz; ölçüler `kutu`nun içinde kalsın.
3. `nesneler/index.ts` kaydına ekle (aile dosyasının kayıt nesnesini yay).
4. `node araclar/nesne-katalog.mjs --yaz` → KATALOG.md tablosu.
5. `npm test` (repo kökü) ve bir deneme karesi: kutu ile görünen geometri uyuşuyor mu, preflight `geometri_kesismesi` temiz mi.

Sözlüğe elle bir şey yazmak gerekmez: nesnenin `kelimeler`i `odaKesit:nesne=<ad>` gösterenle sözlüğe kendiliğinden girer (aynı adlı ya da ortak kelimeli el girdisiyle birleşir). Sahne tipi, şema, BinaVideo değişmez.

## odaKesit kısaca

Oda: `genislik` (iç, 2.84), `derinlik` (2.42), `yukseklik` (2.5), `kapi` (varsayılan sol duvarda önden; `false` = yok), `pencere`, `tema` (`banyo` | `kagit`). Nesne: `{nesne, id?, duvar, x | z, y?, hiza?, …durum}` — x odanın ortasından, z arka duvardan. Olaylar: `isik`, `alanlar` (`ic` | `ust` | `cevre` | `sutun`), `yaylar`, `kablolar`, `plan`, `etiketler`, `yakin`. Ayrıntı ve örnek: KATALOG.md §4–5.

Çekme ip videosunun dört banyo sahnesi (açılış, ABD kat planı, İngiliz bölgeleri, iki oda yan yana) yalnız `odaKesit` + nesnelerle kuruldu; eskileriyle aynı anlarda tam çözünürlükte kare kare karşılaştırıldı (görüntü ve denetim kayıtları aynı). Küvetin sol kenarı 1,6 cm kaydı (1,716 m yerine standart 1,70 m küvet).

## Bilinen sınırlar (1. aşama)

- Duvar nesneleri yalnız yatay yerleşir (döndürme 0/±90°); serbest zemin nesnesi önü kameraya bakar.
- Çakışma denetimi eksen hizalı kutularla; L biçimli nesnede kutu boşluğu da dolu sayılır.
- İki oda yan yana; daha fazlası ve oda içi bölme duvarı yok.
- `banyoElektrik` bileşenleri kütüphaneye taşınmadı (kod kopya). Çizim aynı olduğu kanıtlanınca eski tip `odaKesit` üstüne ince bir sarmalayıcıya çevrilebilir.
- 2B detay paftaları için genel `detayPafta` kuruldu (2026-11-17): tarama, kutu, halka, vida, toprak, kablo, kontak, akış, ölçü, yazı ilkelleri; denetim derleyicide. Ayrıntı: `DETAYPAFTA.md`.

## 2. aşama: CC0 GLTF yükleyici — açık uçlar

Amaç: kütüphanede olmayan nesneyi elle çizmek yerine CC0 bir modeli (Poly Haven, Kenney, Quaternius…) kitin çizgi + kâğıt stiline sokmak.

- **Katalog:** girdiye `kaynak: {gltf: "public/modeller/<ad>.glb", lisans: "CC0", url, yazar}`; `kutu`, `capalar`, `kelimeler` yine elle (ya da yükleyici kutuyu ölçüp önersin). Bileşen yazmak gerekmesin: genel `GltfNesne` bileşeni.
- **Ölçek ve eksen:** modeli gerçek ölçüye (`kutu` genişliğine) ölçekle, tabanını y = 0'a, arka yüzünü z = 0'a hizala; eksen dönüşümü (Y-up / Z-up) girdide.
- **Stil:** malzemeleri at, `Kenarli`'nın düz kil malzemesiyle değiştir (renk katalogdan ya da malzeme adına göre eşleme); `EdgesGeometry` eşik açısı model başına ayarlı (yoğun ağda çizgi kalabalığı). Çizim evresi (`CizimIlerleme`) aynen çalışmalı: önce çizgi, sonra renk.
- **Bütçe:** üçgen sınırı (ör. 20k), gerekirse yükleme anında sadeleştirme; preflight süresi ve render önbelleği (`kaynak-surum.mjs` .glb'yi de özetlemeli; şimdi yalnız import kapanışını görüyor).
- **Denetim:** OBB denetimi her mesh için çalışır; GLTF'nin iç parçaları tek montaj sayılmalı (`montaj: true` kökte), aksi hâlde model kendi içinde çakışma üretir.
- **Lisans izi:** video açıklamasına CC0 kaynak listesi (zorunlu değil ama iz kalsın).

## 3. aşama: eksik nesneyi video yolunun dışında üreten ajan

`kit_kapsami` konu seçiminde eksik nesneyi bulur → ayrı oturumda ajan önce GLTF arar, yoksa `kutuA` ilkelleriyle bileşen yazar → katalog girdisi + deneme karesi + preflight → onaydan sonra kütüphaneye girer. Video yolu yalnız yerleşim yazar.
