// Kod render adımı: sahne planı → video (yardımcıdaki üretici paketi) → ses → tarama.
//
// Render yardımcıda arka planda sürer; adım yalnız başlatır ve yoklar (tik zincirini tutmaz,
// seslendirme yoklamasıyla aynı kalıp). Kredi harcamaz. Bitince işin videosu ve TARAMA RAPORU
// (kritik bulgular, uyarılar, kontak tabakalarının yeri) işe yazılır; iş tarama onayına geçer.
import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as bildirim from "../lib/bildirim.js";
import * as jobContext from "../lib/job-context.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as uretici from "../adapters/uretici.js";
import { hazirla } from "./sceneplan-step.js";
import { renderImzasi } from "../lib/yayin.js";

const DURUM = "KOD_RENDER";
// Yalnız yerel üretici yardımcısı (127.0.0.1) yoklanır; kredi/rate-limit tüketmez.
// Uzun aralıklar her aşama geçişine ve sıra boşalmasına gereksiz 5–15 sn ekliyordu.
const YOKLAMA_MS = 2000;
const MESGUL_BEKLEME_MS = 2000;
const AZAMI_YENIDEN_BASLATMA = 2;

export async function calistir(job, runtime) {
  const { state, sonrakiDurum } = stepRuntime.gerekli(runtime, ["state", "sonrakiDurum"]);
  const ctx = await jobContext.olustur(job);
  const kanalAd = ctx.channelId;
  if (!kanalAd) throw new Error("URETICI_ENGEL: KOD_RENDER: iş bir kanala bağlı değil");
  if (!job.kod_plan || !job.kod_plan.taslak) {
    // Plan yok (eski iş, elle durum ataması): önce plan adımı.
    job.durum = "SAHNE_PLANI_YAZILIYOR";
    await log.uyari(DURUM, "sahne planı yok — plan adımına dönüldü", { jobId: job.id });
    return;
  }
  const blenderVar=job.kod_plan.taslak.sahneler?.some(s=>s.tip==="blender");
  if(blenderVar&&!job.blender_kilit?.imza){job.durum="BLENDER_KURULUM";return;}
  const r = job.kod_render && typeof job.kod_render === "object" ? job.kod_render : {};
  const girdiImzasi = renderImzasi(job);
  const taslakOnayli = job.kod_taslak_onayi?.girdiImzasi === girdiImzasi;
  const hedefProfil = taslakOnayli ? "final" : "taslak";
  if (["ses", "altyazi", "sahnePlani"].some((ad) => job.artifacts?.[ad]?.stale)) throw new Error("URETICI_ENGEL: render girdileri güncel değil; önce ses/altyazı/sahne planını yenile");
  if (r.baslatildi && !r.revizyon) throw new Error("URETICI_ENGEL: eski render kaydı; render'ı durdurup yeniden başlat");
  if (r.girdiImzasi && r.girdiImzasi !== girdiImzasi) throw new Error("URETICI_ENGEL: render girdileri değişmiş; yeniden render gerekli");
  if (r.profil && r.profil !== hedefProfil) throw new Error("URETICI_ENGEL: render profili değişmiş; eski renderı durdurup yeniden başlat");

  // --- başlat
  if (!r.baslatildi) {
    if (!r.revizyon) {
      r.revizyon = crypto.randomUUID();
      r.girdiImzasi = girdiImzasi;
      r.profil = hedefProfil;
      job.kod_render = r;
      await state.kaydet(job); // POST'tan önce: worker ölürse aynı render kimliğiyle devam edilir.
    }
    if (!r.hazir) {
      const { derleme } = await hazirla(job, kanalAd, job.kod_plan.taslak);
      if (!derleme.ok) throw new Error("URETICI_ENGEL: KOD_PLAN_RED: " + (derleme.hatalar || []).join(" · "));
      if(blenderVar){
        const b=await uretici.blenderDurum(job,kanalAd);
        if(!b.hazir||b.imza!==job.blender_kilit.imza){delete job.blender_kilit;delete job.kod_render;delete job.kod_taslak_onayi;job.durum="BLENDER_KURULUM";await state.kaydet(job);return;}
      }
      r.hazir = true;
      r.derlemeId = derleme.derlemeId;
      r.zamanlama = { sesGecikme: derleme.ozet?.sesGecikme || 0, sesBosluklari: derleme.ozet?.sesBosluklari || [] };
      job.kod_render = r;
      await state.kaydet(job);
    }
    // Taslak video renderinden önce planı sahne kareleriyle sınar. Aynı derleme için bir kez çalışır;
    // başarısızsa pahalı tam render hiç başlamaz.
    if (hedefProfil === "taslak" && r.preflight?.ok === false) {
      throw new Error("URETICI_ENGEL: PREFLIGHT_RED: " + (r.preflight.hatalar || ["storyboard preflight başarısız"]).slice(0, 8).join(" · "));
    }
    if (hedefProfil === "taslak" && !r.preflight) {
      const pf = await uretici.preflight(job, kanalAd, "taslak");
      r.preflight = { ok: !!pf.ok, atlandi: !!pf.atlandi, hatalar: pf.hatalar || [], uyarilar: pf.uyarilar || [], ozet: pf.ozet || null, tarih: new Date().toISOString() };
      job.storyboard_preflight = r.preflight;
      job.kod_render = r;
      await state.kaydet(job);
      if (!pf.ok) throw new Error("URETICI_ENGEL: PREFLIGHT_RED: " + (pf.hatalar || ["storyboard preflight başarısız"]).slice(0, 8).join(" · "));
      await log.bilgi(DURUM, `storyboard preflight temiz (${pf.ozet?.kare || 0} kare, ${(pf.uyarilar || []).length} uyarı) — taslak render başlayabilir`, { jobId: job.id });
    }
    let b = await uretici.baslat(job, kanalAd);
    if (b.planYok) {
      // Yardımcı çalışma klasörünü temizlemiş ya da yeniden kurulmuş: aynı taslak modele gitmeden derlenir.
      const { derleme } = await hazirla(job, kanalAd, job.kod_plan.taslak);
      if (!derleme.ok) throw new Error("URETICI_ENGEL: KOD_PLAN_RED: kayıtlı sahne planı artık derlenmiyor — " + (derleme.hatalar || []).slice(0, 5).join(" · "));
      r.derlemeId = derleme.derlemeId;
      r.zamanlama = { sesGecikme: derleme.ozet?.sesGecikme || 0, sesBosluklari: derleme.ozet?.sesBosluklari || [] };
      job.kod_render = r;
      await state.kaydet(job);
      b = await uretici.baslat(job, kanalAd);
    }
    if (b.mesgul) {
      if (!r.mesgulBildirildi) await log.bilgi(DURUM, "yardımcıda başka bir render sürüyor — sıra bekleniyor", { jobId: job.id });
      job.kod_render = { ...r, mesgulBildirildi: true };
      job.sonrakiKontrol = Date.now() + MESGUL_BEKLEME_MS;
      await state.kaydet(job);
      return;
    }
    if (!b.basladi && !b.zatenCalisiyor) throw new Error("KOD_RENDER: render başlatılamadı");
    if (b.revizyon !== r.revizyon || b.girdiImzasi !== r.girdiImzasi || b.profil !== r.profil) throw new Error("URETICI_ENGEL: yardımcı render revizyonunu/profilini doğrulamadı; yardımcıyı güncelle/yeniden başlat");
    job.kod_render = { ...r, baslatildi: Date.now(), asama: "render", ilerleme: 0, yenidenBaslatma: Number(r.yenidenBaslatma) || 0 };
    job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
    await state.kaydet(job);
    await log.bilgi(DURUM, `${r.profil} render başladı (${job.kod_plan.uretici || "üretici"}, ${job.kod_plan.ozet?.sahne || "?"} sahne, ${Math.round(job.kod_plan.ozet?.sure || 0)} sn)`, { jobId: job.id });
    return;
  }

  // --- yokla
  const d = await uretici.durum(job);
  if (["render", "ses", "tarama", "bitti"].includes(d.asama) && (d.revizyon !== r.revizyon || d.girdiImzasi !== r.girdiImzasi || d.profil !== r.profil)) {
    throw new Error("URETICI_ENGEL: başka render revizyonunun sonucu reddedildi");
  }
  if (d.asama === "render" || d.asama === "ses" || d.asama === "tarama") {
    if (d.asama !== r.asama) await log.bilgi(DURUM, d.asama === "ses" ? "render bitti — ses birleştiriliyor" : d.asama === "tarama" ? "video taranıyor" : "render sürüyor", { jobId: job.id });
    job.kod_render = { ...r, asama: d.asama, ilerleme: Number(d.ilerleme) || 0 };
    job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
    await state.kaydet(job);
    return;
  }
  if (d.asama === "bitti" && d.video) {
    const rapor = d.rapor || { ok: false, kritik: ["tarama raporu yok"], uyarilar: [] };
    job.final_video = "kod. Çıktı: " + d.video;
    job.montaj_ozet = `kod render (${job.kod_plan.uretici || "üretici"})` + (rapor.ok ? "" : " · ⚠️ TARAMA KRİTİK");
    job.video_tarama = {
      tamamlandi: rapor.tamamlandi === true, revizyon: d.revizyon, profil: d.profil,
      ok: !!rapor.ok, kritik: rapor.kritik || [], uyarilar: rapor.uyarilar || [], sure: rapor.sure || null, lufs: rapor.lufs ?? null,
      tabaka_sayisi: rapor.tabakaSayisi || 0, supheli: rapor.supheli || [], rapor_dosyasi: rapor.raporDosyasi || null,
      kontrol_klasoru: rapor.kontrolDir || null, video: d.video, tarih: new Date().toISOString(),
    };
    job.kod_render = { ...r, asama: "bitti", ilerleme: 1, cacheKullanildi: !!d.cacheKullanildi, bitis: Date.now() };
    artifact.uretildi(job, "mp4", { motor: "kod", profil: r.profil, revizyon: r.revizyon, uretici: job.kod_plan.uretici || "", sahnePlaniRev: job.artifacts?.sahnePlani?.rev || 0 });
    job.render_motoru = "kod";
    job.onayIstendi = false;
    const finalOtomatik = r.profil === "final" && rapor.ok === true && job.kod_taslak_onayi?.girdiImzasi === r.girdiImzasi;
    // Onay durumları normalde operatör girdisi yoksa kuyrukta atlanır. Temiz finalin videoqc
    // adımına bir kez girebilmesi için bu iç bayrak kullanılır; videoqc kullanıcı onayı saymaz.
    job.elleOnay = finalOtomatik;
    job.durum = sonrakiDurum(job, "ONAY_BEKLIYOR_TARAMA");
    const sure = r.baslatildi ? Date.now() - r.baslatildi : 0;
    if (rapor.ok) await log.basari(DURUM, `${r.profil} video hazır${d.cacheKullanildi ? " (önbellekten)" : ""}, otomatik tarama temiz (${(rapor.uyarilar || []).length} uyarı): ${d.video}`, { jobId: job.id, sure });
    else await log.uyari(DURUM, `${r.profil} video hazır ama taramada ${(rapor.kritik || []).length} KRİTİK bulgu: ` + (rapor.kritik || []).slice(0, 3).join(" · "), { jobId: job.id, sure });
    if (!finalOtomatik) await bildirim.kapiBildir(job);
    return;
  }
  if (d.asama === "hata") {
    delete job.kod_render;
    await state.kaydet(job);
    throw new Error("URETICI_ENGEL: KOD_RENDER: " + (d.hata || "render başarısız"));
  }
  // yok | kesildi | iptal: yardımcı yeniden başlamış ya da iş durdurulmuş → sınırlı sayıda yeniden başlat
  const kac = (Number(r.yenidenBaslatma) || 0) + 1;
  if (kac > AZAMI_YENIDEN_BASLATMA) {
    delete job.kod_render;
    await state.kaydet(job);
    throw new Error(`URETICI_ENGEL: KOD_RENDER: render ${AZAMI_YENIDEN_BASLATMA} kez yarıda kaldı (${d.asama}${d.hata ? ": " + d.hata : ""}) — yardımcı açık mı?`);
  }
  job.kod_render = { yenidenBaslatma: kac };
  job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
  await state.kaydet(job);
  await log.uyari(DURUM, `render yarıda kalmış (${d.asama}) — yeniden başlatılıyor (${kac}/${AZAMI_YENIDEN_BASLATMA})`, { jobId: job.id });
}
