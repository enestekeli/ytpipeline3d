# Kanallar

Her kanalın kimliği, prompt override'ları ve iş arşivi burada — **diskte**, görünür halde.

Bu klasörün içeriği **Git'e gitmez.** Repo boru hattıdır, kanal anlık görüntüsü değil: Git'ten
başka bir makineye kurulum yapıldığında eski kanalın adı, nişi, görsel dili ve metinleri
oraya sızmaz. `.gitignore` yalnızca iskeleti (`.gitkeep` + bu dosya) commit eder.

## Yapı

```
kanallar/
└─ <kanal-adi>/
   ├─ ayarlar.json              kanal kimliği ve format ayarları
   ├─ promptlar/                yalnızca ÖZELLEŞTİRİLMİŞ promptlar
   │  ├─ konu.txt
   │  └─ senaryo.txt
   ├─ referans/                 stil referans görselleri
   ├─ workflow.json             üretim adımları
   ├─ policies/                 editoryal ve görsel politikalar
   ├─ secrets/                  yerel API anahtarları
   ├─ telaffuz.json             seslendirme telaffuz sözlüğü (bkz. "Telaffuz sözlüğü")
   └─ isler/
      └─ 2026-09-08_bir-video/
         ├─ 01-konu.json        seçilen fikir + elenen 14 öneri
         ├─ 02-senaryo.txt
         ├─ 03-basliklar.json   20 öneri + seçilen A/B/C
         └─ meta.json           tarih, model, süre
```

Klasör adı: küçük harf, rakam, `.` `-` `_`. Türkçe harf ve boşluk kullanma — iki farklı
dosya sisteminde aynı kanal iki klasöre bölünür.

## Neden promptlar ayrı .txt dosyalarında

`ayarlar.json` içine kaçış dizileriyle sıkıştırılmış 60 satırlık bir prompt elle
düzenlenemez — bu özelliğin var olma sebebi ise tam olarak elle düzenlenebilmesi.
Okunurken tekrar `ayarlar.promptlar` altında birleştirilir, uzantı tarafındaki sözleşme
değişmez.

`promptlar/` içinde **yalnızca özelleştirdiğin promptlar** durur. Bir dosyayı silmek =
o promptu koddaki varsayılana döndürmek. Boş bırakmak da aynı şeyi yapar (helper dosyayı
siler), böylece klasörde hangisinin gerçekten değiştirildiği tek bakışta görünür.

## Asıl kaynak disk

Uzantı açılışta kanal profilini helper üzerinden buradan okur. Klasörü elle düzenlemek
doğrudan etki eder; kanal değiştirmek klasör değiştirmektir.

Helper kapalıysa uzantı **son başarılı okumanın önbelleğiyle** çalışmaya devam eder ve
uyarı gösterir — ayarsız kalmaz. O turda iş arşivine kayıt düşmez.

## Yeni kanal açmak

Klasörü elle oluşturup `ayarlar.json` yazabilirsin, ya da uzantıdan "Kanal ekle" dersin.
En az şu alanlar dolu olmalı:

```json
{
  "format": {
    "dil": "Almanca",
    "persona": "",
    "personaAktif": false,
    "kanalStil": "",
    "gorselStil": ""
  }
}
```

Boş bırakılan her alan `yt-extension/lib/format.js` içindeki varsayılana düşer.

## Claude ile düzenleme (iş içeriğini diskten değiştirmek)

İşin asıl verisi uzantı deposunda; `isler/<iş>/` arşiv kopyasıdır. Değişiklik için
`duzenle.json` ya da MCP `duzenle` kullanılır. Örneğin:

```json
{
  "not": "neden değiştirildi",
  "degistir": [
    { "alan": "senaryo", "eski": "metinde TAM BİR KEZ geçen parça", "yeni": "yerine gelecek" }
  ]
}
```

Tanınmayan alanlar ve belirsiz değişiklikler reddedilir; izinli alanlar
`yt-extension/lib/sozlesme.js` → `JOB_PATCH_ALANLARI` içinde tanımlıdır.
Render sürerken düzenleme bekler. Sonuç dosyası ve akış kaydı kontrol edilir.

### Sahne planı (kod üretici kanalları, 2026-11-11)

Görüntü üretiminin girdisi **sahne taslağı**dır. `duzenle.json` ya da MCP `duzenle`:
- `{ "sahne_degistir": { "12": { "birim": 40, "tip": "kesit", "p": { … } }, "13": null } }`: tek
  sahne (1'den başlar); `null` sahneyi siler.
- `{ "sahne_plani": { "baslik": "…", "sahneler": [ … ] } }`: taslağın tamamı.
- Taslak önce yardımcıdaki derleyiciden geçer; **derlenmezse hiçbir şey değişmez** ve hata listesi
  döner (MCP'de `derleme_hatalari`). Kabul edilen taslak "elle" işaretlenir.
- Video kendiliğinden yeniden üretilmez: `adima_don SAHNE_PLANI_YAZILIYOR` (elle taslak modele
  gitmeden derlenir, sonra render). Render sürerken düzenleme bekler.
- Taslağın biçimi ve sahne tipleri üretici paketinin kataloğundadır
  (bina kiti: `pilot-animasyon/src/bina-kit/KATALOG.md`).

## Claude Code ile video üretimi (MCP)

Repo kökündeki `.mcp.json` Claude Code'a `yt-pipeline` sunucusunu tanıtır.
Kanal yardımcısı ve Chrome uzantısı açık olmalıdır. MCP ile iş açılır, konu ve başlıklar
seçilir, kalite raporu incelenir ve üretim adımları yönetilir. Ücretli TTS işlemleri
ve gerekli onay kapıları korunur. Kit eksikliği varsa senaryo değiştirilmeden durulur.

Taslak render sonrası `is_detay`, `video_kare`, `video_tara` ve tarama raporlarıyla
görsel kalite kontrol edilir. Temiz final onaylı girdilerden üretilir.

Ses hızı kanal bazlı: `ayarlar.json` → `format.sesHizi` (0.7–1.2, varsayılan 1.15; 1.0 ≈ 147 kelime/dk,
referans kanallar ≈ 185). Dashboard "Kanal & format" → Ses hızı. GenAIPro ayar kaydı artık `speed/stability/
similarity/style` gibi arayüzde alanı olmayan değerleri ezmez.

eleven_v4 hazırlığı (varsayılan KAPALI): v4'te istek başına 10.000 karakter sınırı var. Dashboard GenAIPro
→ "Uzun metni parçala (v4 denemesi)" açıkken 9.000 karakteri aşan metin paragraf sınırından parçalanır,
her parça ayrı task olur (her task_id hemen kaydedilir, yarıda kalırsa kalanlar sonraki tikte başlar),
sesler yardımcıda ffmpeg ile birleştirilir ve altyazı/kelime zamanları ffprobe ile ölçülen parça
süreleriyle kaydırılır. Önce v4'ün Labs'ta uzun metni kendi bölüp bölmediği test edilmeli; bölüyorsa
bu kutu hiç açılmaz.

Altyazı ve sahne zamanlaması kod üretici planından gelir; SRT ayrı yayın çıktısı olarak korunur.
Üreticiye özgü seçenekler ve katalog için `URETICI.md` dosyasına bak.

Konu bulmada YouTube sayfa taraması düşerse (çerez duvarı, arayüz değişikliği) uzantı kanalın RSS
beslemesinden son 15 videoyu alıp önbellekle birleştirir; akış kaydında "RSS yedeği" yazar. RSS kanal
kimliği ister: ayardaki adres `@tanıtıcı` ise kimlik bir kez kanal sayfasından okunur; okunamazsa
adresi `https://www.youtube.com/channel/UC…` biçiminde gir.

İş listesini takip etmek için MCP `isler` ve `is_detay` araçları kullanılır.
Yeni iş açılırken kanal profili diskten tazelenir.

Claude'un yapamadıkları (operatörde kalır): iş/geçmiş silme, ayar ve kanal profili yazma, konu
geçmişini sıfırlama. Claude'un yaptığı her şey dashboard düğmeleriyle aynı kurallardan geçer ve akış
kaydına düşer.

## Kod üretici kanalları (2026-11-11)

Görüntüsü **kodla** (Remotion, Three.js, Blender…) üretilen kanal iki şeyle
tanımlanır; ayrıntı ve paket sözleşmesi repo kökündeki `URETICI.md`:

1. `ayarlar.json` → `"uretici": { "proje": "pilot-animasyon", "secenekler": { … } }`
2. `workflow.json` → `[…, "audio", "description", "sceneplan", "coderender", "videoqc"]`
   (aktif kod üretim adımları)

Akış sesten sonra kendi ilerler: sahne planı (model yazar, derleyici doğrular) → kod render
(yerel, kredisiz) → **tarama onayı**. Onaydan önce `isler/<iş>/kontrol/` altındaki `rapor.json`
ve kontak tabakalarına bakılır. Kurulumu MCP
`uretici_kontrol` sınar; `video_tara` MP4 dosyasını tarar.

## Yerel TTS (2026-11-11)

Seslendirme GenAIPro yerine **bu makinedeki Chatterbox kurulumuyla** yapılabilir: kredi harcanmaz,
ses `voices/` klasöründeki bir örnekten klonlanır. Kanal bazında açılır:

```json
"yerelTts": { "etkin": true, "ses": "erkek_tok", "dil": "en" }
```

| alan | anlamı |
|---|---|
| `etkin` | `true` ise seslendirme adımı yerel TTS'e gider (GenAIPro'ya hiç gidilmez) |
| `ses` | TTS klasöründeki `voices/<ad>.wav` (yoksa motorun varsayılan sesi) |
| `dil` | `en` (Turbo modeli) ya da `es`, `de`, `tr`… (Multilingual); verilmezse kanalın `format.dil`'inden |
| `klasor` | TTS klasörü. Verilmezse `YEREL_TTS_DIR` ortam değişkeni, o da yoksa `Masaüstü\tts` |
| `temperature`, `exaggeration`, `cfg`, `topP`, `repetitionPenalty` | motor ayarları (isteğe bağlı) |
| `hizalama` | `"orantili"` Whisper'ı atlar (varsayılan: Whisper varsa kullanılır) |

- TTS klasörü buraya kopyalanmaz ve ona hiçbir şey yazılmaz; yardımcı o klasörün `.venv`'indeki
  Python'la `ffmpeg-helper/yerel_tts_uret.py` işçisini çalıştırır. Kurulum: TTS klasöründe `kurulum.bat`.
- Çıktı iş klasörüne düşer: `yerel-ses.mp3`, `yerel-ses.srt` (kelime başına bir cue),
  `yerel-ses.ozet.json` (süre, eşleşme, cihaz). Aynı metin + ses + ayar için hazır kayıt yeniden
  kullanılır; `adima_don SESLENDIRME` ("sesi yenile") her zaman yeni üretim yapar.
- Zamanlama: motor metni parçalara bölerek okur ve her parçanın başını/sonunu kesin bilir. Kelime
  zamanları bu parça sınırlarına oturtulur; Whisper (`~/.ytp-whisper`, dış ses ile aynı ortam)
  yalnız parçanın içini inceltir. Whisper yoksa ya da bir parçada saçmalarsa o parça orantılı kurulur.
- Süre (RX 7700 XT): model yükleme ~85 sn, sonra ses süresinin ~0,7 katı; 77 sn'lik anlatım hizalama
  dahil 104 sn sürdü. 20 dakikalık anlatım için ~15-20 dk + hizalama bekle.
- Öncelik sırası: test işi (edge-tts) → iş klasöründeki `harici-ses.*` → yerel TTS → GenAIPro.
- Telaffuz sözlüğü (`telaffuz.json`) yerel TTS'e giden metne de uygulanır; altyazı asıl yazımla kalır.
- Akış akış freni çekiliyken de sürer (kredisiz). Aynı anda tek seslendirme çalışır.
- Denetim: MCP `yerel_tts_kontrol` (`dene: true` kısa bir cümleyi gerçekten seslendirir).
- Eşleşme yüzdesi Whisper'ın duyduğu kelimelerin senaryoyla örtüşmesidir. Whisper sayıları rakamla
  yazdığı için sayı ağırlıklı metinde eksiksiz ses de %80-95 çıkar; %70'in altı sapma işaretidir.

## Telaffuz sözlüğü (`telaffuz.json`)

Seslendirme (GenAIPro / ElevenLabs) İbranice-Grekçe kelimeleri yanlış okuyabiliyor. Sözlükteki
kelimeler YALNIZ seslendirmeye giden metinde okunuş yazımıyla değiştirilir; senaryo, açıklama ve
altyazı değişmez (dönen altyazıda ve kelime zamanlarında asıl kelime geri konur).

```json
{ "kelimeler": { "pa'amayim": "pah-ah-MAH-yim", "tsur": "TSOOR", "sela": "SEH-lah" } }
```

- Tam kelime eşleşir, büyük/küçük harf duyarsız; cümle başındaki büyük harf korunur.
- Okunuş yazımı TEK kelime olmalı (boşluk yerine tire): kelime zamanları kelime kelime döner.
- GenAIPro'nun TTS isteği telaffuz sözlüğü (pronunciation dictionary) almıyor; bu yüzden metin
  düzeyinde. Uygulanan eşleme işe yazılır (`telaffuz_uygulanan`), akış kaydında görünür.
- Geçerli olduğu an: seslendirme BAŞLAMADAN önce (sonradan değişiklik başlamış sesi etkilemez).
