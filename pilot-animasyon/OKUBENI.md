# Kodla animasyon pilotu

Konu: "Su ısıtıcısı nasıl kendiliğinden kapanır?" (39 sn, 5 sahne, 1920x1080). Kredi harcanmadı. Bu makinede render ~4,5 dk.

| Katman | Araç | Ücret |
|---|---|---|
| Görsel | Google Flow, Nano Banana 2.1 (mürekkep çizim promptları `senaryo.json` içinde) | 0 kredi |
| Ses | edge-tts, `tr-TR-AhmetNeural` (kelime zamanlarıyla) | bedava |
| Çizerek belirme | potrace ile vektör → maske, kalem ucu yolu izler | bedava |
| Stickman, notlar, kamera | Remotion (React) | bedava (birey / ≤3 kişi) |
| Efekt sesleri | FFmpeg ile sentez (tık, kalem) | bedava |

## Akış
```bash
python araclar/ses-uret.py          # senaryo.json → public/ses/*.mp3 + src/zamanlama.json
python araclar/varlik-hazirla.py    # seçili Flow görselleri → public/gorsel, boş kâğıt, ses genliği, sfx
node araclar/vektor-hazirla.mjs     # görselleri vektöre çevirip çizim sırasını çıkarır → src/vektor
npm run studio                      # tarayıcıda canlı önizleme
npm run render                      # cikti/pilot-son.mp4 (ses seviyesi -15 LUFS)
```
Flow görselleri `flow/` klasöründe (her sahne için 2 aday); hangisinin kullanıldığı `araclar/varlik-hazirla.py` → `SECIM`.

## Dosyalar
- `src/Cizim.tsx` — çizerek belirme (boş kâğıt → maske → asıl görsel) + kalem
- `src/Cubuk.tsx` — konuşan çöp adam (ağız ses genliğine göre, jestler kelime zamanına göre)
- `src/Notlar.tsx` — kırmızı kalem: ok, el yazısı, TIK!, buhar akışı, ısı dalgası, halka
- `src/Sahneler.tsx` — 5 sahnenin kurgusu; zamanlar `kelimeKaresi('s1', 'tık')` gibi kelimeye bağlı

# Buz dağı denemesi: "Batık Şehirler Buz Dağı" (Türkçe, ~4,5 dk)

İkinci kompozisyon `BuzDagi`. Görsellerin hepsi kodla çiziliyor (yapay zekâ görseli yok); ses tamamen yerel (bulut yok, kredi yok).

| Katman | Araç |
|---|---|
| Senaryo | `buzdagi/senaryo.json` (10 bölüm: giriş, 4 katmanda 8 durak, kapanış) |
| Ses | Yerel TTS: Piper (`tr_TR-dfki-medium`, CPU) ya da Chatterbox Multilingual (MIT lisanslı, GPU). Kurulum `C:/Users/Windows/yerel-tts/` |
| Görsel | `src/buzdagi/Cizimler.tsx` (8 sahne), `BuzDagi.tsx` (buz dağı grafiği, kamera) |
| Altyazı, kart, derinlik göstergesi | `src/buzdagi/ortak.tsx` |
| Ortam sesi, geçiş sesi | FFmpeg ile sentez (`public/buzdagi/ortam.wav`, `gecis.wav`) |

## Akış
```bash
C:/Users/Windows/yerel-tts/chatterbox/Scripts/python araclar/buzdagi-ses.py chatterbox   # ya da: .../piper/Scripts/python araclar/buzdagi-ses.py piper
node araclar/kareler.mjs BuzDagi cikti/kareler 150 900 2000   # kontrol kareleri (yarım boy)
npx remotion render BuzDagi cikti/buzdagi.mp4 --crf=20
```
Sahne süreleri seslendirmeden gelir (`src/buzdagi/zamanlama.json`); hareketler cümle başlangıçlarına bağlı (`cumleKaresi(b, i)`).

## Fotoğraflı sürüm: `BuzDagiFoto`
Aynı ses, kurgu ve grafikler; çizim sahneleri yerine Wikimedia Commons'tan 38 serbest lisanslı ya da kamu malı fotoğraf (`public/buzdagi/foto/`).
- Hangi fotoğrafın hangi cümlede girdiği ve kaynakları: `src/buzdagi/fotolar.json`.
- Dikey fotoğraflar bulanık arka planla ortada durur; yataylar yavaş yakınlaşır/kayar. Köşede yazar ve lisans yazar.
- Video açıklaması için atıf listesi: `cikti/buzdagi-gorsel-kaynaklari.md`.
```bash
npm run render:buzdagi-foto   # cikti/buzdagi-foto-son.mp4
```
