// Erken kit uygunluk kapısı.
//
// Kesin sahne planı ses zamanlarına ihtiyaç duyar; fakat kitte eksik bir mekanizma olduğunu
// anlamak için TTS beklemek gereksizdir. Bu kapı bitmiş senaryoyu üretici kataloğuyla
// karşılaştırır. Senaryoyu değiştirmez, görsel ikame yapmaz ve eksik varsa TTS'den önce durur.

import * as artifact from "../lib/artifact.js";
import * as jobContext from "../lib/job-context.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as uretici from "../adapters/uretici.js";
import * as kitIhtiyaci from "../lib/kit-ihtiyaci.js";

function kodHattiMi(job) {
  const adimlar = job && job.channelSnapshot && job.channelSnapshot.workflow && job.channelSnapshot.workflow.adimlar;
  // Üretici ayarı olmayan sentetik/eski workflow kayıtlarında katalog da yoktur; kesin
  // sceneplan adımı mevcut hata davranışını korur. Gerçek kod kanalı snapshot'ında uretici vardır.
  return Array.isArray(adimlar) && adimlar.includes("sceneplan")
    && !!(job.channelSnapshot && job.channelSnapshot.uretici);
}

export function guncelMi(job) {
  return !!(job && job.kit_kontrol && job.kit_kontrol.durum === "uygun"
    && job.kit_kontrol.senaryoHash === artifact.hash(job.senaryo));
}

export async function kontrolEt(job, runtime, log) {
  if (!kodHattiMi(job)) return { atlandi: true, sebep: "kod üretici workflow'u değil" };
  if (!String(job.senaryo || "").trim()) throw new Error("KIT_KONTROL: senaryo yok");
  if (guncelMi(job)) return { uygun: true, onbellek: true };

  const { adimiCalistir, state } = stepRuntime.gerekli(runtime, ["adimiCalistir", "state"]);
  const ctx = await jobContext.olustur(job);
  const kanalAd = ctx.channelId;
  if (!kanalAd) throw new Error("URETICI_ENGEL: KIT_KONTROL: iş bir kanala bağlı değil");
  const paket = await uretici.bilgi(kanalAd);
  if (!paket.var) throw new Error("URETICI_ENGEL: KIT_KONTROL: " + (paket.hata || "kanalda üretici tanımlı değil"));

  if (log) await log.bilgi("KIT_KONTROL", `${paket.ad || "üretici"}: senaryo seslendirmeden önce katalogla karşılaştırılıyor`, { jobId: job.id });
  const { sonuc } = await adimiCalistir("kitKontrol", job, null,
    (s, c) => providerRuntime.adapterAl(s).kitUygunlukKontrol({
      katalog: paket.katalog,
      senaryo: job.senaryo,
      baslik: job.baslik || job.konu || "",
    }, c),
    (x) => x && Array.isArray(x.kitIhtiyaclari),
    "erken-kit-uygunluk-v1");

  const ihtiyaclar = kitIhtiyaci.temizle(sonuc);
  job.kit_kontrol = {
    durum: ihtiyaclar.length ? "eksik" : "uygun",
    senaryoHash: artifact.hash(job.senaryo),
    uretici: paket.ad || "",
    kitIhtiyaclari: ihtiyaclar,
    tarih: new Date().toISOString(),
  };
  await state.kaydet(job);

  if (ihtiyaclar.length) {
    if (log) await log.uyari("KIT_KONTROL", `${ihtiyaclar.length} kit açığı bulundu; senaryo korunarak seslendirmeden önce durduruldu`, { jobId: job.id });
    throw new Error("URETICI_ENGEL: KIT_EKSIK_ERKEN: " + kitIhtiyaci.hataOzeti(ihtiyaclar)
      + " — senaryoyu değiştirme; kiti geliştirip yeniden_dene");
  }
  if (log) await log.basari("KIT_KONTROL", "erken kit kontrolü temiz; kalite ve paket adımlarına geçilebilir", { jobId: job.id });
  return { uygun: true, onbellek: false };
}
