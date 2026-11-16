# Kod üretici kanalları

Görüntüsü **Flow + CapCut yerine kodla** üretilen kanallar için genel katman (2026-11-11). İlk kullanan: `bina-sirlari` (Remotion + three.js "bina kiti"). Katman motoru bilmez: Remotion projesi, düz three.js betiği, Blender ya da başka bir araç aynı sözleşmeyle bağlanır.

## 1. Akış

```
konu → (araştırma → anlatı) → senaryo → kalite → başlık → SES → açıklama
     → sahne planı → kod render → tarama onayı → TAMAM
```

| workflow adımı | durum | ne yapar |
|---|---|---|
| `sceneplan` | `SAHNE_PLANI_YAZILIYOR` | Seslendirmenin cümle birimlerini (b0, b1…) üreticinin sahne kataloğundaki sahnelere dağıtan **taslak** yazdırır; yardımcıdaki derleyici doğrular. Reddedilirse hata listesi modele geri verilir (3 deneme). |
| `coderender` | `KOD_RENDER` | Yardımcıda render'ı başlatır ve yoklar: render → ses birleştirme → otomatik tarama. Kredi harcamaz. |
| `videoqc` | `ONAY_BEKLIYOR_TARAMA` | Onay kapısı. Tarama raporu ve kontak tabakaları incelenmeden iş `TAMAM` olmaz. |

Flow/CapCut adımları (`visual`, `media`, `render`) bu kanalların `workflow.json`'ında **yoktur**; prompt onayı, görsel onayı, video onayı ve CapCut export kapıları hiç açılmaz.

Görüntü sese **kare kare** bağlıdır: model saniye yazmaz, "bu sahne b12'de başlar" der; süreleri derleyici hesaplar.

## 2. Bir kanalı bağlamak

`kanallar/<kanal>/ayarlar.json`:

```json
"uretici": { "proje": "pilot-animasyon", "secenekler": { "kimlik": "pafta", "altyazi": true, "ses": { "hedefLufs": -15 } } }
```

- `proje`: üretici paketinin klasörü (repo köküne göre ya da tam yol).
- `secenekler`: derleyiciye olduğu gibi geçer (`{secenekler}`); `ses.hedefLufs` ve `ses.normalize` ses birleştirmede kullanılır.

`kanallar/<kanal>/workflow.json`: `[..., "audio", "description", "sceneplan", "coderender", "videoqc"]`.

Kurulum sınaması: MCP `uretici_kontrol` (ya da `POST /uretici/kanal/<kanal>/kontrol`). Paketi, ffmpeg'i, kataloğu, workflow adımlarını ve paketin kendi sınamasını dener; `kare: true` gerçek bir kare çizdirir.

## 3. Üretici paketi sözleşmesi (`<proje>/uretici.json`)

```json
{
  "ad": "bina-kit",
  "motor": "remotion",
  "katalog": "src/bina-kit/KATALOG.md",
  "video": { "genislik": 1920, "yukseklik": 1080, "fps": 30, "sesli": false },
  "komutlar": {
    "derle":   ["node", "araclar/plan-derle.mjs", "--taslak", "{taslak}", "--zamanlama", "{zamanlama}", "--secenekler", "{secenekler}", "--cikti", "{plan}"],
    "preflight":["node", "araclar/plan-preflight.mjs", "--plan", "{plan}", "--cikti", "{storyboard}", "--ayar", "{ayar}"],
    "render":  ["node", "araclar/plan-render.mjs", "--plan", "{plan}", "--cikti", "{video}"],
    "kare":    ["node", "araclar/plan-render.mjs", "--plan", "{plan}", "--kare", "{saniye}", "--cikti", "{kare}"],
    "kontrol": ["node", "araclar/uretici-kontrol.mjs"]
  },
  "tarama": { "kareSaniye": 3, "sutun": 4, "satir": 6, "kareGenislik": 480, "donmaSn": 5 }
}
```

| alan | zorunlu | anlamı |
|---|---|---|
| `komutlar.render` | evet | Planı videoya çevirir. `{plan}` okur, `{video}` yazar. İsteğe bağlı `{profil}`, `{genislik}`, `{yukseklik}`, `{fps}`, `{ao}`, `{crf}`, `{es}` yer tutucularını alır. stdout'a `ILERLEME 0.42` yazarsa ilerleme görünür. Çıkış kodu 0 = başarı. |
| `komutlar.derle` | hayır | Taslağı doğrular ve plana çevirir. Son stdout satırı `SONUC {"ok":…,"hatalar":[…],"uyarilar":[…],"ozet":{…}}`. `ok:false` ise plan yazmaz. Yoksa taslak doğrudan plan sayılır. |
| `komutlar.preflight` | hayır | Planı tam videodan **önce** düşük çözünürlüklü sahne karelerine çevirir ve geometrik/yerleşim denetimini çalıştırır. `{plan}`, `{storyboard}`, `{ayar}` alır; `SONUC {…}` döndürür. Storyboard QC açıksa zorunludur. |
| `komutlar.kare` | hayır | Tek kare çizer (`{saniye}` → `{kare}`); plan düzeltmesini tam render'dan önce görmek için. |
| `komutlar.kontrol` | hayır | Paketin kendini sınaması; son satır `SONUC {…}`. `--kare` bayrağıyla çağrılırsa `ozet.kare` yoluna gerçek bir kare çizer. |
| `katalog` | derle varsa | Modele verilen sahne sözlüğü (metin). Çıktı biçimini, sahne tiplerini, kuralları **paket** anlatır; uzantıdaki istem pakete özgü hiçbir şey içermez. |
| `video` | hayır | Beklenen çıktı; tarama bununla karşılaştırır. `sesli: true` ise ses birleştirilmez. |
| `tarama` | hayır | Kontak tabakası ve eşik ayarları. `storyboardQc` alt alanı motor bağımsız sahne örneklemesini açar. |

Kurallar:

- Komut bir **dizi**dir, kabuk kullanılmaz (klasör adında boşluk olabilir). `"node"` yardımcıyı çalıştıran node'dur; başka her şey (`blender`, `python`) PATH'ten çağrılır. Çalışma klasörü proje klasörüdür.
- Yer tutucular: `{taslak}` `{zamanlama}` `{secenekler}` `{plan}` `{video}` `{kare}` `{saniye}`.
- `{zamanlama}` dosyası: `{ "sure": 612.4, "birimler": [{"bas","bit","metin"}], "altyazi": [{"bas","bit","metin"}] }` (saniye, ses dosyasına göre). Birimler cümlelerdir.
- `ozet.sure` (sn) verilirse tarama video süresini bununla karşılaştırır. `ozet.sesGecikme` (sn) ve `ozet.sesBosluklari` `[{t, sure}]` verilirse ses birleştirilirken uygulanır: paket, sesin başına boşluk koyabilir ya da belirli anlara sessizlik ekletebilir (bina kiti pafta kartlarını böyle uzatır). `ozet.sinirlar` `[{i, tip, bas, bit}]` tarama raporunda sahne → tabaka eşlemesi olur.
- Derleyici hataları **modele geri verilecek kadar açık** ve İngilizce yazılır: yeri (`sahneler[3].p.adimlar[1].t`), sorunu ve çareyi söyler.

Storyboard QC çekirdeği kanalı, sahne tipini ve render motorunu bilmez. Paket yalnız yapılandırma verir:

```json
{
  "tarama": {
    "storyboardQc": {
      "etkin": true,
      "ornekler": [0.15, 0.5, 0.85],
      "kareGenislik": 320,
      "guvenliAlanlar": [{"ad":"subtitle", "x":0.08, "y":0.82, "w":0.84, "h":0.16}],
      "kurallar": ["etiket_cakismasi", "altyazi_guvenli_alani", "capa_gorunurlugu", "metin_tasmasi", "kamera_geometrisi"]
    }
  }
}
```

`x/y/w/h` değerleri 0–1 normalize tuval koordinatıdır; yatay, dikey ve kare kanallar aynı sözleşmeyi kullanır. Preflight adaptörü her sahnenin belirtilen oranlarında kare alır. `manifest.json` her PNG'yi sahne/tip/zamanla eşler; `kurallar` içindeki etkin denetimlere göre gerçek ölçülen etiket çakışmasını, taşmayı, güvenli alan ihlalini, kadraj dışı çapa etiketini ve kameranın geometri içine girmesini listeler. Ortak sahne çekirdeği kadraj dışı çapayı ayrıca otomatik soldurur. Henüz ölçülmeyen bir denetim kural listesine yazılmaz. Yeni kanal yalnız kendi paket JSON'unu ve gerekirse üretici adaptörünü ekler; genel yardımcı kod değişmez.

Aynı üretici paketini kullanan farklı kanal, `ayarlar.json → uretici.secenekler.tarama.storyboardQc` ile güvenli alanları ve kuralları; `uretici.secenekler.renderProfilleri.<ad>` ile çözünürlük/profil alanlarını ezebilir. Böylece yatay mimari kanalı, dikey eğitim kanalı veya başka görsel kimlik için çekirdek çatallanmaz.

Derleyici ritmi de kanal profilinden alır. `uretici.secenekler.ritim` altında `ilkPencere` (varsayılan 30 sn), `bilgiAraligi` (5 sn), `durgunEnCok` (15 sn), `ilkPencereSeviye` ve `sakinArdisik` (`"uyari"` veya `"hata"`) değiştirilebilir. `sakinTipler` dizisiyle kanalın sakin kabul ettiği görsel mekanizmalar ayrıca tanımlanabilir.

Kanalın semantik renkleri `uretici.secenekler.gorselDil.kavramRenkleri` altında tutulur (`su`, `hata`, `guvenli`, `vurgu`). Planın `varliklar` alanı ise aynı ev veya nesnenin farklı sahne tiplerindeki parametre varsayılanlarını tek kimlik altında taşır; sahneler yalnız `varlik` adı ve değişen alanları verir.

### Başka motor örnekleri

Blender (plan = sahne betiğinin okuduğu JSON):

```json
{ "ad": "blender-kit", "motor": "blender", "katalog": "KATALOG.md",
  "video": { "genislik": 1920, "yukseklik": 1080, "fps": 30 },
  "komutlar": {
    "derle":  ["python", "derle.py", "{taslak}", "{zamanlama}", "{plan}"],
    "render": ["blender", "-b", "sahne.blend", "-P", "render.py", "--", "{plan}", "{video}"],
    "kare":   ["blender", "-b", "sahne.blend", "-P", "render.py", "--", "{plan}", "{kare}", "--kare", "{saniye}"]
  } }
```

Düz three.js / başka bir Remotion projesi: aynı kalıp, `render` kendi betiğini çağırır. Paket yalnız şunu sağlamalı: plan dosyasını okuyan ve süresi `ozet.sure` olan bir mp4 yazan komut.

## 4. Yardımcı uçları (`ffmpeg-helper/uretici.js`)

Uzantının oturum anahtarı ya da MCP köprü anahtarıyla.

| uç | iş |
|---|---|
| `GET /uretici/kanal/<kanal>` | paket bilgisi + katalog metni |
| `POST /uretici/kanal/<kanal>/kontrol` | kurulum sınaması |
| `POST /uretici/is/<id>/derle` | `{kanal, taslak, zamanlama}` → `{derleme: {ok, hatalar, uyarilar, ozet}}` |
| `POST /uretici/is/<id>/ses?uzanti=mp3` | seslendirme (ham gövde) |
| `POST /uretici/is/<id>/baslat` | render + ses + tarama, arka planda. Aynı anda tek render. |
| `GET /uretici/is/<id>/durum` | `asama`: yok, render, ses, tarama, bitti, hata, iptal, kesildi |
| `POST /uretici/is/<id>/iptal`, `/tara`, `/kare` | durdur, yeniden tara, tek kare |
| `POST /uretici/tara` | herhangi bir video dosyası (yalnız MCP anahtarıyla) |

Çalışma klasörü `YUKLEME_DIR/uretici/<id>/` (48 saat sonra temizlenir; render adımı gerekirse aynı taslağı modele gitmeden yeniden derler). Video `Downloads/yt-pipeline/<iş klasörü adı>.mp4`; tabakalar, rapor ve plan `kanallar/<kanal>/isler/<iş>/kontrol/`.

### Render revizyonu ve yayın paketi

Her kod renderi benzersiz bir revizyon ve girdi imzasıyla başlar. Render sürerken plan veya ses değiştirilemez; iptal ya da önceki adıma dönüş ancak çalışan süreç gerçekten durduktan sonra tamamlanır. Video onayı için video, tarama raporu, render revizyonu ve girdi imzası aynı üretime ait olmalı; ölçüm ile kontak tabakası taraması eksiksiz bitmiş olmalıdır.

Bina kiti iki profil kullanır. `taslak` 960×540, 15 fps, orta AO ve CRF 25 ile gözle QC için üretilir. Operatör taslağın bütün kontak tabakalarını onaylayınca aynı girdi imzasının `final` profili 1920×1080, 30 fps, ultra AO ve CRF 18 ile bir kez üretilir. Finalin otomatik taraması temizse ikinci insan onayı gerekmez; kritik bulgu varsa iş yeniden kapıda durur.

Sessiz render iki düzeyde önbelleklenir: yardımcı aynı plan + profil + paket kaynak imzasında bütün videoyu yeniden kullanır; bina kiti plan değiştiğinde videoyu sahne zaman aralıklarına böler ve yalnız değişen sahne ile geçiş komşularını yeniden çizer. Kaynak veya bağımlılık değişimi `cacheDosyalari` ile cache anahtarına girer. Her iki cache 45 günden eski veya toplam 20 GB sınırını aşan en eski dosyaları kendiliğinden temizler.

Bu makinedeki kısa gerçek 3D benchmark komutu: `node araclar/render-benchmark.mjs deneme-pafta/plan.json 1,2,4`. 15 Kasım 2026 ölçümünde hem taslak hem final için en hızlı değer `es: 4` bulundu; profil ayarı `pilot-animasyon/uretici.json` içindedir. Sahne cache seçiciliği `node araclar/render-cache-smoke.mjs` ile sınanır.

Bina kitinin izleyici ritmi referans kanalın 11 yerel videosuyla kalibre edilmiştir. Ara pafta değişimleri tam ekran kart yerine hareketli 3D sahnenin `bolum` antetinde yapılır; tam ekran `pafta` yaklaşık 2,5 dakikada bir büyük dönemeç için saklanır ve toplam kart payı %20'yi aşamaz. Uzun videoda kapak ilk 25 saniyeden önce gelemez. İlk 15 saniyede en az iki görsel vuruş, 90 saniye üzerindeki videoda farklı tipte en az iki `rol:"kahraman"` sahne gerekir. Mobil okunabilirlik için altyazı 48 px, bölüm anteti 24–32 px ve ikincil grafit daha yüksek kontrastlıdır.

Paket `sesEfektleri` haritasıyla ölçülü senkron sesler tanımlayabilir. Bina planındaki `sfx:[{t,tur,ses}]` işaretleri anlatım normalize edildikten sonra FFmpeg ile karıştırılır ve limiter uygulanır. Yalnız efekt zamanı/sesi değişirse sessiz video cache anahtarı değişmez; tekrar render yerine sadece ses miksi yenilenir.

Onay ve arşiv sırasında kaynak `05-*` dosyaları değiştirilmez. Ses gecikmesi ve eklenen sessizlikler uygulanarak nihai `09-yayin-altyazi.srt`, `09-yayin-bolumler.txt`, `09-yayin-aciklama.txt` ve en son `09-yayin-manifest.json` yazılır. Manifest yalnızca paketin bütün dosyaları başarıyla yazıldığında hazır olur.

## 5. Video taraması

Her videoya uygulanır (CapCut çıktısına da: MCP `video_tara` `video: "<yol>"`).

Otomatik (ffmpeg):

| bulgu | düzey |
|---|---|
| video akışı yok, çözünürlük/fps beklenenle uyuşmuyor, süre plandan 0,5 sn'den fazla sapıyor | kritik |
| ses akışı yok, ses neredeyse sessiz | kritik |
| **tek karelik parlama/kararma** (boş ya da bozuk kare; her kare ölçülür) | kritik |
| ölçüm ya da kontak tabakaları videonun tamamını kapsamıyor | kritik |
| siyah görüntü ≥ 2 sn, tek renk (boş) görüntü ≥ 2,5 sn | kritik |
| daha kısa siyah/boş görüntü, `donmaSn`'den uzun donma, ≥ 3,5 sn sessizlik, ses yüksekliği hedeften 2,5 LU'dan fazla sapıyor, tepe > −0,3 dBFS | uyarı |

Render öncesi: storyboard preflight her sahneden yapılandırılmış 2–5 anı **doğrudan plandan** çizer; kritik yerleşim sorunu varsa tam taslak render başlamaz. Render sonrası: videonun **tamamı** saniyede 3 kareyle kontak tabakalarına dökülür (4×6, her tabaka 8 sn, karede zaman damgası) + 48 karelik genel bakış. İlki sahne yerleşimini ucuza düzeltir, ikincisi gerçek videodaki geçiş ve süreklilik kusurlarını doğrular.

## 6. Claude Code (MCP)

| araç | iş |
|---|---|
| `uretici_kontrol` | kurulumu baştan sona sınar (kredisiz) |
| `video_tara` | iş ya da dosya için tarama raporu + tabaka listesi |
| `video_kare` | tam çözünürlükte tek kare (bitmiş videodan ya da plandan) |
| `is_detay` `alanlar: ["sahne_plani"]` | taslak, derleme hataları, anlatım birimleri |
| `duzenle` `sahne_degistir` / `sahne_plani` | taslağı düzeltir; önce derlenir, derlenmezse hiçbir şey değişmez |
| `adima_don` `SAHNE_PLANI_YAZILIYOR` / `KOD_RENDER` | planı yeniden yazdır (elle taslak varsa onu derler) / aynı planla yeniden render |
| `onayla` | karar `video_tarama` iken videoyu kabul eder |

Kararların nasıl verileceği `rehber` aracının "KOD ÜRETİCİ KANALLARI" bölümünde.

Hatalar `URETICI_ENGEL` sınıfındadır: derlenmeyen plan (`KOD_PLAN_RED`) ya da başarısız render (`KOD_RENDER`) otomatik yeniden denenmez; plan düzeltilip `yeniden_dene` çağrılır.

## 6b. Ses

Kod üretici kanalı sesi hattın seslendirme adımından alır: GenAIPro, iş klasörüne konan dış ses ya da
**yerel TTS** (`ayarlar.json → yerelTts.etkin`; ayrıntı `kanallar/OKUBENI.md` "Yerel TTS"). Hangisi
olursa olsun adım kelime zamanlarını ve altyazıyı işe yazar; sahne planı bunlardan cümle birimlerini
kurar. Ekrandaki altyazı satırları birimlerin içinden, kelime zamanlarıyla kurulur ve cümle sınırını
aşmaz (sahneler birim sınırında değiştiği için sınırı aşan satır bir sahnede erken görünürdü).

## 7. Kod haritası

| yer | içerik |
|---|---|
| `ffmpeg-helper/uretici.js` | paket çözme, komut çalıştırma, ses birleştirme, tarama, uçlar |
| `ffmpeg-helper/mcp/sunucu.js` | `uretici_kontrol`, `video_tara`, `video_kare`, rehber |
| `yt-extension/steps/sceneplan-step.js`, `coderender-step.js`, `videoqc-step.js` | üç adım |
| `yt-extension/adapters/uretici.js` | yardımcı istemcisi |
| `yt-extension/lib/kod-plan.js` | altyazıdan cümle birimleri, iş detayı |
| `yt-extension/lib/promptlar.js` → `kodPlan` | motor bağımsız istem (`{katalog}`, `{birimler}`, `{duzeltme}`) |
| `pilot-animasyon/uretici.json`, `araclar/plan-derle.mjs`, `plan-render.mjs`, `uretici-kontrol.mjs` | bina kiti paketi |
| `pilot-animasyon/src/bina-kit/KATALOG.md`, `katalog.sema.json` | sahne sözlüğü (model için) ve makine şeması (derleyici için) |
| `test/uretici.test.js` | sahte paketle uçtan uca, tarama ölçütleri, adımlar, derleyici |
| `ffmpeg-helper/yerel-tts.js`, `yerel_tts_uret.py` | yerel TTS: işçi, parça sınırlı kelime zamanları, uçlar |
| `yt-extension/steps/yerel-ses.js`, `adapters/yerel-tts.js` | seslendirme adımının yerel TTS yolu |
| `test/yerel-tts.test.js` | zamanlama onarımı, kurulum denetimi, adım akışı |

Yeni sahne tipi eklerken üç yer birlikte güncellenir: `BinaVideo.tsx` (`SAHNE_TIPLERI`), `katalog.sema.json`, `KATALOG.md`. `uretici-kontrol.mjs` ve test üçünün uyuştuğunu denetler.
