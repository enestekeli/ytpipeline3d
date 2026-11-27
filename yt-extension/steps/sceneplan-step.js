// Sahne planı adımı (kod üretici kanalları): anlatım → üreticinin kataloğundaki sahneler.
//
// Görüntüsü kodla üretilen kanalda (Remotion / Three.js / Blender paketi) model,
// seslendirmenin cümle birimlerini üreticinin sahne tiplerine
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
import * as kitIhtiyaci from "../lib/kit-ihtiyaci.js";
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

  // Derleyiciden gelen kit açığı da modelin kendi raporu gibi durdurulur.
  const kitEngeli = async (sonuc, plan, planElle) => {
    const ihtiyaclar = kitIhtiyaci.temizle(sonuc);
    if (!ihtiyaclar.length) return;
    job.kod_plan = { uretici: paket.ad || "", motor: paket.motor || "", taslak: plan, elle: planElle,
      birimMetin: zamanlama.birimler.map(b => b.metin), kitIhtiyaclari: ihtiyaclar,
      ozet: null, uyarilar: sonuc.uyarilar || [], hatalar: sonuc.hatalar || [], birim: zamanlama.birimler.length, tarih: new Date().toISOString() };
    await state.kaydet(job);
    throw new Error("URETICI_ENGEL: KIT_EKSIK: " + kitIhtiyaci.hataOzeti(ihtiyaclar));
  };
  await kitEngeli(derleme, taslak, elle);

  // SES YENİDEN ALINDIYSA önceki plan (elle düzeltilmiş ya da modelin yazdığı) yeni birimlere taşınır;
  // derlenirse model hiç çağrılmaz. Derlenmezse taşınmış taslak ve hataları modele "önceki taslak" olarak gider.
  let tasindi = false;
  const onceki = job.kod_plan_onceki;
  if (!elle && onceki && onceki.taslak && Array.isArray(onceki.birimMetin)) {
    const t = kodPlan.taslakTasi(onceki.taslak, onceki.birimMetin, zamanlama.birimler.map((b) => b.metin));
    if (t.ok) {
      const d = await uretici.derle(job, kanalAd, t.taslak, zamanlama);
      taslak = t.taslak;
      await kitEngeli(d, taslak, !!onceki.elle);
      if (d.ok) {
        derleme = d; tasindi = true; hatalar = [];
        await log.basari(DURUM, `önceki sahne planı yeni sese taşındı (anlatımın %${Math.round(t.oran * 100)}'i aynı`
          + (t.silinenBirim ? `, ${t.silinenBirim} cümle silinmiş` : "") + (t.dusenSahne ? `, ${t.dusenSahne} sahne düştü` : "") + "); model çağrılmadı", { jobId: job.id });
      } else {
        hatalar = d.hatalar || [];
        await log.uyari(DURUM, `önceki plan yeni sese taşındı ama derlenmedi (${hatalar.length} hata): ` + hatalar.slice(0, 3).join(" · ") + " — modele önceki taslak olarak veriliyor", { jobId: job.id });
      }
    } else {
      await log.bilgi(DURUM, "önceki plan taşınamadı (" + (t.sebep || "?") + "); plan baştan yazdırılıyor", { jobId: job.id });
    }
  }
  const planElle = elle || (tasindi && !!onceki.elle);

  if (elle) {
    if (!derleme.ok) {
      job.kod_plan = { ...job.kod_plan, hatalar, uyarilar: derleme.uyarilar || [] };
      await state.kaydet(job);
      throw new Error("URETICI_ENGEL: KOD_PLAN_RED: elle verilen sahne planı derlenmedi — " + hatalar.slice(0, 6).join(" · "));
    }
  } else if (!tasindi) {
    await log.bilgi(DURUM, `${paket.ad || "üretici"}: ${zamanlama.birimler.length} anlatım birimi için sahne planı isteniyor`, { jobId: job.id });
    for (let deneme = 1; deneme <= DENEME; deneme++) {
      const onceki = taslak, oncekiHatalar = hatalar;
      const { sonuc } = await adimiCalistir("kodPlan", job, "kodPlan",
        (s, c) => providerRuntime.adapterAl(s).kodPlanYaz({
          katalog: paket.katalog, birimler: zamanlama.birimler, baslik: job.baslik || job.konu || "",
          oncekiTaslak: onceki, hatalar: oncekiHatalar,
        }, c),
        (x) => x && ((Array.isArray(x.sahneler) && x.sahneler.length) || kitIhtiyaci.temizle(x).length));
      taslak = sonuc;
      const ihtiyaclar = kitIhtiyaci.temizle(taslak);
      if (ihtiyaclar.length) {
        job.kod_plan = {
          uretici: paket.ad || "", motor: paket.motor || "", taslak, elle: false,
          birimMetin: zamanlama.birimler.map((b) => b.metin), kitIhtiyaclari: ihtiyaclar,
          ozet: null, uyarilar: [], hatalar: [], birim: zamanlama.birimler.length, tarih: new Date().toISOString(),
        };
        await state.kaydet(job);
        await log.uyari(DURUM, `${ihtiyaclar.length} anlatım ihtiyacı mevcut kitte dürüstçe çizilemiyor; senaryo korunarak kit geliştirme kapısı açıldı`, { jobId: job.id });
        throw new Error("URETICI_ENGEL: KIT_EKSIK: " + kitIhtiyaci.hataOzeti(ihtiyaclar)
          + " (is_detay alanlar:[\"sahne_plani\"] → kit_ihtiyaclari; kiti geliştirip yeniden_dene)");
      }
      derleme = await uretici.derle(job, kanalAd, taslak, zamanlama);
      await kitEngeli(derleme, taslak, false);
      if (derleme.ok) break;
      hatalar = derleme.hatalar || [];
      await log.uyari(DURUM, `sahne planı derlenmedi (deneme ${deneme}/${DENEME}, ${hatalar.length} hata): ` + hatalar.slice(0, 3).join(" · "), { jobId: job.id });
    }
  }

  job.kod_plan = {
    uretici: paket.ad || "", motor: paket.motor || "", taslak, elle: planElle,
    // Birim metinleri planla birlikte saklanır: ses yeniden alınırsa plan bu metinlerle yeni birimlere taşınır.
    birimMetin: zamanlama.birimler.map((b) => b.metin),
    ozet: ozetKisalt(derleme && derleme.ozet), uyarilar: (derleme && derleme.uyarilar) || [],
    hatalar: derleme && derleme.ok ? [] : hatalar, kitIhtiyaclari: [], birim: zamanlama.birimler.length, tarih: new Date().toISOString(),
  };
  if (!derleme || !derleme.ok) {
    await state.kaydet(job);
    throw new Error(`URETICI_ENGEL: KOD_PLAN_RED: sahne planı ${DENEME} denemede derlenemedi — ` + hatalar.slice(0, 6).join(" · ")
      + " (is_detay hataları ve anlatım birimlerini verir; duzenle ile sahne_plani gönderilebilir)");
  }
  delete job.kod_plan_onceki;
  delete job.kod_render;
  delete job.video_tarama;
  delete job.storyboard_preflight;
  job.final_video = null;
  artifact.uretildi(job, "sahnePlani", { altyaziRev: job.artifacts?.altyazi?.rev || 0, uretici: paket.ad || "", elle: planElle });
  const o = job.kod_plan.ozet || {};
  await log.basari(DURUM, `sahne planı hazır: ${o.sahne || "?"} sahne, ${o.tipSayisi || "?"} tip, ${Math.round(o.sure || 0)} sn`
    + (job.kod_plan.uyarilar.length ? ` · ${job.kod_plan.uyarilar.length} uyarı` : ""), { jobId: job.id });
  job.onayIstendi = false;
  delete job.blender_kilit;
  delete job.kod_taslak_onayi;
  const hedef = sonrakiDurum(job, "KOD_RENDER");
  job.durum = hedef === "KOD_RENDER" && taslak.sahneler.some(s=>s.tip==="blender") ? "BLENDER_KURULUM" : hedef;
}
