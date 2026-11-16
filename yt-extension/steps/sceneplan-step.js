// Sahne planı adımı (kod üretici kanalları): anlatım → üreticinin kataloğundaki sahneler.
//
// Görüntüsü kodla üretilen kanalda (Remotion / three.js / Blender paketi) Flow promptlarının
// yerini SAHNE TASLAĞI alır: model, seslendirmenin cümle birimlerini üreticinin sahne tiplerine
// dağıtır. Taslağı yardımcıdaki derleyici doğrular; reddederse hata listesi modele geri verilir.
//
// Adım üreticinin içini bilmez: katalog metni ve derleme kuralları pakettedir (uretici.json).
// Elle verilen taslak (Claude Code `duzenle` → sahne_plani) modele gitmeden yalnız derlenir.
import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as jobContext from "../lib/job-context.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as kodPlan from "../lib/kod-plan.js";
import * as uretici from "../adapters/uretici.js";

const DURUM = "SAHNE_PLANI_YAZILIYOR";
const DENEME = 3;

function ozetKisalt(ozet) {
  if (!ozet || typeof ozet !== "object") return null;
  const { sure, kare, fps, sahne, tipSayisi, sesGecikme } = ozet;
  return { sure, kare, fps, sahne, tipSayisi, sesGecikme, bosluk: Array.isArray(ozet.sesBosluklari) ? ozet.sesBosluklari.length : 0,
    sinirlar: Array.isArray(ozet.sinirlar) ? ozet.sinirlar.map((s) => ({ i: s.i, tip: s.tip, bas: s.bas, bit: s.bit })) : [] };
}

// Ses + derleme: yardımcıdaki çalışma klasörünü bu işin GÜNCEL sesi ve taslağıyla kurar.
// Render adımı da kullanır (yardımcı klasörü temizlemişse plan modele gitmeden yeniden derlenir).
export async function hazirla(job, kanalAd, taslak) {
  if (!String(job.altyazi_srt || "").trim()) {
    throw new Error("SES_ALTYAZI_YOK: sahne planı altyazı zamanlarına dayanır — seslendirme yeniden çalışmalı (adima_don SESLENDIRME)");
  }
  const ses = await uretici.sesYukle(job);
  const zamanlama = kodPlan.zamanlamaKur(job.altyazi_srt, job.kelime_zamanlari, ses.sure);
  if (!zamanlama.birimler.length) throw new Error("SES_ALTYAZI_YOK: altyazıdan anlatım birimi çıkarılamadı");
  const derleme = taslak ? await uretici.derle(job, kanalAd, taslak, zamanlama) : null;
  return { zamanlama, derleme };
}

export async function calistir(job, runtime) {
  const { adimiCalistir, sonrakiDurum, state } = stepRuntime.gerekli(runtime, ["adimiCalistir", "sonrakiDurum", "state"]);
  const ctx = await jobContext.olustur(job);
  const kanalAd = ctx.channelId;
  if (!kanalAd) throw new Error("URETICI_ENGEL: KOD_PLAN: iş bir kanala bağlı değil; kod üretici kanal profilinden okunur");
  const paket = await uretici.bilgi(kanalAd);
  if (!paket.var) throw new Error("URETICI_ENGEL: KOD_PLAN: " + (paket.hata || "kanalda üretici tanımlı değil"));

  const elle = !!(job.kod_plan && job.kod_plan.elle && job.kod_plan.taslak);
  let taslak = elle ? job.kod_plan.taslak : null;
  let { zamanlama, derleme } = await hazirla(job, kanalAd, taslak);
  let hatalar = derleme && !derleme.ok ? derleme.hatalar || [] : [];

  if (elle) {
    if (!derleme.ok) {
      job.kod_plan = { ...job.kod_plan, hatalar, uyarilar: derleme.uyarilar || [] };
      await state.kaydet(job);
      throw new Error("URETICI_ENGEL: KOD_PLAN_RED: elle verilen sahne planı derlenmedi — " + hatalar.slice(0, 6).join(" · "));
    }
  } else {
    await log.bilgi(DURUM, `${paket.ad || "üretici"}: ${zamanlama.birimler.length} anlatım birimi için sahne planı isteniyor`, { jobId: job.id });
    for (let deneme = 1; deneme <= DENEME; deneme++) {
      const onceki = taslak, oncekiHatalar = hatalar;
      const { sonuc } = await adimiCalistir("kodPlan", job, "kodPlan",
        (s, c) => providerRuntime.adapterAl(s).kodPlanYaz({
          katalog: paket.katalog, birimler: zamanlama.birimler, baslik: job.baslik || job.konu || "",
          oncekiTaslak: onceki, hatalar: oncekiHatalar,
        }, c),
        (x) => x && Array.isArray(x.sahneler) && x.sahneler.length);
      taslak = sonuc;
      derleme = await uretici.derle(job, kanalAd, taslak, zamanlama);
      if (derleme.ok) break;
      hatalar = derleme.hatalar || [];
      await log.uyari(DURUM, `sahne planı derlenmedi (deneme ${deneme}/${DENEME}, ${hatalar.length} hata): ` + hatalar.slice(0, 3).join(" · "), { jobId: job.id });
    }
  }

  job.kod_plan = {
    uretici: paket.ad || "", motor: paket.motor || "", taslak, elle,
    ozet: ozetKisalt(derleme && derleme.ozet), uyarilar: (derleme && derleme.uyarilar) || [],
    hatalar: derleme && derleme.ok ? [] : hatalar, birim: zamanlama.birimler.length, tarih: new Date().toISOString(),
  };
  if (!derleme || !derleme.ok) {
    await state.kaydet(job);
    throw new Error(`URETICI_ENGEL: KOD_PLAN_RED: sahne planı ${DENEME} denemede derlenemedi — ` + hatalar.slice(0, 6).join(" · ")
      + " (is_detay hataları ve anlatım birimlerini verir; duzenle ile sahne_plani gönderilebilir)");
  }
  delete job.kod_render;
  delete job.video_tarama;
  delete job.storyboard_preflight;
  job.final_video = null;
  artifact.uretildi(job, "sahnePlani", { altyaziRev: job.artifacts?.altyazi?.rev || 0, uretici: paket.ad || "", elle });
  const o = job.kod_plan.ozet || {};
  await log.basari(DURUM, `sahne planı hazır: ${o.sahne || "?"} sahne, ${o.tipSayisi || "?"} tip, ${Math.round(o.sure || 0)} sn`
    + (job.kod_plan.uyarilar.length ? ` · ${job.kod_plan.uyarilar.length} uyarı` : ""), { jobId: job.id });
  job.onayIstendi = false;
  job.durum = sonrakiDurum(job, "KOD_RENDER");
}
