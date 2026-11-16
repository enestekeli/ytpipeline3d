// Yaşam döngüsü ve eşzamanlılık testleri — GERÇEK background.js koşturularak.
//
// Buradaki senaryolar kaynak metnine değil davranışa bakar: mesaj gönderilir, alarm ateşlenir,
// depo okunur. Yakalamaları gereken hata sınıfı da tam olarak bu: durum makinesi doğru yazılmış
// olmasına rağmen sistemin bütünü yanlış davranıyordu (duraklatma bayrağı takılı kalıyor, iptal
// zincirin yalnızca son halkasını kesiyor, iş kendiliğinden yeniden başlıyor).

import { test, grup, esit, dogru } from "./yardimci.js";
import { eklenti, bekle, kosulBekle } from "./eklenti.js";
import { ILERLETEN_MESAJLAR, MESAJ_TIPLERI } from "../yt-extension/lib/sozlesme.js";
import { SEMA_SURUMU } from "../yt-extension/lib/state.js";
import * as sesDb from "../yt-extension/lib/ses-db.js";

const SRT = "1\n00:00:00,000 --> 00:00:02,000\nmerhaba\n\n";

// Kod animasyon hattında son onay kapısında (video tarama) bekleyen, sesi ve altyazısı hazır iş.
function isJobu(id) {
  return {
    id,
    schemaVersion: SEMA_SURUMU,
    durum: "ONAY_BEKLIYOR_TARAMA",
    konu: "test",
    senaryo: "metin",
    deneme: 0,
    buyukDeneme: 0,
    hata: null,
    onayIstendi: false,
    elleOnay: false,
    artifacts: {},
    montaj_revizyon: 0,
    final_video: null,
    ses_task_id: "task1",
    altyazi_srt: SRT,
    olusturuldu: new Date().toISOString(),
    guncellendi: new Date().toISOString()
  };
}

async function sesYaz(jobId) {
  await sesDb.sesEkle(jobId, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));
}

export default async function calistir() {
  const e = await eklenti();

  grup("yaşam döngüsü — duraklat / devam et");

  await test("uzantı yeniden yüklenince fren ÇEKİLİ gelir ve dakikalık alarm kurulur", async () => {
    await e.sifirla({ duraksatildi: false });
    await e.kurulumOlayi();
    esit(await e.oku("duraksatildi"), true, "onInstalled duraklatmalı");
    dogru(e.alarmlar.some((a) => a.ad === "tik" && a.periodInMinutes === 1), "1 dakikalık tik alarmı kurulmalı");

    await e.sifirla({ duraksatildi: false });
    await e.baslangicOlayi();
    esit(await e.oku("duraksatildi"), true, "onStartup duraklatmalı");
    dogru(e.alarmlar.some((a) => a.ad === "tik"), "açılışta da alarm kurulmalı");
  });

  await test("fren çekiliyken alarm akışı İLERLETMEZ", async () => {
    const job = isJobu("job_pause");
    job.durum = "SIRADA";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    await e.alarmAtes();
    await bekle(50);
    esit(await e.durum("job_pause"), "SIRADA", "duraklatılmış sistem adım atmamalı");
  });

  await test("fren çekiliyken BAŞLAMIŞ sesin yoklaması sürer; görev başlamamışsa (yeni TTS) adım atılmaz", async () => {
    // 2026-10-26: ses gece hazır oldu, Chrome yeniden açılınca akış duraklatılmış kaldı, iş 9 saat bekledi.
    const surdu = async (id) => ((await e.oku("loglar")) || []).some((k) => k.jobId === id && /kredisiz adım sürüyor/.test(k.mesaj));
    const yokla = isJobu("job_ses_yokla");
    yokla.durum = "SESLENDIRME"; // ses_task_id: "task1" — görev başlamış, adım yalnız yoklar
    await e.sifirla({ duraksatildi: true, jobs: [yokla] });
    await e.alarmAtes();
    await kosulBekle("kredisiz yoklama sürdü", () => surdu("job_ses_yokla"));
    esit(await e.oku("duraksatildi"), true, "fren bırakılmamalı");

    const yeni = isJobu("job_ses_yeni");
    yeni.durum = "SESLENDIRME";
    delete yeni.ses_task_id; // görev yok: adım kredi harcayıp TTS başlatırdı
    await e.sifirla({ duraksatildi: true, jobs: [yeni] });
    await e.alarmAtes();
    await bekle(300);
    dogru(!(await surdu("job_ses_yeni")), "görevi başlamamış ses frende sürmemeli");
    const j = await e.job("job_ses_yeni");
    dogru(!j.ses_task_id && !j.hata, "adım hiç çalışmamalı: " + JSON.stringify({ hata: j.hata, task: j.ses_task_id }));
  });

  await test("operatör onayı freni MERKEZÎ olarak bırakır (yalnızca 'Devam ettir' değil)", async () => {
    // Asıl hata buydu: reload sonrası fren çekili kalıyor, operatör onay veriyor, iş doğru duruma
    // geçiyor ama alarm her seferinde duraklatma kontrolünden geri döndüğü için hiçbir şey olmuyordu.
    const job = isJobu("job_resume"); // ONAY_BEKLIYOR_TARAMA: video tarama onayı
    await e.sifirla({ duraksatildi: true, jobs: [job] });

    const cevap = await e.mesaj({ tip: "onayVer", id: "job_resume" });
    dogru(cevap.ok, "onay kabul edilmeli: " + JSON.stringify(cevap));
    await kosulBekle("fren bırakıldı", async () => (await e.oku("duraksatildi")) === false);
  });

  await test("REDDEDİLEN aksiyon freni bırakmaz", async () => {
    // Fren yalnızca gerçekten kabul edilen aksiyonlarda bırakılmalı: yanlış durumda gelen bir
    // onay isteği sistemi "çalışıyor" hâline geçirmemeli.
    const job = isJobu("job_red");
    job.durum = "SESLENDIRME";
    await e.sifirla({ duraksatildi: true, jobs: [job] });

    const cevap = await e.mesaj({ tip: "onayVer", id: "job_red" });
    dogru(!cevap.ok, "onay bekleyen adım olmadığı için reddedilmeli");
    esit(await e.oku("duraksatildi"), true, "reddedilen aksiyon freni bırakmamalı");
  });

  await test("duraklatma SÜREN zinciri de durdurur", async () => {
    // tik kendini 250 ms'de bir zincirliyor. Duraklatma bayrağına yalnızca alarm baksaydı,
    // "durdur" dedikten sonra akış zincir üzerinden ilerlemeye devam ederdi.
    const job = isJobu("job_zincir");
    job.durum = "SIRADA";
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await e.mesaj({ tip: "tik" });
    esit(await e.durum("job_zincir"), "ARASTIRMA_YAPILIYOR", "tik bir adım ilerletmeli (varsayılan akışta konudan sonra araştırma)");

    await chrome.storage.local.set({ duraksatildi: true });
    await bekle(400); // zincir penceresinden uzun
    esit(await e.durum("job_zincir"), "ARASTIRMA_YAPILIYOR", "fren çekilince zincir ilerlememeli");
  });

  await test("ilerletici mesajların hepsi mesaj sözleşmesinde tanımlı", () => {
    for (const tip of ILERLETEN_MESAJLAR) {
      dogru(MESAJ_TIPLERI.includes(tip), "sözleşmede olmayan ilerletici mesaj: " + tip);
    }
  });

  grup("yaşam döngüsü — başlık seçimi sırası");

  await test("baslikSec verilen sırayı A/B/C yapar; a_basligi paket kurulunca A'nın yerine geçer", async () => {
    const job = isJobu("job_baslik_sira");
    job.durum = "ONAY_BEKLIYOR_BASLIK";
    job.baslik_onerileri = ["B0", "B1", "B2", "B3"].map((b) => ({ baslikDe: b, baslikEn: b + "-en", kapaklar: [{ de: "K" + b, en: "" }] }));
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "baslikSec", id: "job_baslik_sira", indeksler: [3, 0, 2], aBasligi: "Serbest A", aKapak1: "SERBEST KAPAK" });
    dogru(c.ok, JSON.stringify(c));
    let j = await e.job("job_baslik_sira");
    esit(j.secilen_basliklar.map((b) => b.baslikDe), ["B3", "B0", "B2"], "numara sırasına dizilmemeli");
    esit(j.baslik_ozel, "Serbest A");
    await kosulBekle("paket kuruldu", async () => (await e.job("job_baslik_sira")).baslik === "Serbest A", 5000);
    j = await e.job("job_baslik_sira");
    esit(j.baslik_paketleri[0].baslik, "Serbest A", "A paketi serbest metin olmalı");
    esit(j.baslik_paketleri[0].kapakYazisi, "SERBEST KAPAK", "serbest kapak yazısı öneriden gelenin yerine geçmeli");
    esit(j.baslik_paketleri[0].kapakYazisi2, "", "verilmeyen 2. kapak yazısı öneriden kalır");
    dogru(!j.baslik_ozel_kapaklar, "kapak yazıları tüketilmeli");
    esit(j.baslik_paketleri[1].baslik, "B0");
    dogru(!j.baslik_ozel, "tüketilmeli");
  });

  await test("artifactYenile ve adimaDon iş akışında olmayan adıma geri sarmaz", async () => {
    // Kısa akışta kalite (GEMINI_KONTROL) ve araştırma yok: durum atanır, sonraki tik "tanınmayan
    // durum" ile HATA'ya çekerdi ve yenidenDene aynı duruma dönüp yine HATA verirdi.
    const job = isJobu("job_akis_disi");
    job.channelId = "kanal-x";
    job.channelSnapshot = { workflow: { id: "kisa", adimlar: ["script", "audio", "sceneplan", "coderender", "videoqc"] } };
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "artifactYenile", id: "job_akis_disi", dan: "gemini" });
    dogru(!c.ok && /akışında o adım yok/.test(c.hata), JSON.stringify(c));
    const d = await e.mesaj({ tip: "adimaDon", id: "job_akis_disi", hedef: "ARASTIRMA_YAPILIYOR" });
    dogru(!d.ok && /akışında o adım yok/.test(d.hata), JSON.stringify(d));
    esit(await e.durum("job_akis_disi"), "ONAY_BEKLIYOR_TARAMA", "durum değişmemeli");
    const ok = await e.mesaj({ tip: "artifactYenile", id: "job_akis_disi", dan: "ses" });
    dogru(ok.ok, "akıştaki adım (audio) kapıdan geçmeli: " + JSON.stringify(ok));
    esit(await e.durum("job_akis_disi"), "SESLENDIRME");
  });

  await test("açıklamayı yeniden üretmek (MCP aciklama_yenile) sesten önceki işi seslendirmesiz ilerletmez", async () => {
    const job = isJobu("job_aciklama_erken");
    job.durum = "ONAY_BEKLIYOR_BASLIK"; delete job.altyazi_srt; delete job.ses_task_id;
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "artifactYenile", id: "job_aciklama_erken", dan: "aciklama" });
    dogru(!c.ok && /ses ve altyazı hazır olmadan/.test(c.hata), JSON.stringify(c));
    esit(await e.durum("job_aciklama_erken"), "ONAY_BEKLIYOR_BASLIK", "durum değişmemeli");
  });

  grup("yaşam döngüsü — işi bitir");

  await test("'İşi bitir': onay bekleyen iş TAMAM olur, ses korunur, elle bitirildiği kayıtlı", async () => {
    const job = isJobu("job_bitir");
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    await sesYaz("job_bitir");
    const c = await e.mesaj({ tip: "jobBitir", id: "job_bitir" });
    dogru(c.ok && !c.beklemede, JSON.stringify(c));
    const j = await e.job("job_bitir");
    esit(j.durum, "TAMAM");
    esit(j.elle_bitirildi.durum, "ONAY_BEKLIYOR_TARAMA", "hangi aşamada bitirildiği kayıtlı olmalı");
    dogru(e.idb.get("ses:job_bitir")?.blob?.size, "ses silinmemeli"); // sahte IndexedDB get() desteklemiyor: depoya doğrudan bakılır
    dogru(!(await e.mesaj({ tip: "jobBitir", id: "job_bitir" })).ok, "bitmiş iş yeniden bitirilemez");
  });

  await test("'İşi bitir' bayrağı adım sürerken bırakıldıysa sonraki tik uygular", async () => {
    const job = isJobu("job_bitir_bayrak");
    job.durum = "SESLENDIRME"; job.bitir_istendi = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await e.alarmAtes();
    await kosulBekle("bayrak uygulandı", async () => (await e.durum("job_bitir_bayrak")) === "TAMAM");
    dogru(!(await e.job("job_bitir_bayrak")).bitir_istendi, "bayrak tüketilmeli");
  });


  grup("2026-10-24 — takılma uyarısı");

  await test("MCP köprüsü takılmayı söyler: fren çekiliyken akıştaki iş takildi döner", async () => {
    const job = isJobu("job_takili");
    job.durum = "SENARYO_YAZILIYOR";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    let verildi = false, sonuc = null;
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/mcp\/uzanti\/komutlar$/, () => {
      if (verildi) return { ok: true, komutlar: [] };
      verildi = true;
      return { ok: true, komutlar: [{ id: "k1", mesaj: { tip: "mcpIs", id: "job_takili" } }] };
    });
    e.ag.yolla(/\/mcp\/uzanti\/sonuc$/, (u, secenekler) => { sonuc = JSON.parse(secenekler.body); return { ok: true }; });
    await e.alarmAtes();
    await kosulBekle("köprü cevabı", async () => !!sonuc);
    const t = sonuc.cevap && sonuc.cevap.is && sonuc.cevap.is.takildi;
    dogru(t && /duraklatılmış/.test(t.sebep), JSON.stringify(sonuc.cevap && sonuc.cevap.is && { durum: sonuc.cevap.is.durum, takildi: t }));
  });

  await test("kod render geri sarma ve iptal: yardımcı durmadan iş yeni tura geçmez", async () => {
    const job = { ...isJobu("job_kod_geri"), channelId: "kod", durum: "KOD_RENDER",
      channelSnapshot: { workflow: { id: "kod", adimlar: ["audio", "sceneplan", "coderender", "videoqc"] } },
      kod_plan: { taslak: { sahneler: [{}] } }, kod_render: { baslatildi: 1, asama: "render", revizyon: "eski" } };
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    e.ag.yolla(/\/session$/, { ok: true, token: "t" });
    let durdu = false;
    e.ag.yolla(/\/uretici\/is\/job_kod_geri\/iptal$/, () => ({ ok: true, durdu }));
    const red = await e.mesaj({ tip: "adimaDon", id: job.id, hedef: "KOD_RENDER" });
    dogru(!red.ok && /durduğu doğrulanamadı/.test(red.hata), JSON.stringify(red));
    esit((await e.job(job.id)).kod_render.revizyon, "eski");
    durdu = true;
    const kabul = await e.mesaj({ tip: "adimaDon", id: job.id, hedef: "KOD_RENDER" });
    dogru(kabul.ok, JSON.stringify(kabul));
    esit((await e.job(job.id)).kod_render, undefined);
    const iptal = await e.mesaj({ tip: "renderIptal", id: job.id });
    dogru(iptal.ok, JSON.stringify(iptal));
    esit((await e.job(job.id)).durum, "HATA", "iptal edilen kod işi otomatik yeniden başlamaz");
  });

  await e.sifirla();
}
