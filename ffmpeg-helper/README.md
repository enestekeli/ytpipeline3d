# YT Pipeline — Yerel Yardımcı

Chrome uzantısının yerelde çalıştırdığı Node.js HTTP servisi. Görüntü, kanalın
tanımladığı kod üreticisiyle üretilir (varsayılan bina kiti: Remotion + Three.js).
FFmpeg/ffprobe ses birleştirme, son MP4 üretimi, ölçüm ve tarama için kullanılır.

- `uretici.js`: sahne planı, preflight, render, cache, ses birleştirme, video QC.
- `yerel-tts.js`: yapılandırılmış yerel TTS; `tts_yerel.py`: edge-tts test seslendirmesi.
- `kanal.js`: kanal profilleri, promptlar, arşiv ve anahtar dosyaları.
- `evidence.js`: kaynak doğrulama.
- `mcp-kopru.js` ve `mcp/sunucu.js`: Claude Code köprüsü.

## Kurulum ve başlatma

Node.js (CI: 22), FFmpeg ve ffprobe PATH'te olmalı. Windows'ta `kur.bat`
ve panelden başlatmak için `native-host/kur-native-host.bat` kullanılabilir.
Repo kökünde `npm ci --prefix pilot-animasyon` ile üreticiyi kur.
Kanalın kendi başlatıcısı varsa onu kullan; genel başlatma `node ffmpeg-helper/server.js`
veya bu klasörde `start.bat`. Kod güncellenince yardımcı yeniden başlatılmalıdır.

## Ortam değişkenleri

- `PORT`: varsayılan 8765.
- `YUKLEME_DIR`: geçici üretim/ses klasörü; Windows varsayılanı `C:/ytp`.
- `FFMPEG`, `FFPROBE`: isteğe bağlı özel executable yolları.
- `EXTENSION_ID`: gerekirse uzantının yetkili kimliğini belirtir.
- `STRICT_ORIGIN=1`: originsiz yerel oturum anahtarı isteklerini engeller.
- `YT_RENDER_GL`, `YT_RENDER_TIMEOUT_MS`, `YT_PREFLIGHT_CONCURRENCY`: Remotion alt süreci için opsiyonel ayarlar; CI ayrı ayarlarla çalışır.

## Güvenlik

Servis localhost içindir. Oturum anahtarı ve yetkili Origin kontrolleri HTTP
uçlarını korur; varsayılan mod originsiz yerel istekleri de kabul edebildiği için
güvenilmeyen yerel süreçlerin bulunduğu makinelerde izole çalıştırılmalıdır.
Kanal sırları diskteki `secrets/` klasöründe kalır. MCP köprüsü ayrı anahtar kullanır;
anahtar değerleri loglara yazılmamalıdır.

## Aktif HTTP uçları

- `GET /health`, `GET /session`
- `POST /ses/parca`, `POST /ses/birlestir`, `POST /tts`, `GET /tts/:id.mp3`
- `POST /evidence/dogrula`
- `/kanal`, `/kanal/:k`, `/kanal/:k/is`, `/kanal/:k/is-tasi`, `/kanal/:k/gecmis`,
  `/kanal/:k/is-kelime`, `/kanal/:k/duzenlemeler`, `/kanal/:k/harici-ses`,
  `/kanal/:k/duzenleme-sonuc`, `/kanal/:k/anahtarlar`, `/kanal/:k/referans/:dosya`
- `GET /uretici/kanal/:k`, `POST /uretici/kanal/:k/kontrol`
- `/uretici/is/:id/{derle,ses,preflight,baslat,durum,iptal,tara,kare}`
- `/uretici/tara` (MCP)
- Yerel TTS ve MCP uçları için ilgili modüllere bak.

Ayrıntılar: [MIMARI.md](../MIMARI.md), [URETICI.md](../URETICI.md),
[KURULUM.md](../KURULUM.md).
