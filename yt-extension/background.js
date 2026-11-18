// Orkestratör. Tek desen: uyan → oku → BİR adım ilerlet → yaz → uyu.
// Worker her an ölebilir; tüm durum chrome.storage'da (bkz. MIMARI.md 4.3).

import * as state from "./lib/state.js";
import * as log from "./lib/log.js";
import * as claude from "./adapters/claude.js";
import * as ses from "./adapters/ses.js";
import * as youtubeAnalytics from "./adapters/youtube-analytics.js";
import { analyticsTaramaZamaniGeldiMi } from "./lib/growth-analytics.js";
import * as saglik from "./lib/saglik.js";
import * as saglayici from "./lib/saglayici.js";
import * as format from "./lib/format.js";
import * as orkestra from "./lib/orkestra.js";
import * as bildirim from "./lib/bildirim.js";
import * as kanalIstemci from "./lib/kanal-istemci.js";
import * as yasam from "./lib/yasam.js";
import { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR, ONAY_DURUMLARI, BITMIS_DURUMLARI, SONLANDIRILMIS_DURUMLARI, ILERLETEN_MESAJLAR, BASLIK_SECIM_ADEDI, JOB_PATCH_ALANLARI, ARTIFACT_YENILE_DURUM } from "./lib/sozlesme.js";
import * as artifact from "./lib/artifact.js";
import * as promptlar from "./lib/promptlar.js";
import * as parsers from "./lib/parsers.js";
import { adimaDon, montajTuruYenile, kodRenderTemizle, altyaziyaDonulebilir } from "./lib/rewind.js";
import * as workflowEngine from "./lib/workflow-engine.js";
import * as legacyState from "./steps/legacy-state.js";
import * as anahtarlar from "./lib/anahtarlar.js";
import * as analizMotoru from "./lib/analiz.js";
import { kanalBolumleri, birlestir } from "./lib/ayarlar.js";
// Doğrudan kalan iki import: bunlar adım YÜRÜTMESİ değil, mesaj kanalından çağrılan
// yardımcılar (↻ farklı fikirler, storyboard x2 çoğaltma, ek görsel promptları).
import * as topicStep from "./steps/topic-step.js";
import * as stepRuntime from "./lib/step-runtime.js";
import * as jobContext from "./lib/job-context.js";
import * as diskDuzenleme from "./lib/disk-duzenleme.js";
import * as mcpKopru from "./lib/mcp-kopru.js";
import * as kodPlan from "./lib/kod-plan.js";
import * as uretici from "./adapters/uretici.js";
import { cfg as helperCfg, api as helperApi } from "./adapters/helper-istemci.js";

const MAX_DENEME = 3;   // aynı adımda hızlı deneme sayısı
const MAX_BUYUK = 6;    // soğuma süreli tur sayısı (her tur MAX_DENEME hızlı deneme + ~1 dk bekleme)
// Zamanlama bütçeleri TEK KAYNAKTAN: lib/step-runtime.js → ZAMANLAMA. Adımlar bunları
// runtime.zamanlama üzerinden okur; tik zinciri de aynı yoklama aralığını kullanır.
// Tik, bekleme süresi kadar kendini zincirliyor: aralık GERÇEKTEN geçerli, eskiden
// sonraki tik 1 dakikalık alarmdan geldiği için efektif aralık 60 sn'ydi.
const SES_POLL_ARALIK_MS = stepRuntime.ZAMANLAMA.sesPollAralikMs;

// Onay durumları, montaj kilidi ve mesaj sözleşmesi lib/sozlesme.js'ten gelir — üç yerde
// elle tekrarlandıkları sürece birbirinden kopuyor ve sessiz hatalara dönüşüyorlardı.

// Sürüm izi: SW konsolunda hangi kodun çalıştığını görmek için (bayat-kod şüphesinde ilk bakılacak yer).
console.log("[YT Pipeline] sürüm:", chrome.runtime.getManifest().version, "- TAMAM işe ↺ (re-montaj) + otomatik medya silme kapalı (görseller korunur)");

// Test modunda hedef durum atlanacaklar listesindeyse AKIS_DURUMLARI sırasında ilerleyip
// atlanmayan ilk duruma geçilir. Atlama listesi sözleşmede bildirimsel duruyor; burada
// "eğer test ise şuraya git" diye elle dallanmak, listeye yeni durum eklenince unutulurdu.
function sonrakiDurum(job, hedef) {
  if (!job) return hedef;
  if (!job.test_modu) return workflowEngine.sonrakiDurum(job, hedef);
  let i = AKIS_DURUMLARI.indexOf(hedef);
  if (i < 0) return workflowEngine.sonrakiDurum(job, hedef);
  while (i < AKIS_DURUMLARI.length && TEST_ATLANAN_DURUMLAR.includes(AKIS_DURUMLARI[i])) i++;
  const testHedef = i < AKIS_DURUMLARI.length ? AKIS_DURUMLARI[i] : hedef;
  return workflowEngine.sonrakiDurum(job, testHedef);
}

function alarmKur() {
  chrome.alarms.create("tik", { periodInMinutes: 1 });
}

async function panelAc() {
  const url = chrome.runtime.getURL("dashboard/index.html");
  const sekmeler = await chrome.tabs.query({ url });
  if (sekmeler.length) {
    await chrome.tabs.update(sekmeler[0].id, { active: true });
    if (sekmeler[0].windowId) await chrome.windows.update(sekmeler[0].windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url });
}

// Kurulum/yeniden yükleme ve tarayıcı açılışı freni ÇEKER: reload anında yarım kalmış bir adım
// kendiliğinden devam etmesin. Freni bırakmak operatörün işi — ama artık "Devam ettir" düğmesi
// değil, pipeline'ı ilerleten HERHANGİ bir aksiyon bırakıyor (bkz. ilerlet()).
// İş arşivi gözlemcisi. Bağlantı BURADA kuruluyor, state.js içinde değil: state →
// kanal-istemci → helper-istemci → state döngüsü oluşurdu. Bağımlılık tersine çevrildi.
state.degisimGozle(kanalIstemci.arsivle);

// Kanal profili DİSKTEN tazelenir. Hata YUTULUR ve akış kaydına düşer: helper kapalıyken
// uzantı önbellekle çalışmaya devam etmeli — profil okunamadı diye açılış patlamamalı.
async function kanalProfiliniTazele() {
  try {
    if (!(await kanalIstemci.aktifKanal())) return; // kanal seçilmemiş kurulum
    await kanalIstemci.profilYenile();
  } catch (e) {
    await log.uyari("KANAL", "kanal profili diskten okunamadı, önbellek kullanılıyor: " + (e && e.message ? e.message : e));
  }
  // API anahtarları diskten (tek kaynak); dosya yoksa uzantıdakiler bir kez diske taşınır.
  try { await anahtarlar.senkronEt(); } catch (e) { /* senkronEt kendi uyarısını yazar */ }
}

// Worker her uyandığında (yalnız açılışta değil) kayıt maskesi kurulur: anahtar değerleri
// hiçbir log satırına düşmesin.
state.ayarlar().then((a) => log.gizliKaydet(anahtarlar.gizliDegerler(a))).catch(() => {});

chrome.runtime.onInstalled.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.action.onClicked.addListener(() => panelAc().catch(() => {}));

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "tik") return;
  mcpKoprusu.yokla();
  // Duraklatılmış akışta da EXPORT YOKLAMASI sürer: kredi harcamaz, yalnız dosyaya bakar. Uzantı her
  // Chrome açılışında ve yeniden yüklemede akışı duraklatıyor; MCP adımları "ilerlet" ile yürüttüğü
  // için bu görünmüyordu, ama export bekleyen işi kimse ilerletmiyordu (2026-10-20: iki export
  // masaüstünde ~24 saat yakalanmadı, iş elle bitirildi).
  if (await yasam.duraklatildiMi() && !(await frendeSurenIsVarMi())) return;
  tik();
});

// Fren çekiliyken yalnız KREDİSİZ adımlar sürer (2026-10-26: ses gece hazır oldu, Chrome yeniden
// açılınca akış duraklatılmış kaldı, iş 9 saat bekledi). SESLENDIRME'de ses_task_id bütün parçalar
// başladıktan SONRA yazılır: o andan itibaren adım yalnız yoklar, yeni TTS başlatmaz. Açıklama
// Claude'la yazılır. İş video onayına gelince zaten durur; sıradaki iş yeni TTS'e
// geçemez, çünkü fren hâlâ çekili. Yarıda kalan ücretli işlem izi (op) varsa sürmez.
function frendeSurebilirMi(j) {
  if (!j || j.op) return false;
  if (j.durum === "ACIKLAMA_YAZILIYOR") return true;
  // Kod üretici adımları kredisiz: plan Claude ile yazılır, render yerelde koşar.
  if (j.durum === "SAHNE_PLANI_YAZILIYOR" || j.durum === "KOD_RENDER") return true;
  // Yerel TTS kredisiz: başlatılması da yoklanması da frende sürer.
  if (j.durum === "SESLENDIRME" && (j.yerel_tts || (j.channelSnapshot && j.channelSnapshot.yerelTts && j.channelSnapshot.yerelTts.etkin === true))) return true;
  return j.durum === "SESLENDIRME" && !!j.ses_task_id;
}

const frendeBildirilen = new Set(); // iş+durum başına bir log satırı (tik başına değil)

async function frendeSurenIsVarMi() {
  try { return frendeSurebilirMi(state.aktifJobSec(await state.acikJoblar())); }
  catch (e) { return false; }
}

function analyticsJobUygunMu(job) {
  return !!(job && job.durum === "TAMAM" && job.final_video);
}

function baslikNormalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9çğıöşü]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jobBaslikAdaylari(job) {
  const adaylar = [job && job.baslik];
  const paketler = Array.isArray(job && job.baslik_paketleri) ? job.baslik_paketleri : [];
  for (const p of paketler) {
    if (!p || typeof p !== "object") continue;
    adaylar.push(p.baslik, p.baslikDe, p.baslikEn, p.title);
  }
  return [...new Set(adaylar.map(baslikNormalize).filter(Boolean))];
}

// KOTA. search.list YouTube Data API'de gunde 100 cagriyla sinirli. Eslesmeyen tek bir is, dakikalik
// taramada bu kotayi ~1 saat 40 dakikada bitiriyordu. Kanal video listesi 6 saat onbellekte tutulur.
const KANAL_VIDEO_ONBELLEK_KEY = "ytKanalVideoOnbellek";
const KANAL_VIDEO_ONBELLEK_MS = 6 * 60 * 60 * 1000;

async function kanalVideolariOnbellekli(dataClient, simdi = Date.now()) {
  const kayit = (await chrome.storage.local.get(KANAL_VIDEO_ONBELLEK_KEY))[KANAL_VIDEO_ONBELLEK_KEY];
  if (kayit && Array.isArray(kayit.videos) && simdi - Number(kayit.zaman || 0) < KANAL_VIDEO_ONBELLEK_MS) {
    return kayit.videos;
  }
  const liste = await youtubeAnalytics.kanalVideolariCek(dataClient, { maxResults: 50 });
  await chrome.storage.local.set({ [KANAL_VIDEO_ONBELLEK_KEY]: { zaman: simdi, videos: liste.videos } });
  return liste.videos;
}

// Reach (thumbnail gosterimi/CTR) Reporting API isi. Bir kez olusturulur, kimligi saklanir.
// Olusturma basarisizsa (ornegin OAuth yetkisi) 24 saat sonra yeniden denenir.
const REACH_JOB_KEY = "ytReachJob";
const REACH_JOB_TEKRAR_MS = 24 * 60 * 60 * 1000;

async function reachJobIdAl(simdi = Date.now()) {
  const kayit = (await chrome.storage.local.get(REACH_JOB_KEY))[REACH_JOB_KEY] || {};
  if (kayit.jobId) return kayit.jobId;
  if (kayit.hataZamani && simdi - Number(kayit.hataZamani) < REACH_JOB_TEKRAR_MS) return null;
  try {
    const j = await youtubeAnalytics.reachJobHazirla(youtubeAnalytics.youtubeReportingClient());
    await chrome.storage.local.set({ [REACH_JOB_KEY]: { jobId: j.jobId, olusturuldu: j.olusturuldu } });
    if (j.yeniOlusturuldu) {
      await log.bilgi("ANALYTICS", "Thumbnail gösterim/CTR raporu işi oluşturuldu (Reporting API). İlk raporlar 48 saat içinde gelir; geriye dönük 30 gün de üretilir.");
    }
    return j.jobId;
  } catch (e) {
    await chrome.storage.local.set({ [REACH_JOB_KEY]: { hataZamani: simdi, hata: String((e && e.message) || e).slice(0, 300) } });
    await log.uyari("ANALYTICS", "Thumbnail gösterim/CTR raporu işi hazırlanamadı (24 saat sonra yeniden denenecek): " + String((e && e.message) || e));
    return null;
  }
}

async function yayinMetadataOtomatikTamamla(job) {
  if (!job) return false;
  const dataClient = youtubeAnalytics.youtubeDataClient();
  if (job.youtube_video_id && !job.published_at) {
    const meta = await youtubeAnalytics.videoBilgisiCek(dataClient, job.youtube_video_id);
    if (meta && meta.publishedAt) {
      job.published_at = meta.publishedAt;
      job.youtube_eslesme = { kaynak: "youtube_data_api", tur: "video_id", baslik: meta.title || null, guncellendi: new Date().toISOString() };
      await state.kaydet(job);
      return true;
    }
  }
  if (job.youtube_video_id && job.published_at) return false;

  const adayBasliklar = jobBaslikAdaylari(job);
  if (!adayBasliklar.length) return false;
  const videos = await kanalVideolariOnbellekli(dataClient);
  const eslesenler = videos.filter((v) => adayBasliklar.includes(baslikNormalize(v.title)));
  if (eslesenler.length !== 1) return false;
  const meta = eslesenler[0];
  job.youtube_video_id = meta.videoId;
  job.published_at = meta.publishedAt || job.published_at || "";
  job.youtube_eslesme = { kaynak: "youtube_data_api", tur: "baslik", baslik: meta.title || null, guncellendi: new Date().toISOString() };
  await state.kaydet(job);
  return true;
}

async function analyticsSonucunuJobaYaz(job, sonuc) {
  if (!job || !sonuc || !sonuc.record) return false;
  const record = sonuc.record;
  job.growth_analytics = record.analytics || {};
  job.growth_retention_curve = record.retention && record.retention.curve ? record.retention.curve : null;
  job.growth_retention_moments = record.retention && Array.isArray(record.retention.mappedMoments)
    ? record.retention.mappedMoments
    : [];
  job.growth_analytics_guncellendi = new Date().toISOString();
  await state.kaydet(job);
  return true;
}

async function analyticsGuncelle(job, secenekler = {}) {
  if (!analyticsJobUygunMu(job)) return { ok: false, hata: "Analytics için tamamlanmış iş ve final video gerekli." };
  try {
    await yayinMetadataOtomatikTamamla(job);
  } catch (e) {
    if (!job.youtube_video_id || !job.published_at) {
      return { ok: false, hata: "YouTube video bilgisi otomatik çekilemedi: " + String(e && e.message || e) + ". OAuth'u youtube.readonly scope'u ile yenilemek gerekebilir." };
    }
  }
  if (!job.youtube_video_id || !job.published_at) {
    return { ok: false, hata: "YouTube videosu otomatik eşleşmedi. Video başlığı job başlığıyla aynı değilse ID/yayın zamanı elle girilebilir." };
  }
  const client = youtubeAnalytics.googleAnalyticsClient();
  const reachJobId = await reachJobIdAl();
  const sonuc = await kanalIstemci.growthAnalyticsArsivle(job, client, {
    ...secenekler,
    reachClient: reachJobId ? youtubeAnalytics.youtubeReportingClient() : null,
    reachJobId,
  });
  if (!sonuc) return { ok: false, hata: "YouTube Analytics güncellenemedi; sağlayıcı ayarlarını ve logları kontrol et." };
  const hatalar = Array.isArray(sonuc.hatalar) ? sonuc.hatalar : [];
  if (hatalar.length) {
    await log.uyari("ANALYTICS", "Kısmi analytics hatası: " + hatalar.map((h) => h.adim + " → " + h.hata).join(" | "), { jobId: job.id });
  }
  if (sonuc.changed || secenekler.force || secenekler.forceWrite) {
    await analyticsSonucunuJobaYaz(job, sonuc);
  }
  const pencereler = sonuc.fetchedAnalytics || [];
  if (sonuc.changed) {
    await log.basari("ANALYTICS", `Growth analytics güncellendi: ${pencereler.join(", ") || "retention"}${sonuc.fetchedRetention ? " + retention" : ""}`, { jobId: job.id });
  } else if (!secenekler.sessiz) {
    await log.bilgi("ANALYTICS", "Growth analytics güncel: " + (sonuc.skippedReason || "çekilecek yeni pencere yok"), { jobId: job.id });
  }
  if (!sonuc.changed && hatalar.length) {
    return { ok: false, hata: hatalar[0].adim + " → " + hatalar[0].hata, hatalar };
  }
  return { ok: true, changed: !!sonuc.changed, fetchedAnalytics: pencereler, fetchedRetention: !!sonuc.fetchedRetention, skippedReason: sonuc.skippedReason || null, hatalar };
}

// Otomatik tarama beklemesi growth-analytics.js'te (saf, test edilebilir). Elle "Analytics cek"
// bu beklemeye takilmaz.
async function analyticsTara(jobs) {
  const adaylar = (Array.isArray(jobs) ? jobs : [])
    .filter(analyticsJobUygunMu)
    .filter((j) => analyticsTaramaZamaniGeldiMi(j))
    .slice(0, 3);
  for (const j of adaylar) {
    let basarili = false;
    try {
      const r = await analyticsGuncelle(j, { sessiz: true });
      basarili = !!r.ok;
      if (!r.ok) await log.uyari("ANALYTICS", r.hata, { jobId: j.id });
    } catch (e) {
      await log.uyari("ANALYTICS", "otomatik analytics kontrolü atlandı: " + String(e && e.message || e), { jobId: j.id });
    }
    j.growth_analytics_denendi = new Date().toISOString();
    j.growth_analytics_hata_sayisi = basarili ? 0 : Math.min(8, (Number(j.growth_analytics_hata_sayisi) || 0) + 1);
    await state.kaydet(j);
  }
}

// Operatör aksiyonu → akışı ilerlet. TEK GİRİŞ NOKTASI.
//
// Duraklatma bayrağını burada kaldırmak şart: reload sonrası fren çekili gelir ve eskiden onu
// yalnızca "Devam ettir" düğmesi bırakıyordu. Operatör konu seçip, onay verip, başlık seçip
// hiçbir şeyin olmadığını görüyordu — iş doğru duruma geçmiş ama alarm tik'i her seferinde
// duraksatildi kontrolünden geri dönüyordu. Hangi mesajların "ilerletici" sayıldığı
// sozlesme.js ILERLETEN_MESAJLAR listesinde; test/yasam.test.js sapmayı yakalar.
//
// Fren SADECE aksiyon gerçekten kabul edildiğinde bırakılır: reddedilen bir istek (yanlış durum,
// meşgul akış) tik çağırmaz, dolayısıyla buradan da geçmez.
async function ilerlet() {
  await yasam.devamEt();
  return tik();
}

// Popup/dashboard'dan ve Claude köprüsünden (lib/mcp-kopru.js) gelen komutlar. Tek işleyici:
// Claude'un yapabildiği her şey operatörün düğmeleriyle aynı kurallardan geçer.
// Akış kaydında kimin karar verdiği: köprüden gelen mesaja kaynak "claude" eklenir
// (lib/mcp-kopru.js); dashboard/popup hiç eklemez.
const kararVeren = (msg) => (msg && msg.kaynak === "claude" ? "Claude" : "operatör");

function mesajIsle(msg, sendResponse) {
  // `return true` ile kanal açık tutuluyor; buradaki async gövde bir yerde patlarsa sendResponse
  // hiç çağrılmaz ve çağıran taraf (dashboard/iş ekranı) sonsuza kadar bekler. Üst seviye catch
  // her koşulda bir cevap döndürmeyi garanti eder.
  let cevaplandi = false;
  // Fren MERKEZÎ olarak burada bırakılır: aksiyon gerçekten KABUL edildiyse (ok) ve tipi
  // pipeline'ı ilerletiyorsa. Dalların tek tek ilerlet() çağırmayı unutması ya da yeni bir
  // aksiyon eklenirken atlanması sistemi bir daha sessizce kilitlemesin — reddedilen istek
  // (yanlış durum, meşgul akış) ok:false döndüğü için freni bırakmaz.
  const cevapla = (c) => {
    if (cevaplandi) return;
    cevaplandi = true;
    if (c && c.ok && ILERLETEN_MESAJLAR.includes(msg.tip)) yasam.devamEt().catch(() => {});
    sendResponse(c);
  };
  (async () => {
    if (msg.tip === "konuEkle") {
      // Kanal profili (ayarlar.json + promptlar) yeni iş AÇILIRKEN diskten tazelenir: eskiden yalnız
      // kurulum/başlangıçta ve dashboard "Yenile" ile okunuyordu, prompt değişince yeni işler eski
      // profili kullanıyordu (2026-10-18). Okunamazsa önbellek sürer, uyarı düşer.
      await kanalProfiliniTazele();
      const job = await state.jobEkle(msg.konu, { testModu: !!msg.testModu });
      cevapla({ ok: true, id: job.id });
      ilerlet();
    } else if (msg.tip === "tik") {
      await ilerlet();
      cevapla({ ok: true });
    } else if (msg.tip === "saglikKontrol") {
      // Sağlayıcı canary'leri: KREDİ HARCAMAZ, içerik üretmez. Hepsi paralel koşar.
      try {
        const r = await saglik.hepsiniKontrolEt();
        const kirik = r.sonuclar.filter((s) => !s.ok);
        if (kirik.length) {
          await log.uyari("saglik", `${kirik.length} sağlayıcı sorunlu: ` + kirik.map((s) => `${s.ad} (${s.tani})`).join(" · "));
        } else {
          await log.basari("saglik", `tüm sağlayıcılar hazır (${Math.round(r.sure / 1000)} sn)`);
        }
        cevapla({ ok: true, ...r });
      } catch (e) {
        cevapla({ ok: false, hata: String((e && e.message) || e) });
      }
    } else if (msg.tip === "gecmisiTemizle") {
      const silinenler = await state.bitmisleriSil(SONLANDIRILMIS_DURUMLARI); // HATA'ya dokunmaz
      cevapla({ ok: true, silinen: silinenler.length });
    } else if (msg.tip === "yenidenDene") {
      // Hataya düşen işi kaldığı adımdan devam ettir. Üretilmiş içerik (senaryo, görseller,
      // ses task'ı) korunur — baştan başlamaz, kredi/emek boşa gitmez.
      const j = await state.bul(msg.id);
      if (j) {
        const hedef = j.hata_durum || "SIRADA";
        j.durum = hedef;
        j.deneme = 0;
        j.buyukDeneme = 0;
        j.hata = null;
        j.oturumBildirildi = false;
        j.ses_belirsiz = false;
        j.op_belirsiz = false;
        delete j.op;
        // Zaman aşımı task'ı GEÇERSİZ KILMAZ: GenAIPro yoğunken ses 30 dk'dan sonra da bitiyor
        // ve kredi çoktan harcanmış oluyor. Eskiden ↻ task'ı silip yeni seslendirme başlatıyordu —
        // biten sesi çöpe atıp krediyi ikinci kez yakıyordu. Artık ↻ aynı task'ı beklemeye döner.
        // Task'ın gerçekten öldüğü (404 / failed) tik() içinde KANITLA temizleniyor.
        if (j.ses_zaman_asimi) {
          delete j.ses_bekleme_sonu;
          delete j.ses_zaman_asimi;
          await log.bilgi("SESLENDIRME", "aynı ses görevi yeniden bekleniyor — yeni seslendirme başlatılmadı, kredi harcanmaz", { jobId: j.id });
        }
        await state.kaydet(j);
        await log.bilgi(hedef, `${kararVeren(msg)} yeniden denedi`, { jobId: j.id });
        cevapla({ ok: true, durum: hedef });
        ilerlet();
      } else cevapla({ ok: false, hata: "iş bulunamadı" });
    } else if (msg.tip === "konuSec") {
      // Operatör 15 fikirden birini seçti → işe yaz, senaryo adımına doğru ilerlet.
      const j = await state.bul(msg.id);
      if (j && j.konu_onerileri && j.konu_onerileri[msg.indeks]) {
        j.secilen_konu = j.konu_onerileri[msg.indeks];
        await state.onerileriEkle([j.secilen_konu.baslik || j.secilen_konu], state.jobKanalId(j));
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_KONU", `${kararVeren(msg)} seçti: ` + String(j.secilen_konu.baslik || "").slice(0, 90), { jobId: j.id });
        cevapla({ ok: true, secilen: j.secilen_konu });
        ilerlet();
      } else cevapla({ ok: false, hata: "fikir bulunamadı" });
    } else if (msg.tip === "baslikSec") {
      // Ekran artık başlık METNİ değil İNDEKS gönderir: öneriler {baslikDe, baslikEn, kapaklar[]}
      // nesneleri olduğundan metinden geri eşleme kapak yazılarını kaybediyordu.
      const j = await state.bul(msg.id);
      const oneriler = Array.isArray(j && j.baslik_onerileri) ? j.baslik_onerileri : [];
      const indeksler = Array.isArray(msg.indeksler)
        ? [...new Set(msg.indeksler.map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < oneriler.length)
        : null;
      if (j && j.durum === "ONAY_BEKLIYOR_BASLIK" && indeksler && indeksler.length === BASLIK_SECIM_ADEDI) {
        // VERİLEN SIRA korunur: ilk indeks A, ikinci B, üçüncü C. Numara sırasına dizmek A'yı
        // hep en küçük numaraya veriyordu; karşı çerçeveli başlığı A yapmak imkânsızdı.
        j.secilen_basliklar = indeksler.map((i) => oneriler[i]);
        // İsteğe bağlı serbest A başlığı: paket kurulurken (package-step.onayla) A'nın yerine geçer.
        const aBasligi = String(msg.aBasligi || "").trim().slice(0, 160);
        if (aBasligi) j.baslik_ozel = aBasligi; else delete j.baslik_ozel;
        // Serbest A kapak yazıları: serbest başlıkla kapak yazıları eski öneriden kalıyordu.
        const aKapaklar = [msg.aKapak1, msg.aKapak2].map((x) => String(x || "").trim().slice(0, 80));
        if (aKapaklar.some(Boolean)) j.baslik_ozel_kapaklar = aKapaklar; else delete j.baslik_ozel_kapaklar;
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_BASLIK", `${kararVeren(msg)} A/B/C seçti: ${String(j.secilen_basliklar[0].baslikDe || "").slice(0, 60)}…`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: `tam ${BASLIK_SECIM_ADEDI} başlık seçilmeli (A/B/C)` });
    } else if (msg.tip === "onayVer") {
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "ONAY_BEKLIYOR_TARAMA") {
        cevapla({ ok: false, hata: "video tarama onayı beklenmiyor" });
      } else {
        j.elleOnay = true;
        await state.kaydet(j);
        await log.basari(j.durum, `${kararVeren(msg)} onayladı`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      }
    } else if (msg.tip === "geminiOnayla") {
      // Operatör Gemini raporunu inceledi, "devam et" dedi.
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "GEMINI_ONAY_BEKLIYOR") { cevapla({ ok: false, hata: "bekleyen Gemini onayı yok" }); return; }
      j.elleOnay = true;
      await state.kaydet(j);
      await log.basari("GEMINI_ONAY_BEKLIYOR", `${kararVeren(msg)} onayladı — kalite notu kaydedildi, devam`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "geminiDuzelt") {
      // Operatör "düzelt" dedi — Claude'a aynı sohbette Gemini notu gönderilip senaryo yeniden
      // yazdırılır. Düzeltmenin KENDİSİ burada çalışmaz: yalnızca durum değiştirilir, tik tetiklenir.
      //
      // claude.senaryoDuzelt dakikalarca sürüyor. Mesaj handler'ında koşturulduğunda mimarinin
      // "worker her an ölebilir" ilkesi çiğneniyordu: worker ölürse `duzeltiliyor` bayrağı
      // storage'da sonsuza dek takılı kalıyor ve "düzelt" düğmesi o iş için hep reddediyordu;
      // ayrıca uzun pencerede operatör "devam et" derse sonuç senaryoyu ezip akışı geri sarıyordu.
      // Durum makinesine taşınınca üçü de kendiliğinden çözülür: retry/soğuma mekanizması
      // devreye girer, worker ölümünde sonraki tik kaldığı yerden devam eder (Claude tekrarı
      // kredi değil zaman maliyeti) ve durum SENARYO_DUZELTILIYOR olduğu için başka hiçbir
      // adım araya giremez.
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "GEMINI_ONAY_BEKLIYOR") { cevapla({ ok: false, hata: "bekleyen Gemini onayı yok" }); return; }
      j.durum = "SENARYO_DUZELTILIYOR";
      j.deneme = 0;
      j.buyukDeneme = 0;
      j.hata = null;
      await state.kaydet(j);
      const duzeltSaglayici = await saglayici.saglayiciAl("senaryo");
      await log.bilgi("SENARYO_DUZELTILIYOR", `düzeltme kuyruğa alındı — ${saglayici.saglayiciEtiketi(duzeltSaglayici)}'ye gönderiliyor`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "konuYenile") {
      // "↻ Farklı fikirler": öncekilerden farklı 15 yeni fikir iste. Şimdiye dek gösterilen tüm
      // başlıkları biriktirip (job.gosterilen_konular) Claude'a yasaklat → tekrar gelmesin.
      try {
        const oneriler = await topicStep.yenile(msg.id, adimRuntime);
        cevapla({ ok: true, oneriler });
      } catch (e) {
        await log.hata("ONAY_BEKLIYOR_KONU", "yenileme hatası: " + String(e && e.message || e), { jobId: msg.id });
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "kredi") {
      try { cevapla({ ok: true, kalan: await ses.kredi() }); }
      catch (e) { cevapla({ ok: false, hata: String(e && e.message || e) }); }
    } else if (msg.tip === "analyticsCek") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      cevapla(await analyticsGuncelle(j, { force: !!msg.force, forceWrite: !!msg.force }));
    } else if (msg.tip === "jobBitir") {
      // İş bitmese bile TAMAM say: sonuç başka yoldan alındı ya da operatör kalan adımları
      // istemiyor. Medya ve metinler korunur, akış bir daha dokunmaz.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (j.durum === "TAMAM" || j.durum === "IPTAL") { cevapla({ ok: false, hata: "iş zaten bitmiş" }); return; }
      if (calisiyor.has(j.id)) {
        // Bir adım şu an bu işi elinde tutuyor (ör. ses yoklaması): doğrudan yazarsak
        // adımın sonundaki kayıt durumumuzu ezer. Bayrak bırakılır; tik, adım biter bitmez bitirir.
        j.bitir_istendi = true;
        await state.kaydet(j);
        cevapla({ ok: true, beklemede: true });
        return;
      }
      await isiBitir(j, kararVeren(msg));
      cevapla({ ok: true });
    } else if (msg.tip === "jobIptal") {
      const j = await state.bul(msg.id);
      if (j?.kod_plan || j?.kod_render) {
        if (calisiyor.has(j.id)) { cevapla({ ok: false, hata: "iş şu an çalışıyor; birazdan tekrar dene" }); return; }
        calisiyor.add(j.id);
        try { await uretici.iptal(j); await state.sil(msg.id); }
        finally { calisiyor.delete(j.id); }
      } else {
      await state.sil(msg.id);
      }
      cevapla({ ok: true });
    } else if (msg.tip === "ayarPatch") {
      // Ekranlar yalnızca DEĞİŞEN ayarları gönderir; state.ayarPatch tek kuyruktan geçirip
      // alan bazlı birleştirir. Ekranların nesneyi kendileri kurup yazması, birbirlerinin
      // (ve Prompt Merkezi'nin) alanlarını siliyordu.
      const yama = msg.yama;
      if (!yama || typeof yama !== "object" || Array.isArray(yama)) {
        cevapla({ ok: false, hata: "ayarPatch: yama nesnesi gerekli" });
        return;
      }
      await state.ayarPatch(yama);
      // Bağlantılar "Kaydet" (kanalaYaz): kanal bölümleri aktif kanalın diskine de yazılır. Yazılmasa
      // diskten gelen profil (önbellek) yerel değeri ezer ve kayıt etkisiz görünürdü. Disk kopyası
      // önbellek + yamadan kurulur: yalnız değiştirilen alanlar değişir, diskteki diğerleri korunur.
      let kanalUyari;
      if (msg.kanalaYaz) {
        try {
          const aktif = await kanalIstemci.aktifKanal();
          const bolumler = kanalBolumleri(yama);
          if (aktif && Object.keys(bolumler).length) {
            const ham = await state.hamAyarlar();
            const onbellek = ham && ham.kanalOnbellek && typeof ham.kanalOnbellek === "object" ? ham.kanalOnbellek : {};
            const disk = {};
            for (const [alan, deger] of Object.entries(bolumler)) disk[alan] = birlestir(onbellek[alan], deger);
            await kanalIstemci.profilKaydet(aktif, disk);
          }
        } catch (e) {
          kanalUyari = "kanal diskine yazılamadı: " + String((e && e.message) || e);
          await log.uyari("KANAL", kanalUyari);
        }
      }
      // Dashboard'da girilen anahtar diske de yazılır (tek kaynak disk). Hata kaydı engellemez:
      // anahtar önbellekte durur, operatör uyarıyı görür.
      let anahtarUyari;
      if (anahtarlar.yamadaGizliVar(yama)) {
        try { await anahtarlar.diskeYaz(yama); }
        catch (e) {
          anahtarUyari = "anahtar diske yazılamadı: " + String((e && e.message) || e);
          await log.uyari("ANAHTAR", anahtarUyari);
        }
      }
      cevapla({ ok: true, anahtarUyari, kanalUyari });
    } else if (msg.tip === "onerileriTemizle") {
      // Kanal değişiminde çağrılıyor. İşlerin kendi gosterilen_konular listesine
      // DOKUNULMUYOR: onlar o işin geçmişi, kanalla ilgisi yok.
      const adet = await state.onerileriTemizle();
      await log.bilgi("SIRADA", `önerilmiş konu listesi temizlendi (${adet} başlık) — yeni kanal için temiz sayfa`, {});
      cevapla({ ok: true, adet });
    } else if (msg.tip === "kanalListe") {
      // Helper kapalıysa liste boş döner — hata değil, bilgi eksikliği (capcutKatalog ile aynı desen).
      try {
        cevapla({ ok: true, kanallar: await kanalIstemci.listele(), aktif: await kanalIstemci.aktifKanal() });
      } catch (e) {
        cevapla({ ok: true, kanallar: [], aktif: await kanalIstemci.aktifKanal(), hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "kanalYukle") {
      // Diskten oku. Hata BURADA yutulmaz: operatör "yükle"ye bastıysa sonucu görmeli,
      // yoksa klasörde yaptığı düzenlemenin neden etki etmediği görünmez kalır.
      try {
        if (msg.kanal) await kanalIstemci.aktifKanalSec(msg.kanal);
        const profil = await kanalIstemci.profilYenile(msg.kanal);
        try { await anahtarlar.senkronEt(msg.kanal); } catch (e) { /* uyarısını kendi yazar */ }
        cevapla({ ok: true, alanlar: Object.keys(profil.format || {}).length, promptlar: Object.keys(profil.promptlar || {}).length });
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "mcpAnaliz") {
      // MCP "analiz" aracı: YouTube Analytics/Data/Reporting API, yalnız okuma. Rakam döner, jeton dönmez.
      // Tutma düşüşleri, videoya bağlı işin kelime zamanlarıyla cümleye eşlenir.
      try {
        const kelimeZamanlari = async (videoId, baslik) => {
          const is = (await state.tumJoblar()).find((x) => x.youtube_video_id === videoId);
          if (is && Array.isArray(is.kelime_zamanlari) && is.kelime_zamanlari.length) return is.kelime_zamanlari;
          // İş uzantıdan temizlendiyse (ya da video kimliği hiç eşlenmediyse) diskteki arşivde
          // başlıkla eşlenir; A/B/C varyantları da sayılır (yayındaki başlık kazanan varyant olabilir).
          if (!baslik) return null;
          try {
            const kanal = await kanalIstemci.aktifKanal();
            const n = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
            const hedef = n(baslik);
            const ad = (await kanalIstemci.gecmisAl(kanal)).find((d) => d.kelime_zamanlari_var
              && [d.baslik, d.konu, ...(d.baslik_paketleri || []).map((p) => p.baslik)].some((t) => t && n(t) === hedef));
            return ad ? await kanalIstemci.isKelimeZamanlariAl(kanal, ad.arsiv_klasor) : null;
          } catch (e) { return null; }
        };
        const sonuc = await analizMotoru.analiz({ tur: msg.tur, videoId: msg.videoId, pencere: msg.pencere, taze: !!msg.taze }, {
          analytics: youtubeAnalytics.googleAnalyticsClient(), data: youtubeAnalytics.youtubeDataClient(),
          reporting: youtubeAnalytics.youtubeReportingClient(), reachJobId: () => reachJobIdAl(), kelimeZamanlari,
          onbellekAnahtari: await kanalIstemci.aktifKanal(),
        });
        cevapla({ ok: true, sonuc });
      } catch (e) {
        cevapla({ ok: false, hata: String((e && e.message) || e) });
      }
    } else if (msg.tip === "mcpProfilYenile") {
      // MCP profil_yenile: diskteki kanal profilini yükle (dashboard "yükle" ile aynı); is_id
      // verilirse işin sabitlenmiş profilini de canlıya çek. İş adım çalıştırırken değiştirilmez:
      // adım eski snapshot'la kaydedip yenisini ezerdi.
      try {
        const profil = await kanalIstemci.profilYenile();
        const cevap = { ok: true, kanal: await kanalIstemci.aktifKanal(), alanlar: Object.keys(profil.format || {}).length, promptlar: Object.keys(profil.promptlar || {}).length };
        if (msg.id) {
          const j = await state.bul(msg.id);
          if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
          if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "iş şu an bir adım çalıştırıyor; bitince tekrar dene" }); return; }
          const r = await state.jobProfiliniTazele(j);
          if (r.degisti) {
            await state.kaydet(j);
            await log.bilgi(j.durum, "kanal profili diskten tazelendi; sonraki adımlar yeni kuralları kullanır", { jobId: j.id });
          }
          cevap.is_profili = r.degisti ? "güncellendi" : "değişmedi: " + r.sebep;
        }
        cevapla(cevap);
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "kanalKaydet") {
      try {
        const dizin = await kanalIstemci.profilKaydet(msg.kanal, msg.ayarlar || {});
        await log.bilgi("SIRADA", "kanal profili diske yazıldı: " + dizin, {});
        cevapla({ ok: true, dizin });
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "jobPatch") {
      // İş düzenleme ekranı yalnızca DEĞİŞEN alanları gönderir. Burada state.kaydet() üzerinden
      // yazıyoruz ki arka planın bu arada güncellediği alanlar (durum, ses_task_id...)
      // ekranın elindeki bayat kopyayla ezilmesin. Kurallar jobDuzenlemesiUygula() içinde:
      // diskten gelen (Claude Code) düzenlemeler de AYNI kurallardan geçer.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const r = jobDuzenlemesiUygula(j, msg.degisiklikler || {});
      if (!r.ok) { cevapla({ ok: false, hata: r.hata }); return; }
      await state.kaydet(j);
      await log.bilgi(j.durum, "iş ekranından düzenlendi: " + r.yazilan.join(", "), { jobId: j.id });
      cevapla({ ok: true, yazilan: r.yazilan });
    } else if (msg.tip === "mcpDuzenle") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const cozum = diskDuzenleme.duzenlemeyiCoz(msg.icerik, j);
      if (!cozum.ok) { cevapla({ ok: false, hata: cozum.hata }); return; }
      if (cozum.iceAktar) { cevapla({ ok: false, hata: "gorsel_ice_aktar yalnız iş klasörüne bırakılan duzenle.json ile yapılır (dosyalar ice-aktar/ klasöründen okunur)" }); return; }
      // Sahne planı (kod üretici kanalı) ÖNCE derlenir: derlenmeyen taslak hiçbir şeyi değiştirmez.
      let planSonucu = null;
      if (cozum.sahnePlani) {
        planSonucu = await sahnePlaniUygula(j, cozum.sahnePlani);
        if (!planSonucu.ok) { cevapla({ ok: false, mesgul: !!planSonucu.mesgul, hata: planSonucu.hata, derleme_hatalari: planSonucu.hatalar }); return; }
      }
      let r = { ok: true };
      if (Object.keys(cozum.degisiklikler).length) {
        r = jobDuzenlemesiUygula(j, cozum.degisiklikler, { bayatIsaretleme: cozum.bayatIsaretleme });
        if (!r.ok) { cevapla({ ok: false, mesgul: !!r.mesgul, hata: r.hata || "akış bu iş üzerinde çalışıyor; birazdan tekrar dene" }); return; }
      }
      await state.kaydet(j);
      const ozet = cozum.ozet.join(" · ") + (planSonucu ? ` · ${planSonucu.not}` : "") + (cozum.not ? ` — not: ${cozum.not}` : "");
      const bayat = cozum.bayatIsaretleme === false ? 0 : (r.degisenPromptlar || []).length;
      await log.basari(j.durum, "Claude düzenledi: " + ozet + (bayat ? ` · ${bayat} görsel bayat işaretlendi` : cozum.bayatIsaretleme === false && (r.degisenPromptlar || []).length ? ` · ${r.degisenPromptlar.length} prompt değişti, mevcut kareler kabul edildi` : ""), { jobId: j.id });
      cevapla({ ok: true, ozet, bayat_gorsel: bayat, kabul_edilen_kare: cozum.bayatIsaretleme === false ? (r.degisenPromptlar || []).length : 0,
        sahne_plani: planSonucu ? { uyarilar: planSonucu.uyarilar, sonraki: planSonucu.sonraki } : undefined });
    } else if (msg.tip === "artifactYenile") {
      // Kullanıcı "Buradan yeniden üret" dedi: iş ilgili duruma geri atılır,
      // stale flag'ler temizlenir. Kredi harcayan adımlar yine onay kapısından geçer.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const dan = String(msg.dan || "");
      const hedefDurum = ARTIFACT_YENILE_DURUM[dan];
      if (!hedefDurum) { cevapla({ ok: false, hata: "bilinmeyen artifact: " + dan }); return; }
      if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" }); return; }
      // Hedef bu işin akışında yoksa (araştırmasız kanalda "research", Shorts alt işinde senaryo)
      // durum atanır, sonraki tik "tanınmayan durum" ile HATA'ya çeker; yenidenDene aynı duruma
      // dönüp yine HATA verir. adimaDon ile aynı kapı.
      if (!hedefAkistaMi(j, hedefDurum)) {
        cevapla({ ok: false, hata: "bu iş akışında o adım yok: " + dan + " (" + hedefDurum + ")" });
        return;
      }
      // Açıklama bölümleri SRT'den çıkarır; sesten önceki bir işi ACIKLAMA'ya atmak seslendirmeyi
      // atlatırdı (MCP aciklama_yenile, 2026-10-26).
      if (dan === "aciklama" && !altyaziyaDonulebilir(j)) {
        cevapla({ ok: false, hata: "ses ve altyazı hazır olmadan açıklama yeniden üretilemez" });
        return;
      }

      // Artifact-özel sıfırlama.
      if (dan === "ses") {
        delete j.ses_task_id; delete j.ses_url; delete j.altyazi_srt; delete j.altyazi_url;
        delete j.ses_bekleme_sonu; delete j.altyazi_bekleme_sonu; delete j.altyazi_kurtarma_sonu; delete j.ses_zaman_asimi; delete j.altyazi_istendi; delete j.altyazi_son_istek;
        delete j.kelime_zamanlari;
        delete j.altyazi_kaynak_mod;
        delete j.anlatim;
        // Ses değişecek → render önbelleği geçersiz.
        montajTuruYenile(j);
        j.final_video = null;
      } else if (dan === "mp4") {
        j.final_video = null;
        // "Videoyu yeniden üret" = sahne planını da tazele. ↺ (montajaDon) ise önbelleği
        // korur — o yol hızlı yeniden kurma içindir. Eşleştirmeyi beğenmediyse kullanıcının
        // yeni bir plan isteyebileceği yol burasıdır.
        delete j.scene_plan;
      } else if (dan === "gemini") {
        j.gemini_notu = null; j.gemini_karar = null;
      } else if (dan === "baslik") {
        j.baslik_onerileri = null; j.baslik_paketleri = null;
        delete j.secilen_basliklar;
      } else if (dan === "aciklama") {
        // Açıklama SRT'den bölüm çıkarır; ses/altyazı korunur, yalnızca metin yeniden yazılır.
        delete j.aciklama; delete j.bolumler;
      }

      // STALE FLAG'LERİ BURADA TEMİZLEME — yalnızca başarılı uretildi() temizler.
      // Erken temizlemek: "ses stale=false" ama GenAIPro hata → eski blob, yanlış metadata.
      j.durum = hedefDurum;
      j.hata = null;
      j.onayIstendi = false;
      await state.kaydet(j);
      await log.bilgi(dan, `yeniden üretim başlatıldı: ${dan} → ${hedefDurum}`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "renderIptal") {
      // Süren kod render'ını yarıda kes (kredisiz; ses ve plan korunur).
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (j.durum === "KOD_RENDER" || j.kod_render?.asama && j.kod_render.asama !== "bitti") {
        if (calisiyor.has(j.id)) { cevapla({ ok: false, hata: "render adımı işleniyor; birazdan tekrar dene" }); return; }
        calisiyor.add(j.id);
        try {
          await uretici.iptal(j);
          kodRenderTemizle(j);
          j.durum = "HATA";
          j.hata_durum = "KOD_RENDER";
          j.hata = "Render operatörce durduruldu. Yeniden dene ile aynı planı render edebilirsin.";
          delete j.sonrakiKontrol;
          await state.kaydet(j);
          cevapla({ ok: true });
        } catch (e) { cevapla({ ok: false, hata: String(e.message || e) }); }
        finally { calisiyor.delete(j.id); }
        return;
      }
      cevapla({ ok: false, hata: "render sürmüyor" });
    } else if (msg.tip === "sesTaskAta") {
      // Kurtarma: iş eski davranışla task'ı silmişse ya da ses GenAIPro'da elle üretildiyse,
      // var olan task id'si işe bağlanır. Kredi harcamaz; ses ve altyazı aynı task'tan çekilir.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const taskId = String(msg.taskId || "").trim();
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(taskId)) { cevapla({ ok: false, hata: "geçersiz task id" }); return; }
      if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" }); return; }
      j.ses_task_id = taskId;
      delete j.ses_url; delete j.ses_bekleme_sonu; delete j.ses_zaman_asimi;
      delete j.altyazi_istendi; delete j.altyazi_son_istek; delete j.altyazi_bekleme_sonu;
      delete j.kelime_zamanlari; delete j.altyazi_srt; delete j.altyazi_url;
      j.durum = "SESLENDIRME";
      j.hata = null; j.hata_durum = null;
      j.deneme = 0; j.buyukDeneme = 0;
      j.ses_belirsiz = false; j.op_belirsiz = false; delete j.op;
      await state.kaydet(j);
      await log.bilgi("SESLENDIRME", `var olan ses görevi işe bağlandı (task ${taskId}) — kredi harcanmaz`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "adimaDon") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const hedef = String(msg.hedef || "");
      if (!hedef) { cevapla({ ok: false, hata: "adimaDon: hedef gerekli" }); return; }
      if (calisiyor.has(j.id) || (montajMesgul(j) && j.durum !== "KOD_RENDER")) {
        cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" });
        return;
      }
      if (hedef === "ONAY_BEKLIYOR_VIDEO" && !altyaziyaDonulebilir(j)) {
        cevapla({ ok: false, hata: "ses ve altyazı hazır olmadan montaj onayına dönülemez" });
        return;
      }
      // Hedef bu işin akışında yoksa (Shorts alt işi için SENARYO, araştırmasız kanalda ARASTIRMA)
      // durum atanır, sonraki tik "tanınmayan durum" ile HATA'ya çeker ve yenidenDene aynı
      // duruma dönüp yine HATA verirdi.
      if (!hedefAkistaMi(j, hedef)) {
        cevapla({ ok: false, hata: "bu iş akışında o adım yok: " + hedef });
        return;
      }
      try {
        calisiyor.add(j.id);
        if (j.durum === "KOD_RENDER" || j.kod_render?.baslatildi) await uretici.iptal(j);
        const maliyet = adimaDon(j, hedef, artifact);
        await state.kaydet(j);
        await log.bilgi("adimaDon", `${hedef} adımına döndü (maliyet: ${maliyet})`, { jobId: j.id });
        cevapla({ ok: true, maliyet });
        ilerlet();
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      } finally { calisiyor.delete(j.id); }
    } else if (msg.tip === "_kelimeSubtitleTestYeniTask") {
      // DEBUG/PROBE — kısa yeni task oluşturur; kredi harcar. UI'dan çağrılmaz.
      await log.bilgi("TEST", "GenAIPro subtitle timing probe yeni task ile başlatıldı");
      const sonuc = await ses.kelimeSubtitleTestYeniTask();
      cevapla(sonuc);
    } else {
      cevapla({ ok: false, hata: "bilinmeyen mesaj tipi" });
    }
  })().catch((e) => {
    // Buraya düşmek bir hata değil, hatanın YUTULMAMASI demek: çağıran taraf beklemede kalmasın.
    console.error("[YT Pipeline] mesaj işlenemedi:", msg && msg.tip, e);
    cevapla({ ok: false, hata: String((e && e.message) || e) });
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  mesajIsle(msg, sendResponse);
  return true;
});

// --- Claude Code köprüsü -------------------------------------------------------------------
// Komutlar yerel yardımcının kuyruğundan alınır, mesajIsle'den geçer, sonuç geri yazılır.
const mcpKoprusu = mcpKopru.kopruKur({
  al: async (bekleMs = 0) => {
    const c = await helperCfg();
    const kanal = await kanalIstemci.aktifKanal().catch(() => "");
    // Uzun yoklamada istek bekleme süresi kadar açık kalır; zaman aşımı ondan uzun olmalı.
    return helperApi(c, "/mcp/uzanti/komutlar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kanal, bekleMs }),
    }, bekleMs + 10000, "köprü");
  },
  bildir: async (id, cevap) => {
    const c = await helperCfg();
    await helperApi(c, "/mcp/uzanti/sonuc", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, cevap }),
    }, 10000, "köprü");
  },
  calistir: (mesaj) => mcpKopru.komutCalistir(mesaj, {
    isle: (m) => new Promise((coz) => mesajIsle(m, coz)),
    tumJoblar: () => state.tumJoblar(),
    bul: (id) => state.bul(id),
    takilma: (j) => takilmaDurumu(j),
    loglar: () => log.oku(),
    duraklatildi: () => yasam.duraklatildiMi(),
    ekBilgi: async (j) => ({ kanal: state.jobKanalId(j) || (await kanalIstemci.aktifKanal()) || null, is_klasoru: kanalIstemci.isKlasorAdi(j),
      render_disi_indeksler: (j.gorsel_haric || []).map(Number) }),
  }),
});
mcpKoprusu.yokla();

// Akış bu iş üzerinde ŞU AN çalışıyor mu? Geri sarma/yeniden kurma aksiyonları bunu
// sormalı: süren bir tik varken job'u değiştirmek, tik'in elindeki eski nesnenin sonunda
// kaydedilip değişikliği EZMESİNE yol açıyor (state.kaydet yalnızca çağıranın tabanına göre
// diff yazdığı için, tik'in o tur içinde SET ettiği alanlar geri yazılıyor).
//
// MONTAJ_DURUMLARI tek başına yetmiyor: CapCut yolunda iş export_bekliyor'da SAATLERCE
// durabilir — orada akış meşgul değil, top operatörde. Aksi halde operatör kendi beklediği
// işi hiç geri saramazdı.
function montajMesgul(job) {
  if (!job) return false;
  if (calisiyor.has(job.id)) return true;
  if (job.durum === "KOD_RENDER") return true;
  return false;
}

// İŞ DÜZENLEME KURALLARI — dashboard (jobPatch mesajı) ve diskten düzenleme (Claude Code'un
// iş klasörüne bıraktığı duzenle.json) AYNI fonksiyondan geçer. İşi yerinde değiştirir,
// KAYDETMEZ. Dönen: { ok:true, yazilan, degisenPromptlar } | { ok:false, hata, mesgul? }.
// mesgul: kural ihlali değil, akış o an meşgul — diskten gelen düzenleme sonra yeniden denenir.
// Kod üretici kanalı: elle verilen sahne taslağını (Claude Code `duzenle` → sahne_plani /
// sahne_degistir) yardımcıdaki derleyiciden geçirip işe yazar. Derlenmeyen taslak YAZILMAZ;
// hata listesi çağırana döner. Yazılan taslak "elle" işaretlenir: plan adımı onu modele
// göndermeden derler. Video yeniden üretilmez — bunun için iş SAHNE_PLANI_YAZILIYOR'a döndürülür.
async function sahnePlaniUygula(j, taslak) {
  if (calisiyor.has(j.id)) return { ok: false, mesgul: true, hata: "akış bu iş üzerinde çalışıyor; birazdan tekrar dene" };
  if (j.durum === "KOD_RENDER" && j.kod_render && j.kod_render.baslatildi) {
    return { ok: false, mesgul: true, hata: "render sürüyor; bitince (ya da adima_don ile durdurunca) tekrar dene" };
  }
  if (!String(j.altyazi_srt || "").trim()) return { ok: false, hata: "sahne planı altyazı zamanlarına dayanır; bu işte henüz seslendirme/altyazı yok" };
  const kanalAd = state.jobKanalId(j);
  if (!kanalAd) return { ok: false, hata: "iş bir kanala bağlı değil" };
  let derleme;
  const zamanlama = kodPlan.zamanlamaKur(j.altyazi_srt, j.kelime_zamanlari, 0);
  try {
    derleme = await uretici.derle(j, kanalAd, taslak, zamanlama);
  } catch (e) {
    return { ok: false, hata: "sahne planı derlenemedi: " + String((e && e.message) || e) };
  }
  if (!derleme.ok) {
    const hatalar = derleme.hatalar || [];
    return { ok: false, hatalar, hata: `sahne planı reddedildi (${hatalar.length} hata): ` + hatalar.slice(0, 8).join(" · ") };
  }
  const o = derleme.ozet || {};
  j.kod_plan = {
    ...(j.kod_plan && typeof j.kod_plan === "object" ? j.kod_plan : {}),
    taslak, elle: true, hatalar: [], uyarilar: derleme.uyarilar || [],
    birimMetin: zamanlama.birimler.map((b) => b.metin), // ses yeniden alınırsa plan bu metinlerle taşınır
    ozet: { sure: o.sure, kare: o.kare, fps: o.fps, sahne: o.sahne, tipSayisi: o.tipSayisi, sesGecikme: o.sesGecikme },
    tarih: new Date().toISOString(),
  };
  artifact.uretildi(j, "sahnePlani", { altyaziRev: j.artifacts?.altyazi?.rev || 0, elle: true });
  delete j.kod_plan_onceki;
  kodRenderTemizle(j);
  j.elleOnay = false;
  j.onayIstendi = false;
  const sonraki = "adima_don SAHNE_PLANI_YAZILIYOR (plan modele gitmeden derlenir, video yeniden üretilir)";
  return { ok: true, uyarilar: derleme.uyarilar || [], sonraki,
    not: `sahne planı derlendi (${o.sahne || "?"} sahne, ${(derleme.uyarilar || []).length} uyarı) — video için ${sonraki}` };
}

function jobDuzenlemesiUygula(j, degisiklikler) {
  const eskiDegerler = {};
  const yazilan = [];
  for (const alan of JOB_PATCH_ALANLARI) {
    if (!Object.prototype.hasOwnProperty.call(degisiklikler, alan)) continue;
    eskiDegerler[alan] = j[alan];
    j[alan] = degisiklikler[alan];
    yazilan.push(alan);
  }
  if (!yazilan.length) return { ok: false, hata: "güncellenebilir alan yok" };
  if (yazilan.includes("senaryo")) artifact.senaryoRevGuncelle(j);
  if (yazilan.includes("gemini_notu")) artifact.duzenlendi(j, "gemini", j.gemini_notu);
  const degisen = yazilan.filter((alan) => JSON.stringify(eskiDegerler[alan]) !== JSON.stringify(j[alan]));
  artifact.invalidate(j, degisen);
  if (yazilan.includes("baslik")) {
    if (Array.isArray(j.baslik_paketleri) && j.baslik_paketleri[0]) j.baslik_paketleri[0].baslik = j.baslik;
    else if (j.durum === "ONAY_BEKLIYOR_BASLIK" || j.durum === "BASLIK_VE_PAKET") j.baslik_ozel = j.baslik;
  }
  return { ok: true, yazilan };
}

// --- Diskten düzenleme (Claude Code) ---------------------------------------

const DISK_DUZENLEME_ARALIK_MS = 10000;
let sonDiskDuzenlemeKontrol = 0;

async function diskDuzenlemeleriniUygula(tumu) {
  if (Date.now() - sonDiskDuzenlemeKontrol < DISK_DUZENLEME_ARALIK_MS) return;
  sonDiskDuzenlemeKontrol = Date.now();
  const aktif = await kanalIstemci.aktifKanal().catch(() => "");
  const kanallar = [...new Set([...(tumu || []).map((j) => state.jobKanalId(j)), aktif].filter(Boolean))];
  let tamListe = null;
  for (const kanal of kanallar) {
    let bekleyenler;
    try { bekleyenler = await kanalIstemci.duzenlemeleriAl(kanal); }
    catch (e) {
      if (!/fetch|ECONN|NetworkError|Load failed|bağlanılamadı/i.test(String((e && e.message) || e))) {
        await log.uyari("DUZENLEME", kanal + ": düzenlemeler okunamadı — " + String((e && e.message) || e));
      }
      continue;
    }
    for (const d of bekleyenler) {
      const eslesir = (x) => state.jobKanalId(x) === kanal && kanalIstemci.isKlasorAdi(x) === d.is;
      let j = (tumu || []).find(eslesir);
      if (!j) j = (tamListe || (tamListe = await state.tumJoblar())).find(eslesir);
      const bildir = (durum, mesaj) => kanalIstemci.duzenlemeSonucu(kanal, d.is, durum, mesaj, d.mtimeMs).catch(() => {});
      if (!j) { await bildir("reddedildi", "bu klasöre ait iş uzantıda bulunamadı"); continue; }
      if (d.hata) { await bildir("reddedildi", d.hata); continue; }
      const cozum = diskDuzenleme.duzenlemeyiCoz(d.icerik, j);
      if (!cozum.ok) { await bildir("reddedildi", cozum.hata); continue; }
      if (cozum.promptlariHazir || cozum.iceAktar) {
        await bildir("reddedildi", "görsel prompt ve görsel içe aktarma komutları kod animasyon hattında desteklenmiyor");
        continue;
      }
      let planNotu = "";
      if (cozum.sahnePlani) {
        const ps = await sahnePlaniUygula(j, cozum.sahnePlani);
        if (!ps.ok && ps.mesgul) continue;
        if (!ps.ok) { await bildir("reddedildi", ps.hata); continue; }
        planNotu = " · " + ps.not;
      }
      let r = { ok: true };
      if (Object.keys(cozum.degisiklikler).length) {
        r = jobDuzenlemesiUygula(j, cozum.degisiklikler);
        if (!r.ok) { await bildir("reddedildi", r.hata); continue; }
      }
      await state.kaydet(j);
      const ozet = cozum.ozet.join(" · ") + planNotu + (cozum.not ? ` — not: ${cozum.not}` : "");
      await bildir("uygulandi", ozet);
      await log.basari(j.durum, "Claude düzenledi (disk): " + ozet, { jobId: j.id });
    }
  }
}


// tikKilidi: tik() kendi kendini yeniden çağırmasın. RAM-only; worker ölünce sıfırlanır.
let tikKilidi = false;
// Bekleyen zincir handle'ı. Aynı anda EN FAZLA BİR tane olmalı: tik hem alarmdan hem
// zincirden çağrılıyor ve her ikisi de yeni zincir kurabilir. Handle tutulmazsa zincirler
// üst üste binip yoklama sıklığını katlıyor (bkz. tik() içindeki açıklama).
let zincirZamanlayici = null;
// calisiyor: işlem süresi boyunca hangi job'lar meşgul — mesaj handler'ları çakışmasın.
// Set<jobId>; worker ölünce boşalır (opBasla/opBitir kalıcı iz bırakır, bu değil).
const calisiyor = new Set();

// --- Kalıcı işlem kaydı (operation lease) ---
// `calisiyor` yalnızca RAM'de; MV3 worker'ı ölüp dirildiğinde kaybolur. Kredi harcayan bir
// isteği gönderdikten SONRA ama sonucu (task_id / URL) yazmadan ÖNCE worker ölürse, sonraki
// alarm aynı isteği tekrar gönderir ve kredi ikinci kez gider. Bunu önlemek için istekten önce
// job'a kalıcı bir iz bırakılır; iz duruyorsa işlem yarıda kalmış demektir.
//
// Yalnızca KREDİ HARCAYAN adımlar için kullanılır (GenAIPro). Claude web
// oturumu üzerinden çalıştığı için tekrar çağrılması para değil yalnızca zaman maliyeti.
async function opBasla(job, adim) {
  job.op = { adim, ts: Date.now() };
  await state.kaydet(job);
}

async function opBitir(job) {
  if (job.op) delete job.op;
}

// Tik başında çağrılır. Bu noktada `calisiyor` false olduğundan, duran bir iz ancak önceki
// worker'ın işlemi tamamlayamadan ölmesiyle oluşabilir. Sonucun yine de kaydedilmiş olduğuna
// dair kanıt varsa iz sessizce temizlenir; yoksa otomatik tekrar DURDURULUR ve operatör çağrılır.
async function opDogrula(job) {
  const op = job.op;
  if (!op) return false;
  const tamamlandiKaniti = orkestra.opTamamlandiMi(job);
  delete job.op;
  // İş zaten durdurulmuşsa daha açıklayıcı olan mevcut hatayı ezme.
  if (job.durum === "HATA") {
    await state.kaydet(job);
    return false;
  }
  if (tamamlandiKaniti) {
    await state.kaydet(job);
    return false;
  }
  job.deneme = 0;
  job.hata = `${op.adim} isteği gönderildikten sonra sonuç kaydedilemeden kesildi — sağlayıcıda başlamış ve kredi harcanmış olabilir. Kontrol edip yeniden dene.`;
  job.hata_durum = op.adim;
  job.op_belirsiz = true;
  job.durum = "HATA";
  await state.kaydet(job);
  await log.hata(op.adim, "yarıda kalan işlem — otomatik tekrar durduruldu (kredi korunuyor)", { jobId: job.id });
  return true;
}

// NOT: Otomatik medya temizliği KASITLI olarak yok. Tamamlanan işlerin görsel/ses blob'ları
// IndexedDB'de bırakılır ki "montajı yeniden kur" (↺) kredi harcamadan çalışabilsin.
// Temizlik yalnızca dashboard'daki "Biteni temizle" ile elle yapılır (gecmisiTemizle mesajı).

// "İşi bitir": kalan adımlar atlanır, iş TAMAM olur. final_video YOKSA analytics/growth kaydı
// zaten düşmez (ikisi de final_video şartı arıyor); dashboard "elle bitirildi" diye gösterir.
async function isiBitir(job, kim) {
  const onceki = job.durum;
  if (job.durum === "KOD_RENDER" || (job.kod_render?.baslatildi && job.kod_render.asama !== "bitti")) {
    await uretici.iptal(job);
    kodRenderTemizle(job);
  }
  delete job.bitir_istendi; delete job.op; delete job.render_izni; delete job.render_iptal;
  if (job.render_asama) job.render_asama = "tamam"; // export kuyruğunda görünmesin
  job.elle_bitirildi = { zaman: new Date().toISOString(), durum: onceki };
  job.hata = null; job.hata_durum = null; job.deneme = 0; job.buyukDeneme = 0;
  job.elleOnay = false; job.onayIstendi = false;
  job.durum = "TAMAM";
  job.guncellendi = new Date().toISOString();
  await state.kaydet(job);
  await log.basari(onceki, `${kim} işi bitirdi (${onceki} aşamasında) — kalan adımlar atlandı, medya korunuyor`, { jobId: job.id });
}

// Geri sarma hedefi (adimaDon / artifactYenile) işin iş akışında mı? Adıma eşlenmeyen durumlar
// (onay kapıları, HATA) ve akışı çözülemeyen iş (bayat profil önbelleği) engellenmez: kapı yanlış
// alarmla operatörün elini bağlamasın, asıl hata adım çalışınca görünür.
function hedefAkistaMi(j, hedefDurum) {
  const esleme = legacyState.durumEslemesi(hedefDurum);
  if (!esleme) return true;
  try { return workflowEngine.adimWorkflowtaMi(workflowEngine.workflowCoz(j), esleme.adim); }
  catch (e) { return true; }
}

// --- Takılma tespiti (2026-10-24) -------------------------------------------------------
// Uzantı yeniden yüklenince ya da Chrome açılınca akış freni çekili geliyor; worker ölünce
// yarıda kalan adım ancak sonraki tikte HATA'ya çekiliyor. MCP bekle bu sırada boşuna
// beklemesin diye isler/is_detay "takildi" ile sebebi söyler.
// Ölçü iş kaydı değil (guncellendi her kayıtta yazılmıyor), akışın işi en son ne zaman işlediği.
const WORKER_BASLANGICI = Date.now();
const adimBaslangici = new Map(); // jobId → ms: tik bu işin adımını şu an çalıştırıyor
const sonIslenme = new Map();     // jobId → ms: tik bu işin adımını en son bitirdi
const TAKILMA_MS = 5 * 60 * 1000;
const ADIM_UZUN_MS = 15 * 60 * 1000;

async function takilmaDurumu(j) {
  if (!j || BITMIS_DURUMLARI.includes(j.durum) || ONAY_DURUMLARI.has(j.durum)) return null;
  if (j.render_asama === "export_bekliyor") return null; // top operatörde (CapCut Export)
  const simdi = Date.now();
  const dk = (ms) => Math.round(ms / 60000);
  const bas = adimBaslangici.get(j.id);
  if (bas) return simdi - bas > ADIM_UZUN_MS ? { sebep: `adım ${dk(simdi - bas)} dk'dır sürüyor (${j.durum})`, dk: dk(simdi - bas) } : null;
  if (await yasam.duraklatildiMi() && !frendeSurebilirMi(j)) return { sebep: "akış duraklatılmış (uzantı yeniden yüklendi ya da Chrome açıldı) — ilerlet çağır" };
  // Sırada başka iş öndeyse bu iş beklemede, takılmış değil.
  const onde = state.aktifJobSec(await state.acikJoblar());
  if (!onde || onde.id !== j.id) return null;
  if (j.sonrakiKontrol && Number(j.sonrakiKontrol) > simdi) return null; // planlı bekleme (ses yoklaması, oran limiti)
  const gecen = simdi - (sonIslenme.get(j.id) || WORKER_BASLANGICI);
  if (gecen <= TAKILMA_MS) return null;
  return { sebep: `${dk(gecen)} dk'dır akış bu işe dokunmadı` + (j.op ? " (yarıda kalan işlem izi var; ilerlet ile HATA'ya çekilir)" : " — ilerlet çağır"), dk: dk(gecen) };
}

async function tik() {
  if (tikKilidi) return;
  tikKilidi = true;
  // Bekleyen zincir varsa iptal: ŞU AN çalışan tik onun yerine geçiyor.
  //
  // Bu satır olmadan zincirler ÜST ÜSTE BİNİYOR. Zincirleme eskiden yalnızca kısa ömürlü
  // aktif adımlarda vardı ve durum hızla değiştiği için kendiliğinden sönüyordu. Yoklama
  // beklemesi de zincirlenince (v0.31.35) durum dakikalarca SESLENDIRME'de kalıyor ve
  // 1 dakikalık alarmın her ateşlemesi PARALEL bir zincir daha doğuruyordu:
  // 4 dakika sonra dakikada 4 değil ~16 yoklama. Sağlayıcıyı boşuna dövüyordu.
  if (zincirZamanlayici) { clearTimeout(zincirZamanlayici); zincirZamanlayici = null; }
  let zincirle = false;
  let zincirMs = 250; // adımlar arası hızlı geçiş; poll beklemesinde bekleme süresine çekilir
  let aktifJobId = null;
  try {
    // Fren çekiliyse ZİNCİR de durur. Eskiden bu bayrağa yalnızca alarm bakıyordu; tik kendini
    // zincirlediği için duraklatma emri SÜREN bir akışı durdurmuyordu — "durdurdum" denen sistem
    // adım adım ilerlemeye devam ediyordu. ilerlet() freni önce bıraktığı için operatör
    // aksiyonları bu kapıdan etkilenmez. Kredisiz yoklama adımları frende de sürer (frendeSurebilirMi).
    const frende = await yasam.duraklatildiMi();
    if (frende && !(await frendeSurenIsVarMi())) return;
    // NOT: tamamlanan işlerin medyası artık OTOMATİK silinmiyor — re-montaj (↺) mümkün olsun diye
    // görseller/ses korunuyor. Temizlik yalnızca "Biteni temizle" ile (elle) yapılır.

    // Yalnız açık işler: bitmiş işler ayrı anahtarda (state.js) ve her tikte okunmaz.
    const tumu = await state.acikJoblar();
    await bildirim.rozetGuncelle(tumu);
    await bildirim.izleriBudama(tumu.map((j) => j.id));
    // Claude Code'un iş klasörlerine bıraktığı düzenlemeler. Adım çalışmadan ÖNCE: bu noktada
    // hiçbir adım işi elinde tutmuyor, düzenleme süren bir adımın kaydıyla ezilemez.
    try { await diskDuzenlemeleriniUygula(tumu); }
    catch (e) { await log.uyari("DUZENLEME", "diskten düzenleme okunamadı: " + String((e && e.message) || e)); }
    // "İşi bitir" bir adım sürerken istendiyse bayrak bırakılmıştı; hiçbir adım işi tutmuyorken
    // (tik başı) uygulanır. Liste yerinde güncellenir ki aktif iş seçimi bitmişi atlasın.
    for (const j of tumu) if (j.bitir_istendi && j.durum !== "TAMAM") await isiBitir(j, "operatör");
    // Aynı liste: aktifJob() depoyu ikinci kez okuyup her işi yeniden klonluyordu.
    const job = state.aktifJobSec(tumu);
    // Kapıdan sonra aktif iş değişmiş olabilir (düzenleme, isiBitir): frende yeniden bak.
    if (frende && !frendeSurebilirMi(job)) return;
    if (frende && !frendeBildirilen.has(job.id + job.durum)) {
      frendeBildirilen.add(job.id + job.durum);
      await log.bilgi(job.durum, "akış duraklatılmış; kredisiz adım sürüyor (yeni TTS yok)", { jobId: job.id });
    }
    if (!job) {
      // Boştayken: analitik taraması yayınlanmış (bitmiş) işlere bakar.
      await analyticsTara(await state.tumJoblar());
      return;
    }
    aktifJobId = job.id;
    calisiyor.add(job.id); // mesaj handler'larına "bu job şu an işleniyor" sinyali
    adimBaslangici.set(job.id, Date.now());
    // `tumu` listesi tik başında okundu; export yoklaması ve disk düzenlemeleri (helper HTTP)
    // sürerken `calisiyor` boştu ve adimaDon / gorselDegistir / artifactYenile kapıdan geçip işi
    // değiştirmiş olabilir. Bayat kopyayla adım çalıştırmak yanlış adımı çalıştırıyordu: taze
    // kaydı oku, durum/tur değiştiyse bu tiki atla (sonraki tik yeni durumu işler).
    {
      const taze = await state.bul(job.id).catch(() => null);
      if (!taze) return;
      if (taze.durum !== job.durum || Number(taze.montaj_revizyon || 0) !== Number(job.montaj_revizyon || 0)
          || Number(taze.image_generation || 0) !== Number(job.image_generation || 0)) {
        await log.bilgi(job.durum, "iş tik sırasında değişti (" + taze.durum + "); adım sonraki tikte", { jobId: job.id });
        return;
      }
      Object.assign(job, taze);
    }
    // Önceki worker kredi harcayan bir isteğin ortasında ölmüş olabilir; öyleyse adımı
    // körlemesine tekrarlamak yerine dur ve operatöre sor.
    if (await opDogrula(job)) return;

    let oturumHatasi = false;
    let bekleCooldown = false; // MAX_DENEME hızlı deneme bittiyse alarmı bekle (soğuma)
    const oncekiDurum = job.durum;
    const t0 = Date.now();
    try {
      // Arşiv klasörü konu belli olur olmaz BİR KEZ sabitlenir; başlık seçilince ad
      // değişip işin dosyaları iki klasöre bölünmesin (bkz. kanal-istemci.isKlasorAdi).
      if (!job.arsiv_klasor && String(job.konu || "").trim()) job.arsiv_klasor = kanalIstemci.isKlasorAdi(job);
      await adimIlerlet(job);
      job.deneme = 0;
      job.buyukDeneme = 0; // adım ilerledi → soğuma sayacı sıfırlanır
      job.hata = null;
      job.oturumBildirildi = false;
      // Adım sonucu: durum değiştiyse geçişi yaz. Onay bekleyen durumlar tik başına
      // "devam ediyor" spam yapmasın — operatör tıklayana kadar sessiz kalır.
      const sure = Date.now() - t0;
      if (job.durum !== oncekiDurum) await log.basari(oncekiDurum, `→ ${job.durum}`, { jobId: job.id, sure });
      // export_bekliyor da fiilen bir ONAY durumu: iş montajda görünüyor ama akış operatörün
      // CapCut'ta Export'a basmasını bekliyor. Durum adı FFMPEG_MONTAJ olduğu için
      // ONAY_DURUMLARI'na takılmıyordu ve tik başına satır yazıyordu.
      else if (!ONAY_DURUMLARI.has(oncekiDurum) && job.render_asama !== "export_bekliyor")
        await log.bilgi(oncekiDurum, "devam ediyor", { jobId: job.id, sure });
    } catch (e) {
      const mesaj = String(e);
      // Buraya düşmek genelde isteğin istemci tarafında BAŞARISIZ olduğunu bilmek demek; o
      // durumda iz temizlenir, yoksa sıradan bir ağ hatası işi gereksiz yere durdururdu.
      // AMA sonucu bilinmeyen SES_BELIRSIZ hatalarında iz KORUNUR: sağlayıcı
      // isteği almış ve kredi harcamış olabilir, körlemesine tekrar edilmemeli.
      // Sınıflandırma ve tekrar politikası lib/orkestra.js'te — iç içe if/else olarak burada
      // yaşarken test edilemiyordu, oysa projenin en pahalı hatası tam bu daldan çıkar.
      const sinif = orkestra.hataSinifla(mesaj);
      // İz yalnızca sonucu BİLİNEN hatalarda temizlenir. Belirsizlikte korunur: sağlayıcı isteği
      // almış ve kredi harcamış olabilir, sonraki tik körlemesine tekrar etmemeli.
      if (sinif !== orkestra.SINIF.BELIRSIZ) delete job.op;

      if (sinif === orkestra.SINIF.BELIRSIZ) {
        // İstek gönderildi ama sonucu bilinmiyor (zaman aşımı / bağlantı koptu). Otomatik tekrar
        // krediyi ikinci kez harcayabileceği için işi hemen durdur ve insan kontrolü iste.
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        job.ses_belirsiz = true;
        job.durum = "HATA";
        await log.hata(oncekiDurum, "Seslendirme sonucu belirsiz — otomatik tekrar durduruldu: " + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.ENGEL) {
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        job.durum = "HATA";
        await log.hata(oncekiDurum, (/URETICI_ENGEL/i.test(mesaj) ? "Kod üretici engeli — otomatik tekrar durduruldu: " : /YEREL_TTS_ENGEL/i.test(mesaj) ? "Yerel TTS engeli — otomatik tekrar durduruldu: " : "Üretim engeli — otomatik tekrar durduruldu: ") + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.SES_DURDUR) {
        // Task ya sunucuda yok/başarısız, ya da makul sürede bitmedi. Aynı task'ı sorgulamak
        // sonsuza dek aynı sonucu verir; yeni ses üretimi ise KREDİ harcar → karar operatörün.
        if (orkestra.sesTaskiOlduMu(mesaj)) {
          // Task'ın kullanılamaz olduğu KANITLI: izi şimdi temizle ki ↻ takılmasın.
          delete job.ses_task_id;
          delete job.ses_parcalar;
          delete job.ses_bekleme_sonu;
          delete job.altyazi_istendi; delete job.altyazi_son_istek;
          delete job.altyazi_bekleme_sonu;
          delete job.kelime_zamanlari;
        }
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        job.durum = "HATA";
        await log.hata(oncekiDurum, "seslendirme durduruldu, operatör gerekli: " + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.OTURUM) {
        // Oturum düştü: ölümcül sayma, sayaç ilerletme. Beklet; operatör giriş yapınca devam eder.
        oturumHatasi = true;
        job.hata = mesaj;
        job.oturumBildirildi = true;
        await log.uyari(oncekiDurum, "oturum bekliyor: " + mesaj, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.KOTA) {
        // Kota doldu: hızlı tekrar faydasız, doğrudan soğuma turu say.
        const karar = orkestra.kotaKarari({ buyukDeneme: job.buyukDeneme, maxBuyuk: MAX_BUYUK });
        job.deneme = karar.deneme;
        job.buyukDeneme = karar.buyukDeneme;
        job.hata = mesaj;
        job.hata_durum = oncekiDurum;
        bekleCooldown = karar.bekle;
        await log.uyari(oncekiDurum, `kota doldu → ~1 dk sonra tekrar (tur ${karar.buyukDeneme}/${MAX_BUYUK}): ${mesaj}`, { jobId: job.id, sure: Date.now() - t0 });
        if (karar.durdur) {
          job.durum = "HATA";
          await log.hata(oncekiDurum, `kota aşımı: ${MAX_BUYUK} tur beklendi, iş durduruldu — ↻ ile elle denenebilir`, { jobId: job.id });
        }
      } else {
        // İki kademeli otomatik tekrar: hızlı denemeler, sonra soğumalı turlar. Adım hata verince
        // durum değişmediği için iş ZATEN aynı adımdan devam eder.
        const karar = orkestra.tekrarKarari({ deneme: job.deneme, buyukDeneme: job.buyukDeneme, maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
        const gosterilen = karar.deneme || MAX_DENEME; // sayaç sıfırlandıysa son deneme numarasını göster
        job.deneme = karar.deneme;
        job.buyukDeneme = karar.buyukDeneme;
        job.hata = mesaj;
        job.hata_durum = oncekiDurum;
        bekleCooldown = karar.bekle;
        await log.hata(oncekiDurum, `${mesaj} (deneme ${gosterilen}/${MAX_DENEME})`, { jobId: job.id, sure: Date.now() - t0 });
        if (karar.durdur) {
          job.durum = "HATA";
          await log.hata(oncekiDurum, `iş durduruldu (${MAX_BUYUK} tur denendi) — ↻ ile elle denenebilir`, { jobId: job.id });
        } else if (karar.bekle) {
          await log.uyari(oncekiDurum, `${MAX_DENEME} hızlı deneme başarısız → ~1 dk sonra otomatik tekrar (tur ${karar.buyukDeneme}/${MAX_BUYUK})`, { jobId: job.id });
        }
      }
    }
    job.guncellendi = new Date().toISOString();
    // İptal koruması: tik sırasında iş silindiyse geri yazma (kendini diriltmesin)
    const halen = await state.bul(job.id);
    if (halen) {
      await state.kaydet(job);
      // Operatör çağrısı: iş bir onay kapısına ya da HATA'ya YENİ geldiyse haber ver.
      // Kapı açıldığını görmenin tek yolu dashboard'a bakmaktı; sekme arkadayken iş
      // saatlerce sessizce bekliyordu.
      await bildirim.kapiBildir(job);
      // Aktif adımlar arasında alarmı beklemeden zincirle; onay kapısında ve bitişte dur.
      // DİKKAT: burada startsWith("ONAY_BEKLIYOR") kullanılıyordu — "GEMINI_ONAY_BEKLIYOR"
      // bu ifadeyle BAŞLAMADIĞI için Gemini onayında sistem 250 ms'de bir boşuna dönüyordu.
      const bekliyor = ONAY_DURUMLARI.has(job.durum);
      const bitti = BITMIS_DURUMLARI.includes(job.durum);
      // Adım "sonuç bekliyorum" dediyse (harici servis polling'i) kısa bir bekleme kurulur.
      //
      // Eskiden bu durumda HİÇ zincirleme yapılmıyordu ve sonraki tik 1 dakikalık alarmdan
      // geliyordu: SES_POLL_ARALIK_MS 15 sn yazmasına rağmen gerçek yoklama aralığı 60 sn'ydi.
      // Ses ya da altyazı hazır olduktan sonra ortalama 30 sn boşuna bekleniyordu, üstelik
      // bu iki kez oluyordu (ses, sonra altyazı).
      const kalanPoll = Number(job.sonrakiKontrol || 0) - Date.now();
      // Oturum hatası ya da soğuma turunda hızlı zincirleme yok — alarmı bekle (~1 dk).
      if (!bekliyor && !bitti && !oturumHatasi && !bekleCooldown) {
        zincirle = true;
        // Bekleme varsa tam süresi kadar uyu; yoksa adımlar arası hızlı geçiş.
        zincirMs = kalanPoll > 0 ? Math.min(kalanPoll, SES_POLL_ARALIK_MS) : 250;
      }
    }
  } finally {
    if (aktifJobId) { calisiyor.delete(aktifJobId); adimBaslangici.delete(aktifJobId); sonIslenme.set(aktifJobId, Date.now()); }
    tikKilidi = false;
    // setTimeout MV3 worker'ını hayatta tutmayı GARANTİ ETMEZ; worker ölürse 1 dk'lık alarm
    // devralır. Yani bu en kötü ihtimalle eski davranışa döner, hiçbir durumda kötüleştirmez.
    // AYNI ANDA EN FAZLA BİR zincir: handle saklanır, sonraki tik başında iptal edilir.
    if (zincirle) zincirZamanlayici = setTimeout(() => { zincirZamanlayici = null; tik(); }, zincirMs);
  }
}

// --- Faz 1: adım → sağlayıcı dağıtımı ---------------------------------------
// Adım yürütme nesnesi: adımların orkestratörden istediği her şey TEK yerde kurulur ve
// aynı DEĞİŞMEZ referans her adıma geçirilir. Sağlayıcı çözümlemesi, telemetri sarmalı
// ve zamanlama bütçeleri buradan gelir (bkz. lib/step-runtime.js).
const adimRuntime = stepRuntime.kur({
  state,
  opBasla,
  opBitir,
  blobIndir,
  onayKapisi,
  sonrakiDurum,
});

// İmzalı medya URL'lerini (GenAIPro ses parçaları) kısa ağ hatalarına karşı birkaç kez dene.
// Boş/bozuk blob hiçbir zaman başarılı kabul edilmez; çağıran adım hata verip aynı kalıcı
// durumdan devam eder.
async function blobIndir(url, tur) {
  if (!url) throw new Error(`${tur}: indirme URL'si yok`);
  let sonHata = null;
  for (let deneme = 1; deneme <= 3; deneme++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob || !blob.size) throw new Error("boş dosya döndü");
      // Oturum düşmüş bir kaynak HTTP 200 ile giriş sayfası döndürür; o HTML medya diye kaydedilmez.
      if (/^text\//i.test(blob.type || "")) throw new Error(`medya yerine sayfa döndü (${blob.type})`);
      return blob;
    } catch (e) {
      sonHata = e;
      if (deneme < 3) await new Promise((resolve) => setTimeout(resolve, deneme * 1000));
    }
  }
  throw new Error(`${tur}: indirme başarısız (3 deneme): ${String((sonHata && sonHata.message) || sonHata)}`);
}

// Claude sohbeti metni gördü mü? Senaryoyu Gemini yazdıysa sohbette metin YOKTUR;
// bu durumda sohbetMetniSenkronla çağrılmaz ve ileride Claude'a giden adımlar
// (başlık, görsel promptları) güncel metni kendiliğinden enjekte eder — mekanizma
// zaten var (bkz. claudeIcinGuncelSenaryo).

// Onay kapısı: dashboard'dan elle onay bekler. true dönerse akış devam eder.

// Test işinde onay kapıları kendiliğinden açılır: deneme turunda en yavaş halka insan
// beklemek. Yayın işlerinde kapılar aynen duruyor — bayrak işin üzerinde sabit olduğu için
// bir ayar yanlışlıkla üretimi otomatiğe alamaz.
async function onayKapisi(job) {
  if (job.elleOnay) { job.elleOnay = false; return true; }
  if (job.test_modu) return true;
  return false;
}


// İmzalı medya URL'lerini kısa ağ hatalarına karşı birkaç kez dene. Boş/bozuk blob hiçbir zaman
// başarılı kabul edilmez; çağıran adım hata verip aynı kalıcı durumdan devam eder.
async function adimIlerlet(job) {
  // Bekleme penceresi her adım denemesinde sıfırlanır; hâlâ beklemesi gereken adım
  // (ör. SESLENDIRME polling'i) bunu kendisi yeniden kurar.
  delete job.sonrakiKontrol;

  // WORKFLOW ENGINE ÖNCE. Üretim durumları artık işin pinli kanal workflow'u üzerinden
  // generic adıma çözülüyor; eski durum adı legacy adapter'da kalıyor, işleyici registry'den
  // geliyor. Aşağıda kalan dallar orkestratörün kendi işi: kuyruğa alma, operatör seçimi,
  // onay kapıları ve ana akış dışı yan durumlar.
  if (await workflowEngine.durumuIlerlet(job, adimRuntime)) return;

  switch (job.durum) {
    case "SIRADA":
      // Konu girilmediyse seçili sağlayıcı kanal bağlamını analiz edip kendisi bulsun.
      job.durum = sonrakiDurum(job, (job.konu && job.konu.trim()) ? "SENARYO_YAZILIYOR" : "KONU_BULMA");
      break;

    case "ONAY_BEKLIYOR_KONU": {
      // Operatör dashboard'dan bir fikir seçer (job.secilen_konu).
      if (!job.secilen_konu && job.test_modu && job.konu_onerileri?.length) {
        job.secilen_konu = job.konu_onerileri[0];
        await log.bilgi("ONAY_BEKLIYOR_KONU", "test işi — ilk öneri kendiliğinden seçildi", { jobId: job.id });
      }
      if (!job.secilen_konu) {
        break; // seçim bekle
      }
      job.konu = job.secilen_konu.baslik || job.konu;
      await log.basari("ONAY_BEKLIYOR_KONU", "seçilen: " + String(job.konu).slice(0, 90), { jobId: job.id });
      job.durum = sonrakiDurum(job, "SENARYO_YAZILIYOR");
      break;
    }

    case "GEMINI_ONAY_BEKLIYOR": {
      if (job.elleOnay) {
        job.elleOnay = false;
        job.durum = sonrakiDurum(job, "BASLIK_VE_PAKET");
        break;
      }
      break;
    }

    default:
      // Tanınmayan durum. Switch'in default'u YOKTU: böyle bir işte adım hiç ilerlemediği için
      // tik "değişiklik yok" görüp 250 ms'de bir kendini zincirliyordu — sessiz bir sıcak döngü.
      // Artık iş durur ve operatöre görünür. (Emekliye ayrılan CAPCUT_* durumları şema göçüyle
      // FFMPEG_MONTAJ'a taşınır; buraya ancak bozuk/elle düzenlenmiş bir kayıt düşebilir.)
      job.hata = `tanınmayan durum: ${job.durum} — iş durduruldu`;
      job.hata_durum = job.durum;
      job.durum = "HATA";
      await log.hata("DURUM", `tanınmayan durum: ${job.hata_durum}`, { jobId: job.id });
      break;
  }
}
