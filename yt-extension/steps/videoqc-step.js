// Video tarama onayı (kod üretici kanalları): otomatik tarama + GÖZLE inceleme kapısı.
//
// Otomatik tarama (yardımcı) siyah/boş/donmuş görüntüyü, tek karelik parlamayı, süre ve ses
// sorunlarını yakalar; üst üste binen nesneyi, taşan yazıyı, yanlış sahneyi YAKALAYAMAZ. O yüzden
// iş burada durur: Claude Code (ya da operatör) kontak tabakalarının TAMAMINA bakar, sonra onaylar.
// Sorun varsa sahne planı düzeltilir (duzenle → sahne_plani) ve iş KOD_RENDER'a döndürülür.
import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as uretici from "../adapters/uretici.js";
import { renderImzasi, videoOnayEngeli, yayinDosyalari } from "../lib/yayin.js";

export async function onayla(job, runtime) {
  const { onayKapisi } = stepRuntime.gerekli(runtime, ["onayKapisi"]);
  const t = job.video_tarama || {};
  const profil = t.profil || job.kod_render?.profil || "final";
  const otomatikFinal = profil === "final" && t.ok === true && job.kod_taslak_onayi?.girdiImzasi === renderImzasi(job);
  if (!otomatikFinal && !(await onayKapisi(job))) return;
  const engel = videoOnayEngeli(job) || yayinDosyalari(job).hatalar.join(" · ");
  if (engel) throw new Error("URETICI_ENGEL: VIDEO_ONAY: " + engel);

  if (profil === "taslak") {
    if(job.kod_plan?.taslak?.sahneler?.some(s=>s.tip==="blender")){
      if(!job.blender_kilit?.imza||t.ok!==true)throw Error("URETICI_ENGEL: temiz Blender taslak ve güncel kilit gerekli");
      await uretici.blenderTaslakOnayla(job,job.channelId,renderImzasi(job),t.revizyon);
    }
    job.kod_taslak_onayi = { girdiImzasi: renderImzasi(job), revizyon: t.revizyon, video: t.video, tarih: new Date().toISOString() };
    job.taslak_video = t.video || null;
    delete job.kod_render;
    delete job.video_tarama;
    job.final_video = null;
    if (job.artifacts?.mp4) artifact.staleEt(job, "mp4");
    job.onayIstendi = false;
    job.elleOnay = false;
    job.durum = "KOD_RENDER";
    await log.basari("ONAY_BEKLIYOR_TARAMA", "taslak görsel QC onaylandı — 1080p final render sıraya alındı", { jobId: job.id });
    return;
  }

  job.video_tarama = { ...t, onaylandi: new Date().toISOString() };
  job.elleOnay = false;
  job.durum = "TAMAM";
  const toplamSure = job.olusturuldu ? Date.now() - new Date(job.olusturuldu).getTime() : 0;
  if (t.ok === false) {
    await log.uyari("ONAY_BEKLIYOR_TARAMA", "video, taramadaki kritik bulgulara RAĞMEN kabul edildi: " + (t.kritik || []).slice(0, 3).join(" · "), { jobId: job.id, sure: toplamSure });
  } else {
    await log.basari("ONAY_BEKLIYOR_TARAMA", `${otomatikFinal ? "taslak onayına bağlı final otomatik taramadan geçti" : "video tarama onayından geçti"}: ` + String(job.final_video || ""), { jobId: job.id, sure: toplamSure });
  }
}
