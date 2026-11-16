// Sözleşme sapması (drift) testleri.
//
// Bu turda düzeltilen hataların HEPSİ aynı sınıftandı: aynı sözleşme birden çok yerde elle
// tekrarlanıyor, biri değişince diğeri sessizce kopuyordu. Kaynak taraması, o kopukluğu
// çalıştırmadan yakalar:
//   · ekranın gönderdiği her mesaj tipini background gerçekten karşılıyor mu?
//   · orkestratörün yazdığı her durum ekranın haritalarında var mı?
//   · onay girdisi alanları durum makinesindeki koşullarla aynı mı?

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import {
  AKIS_DURUMLARI, BITMIS_DURUMLARI, TUM_DURUMLAR, ONAY_DURUMLARI, ONAY_GIRDISI,
  MESAJ_TIPLERI, JOB_PATCH_ALANLARI, BASLIK_SECIM_ADEDI, atilBekliyor
} from "../yt-extension/lib/sozlesme.js";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
const oku = (...p) => fs.readFileSync(path.join(kok, ...p), "utf8");

const BACKGROUND = oku("background.js");
const REGISTRY = oku("steps", "registry.js");
const LEGACY_STATE = oku("steps", "legacy-state.js");
const EKRANLAR = {
  "dashboard/dashboard.js": oku("dashboard", "dashboard.js")
};

// Kaynaktan benzersiz eşleşmeleri topla.
const yakala = (kaynak, desen) => [...new Set([...kaynak.matchAll(desen)].map((m) => m[1]))];

export default async function calistir() {

  grup("test modu — atlanan adımlar");

  // Atlama listesi BİLDİRİMSEL: background.js "eğer test ise şuraya git" diye dallanmıyor,
  // AKIS_DURUMLARI sırasında ilerleyip atlanmayan ilk duruma geçiyor. Doğruluk bu yüzden
  // listenin kendisinde; yürüyüşün gerçekten hedeflenen adımlara indiğini burada denetliyoruz.
  await test("atlanan durumların hepsi gerçek akış durumu", async () => {
    const { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    for (const d of TEST_ATLANAN_DURUMLAR) {
      dogru(AKIS_DURUMLARI.includes(d), `${d} AKIS_DURUMLARI içinde olmalı`);
    }
  });

  await test("test modunda senaryodan sonra SESLENDİRME'ye inilir", async () => {
    const { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    const yuru = (hedef) => {
      let i = AKIS_DURUMLARI.indexOf(hedef);
      while (i < AKIS_DURUMLARI.length && TEST_ATLANAN_DURUMLAR.includes(AKIS_DURUMLARI[i])) i++;
      return AKIS_DURUMLARI[i];
    };
    // Senaryo bitince normalde GEMINI_KONTROL'e gidilir; testte kalite raporu, düzeltme turu
    // ve başlık paketi atlanıp doğrudan üretilecek işe (seslendirme) geçilmeli.
    esit(yuru("GEMINI_KONTROL"), "SESLENDIRME");
    // Seslendirme bitince normalde açıklama yazılır; testte doğrudan sahne planına.
    esit(yuru("ACIKLAMA_YAZILIYOR"), "SAHNE_PLANI_YAZILIYOR");
  });

  await test("bolum basligi dedektoru: yigilmayi yakalar, tek ozel ad esigi gecmez", async () => {
    const { bolumBasliklariBul } = await import("../yt-extension/lib/parsers.js");
    // Dedektor MUKEMMEL DEGIL: ozel ad da aday uretebiliyor ("Amerikan Dis Hekimleri").
    // Bu yuzden uyari esigi 3 — tek tuk yanlis pozitif gurultu yapmasin, YIGILMA yakalansin.
    const ozelAd = "Bir arastirma var. Amerikan Dis Hekimleri Birligi bu konuda net konusuyor.";
    dogru(bolumBasliklariBul(ozelAd).length < 3, "tek ozel ad esigin altinda kalmali");

    // Bolum basligi yigilmasi: her biri cumle bitiminden sonra, pesinde yeni cumle.
    const basliklar = [
      "Ilk bolum bitti. Rontgende Gorulen Golge Nedir diye sormustuk.",
      "Cevap net. Dis Hekimleri Neden Sessiz kaliyor anlatalim.",
      "Devam edelim. Adim Adim Eylem Plani soyle isliyor.",
    ].join(" ");
    dogru(bolumBasliklariBul(basliklar).length >= 3, "yigilma esigi gecmeli");
    esit(bolumBasliklariBul("").length, 0, "bos metin sorun cikarmamali");
  });

  await test("senaryo promptu bolum basligini ACIKCA yasaklar", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("NO SECTION TITLES") || p.includes("BÖLÜM BAŞLIĞI YAZMA"), "yasak kurali olmali");
    // Yasak, sebebi olan REHOOK kuralindan SONRA gelmeli: model once bolumlere ayirmayi
    // okuyup sonra "ama yazma" gormeli.
    const yasakIfade = p.includes("NO SECTION TITLES") ? "NO SECTION TITLES" : "BÖLÜM BAŞLIĞI YAZMA";
    dogru(p.indexOf("REHOOK") < p.indexOf(yasakIfade), "yasak REHOOK kuralindan sonra gelmeli");
  });

  // Senaryo varsayılanı kanal kimliği taşımaz; yine de sesli anlatım için işe yarayan
  // iskelet kurallarını korur. Kanalın nişi, persona ve register ayarlardan gelir.
  await test("senaryo promptu kanal bağımsız iskeleti taşır", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    // Retention beat'leri ZORUNLU olmaktan çıkarıldı: üretilen gerçek metinde kalıp,
    // doğruluğun önüne geçiyordu (uydurulmuş vaka + desteklenmemiş mekanizma). İskelet
    // duruyor ama önceliği artık açıkça kanıt taşıyor.
    dogru(p.includes("re-engagement beat"), "cagri ritmi kanal bagimsiz secilmeli");
    dogru(p.includes("never outrank accuracy"), "retention kalibi dogrulugun onune gecmemeli");
    dogru(p.includes("If you ask them to type something"), "yorum/CTA mekanigi secime bagli durmali");
    dogru(p.includes("Median sentence 12 words"), "cumle uzunlugu hedefi durmali");
    dogru(p.includes("first 60 words"), "kanca penceresi durmali");
    // Tanitim penceresi "metnin %2-9'u" idi. Kanalin kendi kitle tutma verisi (2026-09-13,
    // 23:38'lik video: 0:30'da %54 tipik, ~4:00'te ~%12, 5. dakikadan sonra duz) kaybin
    // hook'ta degil, hook ile ilk cevap arasindaki kurulumda oldugunu gosterdi. Pencere
    // ilk cevaba ve tek cumlelik tanitima cevrildi.
    dogru(p.includes("THE FIRST ANSWER — inside the first 250 words"), "ilk cevap penceresi durmali");
    dogru(p.includes("ONE sentence, placed AFTER the first answer"), "tanitim tek cumle ve ilk cevaptan sonra olmali");
    dogru(!p.includes("between 2% and 9%"), "eski yuzde penceresi geri gelmemeli");
    dogru(p.includes("FIRST USEFUL THING — inside the first 600 words"), "ilk somut adim penceresi durmali");
    dogru(p.includes("if nothing supported can be offered, skip it rather than inventing one"), "erken adim kanit sinirina bagli olmali");
    dogru(p.includes("never a round hour"), "tuhaf saat / yuvarlak saat ayrimi durmali");
  });

  // Yasak DARALTILDI: iskele başlığını yasaklamaya devam ediyor ama seçilen format
  // listeyse sesli madde numarasına ("Number one, ...") izin veriyor.
  await test("bolum basligi yasagi sesli madde numarasini kesmiyor", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("It does NOT forbid spoken list markers"), "istisna acikca yazilmali");
    dogru(p.includes('"Number one", "Mistake number four"'), "izin verilen ornek durmali");
    dogru(p.includes("when the chosen format is a list"), "madde numarası liste formatına bağlı olmalı");
  });

  await test("aciklama ayristirici KAYNAKCA blogunu ayirir, basligi eler", async () => {
    const { aciklamaAyristir } = await import("../yt-extension/lib/parsers.js");
    const r = aciklamaAyristir([
      "###ACIKLAMA###", "Bu videoda tirnak degisiklikleri anlatiliyor.",
      "###KAYNAKCA###",
      "Scientific References:",
      "Oe M et al. Oral hyaluronan relieves wrinkles. Clin Cosmet Investig Dermatol. 2017;10:267-273.",
      "Proksch E et al. Oral collagen peptides improve skin. Skin Pharmacol Physiol. 2014;27(1):47-55.",
      "###BOLUMLER###", "00:00 Giris", "02:10 Birinci belirti", "###BITIS###",
    ].join("\n"));
    esit(r.aciklama, "Bu videoda tirnak degisiklikleri anlatiliyor.");
    // Yil icermeyen / cok kisa satirlar elenir: model araya baslik veya yorum karistirabiliyor.
    esit(r.kaynakca.split("\n").length, 2, "iki gercek kaynak kalmali");
    dogru(!r.kaynakca.includes("Scientific References"), "baslik satiri elenmeli");
    esit(r.bolumler.split("\n").length, 2, "bolumler bozulmamali");
    // KAYNAKCA yokken eski cikti da calismali (geriye uyumluluk).
    const eski = aciklamaAyristir("###ACIKLAMA###\nMetin.\n###BOLUMLER###\n00:00 Giris\n###BITIS###");
    esit(eski.kaynakca, "", "kaynakca yoksa bos string");
    esit(eski.aciklama, "Metin.");
  });

  await test("kaynakca ve sorumluluk reddi yayin paketine bagli", async () => {
    const fs = await import("node:fs");
    const { VARSAYILAN } = await import("../yt-extension/lib/format.js");
    dogru(typeof VARSAYILAN.sorumlulukReddi === "string", "sorumluluk reddi kanal ayari olmali");
    dogru(VARSAYILAN.sorumlulukReddi === "", "din kanalinda tıbbi varsayilan disclaimer olmamali");
    const pr = fs.readFileSync("yt-extension/lib/parsers.js", "utf8");
    dogru(pr.includes("KAYNAKCA"), "kaynakca blogu ayristirici tarafinda desteklenmeli");
    const desc = fs.readFileSync("yt-extension/steps/description-step.js", "utf8");
    dogru(desc.includes("job.kaynakca = r.kaynakca"), "kaynakca ise yazilmali");
    const sz = fs.readFileSync("yt-extension/lib/sozlesme.js", "utf8");
    dogru(sz.includes('"kaynakca"'), "kaynakca duzenlenebilir alan olmali");
  });

  await test("dashboard'daki her sinif css'te tanimli", async () => {
    const fs = await import("node:fs");
    const html = fs.readFileSync("yt-extension/dashboard/index.html", "utf8");
    const css = fs.readFileSync("yt-extension/dashboard/dashboard.css", "utf8");
    const kullanilan = new Set();
    for (const m of html.matchAll(/class="([^"]+)"/g)) {
      for (const c of m[1].split(/\s+/)) if (c) kullanilan.add(c);
    }
    const tanimli = new Set([...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]));
    const eksik = [...kullanilan].filter((c) => !tanimli.has(c));
    dogru(eksik.length === 0, `css'te tanimsiz sinif: ${eksik.join(", ")}`);
  });

  await test("log modülünde olmayan fonksiyon çağrılmaz", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const log = await import("../yt-extension/lib/log.js");
    const dosyalar = [];
    const gez = (d) => { for (const a of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, a.name); if (a.isDirectory()) gez(p); else if (p.endsWith(".js")) dosyalar.push(p); } };
    gez("yt-extension");
    const eksik = [];
    for (const p of dosyalar) {
      const kod = fs.readFileSync(p, "utf8");
      if (!/import \* as log from/.test(kod)) continue;
      for (const m of kod.matchAll(/\blog\.([A-Za-z_]+)\s*\(/g)) if (typeof log[m[1]] !== "function") eksik.push(p + ": log." + m[1]);
    }
    dogru(eksik.length === 0, "olmayan log fonksiyonu: " + eksik.join(", "));
  });

  await test("yerel TTS sesi DEPOYA yazar — url yazmak yetmez", async () => {
    const fs = await import("node:fs");
    const blok = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    // Ses kalici olarak IndexedDB'de (lib/ses-db.js) tutulur; yalnizca URL yazmak yetmez.
    // Ses GOVDEDE geliyor, ayri bir .mp3 istegi YOK: indirme yoneticileri (IDM vb.) o istegi
    // kapiyor ve ses eklentiye hic ulasmiyordu. Uretimde tam bu oldu.
    dogru(!blok.includes("blobIndir(y.url"), "yerel ses ayrica indirilmemeli");
    const yaz = blok.indexOf("sesDb.sesEkle(job.id, y.blob)");
    const url = blok.indexOf("job.ses_url = y.url");
    dogru(yaz > 0, "gelen blob dogrudan depoya yazilmali");
    dogru(url > yaz, "ses_url ancak blob saklandiktan sonra yazilmali");
  });

  await test("topic step provider boilerplate'i ProviderRuntime'tan alir", async () => {
    const fs = await import("node:fs");
    const step = fs.readFileSync("yt-extension/steps/topic-step.js", "utf8");
    const runtime = fs.readFileSync("yt-extension/lib/provider-runtime.js", "utf8");
    dogru(step.includes('import * as stepRuntime from "../lib/step-runtime.js"'), "topic step StepRuntime kullanmali");
    dogru(step.includes('runtime.saglayiciCoz("konu", job)'), "konu calistirma runtime uzerinden cozulmeli");
    dogru(!step.includes("function adapterAl"), "adapter helper kopyasi topic-step'te kalmamali");
    dogru(!step.includes("function oturumAl"), "oturum okuma helper kopyasi topic-step'te kalmamali");
    dogru(!step.includes("function oturumYaz"), "oturum yazma helper kopyasi topic-step'te kalmamali");
    dogru(runtime.includes("export async function forStep"), "ProviderRuntime forStep disa acmali");
    dogru(runtime.includes("jobContext.olustur(job)"), "ProviderRuntime job context'i merkezi cozmeli");
  });

  await test("script step senaryo yazımını background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/script-step.js", "utf8");
    dogru(REGISTRY.includes('import * as scriptStep from "./script-step.js"'), "adım kaydı script step'i tanımalı");
    dogru(LEGACY_STATE.includes("SENARYO_YAZILIYOR:    { adim: \"script\",      islem: \"uret\" }"), "SENARYO_YAZILIYOR script step'e eşlenmeli");
    dogru(!bg.includes('case "SENARYO_YAZILIYOR"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("senaryo", job, "senaryo"'), "script step senaryo sağlayıcı çalıştırmasını kapsamalı");
    dogru(step.includes("senaryoUzunlukKontrol"), "script step uzunluk kontrolünü kapsamalı");
    dogru(step.includes("senaryoSohbetDurumlariniGuncelle"), "script step sohbet tazeliğini kapsamalı");
    dogru(step.includes("artifact.senaryoRevGuncelle(job)"), "script step senaryo artifact revizyonunu yazmalı");
  });

  await test("quality step kalite kontrolünü background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/quality-step.js", "utf8");
    dogru(REGISTRY.includes('import * as qualityStep from "./quality-step.js"'), "adım kaydı quality step'i tanımalı");
    dogru(LEGACY_STATE.includes("GEMINI_KONTROL:       { adim: \"quality\",     islem: \"uret\" }"), "GEMINI_KONTROL quality step'e eşlenmeli");
    dogru(!bg.includes('case "GEMINI_KONTROL"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("kalite", job, "geminiKontrol"'), "quality step kalite sağlayıcı çalıştırmasını kapsamalı");
    dogru(step.includes("kararAyristir"), "quality step karar ayrıştırmayı kapsamalı");
    dogru(step.includes('artifact.uretildi(job, "gemini"'), "quality step kalite artifact izini yazmalı");
    dogru(step.includes('job.durum = "GEMINI_ONAY_BEKLIYOR"'), "quality step onay kapısına geçirmeli");
  });

  await test("package step başlık üretimi ve seçimi background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/package-step.js", "utf8");
    dogru(REGISTRY.includes('import * as packageStep from "./package-step.js"'), "adım kaydı package step'i tanımalı");
    dogru(LEGACY_STATE.includes("BASLIK_VE_PAKET:      { adim: \"package\",     islem: \"uret\" }"), "BASLIK_VE_PAKET package step'e eşlenmeli");
    dogru(LEGACY_STATE.includes("ONAY_BEKLIYOR_BASLIK: { adim: \"package\",     islem: \"onayla\" }"), "ONAY_BEKLIYOR_BASLIK package step'e eşlenmeli");
    dogru(!bg.includes('case "BASLIK_VE_PAKET"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('runtime.saglayiciCoz("baslik", job)'), "package step başlık provider runtime'ını kurmalı");
    dogru(step.includes("saglayiciRuntime.adapter.baslikUret"), "package step başlık adapterini çağırmalı");
    dogru(step.includes("paketleriKur"), "package step A/B/C paket kurulumunu kapsamalı");
    dogru(step.includes('artifact.uretildi(job, "baslik"'), "package step başlık artifact izini yazmalı");
    dogru(step.includes('job.durum = "ONAY_BEKLIYOR_BASLIK"'), "package step başlık seçim kapısına geçmeli");
    dogru(step.includes('job.durum = sonrakiDurum(job, "SESLENDIRME")'), "package step seçimden sonra workflow-aware seslendirme hedefine geçmeli");
  });

  await test("description step açıklama üretimini background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/description-step.js", "utf8");
    dogru(REGISTRY.includes('import * as descriptionStep from "./description-step.js"'), "adım kaydı description step'i tanımalı");
    dogru(LEGACY_STATE.includes("ACIKLAMA_YAZILIYOR:   { adim: \"description\", islem: \"uret\" }"), "ACIKLAMA_YAZILIYOR description step'e eşlenmeli");
    dogru(!bg.includes('case "ACIKLAMA_YAZILIYOR"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("aciklama", job, "aciklama"'), "description step telemetry wrapper ile açıklama üretmeli");
    dogru(step.includes("adapterAl(s).aciklamaUret"), "description step açıklama adapter çağrısını taşımalı");
    dogru(step.includes('artifact.uretildi(job, "aciklama"'), "description step açıklama artifact izini yazmalı");
    dogru(step.includes('job.durum = sonrakiDurum(job, "SAHNE_PLANI_YAZILIYOR")'), "description step workflow-aware sahne planına geçmeli");
  });

  await test("audio step seslendirmeyi background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    dogru(REGISTRY.includes('import * as audioStep from "./audio-step.js"'), "adım kaydı audio step'i tanımalı");
    dogru(LEGACY_STATE.includes("SESLENDIRME:          { adim: \"audio\",       islem: \"uret\" }"), "SESLENDIRME audio step'e eşlenmeli");
    dogru(!bg.includes('case "SESLENDIRME"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes("zamanlama.sesPollAralikMs"), "poll aralığı tek kaynaktan (runtime.zamanlama) okunmalı");
    dogru(step.includes("export async function seslendir(job"), "audio step seslendir fonksiyonunu taşımalı");
    dogru(step.includes("ffmpeg.yerelSes(tel.metin, sesAdi)"), "audio step yerel TTS yolunu (telaffuz sözlüğü uygulanmış metinle) taşımalı");
    dogru(step.includes("await ses.kredi()"), "audio step GenAIPro kredi kontrolünü taşımalı");
    dogru(step.includes('await opBasla(job, "SESLENDIRME")'), "audio step kredi koruma izini taşımalı");
    dogru(step.includes('ses.bekle(job.ses_task_id'), "audio step task polling yolunu taşımalı");
    dogru(step.includes('artifact.uretildi(job, "ses"'), "audio step ses artifact izini yazmalı");
    dogru(step.includes('artifact.uretildi(job, "altyazi"'), "audio step altyazı artifact izini yazmalı");
  });

  await test("legacy durum adaptörü TÜM akış durumlarını kapsar — sessizce düşen durum yok", async () => {
    const registry = await import("../yt-extension/steps/registry.js");
    const legacyState = await import("../yt-extension/steps/legacy-state.js");
    const sahipsiz = [];
    const cifteSahip = [];
    for (const durum of AKIS_DURUMLARI) {
      const adim = legacyState.durumAdimi(durum);
      const orkestrator = legacyState.ORKESTRATOR_DURUMLARI.includes(durum);
      if (!adim && !orkestrator) sahipsiz.push(durum);
      if (adim && orkestrator) cifteSahip.push(durum);
    }
    esit(sahipsiz, [], "her akış durumu ya bir adıma ya orkestratöre ait olmalı");
    esit(cifteSahip, [], "bir durum hem adıma hem orkestratöre ait olamaz");

    // Bir durum yalnızca TEK legacy eşleşmesine ait olmalı; generic StepRegistry eski
    // runtime durumlarını bilmez, sadece adım/işlem kataloğunu bilir.
    const gorulen = new Map();
    for (const [durum, esleme] of Object.entries(legacyState.DURUM_ADIMLARI)) {
      dogru(!gorulen.has(durum), `${durum} iki adıma birden ait: ${gorulen.get(durum)} + ${esleme.adim}`);
      gorulen.set(durum, esleme.adim);
      dogru(registry.adimBul(esleme.adim), `${durum} generic adım kaydında var olan adıma bağlanmalı`);
      dogru(typeof registry.islemBul(esleme.adim, esleme.islem) === "function", `${durum} işleyicisi fonksiyon olmalı`);
    }
    for (const adim of Object.values(registry.ADIMLAR)) {
      esit(typeof adim.ucretliIslemBaslatabilir, "boolean", `${adim.id}: ücretli işlem bayrağı bildirilmeli`);
    }
  });

  await test("adım kaydı bilinmeyen durumu yutmaz — orkestratörün default'u korunur", async () => {
    const legacyState = await import("../yt-extension/steps/legacy-state.js");
    esit(await legacyState.durumuIlerlet({ durum: "BOYLE_BIR_DURUM_YOK" }, {}), false,
      "eşleşmeyen durum false dönmeli (background kendi switch'ine devam etsin)");
    esit(await legacyState.durumuIlerlet({}, {}), false, "durumsuz iş de false dönmeli");
    esit(legacyState.durumAdimi("KOD_RENDER").id, "coderender", "eski durum adı generic adım kimliğine çevrilmeli");
  });

  await test("StepRuntime yalnızca EVRENSEL yürütme yeteneği taşır (God Object koruması)", async () => {
    const stepRuntime = await import("../yt-extension/lib/step-runtime.js");
    const izinli = [
      "state",
      "opBasla",
      "opBitir",
      "blobIndir",
      "onayKapisi",
      "sonrakiDurum",
      "zamanlama",
      "saglayiciCoz",
      "saglayiciCalistir",
      "adimiCalistir",
    ];
    // Dummy func vars to initialize stepRuntime.kur
    const noop = () => {};
    const dummyState = { ayarlar: noop, kaydet: noop };
    const runtime = stepRuntime.kur({
      state: dummyState,
      opBasla: noop,
      opBitir: noop,
      blobIndir: noop,
      onayKapisi: noop,
      sonrakiDurum: noop,
    });
    const runtimeKeys = Object.keys(runtime).sort();
    esit(runtimeKeys.join(","), izinli.sort().join(","), "StepRuntime yetenekleri (exact capabilities) değişmemeli");
    // Adım kaydı da kanal bilmez: iş sırası ve kanal yapılandırması WorkflowDefinition'ın işi.
    const registry = oku("steps", "registry.js");
    for (const yasak of ["channelSnapshot", "kanalId", "persona"]) {
      dogru(!registry.includes(yasak), `adım kaydı kanal bilgisi taşımamalı: ${yasak}`);
    }
  });

  await test("adımlar TEK yürütme nesnesi alır — elle bağımlılık torbası kalmadı", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes('import * as stepRuntime from "./lib/step-runtime.js"'), "background StepRuntime'ı import etmeli");
    dogru(bg.includes("const adimRuntime = stepRuntime.kur({"), "yürütme nesnesi TEK yerde kurulmalı");
    // Dağıtım TEK yerden: adım kaydı aynı DEĞİŞMEZ referansı her işleyiciye geçirir.
    // Elle kurulan torba ({ state, opBasla... }) çağrı yerinde tekrarlandığı için
    // sözleşme sapmasının ana kaynağıydı.
    dogru(bg.includes("await workflowEngine.durumuIlerlet(job, adimRuntime)"), "üretim durumları workflow engine üzerinden yürütülmeli");
    dogru(!/\{ state, opBasla, opBitir, blobIndir \}/.test(bg), "elle kurulan bağımlılık torbası kalmamalı");
    dogru(!/adimRuntime\s*\)/.test(bg.slice(bg.indexOf("switch (job.durum)"))), "switch içinde doğrudan adım çağrısı kalmamalı");
  });

  await test("zamanlama bütçeleri TEK kaynaktan okunur", async () => {
    const fs = await import("node:fs");
    const runtime = fs.readFileSync("yt-extension/lib/step-runtime.js", "utf8");
    const audio = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    const aciklama = fs.readFileSync("yt-extension/steps/description-step.js", "utf8");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(runtime.includes("export const ZAMANLAMA"), "bütçeler step-runtime'da tanımlı olmalı");
    // Aynı sabitin iki adımda ayrı varsayılanı olduğunda birini değiştiren diğerini
    // sessizce ıskalıyordu: yerel varsayılan YASAK.
    for (const [ad, kaynak] of Object.entries({ "audio-step.js": audio, "description-step.js": aciklama })) {
      dogru(!/Number\(sesPollAralikMs\)/.test(kaynak), `${ad}: yerel poll varsayılanı kalmamalı`);
      dogru(kaynak.includes("zamanlama."), `${ad}: bütçeler runtime.zamanlama'dan okunmalı`);
    }
    dogru(bg.includes("stepRuntime.ZAMANLAMA.sesPollAralikMs"), "tik zinciri de aynı aralığı okumalı");
    dogru(!/const ALTYAZI_AZAMI_BEKLEME_MS =/.test(bg), "background'da ikinci bütçe tanımı kalmamalı");
  });

  await test("test isinde konu bulma TEK fikir ister, yasak listesi gondermez", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/topic-step.js", "utf8");
    const cl = fs.readFileSync("yt-extension/adapters/claude.js", "utf8");
    const registry = fs.readFileSync("yt-extension/steps/legacy-state.js", "utf8");
    dogru(registry.includes("KONU_BULMA:           { adim: \"topic\",       islem: \"uret\" }"), "KONU_BULMA adim kaydinda topic step'e eslenmeli");
    const blok = step.slice(step.indexOf("export async function calistir"));
    dogru(bg.includes("workflowEngine.durumuIlerlet(job, adimRuntime)"), "background konu adimini workflow enginee devretmeli");
    dogru(blok.includes("job.test_modu"), "test dali olmali");
    const test_ = blok.indexOf("konuOnerisiTest");
    const kanal = blok.indexOf("youtube.kanalBasliklari");
    dogru(test_ > 0, "tek fikir cagrisi olmali");
    // Test dali kanal basliklarini cekmeden ONCE donmeli: yasak listesi hazirligi hem
    // gereksiz hem de istegin girdisini sisiriyor.
    dogru(kanal < 0 || test_ < kanal, "test dali yasak listesi hazirligindan once donmeli");
    dogru(cl.includes("export async function konuOnerisiTest"), "adapter fonksiyonu olmali");
    dogru(cl.includes('promptlar.al("konuTest", ctx)'), "ayri prompt context ile kullanilmali");
  });

  await test("test isinde onay kapilari kendiliginden acilir", async () => {
    const fs = await import("node:fs");
    const kaynak = fs.readFileSync("yt-extension/background.js", "utf8");
    const tarama = fs.readFileSync("yt-extension/steps/videoqc-step.js", "utf8");
    dogru(kaynak.includes("if (job.test_modu) return true;"), "onayKapisi test modunda gecmeli");
    dogru(tarama.includes("await onayKapisi(job)"), "video tarama onay kapisi da merkezi onayKapisi ile gecmeli");
  });

  await test("test isinde seslendirme YEREL — GenAIPro kredisi sorulmaz", async () => {
    const fs = await import("node:fs");
    const blok = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    const yerel = blok.indexOf("ffmpeg.yerelSes");
    const kredi = blok.indexOf("ses.kredi");
    dogru(yerel > 0, "yerel TTS cagrisi olmali");
    // Yerel dal GenAIPro kredi kontrolunden ONCE donmeli; yoksa test isi bosuna kredi sorgular.
    dogru(kredi < 0 || yerel < kredi, "yerel dal kredi kontrolunden once gelmeli");
  });

  await test("test modu ÜRETİLEN işi atlamıyor — senaryo, ses, sahne planı, render, tarama kalmalı", async () => {
    const { TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    // Bunlar atlanırsa test videosu zaten üretilemez; kazara listeye eklenmelerine karşı kilit.
    for (const d of ["SENARYO_YAZILIYOR", "SESLENDIRME", "SAHNE_PLANI_YAZILIYOR", "KOD_RENDER",
                     "ONAY_BEKLIYOR_TARAMA"]) {
      dogru(!TEST_ATLANAN_DURUMLAR.includes(d), `${d} ASLA atlanmamalı`);
    }
  });
  grup("sözleşme — mesaj kanalı");

  await test("ekranların gönderdiği her mesaj tipi sözleşmede tanımlı", () => {
    // Dashboard `{tip:"baslikSec", baslik:...}` gönderirken background `basliklar` bekliyordu:
    // her seçim reddediliyor, akış kilitleniyordu. Tip adının kendisi de aynı şekilde kayabilir.
    for (const [dosya, kaynak] of Object.entries(EKRANLAR)) {
      for (const tip of yakala(kaynak, /\btip:\s*"([a-zA-Z]+)"/g)) {
        dogru(MESAJ_TIPLERI.includes(tip), `${dosya} tanımsız mesaj tipi gönderiyor: ${tip}`);
      }
    }
  });

  await test("sözleşmedeki her mesaj tipini background gerçekten karşılıyor", () => {
    const karsilanan = yakala(BACKGROUND, /msg\.tip === "([a-zA-Z]+)"/g);
    for (const tip of MESAJ_TIPLERI) {
      dogru(karsilanan.includes(tip), `background bu tipi işlemiyor: ${tip}`);
    }
  });

  await test("background sözleşmede olmayan bir tip işlemiyor", () => {
    for (const tip of yakala(BACKGROUND, /msg\.tip === "([a-zA-Z]+)"/g)) {
      dogru(MESAJ_TIPLERI.includes(tip), `sözleşmeye eklenmemiş tip işleniyor: ${tip}`);
    }
  });

  await test("debug subtitle timing probe mesajı background'da tanınıyor", () => {
    dogru(BACKGROUND.includes('msg.tip === "_kelimeSubtitleTestYeniTask"'),
      "background _kelimeSubtitleTestYeniTask debug mesajını işlemeli");
    dogru(!Object.values(EKRANLAR).some((kaynak) => kaynak.includes("_kelimeSubtitleTestYeniTask")),
      "debug probe production UI ekranlarından çağrılmamalı");
  });

  await test("dashboard'un jobPatch ile yazdığı alanlar izinli listede", () => {
    // İzin listesinde olmayan alan sessizce yok sayılıyordu: ekran "kaydedildi" diyor,
    // hiçbir şey yazılmıyordu (Açıklama/Topluluk/Kapak kartları tam olarak böyleydi).
    const kaynak = EKRANLAR["dashboard/dashboard.js"];
    for (const alan of yakala(kaynak, /data-content-field="([a-zA-Z_]+)"/g)) {
      dogru(JOB_PATCH_ALANLARI.includes(alan), `dashboard izinsiz alan yazıyor: ${alan}`);
    }
  });

  await test("aciklama ayristirici kaynakca blogunu bolumlerden ayri tutar", async () => {
    const { aciklamaAyristir } = await import("../yt-extension/lib/parsers.js");
    const r = aciklamaAyristir(`###ACIKLAMA###
Video aciklamasi.
###KAYNAKCA###
- Smith J. Example Study, 2022, Journal of Tests
- kaynaksiz kisa satir
###BOLUMLER###
00:00 Giris
01:20 Devam
###BITIS###`);
    esit(r.aciklama, "Video aciklamasi.");
    esit(r.kaynakca, "Smith J. Example Study, 2022, Journal of Tests");
    esit(r.bolumler, "00:00 Giris\n01:20 Devam");
  });

  await test("kaynakca yayin paketinde kaydedilir", () => {
    dogru(JOB_PATCH_ALANLARI.includes("kaynakca"), "kaynakca jobPatch izin listesinde olmali");
    dogru(oku("steps", "description-step.js").includes("job.kaynakca = r.kaynakca || \"\";"), "description step kaynakcayi ise yazmali");
  });

  await test("yayın eşleşmesi Growth Record için jobPatch ile kaydedilir", () => {
    dogru(JOB_PATCH_ALANLARI.includes("youtube_video_id"), "youtube_video_id jobPatch izin listesinde olmali");
    dogru(JOB_PATCH_ALANLARI.includes("published_at"), "published_at jobPatch izin listesinde olmali");
    const growth = fs.readFileSync("yt-extension/lib/growth-record.js", "utf8");
    dogru(growth.includes("youtube_video_id"), "Growth Record job youtube_video_id alanini okumali");
    dogru(growth.includes("published_at"), "Growth Record job published_at alanini okumali");
  });

  await test("YouTube Analytics elle tetiklenir ve background arşivler", () => {
    dogru(MESAJ_TIPLERI.includes("analyticsCek"), "analyticsCek mesaj sozlesmesinde olmali");
    dogru(BACKGROUND.includes('msg.tip === "analyticsCek"'), "background analyticsCek mesajini islemeli");
    dogru(BACKGROUND.includes("youtubeAnalytics.googleAnalyticsClient()"), "background canli YouTube Analytics client kurmali");
    dogru(BACKGROUND.includes("youtubeAnalytics.youtubeDataClient()"), "background video ID ve yayin zamanini otomatik cekmeli");
    dogru(BACKGROUND.includes("growthAnalyticsArsivle"), "background Growth Record arsivini guncellemeli");
  });

  grup("sözleşme — durumlar");

  await test("orkestratörün yazdığı her durum sözleşmede tanımlı", () => {
    for (const durum of yakala(BACKGROUND, /(?:job|j|guncel)\.durum = "([A-Z_]+)"/g)) {
      dogru(TUM_DURUMLAR.includes(durum), `sözleşmede olmayan durum yazılıyor: ${durum}`);
    }
  });

  await test("durum makinesinin her kolu sözleşmede tanımlı", () => {
    for (const durum of yakala(BACKGROUND, /^\s*case "([A-Z_]+)":/gm)) {
      dogru(TUM_DURUMLAR.includes(durum), `sözleşmede olmayan durum işleniyor: ${durum}`);
    }
  });

  await test("eski küçük arayüz repodan kaldırıldı", () => {
    const eskiKlasor = "po" + "pup";
    dogru(!fs.existsSync(path.join(kok, eskiKlasor)), "eski küçük arayüz klasörü kalmamalı");
    for (const [dosya, kaynak] of Object.entries({ "background.js": BACKGROUND, ...EKRANLAR, "MIMARI.md": fs.readFileSync("MIMARI.md", "utf8") })) {
      dogru(!new RegExp("\\b" + eskiKlasor + "/").test(kaynak), `${dosya} hâlâ eski küçük arayüze dosya yolu ile atıf yapıyor`);
    }
  });

  grup("sözleşme — onay kapıları");

  await test("her onay durumu bir girdi yordamına sahip", () => {
    for (const durum of AKIS_DURUMLARI.filter((d) => d.includes("ONAY_BEKLIYOR"))) {
      dogru(ONAY_DURUMLARI.has(durum), `onay durumu girdi tablosunda yok: ${durum}`);
    }
  });

  await test("girdi gelmemiş iş atıl, gelmiş iş atıl değil", () => {
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_KONU" }), true);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_KONU", secilen_konu: { baslik: "x" } }), false);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["a", "b"] }), true, "eksik seçim ilerletmemeli");
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["a", "b", "c"] }), false);
    esit(atilBekliyor({ durum: "GEMINI_ONAY_BEKLIYOR", elleOnay: true }), false);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_TARAMA" }), true, "tarama onayı bekleyen iş atıl");
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_TARAMA", elleOnay: true }), false);
    esit(atilBekliyor({ durum: "KOD_RENDER" }), false, "onay kapısı olmayan durum atıl değildir");
  });

  await test("başlık seçim adedi background doğrulamasıyla aynı", () => {
    // Ekran 3 gönderip background 4 beklerse her seçim sessizce reddedilir.
    dogru(BACKGROUND.includes("BASLIK_SECIM_ADEDI"), "background sabiti sözleşmeden almalı");
    esit(BASLIK_SECIM_ADEDI, 3);
  });

  await test("emekliye ayrılan CapCut durumları hiçbir yerde kalmadı", () => {
    for (const [dosya, kaynak] of Object.entries({ "background.js": BACKGROUND, ...EKRANLAR })) {
      dogru(!/CAPCUT_(MONTAJ|EXPORT)/.test(kaynak), `${dosya} hâlâ CapCut durumuna atıf yapıyor`);
    }
    dogru(!TUM_DURUMLAR.some((d) => d.startsWith("CAPCUT")), "sözleşmede CapCut durumu kalmamalı");
  });

  await test("bitmiş durumlar akış durumlarıyla çakışmıyor", () => {
    for (const d of BITMIS_DURUMLARI) {
      dogru(!AKIS_DURUMLARI.includes(d), `durum iki listede birden: ${d}`);
    }
  });

  grup("sağlık — sağlayıcı canary sözleşmesi");

  await test("her sağlayıcı adapteri saglik() dışa açar", () => {
    for (const ad of ["claude", "ses"]) {
      dogru(/export async function saglik\s*\(/.test(oku("adapters", ad + ".js")),
        ad + ".js saglik() dışa açmalı");
    }
  });

  await test("canary hiçbir KREDİLİ yolu DOĞRUDAN çağırmaz", () => {
    // Amaç: sağlık kontrolü para harcamamalı. Canary gövdesinde üretim/başlatma
    // fonksiyonlarının adı geçerse burada patlar.
    //
    // SINIRI AÇIK OLSUN: bu STATİK bir kontrol ve yalnızca DOĞRUDAN çağrıyı yakalar.
    // Canary bir yardımcı fonksiyon çağırır, o yardımcı da içeride uretCoklu() çağırırsa
    // bu test görmez. Yani "asla kredi harcamaz" garantisi değil, en olası regresyona
    // (birinin canary'ye doğrudan üretim eklemesi) karşı bir bariyer. Gerçek garanti için
    // adapter'ları mock'layıp çalışma zamanı testi gerekir; adapter'lar chrome API'lerine
    // bağlı olduğu için o ayrı bir iş.
    const YASAK = {
      "ses.js": ["baslat("],
      "claude.js": ["gonder("],
    };
    for (const [dosya, yasaklar] of Object.entries(YASAK)) {
      const src = oku("adapters", dosya);
      const bas = src.indexOf("export async function saglik");
      dogru(bas > 0, dosya + " içinde saglik() bulunamadı");
      // Gövde: saglik() başlangıcından bir sonraki üst seviye export'a kadar.
      const kalan = src.slice(bas + 30);
      const son = kalan.search(/\nexport (async )?function /);
      const govde = son < 0 ? kalan : kalan.slice(0, son);
      for (const y of yasaklar) {
        dogru(!govde.includes(y), dosya + " canary KREDİLİ yolu çağırıyor: " + y);
      }
    }
  });

  await test("saglik.js tüm sağlayıcıları kapsar", () => {
    const src = oku("lib", "saglik.js");
    for (const ad of ["claude", "ses", "ffmpeg"]) {
      dogru(src.includes(ad + "."), "saglik.js " + ad + " sağlayıcısını içermeli");
    }
    dogru(src.includes("youtubeAnalytics."), "saglik.js YouTube Analytics sağlayıcısını içermeli");
  });

  await test("sağlık kontrolü kanal profilini ve üretim ayarlarını da gösterir", () => {
    const src = oku("lib", "saglik.js");
    dogru(src.includes("kanalProfilSaglik"), "kanal profil sağlık kontrolü bulunmalı");
    dogru(src.includes("kanalUretimAyarlariSaglik"), "kanal üretim ayarları sağlık kontrolü bulunmalı");
    dogru(src.includes("profilOku"), "disk profili yan etkisiz okunmalı");
    dogru(src.includes("referansOku"), "aktif kanal referans görseli kontrol edilmeli");
    dogru(src.includes("tumSaglayicilar"), "provider yönlendirmesi kontrol edilmeli");
  });

  await test("YouTube Analytics OAuth endpointleri manifest izinlerinde tanimli", () => {
    const manifest = oku("manifest.json");
    dogru(manifest.includes("https://oauth2.googleapis.com/*"), "OAuth token endpoint izni olmali");
    dogru(manifest.includes("https://youtubeanalytics.googleapis.com/*"), "YouTube Analytics endpoint izni olmali");
    dogru(manifest.includes("https://youtube.googleapis.com/*"), "YouTube Data API endpoint izni olmali");
  });

  await test("Claude canary org uyuşmazlığında BAŞARISIZ döner", () => {
    // v0.31.44'te gerçek bug: org listede yoksa tanı "listede YOK" diyor ama ok:true
    // dönüyordu. Üretim isteği org'u doğrudan URL'ye koyduğu için canary yeşil kalıp
    // senaryo adımı patlıyordu — canary'nin varlık sebebini çürüten bir durum.
    const src = oku("adapters", "claude.js");
    dogru(src.includes("o.uuid === org"), "org eşleşme kontrolü bulunamadı");
    // Koruma bloğunun KENDİSİNİ eşleştir. Önceki hâli "eşleşme kontrolünden sonraki 400
    // karakterde ok:false ara" diyordu ve pencere catch bloğuna taşıp oradaki ok:false'u
    // yakalıyordu — yani hatalı kodda da yeşil kalıyordu. Negatif kontrolle görüldü.
    const koruma = /if\s*\(\s*!\s*j\.some\([\s\S]{0,80}?o\.uuid === org[\s\S]{0,40}?\{\s*return\s*\{\s*ok:\s*false/;
    dogru(koruma.test(src), "org eşleşmezse doğrudan ok:false dönen koruma bloğu olmalı");
  });

  await test("sağlık sonucu SAĞLIK ile KAPASİTE'yi ayırır", () => {
    // Düşük TTS bakiyesi arıza değil: oturum ve API sağlam, yalnızca bu iş için
    // yetmeyebilir. ok:false yapmak tüm kontrolü "sorunlu" gösteriyordu.
    const src = oku("adapters", "ses.js");
    const bas = src.indexOf("export async function saglik");
    const govde = src.slice(bas, bas + 1200);
    dogru(/uyari:/.test(govde), "ses.js canary uyarı durumunu ayrı taşımalı");
    dogru(/ok:\s*true/.test(govde), "düşük bakiye ok:false yapmamalı");
    dogru(oku("lib", "saglik.js").includes("uyariVar"), "saglik.js uyarı durumunu toplamalı");
  });

}


