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
