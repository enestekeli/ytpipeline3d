// Kodla animasyon hattında güvenli geri dönüş politikaları.

export function kodRenderTemizle(job) {
  delete job.kod_render;
  delete job.video_tarama;
  delete job.storyboard_preflight;
  job.final_video = null;
  if (job.artifacts?.mp4) job.artifacts.mp4.stale = true;
}

export function sesRuntimeTemizle(job) {
  for (const k of ["ses_task_id", "ses_url", "altyazi_srt", "altyazi_url", "ses_bekleme_sonu",
    "altyazi_bekleme_sonu", "altyazi_kurtarma_sonu", "ses_zaman_asimi", "altyazi_istendi",
    "altyazi_son_istek", "anlatim", "kelime_zamanlari", "yerel_tts", "yerel_ses"])
    delete job[k];
  if (job.kod_plan?.taslak && Array.isArray(job.kod_plan.birimMetin)) {
    job.kod_plan_onceki = { taslak: job.kod_plan.taslak, birimMetin: job.kod_plan.birimMetin, elle: !!job.kod_plan.elle };
  }
  delete job.kod_plan;
  delete job.blender_kilit;
  kodRenderTemizle(job);
}

function baslikTemizle(job) {
  job.baslik_onerileri = null;
  job.baslik_paketleri = null;
  delete job.secilen_basliklar;
  delete job.baslik;
}

function downstreamTemizle(job) {
  sesRuntimeTemizle(job);
  delete job.aciklama;
  delete job.bolumler;
  delete job.kaynakca;
}

export const REWIND_POLITIKASI = {
  KONU_BULMA: { maliyet: "yok", hazirla(j, a) { j.konu_onerileri = null; delete j.secilen_konu; baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["senaryo"]); } },
  ONAY_BEKLIYOR_KONU: { maliyet: "yok", hazirla(j, a) { delete j.secilen_konu; baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["senaryo"]); } },
  ARASTIRMA_YAPILIYOR: { maliyet: "yok", hazirla(j, a) { delete j.research; delete j.narrative; baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["research"]); } },
  ANLATI_HAZIRLANIYOR: { maliyet: "yok", hazirla(j, a) { delete j.narrative; baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["narrative"]); } },
  SENARYO_YAZILIYOR: { maliyet: "yok", hazirla(j, a) { baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["senaryo"]); } },
  GEMINI_KONTROL: { maliyet: "yok", hazirla(j, a) { j.gemini_notu = null; j.gemini_karar = null; baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["gemini"]); } },
  GEMINI_ONAY_BEKLIYOR: { maliyet: "yok", hazirla(j) { j.elleOnay = false; } },
  BASLIK_VE_PAKET: { maliyet: "yok", hazirla(j, a) { baslikTemizle(j); downstreamTemizle(j); a.invalidate(j, ["baslik"]); } },
  ONAY_BEKLIYOR_BASLIK: { maliyet: "yok", hazirla(j) { delete j.secilen_basliklar; } },
  SESLENDIRME: { maliyet: "tts", hazirla(j, a) { sesRuntimeTemizle(j); j.yerel_tts_zorla = true; a.staleEt(j, "ses"); a.invalidate(j, ["ses"]); } },
  ACIKLAMA_YAZILIYOR: { maliyet: "yok", hazirla(j, a) { delete j.aciklama; delete j.bolumler; delete j.kaynakca; a.staleEt(j, "aciklama"); } },
  SAHNE_PLANI_YAZILIYOR: { maliyet: "yok", hazirla(j, a) { if (!j.kod_plan?.elle) delete j.kod_plan; delete j.blender_kilit; kodRenderTemizle(j); delete j.kod_taslak_onayi; if (j.artifacts?.sahnePlani) a.staleEt(j, "sahnePlani"); } },
  BLENDER_KURULUM: { maliyet: "yok", hazirla(j) { if(!j.kod_plan?.taslak?.sahneler?.some(s=>s.tip==="blender"))throw new Error("Blender sahnesi yok");delete j.blender_kilit;delete j.kod_taslak_onayi;kodRenderTemizle(j); } },
  KOD_RENDER: { maliyet: "yok", hazirla(j) { kodRenderTemizle(j); delete j.kod_taslak_onayi; } },
  ONAY_BEKLIYOR_TARAMA: { maliyet: "yok", hazirla(j) { j.elleOnay = false; } },
};

function runtimeTemizle(job) {
  job.deneme = 0; job.buyukDeneme = 0; job.hata = null; job.hata_durum = null;
  job.onayIstendi = false; job.oturumBildirildi = false;
  for (const k of ["sonrakiKontrol", "elleOnay", "render_iptal", "op"]) delete job[k];
}

export function adimaDon(job, hedef, artifact) {
  const politika = REWIND_POLITIKASI[hedef];
  if (!politika) throw new Error(`adimaDon: bilinmeyen hedef: ${hedef}`);
  if (job.op) throw new Error("yarıda kalmış ücretli işlem var; yeniden denemeden önce sonucu netleştir");
  runtimeTemizle(job);
  politika.hazirla(job, artifact);
  job.durum = hedef;
  return politika.maliyet;
}

export function altyaziyaDonulebilir(job) {
  if (!job || !String(job.altyazi_srt || "").trim()) return false;
  const son = ["ACIKLAMA_YAZILIYOR", "SAHNE_PLANI_YAZILIYOR", "BLENDER_KURULUM", "KOD_RENDER", "ONAY_BEKLIYOR_TARAMA", "TAMAM"];
  return son.includes(job.durum) || (job.durum === "HATA" && ["SESLENDIRME", ...son].includes(job.hata_durum));
}
