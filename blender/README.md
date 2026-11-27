# Blender entegrasyonu — ilk dikey dilim (deneysel)

Mevcut Remotion üretimi değişmedi. Bu branch, yerel Blender MCP ve kayıtlı .blend
dosyasından headless çıktı almak için ilk altyapıdır. Canlı MCP, Eevee ve viewport
playblast Windows makinesinde doğrulanmadan üretime alınmaz.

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
Sonraki işler: canlı playblast ve üç prova karesi, parametrik parça kütüphanesi,
Blender cache, Remotion medya/çapa bileşeni, şema/preflight, BLENDER_KURULUM.
Mevcut Three.js kitini bu aşamada değiştirmiyoruz.
