# YT Pipeline 3D — Mimari

Repo yalnız kodla animasyon üreten kanalları çalıştırır. Resimli video, Flow, CapCut draft ve görsel üretim araçları mimarinin parçası değildir.

## Akış

`konu → araştırma → senaryo → kalite → başlık → ses → açıklama → sahne planı → kod render → video tarama`

Kanal `workflow.json` dosyasıyla araştırma, anlatı veya kalite gibi isteğe bağlı adımları seçebilir. İş başladığında kanal profili ve workflow işe sabitlenir; yarım iş daha sonra seçilen başka kanalın ayarlarıyla devam etmez.

## Katmanlar

- `yt-extension/`: MV3 orkestratör, dashboard, sağlayıcı adaptörleri, durum ve adım yürütme.
- `ffmpeg-helper/`: kanal profilini okuyan yerel HTTP yardımcısı; ses, üretici paketi, kod render, FFmpeg ile son ses/video birleştirme ve tarama.
- `ffmpeg-helper/mcp/`: Claude Code ile uzantı arasındaki kuyruk köprüsü.
- `kanallar/<kanal>/`: kanal ayarları, politikalar, workflow ve üretici tanımı.
- Üretici paketi: Remotion, Three.js, Blender veya aynı sözleşmeyi uygulayan başka bir kod motoru.

## Senaryo–kit sözleşmesi

Senaryo editoryal kaynaktır; mevcut çizim kitine uydurulmaz. Sahne planlayıcı her anlatım birimini katalogla karşılaştırır:

1. Yetenek varsa doğru sahne ve parametreyi seçer.
2. Senaryo biter bitmez, seslendirmeden önce katalogla erken uygunluk kontrolü yapılır.
3. Dürüstçe çizilemiyorsa `kitIhtiyaclari` üretir.
4. Uzantı `URETICI_ENGEL: KIT_EKSIK_ERKEN` ile kalite/paket/TTS maliyetinden önce durur.
5. Ses öncesi güvenlik kapısı senaryo hash'ini tekrar doğrular; kesin sahne planı da ikinci kez denetler.
4. İhtiyaç `is_detay(..., alanlar:["sahne_plani"])` içinde görünür.
5. Genel sahne/nesne genişletilir veya gerçekten gerekliyse yeni bir kabiliyet eklenir; katalog, şema, çizim ve test birlikte güncellenir.
6. `uretici_kontrol` temiz geçince aynı değişmemiş senaryoyla plan yeniden denenir.

Bir `kitIhtiyaclari` kaydı birim numarası, anlatılan iddia, eksik görsel kabiliyet, önerilen genel çözüm ve gözlenebilir kabul ölçütlerini taşır. İlgisiz bir sahneyle görsel ikame yapmak yasaktır.

## Render ve kalite

Sahne planı önce üretici derleyicisinden geçer. Taslak preflight her sahneden örnek kareler alır; kritik bulgu pahalı renderı başlatmaz. Final yalnız onaylı plandan üretilir. Değişmeyen sahneler üretici önbelleğinden yeniden kullanılabilir. FFmpeg yalnız ses/altyazı/son birleştirme ve ölçüm için kalır.

Video taraması siyah/boş kare, parlama, süre-plan farkı, çözünürlük ve ses sorunlarını ölçer. Görsel anlam ve yerleşim denetimi kontak tabakaları ve tam çözünürlüklü karelerle yapılır.

## Dayanıklılık

- İş durumu `chrome.storage.local` içindedir; adımlar tekrar çalışmaya dayanıklıdır.
- Ücretli ses işlemi başlamadan kalıcı işlem izi yazılır; belirsiz sonuç otomatik tekrarlanmaz.
- Biten işler ayrı arşiv anahtarında tutulur.
- Diskteki kanal profili tek kaynak, iş içindeki snapshot çalışma kaynağıdır.
- API anahtarları kanalın `secrets/` alanında kalır ve log/MCP çıktısında maskelenir.

## Doğrulama

```powershell
node test/calistir.js
node --check yt-extension/background.js
node --check ffmpeg-helper/server.js
```

Yardımcı gerçek kanal köküyle başlatıldıktan sonra `/uretici/kanal/<kanal>/kontrol` veya MCP `uretici_kontrol` paket, FFmpeg, katalog, workflow ve örnek derleme zincirini sınar.
