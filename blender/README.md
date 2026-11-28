# Blender entegrasyonu — ilk dikey dilim (deneysel)

Mevcut Remotion üretimi değişmedi. Bu branch, yerel Blender MCP ve kayıtlı .blend
dosyasından headless çıktı almak için ilk altyapıdır. Canlı MCP ve viewport playblast Windows makinesinde doğrulandı (kullanıcı raporu);
kilitli Eevee ve parametrik render henüz doğrulanmadı.

## 1. Canlı MCP

PowerShell:
```powershell
winget install --id=astral-sh.uv -e
uvx mcp-for-blender install-addon
```

Blender Preferences > Add-ons içinde eklentiyi etkinleştir, N panelinden MCP sunucusunu
başlat. Hyper3D/Rodin kapalı. Proje .mcp.json dosyasında iki MCP sunucusu var.
Claude Code yeniden açıldığında blender sunucusunu onayla. Yerel Blender'a bağlantıyı
get_scene_info ve viewport screenshot ile doğrula; kamerayı değiştirip geri al,
malzeme ve nesne düzenlemelerini dene. Üretim dosyasını değil kopyasını kullan.
Blender MCP yalnız güvenilir yerel istemciye açık olmalı.

## 2. Kilitli water heater denemesi

Kullanıcının sağladığı water_heater.blend dosyasını repo dışında veya
blender/local/water_heater.blend olarak kaydet. .blend dosyaları Git'e girmez.
PowerShell'de repo kökünden (Blender yolu kurulumuna göre değişir):

```powershell
$B = "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"
$S = "blender/local/water_heater.blend"
$M = "blender/local/water_heater.json"
& $B -b $S --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --kilitle $M --capalar blender/test/water_heater.capalar.json --bas 1 --son 30
& $B -b $S --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --manifest $M --profil metadata --cikti blender/local/metadata
& $B -b $S --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --manifest $M --profil kare --bas 15 --cikti blender/local/prova
& $B -b $S --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --manifest $M --profil final --cikti blender/local/final
```

Aralık sahnenin kayıtlı aralığı içinde olmalı; fps kayıtlı sahneden okunur.
30 fps ve kamera hareketi isteniyorsa önce Blender'da ayarla ve kaydet.
Her çıktı klasörü boş olmalı (yeni denemede başka klasör kullan).
Manifest dosya SHA-256'sı, kamera, çapa nesneleri ve Blender sürümünü kilitler.
Çapa tanımları nesneye göre yerel konumlardır; başlangıçta su ısıtıcısının dört
nesne merkezi kullanılır, canlı kontrolde yüzeye taşınması gerekebilir.
Kare numarası Blender'ın kaynak zaman çizelgesindeki numaradır. Metadata yolu
render çağırmaz; raycast ve ekran izdüşümü üretir. JPEG dosyaları final/kare
profilinde, capalar.json her profilde yazılır. V1 yalnız prosedürel/paketli
varlıklar ve tek kamera içindir; dış varlıklar/simülasyonlar sonraki faz.

## 3. Doğrulama ve sonraki fazlar

```sh
python -m unittest discover -s blender/test -p "test_*.py"
python -m py_compile blender/kos.py blender/sozlesme.py
```

Bu testler bpy gerektirmez; gerçek Eevee render testi değildir.
Sonraki işler: kilitli sahne üç prova karesi ve final, parametrik parça görsel turu,
Blender cache, Remotion medya/çapa bileşeni, şema/preflight, BLENDER_KURULUM.
Mevcut Three.js kitini bu aşamada değiştirmiyoruz.

## 4. Parametrik geliştirme/test modu

`ortak/plan.py` bpy olmadan sahne ve parça parametrelerini doğrular. Açık kayıtlı
parçalar: water_heater (gaz, 30–80 galon yaklaşık oran), blok_duvar, beton_zemin.
Kurulum ve malzeme kütüphanesi Blender içinde çağrılır. Orijinal su ısıtıcısı
denemesinden uyarlanmıştır; gaz/su/baca bağlantı uçları yerel, bina tesisatı ve
tavan kirişleri bu parçaya dahil değildir. Elektrikli varyant, kesit, olaylar,
katmanlar ve çapa tabanlı kamera henüz desteklenmez; bilinmeyen alanlar reddedilir.
Kamera t değerleri saniye ve ilk anahtar 0; kareler 1 tabanlıdır. don derece.
Çapalar nesne yerel koordinatlarıdır; görünürlük görsel test bekliyor.

```powershell
& $B -b --factory-startup --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --sahne blender/test/tur.json --profil metadata --cikti blender/local/tur-meta
& $B -b --factory-startup --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --sahne blender/test/tur.json --profil kare --bas 1 --cikti blender/local/tur-kare
& $B -b --factory-startup --disable-autoexec --python-exit-code 1 -P blender/kos.py -- --sahne blender/test/tur.json --profil taslak --cikti blender/local/tur-taslak
```

Workbench 960×540; test planındaki FPS korunur, 15 fps isteniyorsa test JSON'unda
fps ve kareSayisi/kamera zamanları birlikte ayarlanmalıdır. Bu yol yalnız test
ve geliştirme içindir. Kilitli .blend yolu geometriyi yeniden kurmaz.

## 5. Blender sahne önbelleği (deneysel, bağımsız)

```powershell
node pilot-animasyon/araclar/blender-render.mjs --blender $B --manifest blender/local/s01.json --profil final
# Aynı komutu ikinci kez çalıştır: BLENDER_CACHE HIT beklenir.
node --test pilot-animasyon/araclar/blender-render.test.mjs
```

Kilitli sahne cache anahtarı: blend SHA-256 + manifest + profil/kare aralığı/
boyut/örnek + Blender sürüm/build hash + çalışan koşucu/çapa kaynak kodu.
Parça kodları ve Remotion etiketleri dahil edilmez. Parametrik test modunda
`--sahne blender/test/tur.json` kullanılır; bütün kayıtlı parça/ortak Python
kaynakları güvenli tarafta kalmak için hash'e girer (daha ince bağımlılık
ayrımı sonraki optimizasyon). Harici bağımlılıklar v1'de reddedilir.
Cache: `pilot-animasyon/.render-cache/blender/<anahtar>/`. Her kare JPEG imzası,
SHA-256 ve çapa JSON profili/kare sırası doğrulanır. Aynı anahtar için kilit,
geçici klasör ve atomik rename kullanılır. Kesilen süreç kilit bırakırsa
yalnız başka aktif koşucu olmadığını doğruladıktan sonra .lock klasörünü
elle kaldır. Otomatik disk kotası/temizlik henüz yok; aktif iş yokken cache
klasörü elle silinebilir. Başarıya ulaşmayan koşu yayımlanmaz.

`blenderSahneleriniHazirla` plan adaptörü sabit sahne ID -> manifest eşlemesi
ister; sahneler sıralı çalışır. Aktif plan-render henüz bu modülü çağırmaz:
Remotion görüntü/çapa entegrasyonu bir sonraki fazdır. Testler sahte koşucu
ile çalışır; gerçek Blender performansını veya JPEG decode/çözünürlüğünü
kanıtlamaz. Tam gerçek render testini yerel Blender'da ayrıca yap.

## 6. Remotion montajı — deneysel CLI

Faz 5: `tip:"blender"` sahnesi için sabit `id`, `sure` (saniye), `p.etiketler`
gereklidir (etiketler isteğe bağlı). Örnek elle hazırlanmış kesin plan:
```json
{"fps":30,"sahneler":[{"id":"s01","tip":"blender","sure":1,"gecis":"kesme","p":{"etiketler":[{"t":0,"n":"isitici.valf","metin":"Gas valve","yon":"sag","boy":34}]}}]}
```
Final haritası: `{"s01":"s01.json"}` (kilit manifesti, harita dizinine göre).
Taslak haritası: `{"s01":"s01-onizleme/preview.json"}`. Preview JSON örneği:
```json
{"surum":1,"fps":30,"genislik":640,"yukseklik":360,"bas":1,"son":30,"kareler":[{"k":1,"dosya":"pb_0001.jpg","capalar":{"isitici.valf":{"x":320,"y":180,"derinlik":2,"gorunur":true}}},{"k":11,"dosya":"pb_0011.jpg","capalar":{"isitici.valf":{"x":330,"y":180,"derinlik":2,"gorunur":true}}},{"k":21,"dosya":"pb_0021.jpg","capalar":{"isitici.valf":{"x":340,"y":180,"derinlik":2,"gorunur":true}}}]}
```
JPEG ve çapa koordinatı aynı kaynak kareden olmalı. Taslakta saniyede en az iki
örnek (ilk kare zorunlu); kareler ve çapalar birlikte tutulur. 16:9 zorunlu.
Finalde kilit FPS'i plan FPS'iyle aynı olmalı, süre kaynak kare sayısıyla eşleşmeli.
```powershell
node pilot-animasyon/araclar/plan-render.mjs --plan blender/local/plan.json --cikti blender/local/taslak.mp4 --profil taslak --blender-onizlemeler blender/local/onizlemeler.json --fps 15 --genislik 960 --yukseklik 540
node pilot-animasyon/araclar/plan-render.mjs --plan blender/local/plan.json --cikti blender/local/final.mp4 --profil final --blender-manifestler blender/local/manifestler.json --blender $B
```
Remotion `bundle({publicDir})` ile geçici, işe özel statik medya dizini kullanır;
repo public klasörü değiştirilmez. Ham medya hash'i Remotion sahne cache'ine
girer; etiket ve altyazı değişince Blender cache'i korunur. Her iş bitince
geçici kopyalar temizlenir. Kare dizisi seçildi; ara MP4 ile performans
karşılaştırması, disk kotası ve büyük işlerde kopyalama optimizasyonu bekliyor.
Taslakta eksik playblast final Eevee'ye düşmez. Final tek kare CLI şimdilik
reddedilir (tüm sahnenin final renderını yanlışlıkla başlatmamak için).
Derleyici, otomatik preview manifest üretimi, helper workflow ve Blender
preflight henüz bağlanmadı: elle kesin plan ile deneysel kullanım.
CI: sahte Blender koşuculu cache testleri, medya doğrulama testleri ve
gerçek Remotion + sentetik viewport JPEG karma MP4 smoke. Gerçek Blender
çıktıları, çapa konumlarının görsel doğruluğu ve performans yerelde test edilmeli.

## 7. Derleme ve metadata kapısı

`tip: blender` taslağı: `id` + `p.sahne.parcalar` + `p.kamera` +
`p.etiketler`. Derleyici ses zamanına çözer; `blender-plan.mjs` doğrular.
`parca-sozlesmesi.json` Python SEMA/CAPALAR ile CI parity testinde eşleşir;
Faz 7'de otomatik üretilecek. Desteklenmeyen katman, kesit, olay ve çapa
kamera alanları reddedilir; eksik parça kitIhtiyaclari döner. Mevcut
helper sonucu taşır ve sceneplan-step kit açığında yeniden yazdırmadan durur;
BLENDER_KURULUM iş akışı henüz tamamlanmadı.

```powershell
node pilot-animasyon/araclar/blender-preflight.mjs --plan blender/local/plan.json --blender-manifestler blender/local/manifestler.json --blender $B --cikti blender/local/metadata-rapor.json
# Metadata temizse ayrı son prova (2–3 kare, tam sahne renderı değil):
node pilot-animasyon/araclar/blender-preflight.mjs --plan blender/local/plan.json --blender-manifestler blender/local/manifestler.json --blender $B --cikti blender/local/prova-rapor.json --prova
```

Metadata tüm kaynak karelerinde aktif etiketleri (yaklaşık kutu), çapa
görünürlüğü, çakışma ve güvenli alanları kontrol eder. Tam Blender renderı
yapmaz. `plan-preflight.mjs` karma plan için hem --blender-manifestler hem
--blender-onizlemeler ister; görsel still'ler hazır viewport karelerinden
alınır. Geometri/kamera içi denetimi Blender tarafında henüz yok, rapor uyarır.
Prova üretimi insan/ajan görsel onayının yerine geçmez. Final CLI için bu
kapı henüz otomatik zorunlu değildir; Faz 8 iş akışında bağlanacak.

Kit turunda üç Blender plan örneği vardır (tur-heater, tur-wall, tur-floor).
Varsayılan kit turu yerel medya yoksa eski sahneleri çizer ve Blender görsel
doğrulamasının beklediğini açıkça raporlar. Blender'a özel turda iki harita
zorunludur: `node pilot-animasyon/araclar/kit-tur.mjs --tip blender --blender-manifestler <map> --blender-onizlemeler <map> --blender <exe>`.
Kilit sürelerini aynı komutun derlediği sahne sürelerine göre hazırla.

## 8. Otomatik parça kataloğu (Faz 7)

Kayıtlı Python modüllerinin SEMA/ACIKLAMA/CAPALAR değerleri tek kaynak.
`node pilot-animasyon/araclar/blender-katalog.mjs --yaz` JSON ve KATALOG.md
tablosunu günceller. `--kontrol` CI'da farkı reddeder. Windows'ta gerekirse
`--python C:/.../python.exe` kullan. Yeni parçalar registry'ye açıkça
eklenir; keyfi Python dosyaları otomatik yürütülmez.

Yeni örnekler: `blender/test/window_well.json`, `sliding_window_rail.json`,
`basement_stair.json`. Mevcut su ısıtıcısı turu korunur; üç yeni sahne
ayrı kamera ölçeklerine sahip. Her birini mevcut parametrik --sahne / --profil
taslak ya da kare komutuyla dene. Modeller statik eğitim temsilleri; tam
pencere/duvar kesiti, drenaj simülasyonu, hareketli kanat ve mevzuat uyumlu
merdiven hesabı kapsam dışıdır. Gerçek Blender görsel testi bekliyor.

Derleyicide `blender3D: true` (secenekler JSON) eski fiziksel 3D tiplerini
reddeder; varsayılan geçiş uyumluluğu için kapalıdır. Çeşitlilik ve kahraman
denetimi ilk dolgu olmayan parça ailesini kullanır, aynı Blender motor adı
nedeniyle bütün sahneleri tek tip saymaz. Bu, görsel kalite ölçümü değildir.

## 9. İş akışı / MCP (Faz 8)
Blender sahnesi içeren derleme sonrası iş BLENDER_KURULUM kararında bekler.
`blender_sahneleri(is_id)` derlenmiş sahne niyetini, kare sayısını, dosya
yollarını ve niyetSha değerini verir. İş klasöründe <id>.blend, <id>.json ve
<id>-onizleme/preview.json + JPEG'ler oluştur. Manifesti normal --kilitle
ile üret, sonra **niyetSha** alanını ekle; preview.json'a son manifest
dosyasının SHA256'sını **manifestSha** olarak ekle. Kareler 1..N, kaynak FPS
plan FPS'i. Dosyaları dışarı taşıma. Helper, kanal iş klasörü yoksa kendi
iş dizinini kullanır (araç kesin yolu verir).
`blender_kilitle` ilk çağrıda kaynak hash'lerini alır, işin özel kilit
kopyasını hazırlar, metadata ve en fazla üç Eevee prova karesi üretir.
Görsel olarak incele ve yalnız temizse `onay_imzasi` ile ikinci çağrı yap.
Kilit değişirse eski onay reddedilir. Taslakta yalnız viewport kareleri,
finalde onaylı snapshot. Blender işi için helper'ın tüm-MP4 cache'i ve
final ön ısıtması kapalı; Blender ve Remotion sahne cache'leri korunur.
`adima_don BLENDER_KURULUM` yalnız görsel onayı/video kaydını sıfırlar,
ses ve sahne planına dokunmaz. Yalnız değişen niyetleri/medyayı yenile.
Blender exe: kanal üretici secenekler.blender.yol veya YT_BLENDER_EXE;
MCP portu secenekler.blender.mcpPort (varsayılan 9876, yalnız loopback TCP
erişim testi; gerçek MCP yanıtı değildir). Geometri/kamera-içi denetimi,
otomatik viewport manifest üretimi ve snapshot disk kotası henüz yok.

Faz 8 regresyon: prova JPEG içerikleri onay öncesi tekrar hash'lenir.
Helper ayrıca güncel, temiz taslak video QC'sinden ayrı final onay kaydı
ister; prova onayı tek başına full render izni değildir. Yeni prova veya
yeni taslak başlatımı önceki final kaydını iptal eder. Yerel doğrudan
CLI araçları geliştirici/test içindir, workflow onay kapısından geçmez.

## 10. Mimari geçiş (Faz 9)
11 parça: ev_kirma, ev_besik, sokak, parsel, yan_bahce_bantlari eklendi.
Ön +Y, yukarı Z. Ev varsayılanı eski EskiEv 6.6 × 6.2 m / 5.7 m duvar;
kırma eş eğimli, beşik mahya X boyunca. Cepheler statik; cam, kaplama
ve çatı dokusu prosedürel temsildir. Kar/buz, açılır pencere, saydam kesit,
baca varyantları ve animasyonlu parsel/yan bahçe grafikleri henüz yok.
Sokak eski 6.8 m yol ve .6 m kaldırım varsayılanını taşır; 1.2 m
minimum saçaklar arası açıklık, karşı sıra isteğe bağlıdır.
Parsel ve yan bahçe eğitim diyagramlarıdır; yasal limit hesaplamaz.
Beş ayrı test JSON'u ve iki ev karşılaştırması blender/test/ev_kiyas.json.
Eski Three.js sahnelerinin tamamı korunuyor. Bu kodun geometrisi gerçek
bpy/Eevee ile doğrulanmadan eşdeğerlik veya üretim kalitesi iddia edilmez.

Saf Python mimari smoke testi kapalı çatı ağlarının kenarlarını, pozitif
ölçüleri, sokak ev sayılarını ve çapa sözleşmesini denetler; bpy çağrılarını
taklit eder, fiziksel kesişim veya görsel kalite kanıtı değildir.

## 11. MCP güvenliği ve iş akışı sertleştirmesi (Faz 10D.1)

**Sabitlenen sürümler** (2026-11-28, bu makinede doğrulandı):

| Bileşen | Sürüm | SHA-256 |
|---|---|---|
| MCP sunucusu (`uvx`) | `mcp-for-blender==2.3.3` (`.mcp.json`) | — (PyPI paketi; uv önbelleği) |
| Blender eklentisi `blender_mcp.py` | bl_info 2.0, protokol 16 | `8f94e20bce81ca83a0b422d931cc4271cc0740f60eeac6bc812ed2b85ce9dda4` |

Eklenti yolu: `%APPDATA%\Blender Foundation\Blender\5.2\scripts\addons\blender_mcp.py`.
Sürüm değişince SHA'yı yeniden hesapla ve bu tabloyu güncelle; değişmemiş bir eklentiyle MCP'yi başlat.

**Açık risk — kimlik doğrulama yok.** Eklenti `127.0.0.1:9876` portunu dinler ve gelen her
JSON komutunu kimlik sormadan çalıştırır; `execute_code` aynı kullanıcı yetkisiyle keyfi Python
çalıştırır (Faz 10D T13'te ham TCP ile kanıtlandı). Eklentide anahtar/jeton desteği yoktur
(`BlenderMCPServer._handle_client`). Önüne kimlik doğrulamalı bir proxy koymak ham porta
doğrudan erişimi kesmez; eklentiyi değiştirmeden gerçek bir kapatma yolu yoktur. Bu yüzden:

- MCP sunucusunu **yalnız BLENDER_KURULUM sırasında** başlat (N paneli → Connect); kurulum ve
  kilitleme bitince **Disconnect**. Eklentinin otomatik başlatma seçeneğini kapalı tut.
- Eklenti tercihlerinde dinleme adresi `localhost` kalmalı; `0.0.0.0` yazılmamalı.
- Blender MCP açıkken bilinmeyen yazılım çalıştırma; üretim makinesinde Blender'ı ayrı bir
  kullanıcı hesabında çalıştırmak riski azaltır.

**Sağlık / uyumluluk kontrolü.** Yardımcı yalnız TCP portuna bakmaz: `get_addon_info` komutuna gerçek
yanıt (`status: success`) **ve** beklenen eklenti sürümü (`[2, 0]`) ile protokol numarası (`16`) ister
(`ffmpeg-helper/blender-is.js` → `mcpSaglik`, `MCP_BEKLENEN`). Uyumsuz eklenti `acik:false` ve sebep döner.
Eklenti güncellenip yeniden doğrulanırsa paket ayarında `blender.mcpSurum` / `blender.mcpProtokol` ile
değiştirilebilir. **Bu kontrol kimlik doğrulaması değildir**; yukarıdaki açık risk sürer.
`blender_durum` / `blender_sahneleri` yanıtında `mcp` alanı sonucu ve sebebi gösterir.

**Doğrulama kuralları (yardımcı tarafı).**
- Viewport önizlemesi imza üretilmeden önce kapsam, kare sırası, çapa adları, JPEG imzası ve
  **gerçek piksel boyutu** ile denetlenir (`blender-medya.mjs` → `onizlemeDogrula`, `blender-jpeg.mjs`).
  Eevee cache çıktısı da gerçek boyutla doğrulanır (`blender-render.mjs` → `ciktiDogrula`).
- JPEG iki katmanda denetlenir: segment yapısı (SOI, DQT, SOF, DHT, SOS + piksel verisi, EOI) ve gerçek
  boyut her karede; gerçek çözme bir kare grubu için **tek FFmpeg sürecinde** (aynı içerik süreç içinde
  bir kez). Yalnız başlık taşıyan ya da çözülemeyen kare önizlemeye, cache'e, medyaya ve provaya giremez.
- Prova kareleri iş snapshot'ına (`blender-kilit/<imza>/prova/`) kopyalanır; onay anında ve her
  render öncesinde SHA-256 ile doğrulanır. Değişen ya da silinen prova onayı geçersiz kılar.
  Kayıt planın beklediği bütün kareleri (sahne × %15/%50/%85) sırayla, tekrarsız ve raporla eşleşerek taşımalı.
- **Görsel onay belirteci kaynak imzasından ayrıdır.** `blender_kilitle` ilk çağrıda `imza` (kaynak) ve
  `onayImzasi` (kaynak imzası + beklenen kareler + prova SHA-256'ları) döner; onay ikinci çağrıda
  `onay_imzasi = onayImzasi` ile verilir. Aynı kaynaktan yeniden üretilen farklı provalar farklı belirteç
  verir; eski belirteç yeni provayı onaylayamaz. Render kapıları (`blenderImza`) kaynak imzasıyla sürer.
- Provalar snapshot'ta bağımsız kopyadır: render cache'i silinse de onay düşmez (yalnız snapshot'taki
  kopya değişirse ya da silinirse düşer).
- **Taslak video onayı MP4 içeriğine bağlıdır.** QC yapılan dosyanın SHA-256'sı durum kaydına
  (`videoSha`) yazılır; `blendertaslakonay` dosyayı yeniden hash'ler (istekte `videoSha` verilirse eşleşmeli),
  final onay kaydı `video` + `videoSha` taşır ve final başlatılırken taslak dosyası yeniden doğrulanır.
  Aynı yolda değişen ya da silinen taslak final yetkisini düşürür.
- `blenderdurum`, snapshot ya da prova bütünlüğü bozukken `hazir:true` dönmez.
- Beklenen onay/durum uyuşmazlıkları HTTP **409**, gerçek iç hatalar **500** döner.
- `blendersahneleri` salt okunur niyet listesidir (onay/imza hesaplamaz); onay durumu için `blenderdurum`.

**Ayrı render cache kökü.** Varsayılan üretim kökü `pilot-animasyon/.render-cache/blender`
değişmedi. Test işleri paket ayarında `blender.cacheKok` (proje köküne göre göreli ya da mutlak)
verirse yardımcı bu kökü kullanır; alt süreçlere `YT_BLENDER_CACHE` olarak geçer.

**Test helper profili (süreç düzeyi).** Test helper'ı `YT_TEST_KOK=<klasör>` ile başlatılır
(`ffmpeg-helper/ortam.js`): yükleme kökü `<klasör>`, çıktı `<klasör>/cikti`, Blender cache
`<klasör>/blender-cache` olur; iş paketinde `cacheKok` unutulsa bile üretim cache'ine ve İndirilenler
klasörüne yazılmaz. `YUKLEME_DIR`, `CIKTI_DIR`, `YT_BLENDER_CACHE` açıkça verilirse önceliklidir.
Test profili üretim portlarında (8766, 8768) başlamayı reddeder. Profil yokken üretim varsayılanları aynen kalır.

**Gerçek Blender çapa testi.** `blender/test/test_capa_gercek.py` yalnız `YT_BLENDER_EXE` ve
`YT_CAPA_BLEND` (kilitli su ısıtıcısı sahnesinin bir kopyası) açıkça verilirse koşar; varsayılan yol yoktur
(CI'da atlanır): görünür valf çapası bütün karelerde görünür, gövdenin arkasındaki duvar noktası hiçbir
karede görünmez olmalı.
