import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import { adimaDon, kodRenderTemizle, sesRuntimeTemizle, REWIND_POLITIKASI, altyaziyaDonulebilir } from "../yt-extension/lib/rewind.js";

function artifact() {
  const invalid = [], stale = [];
  return { invalidate(_job, fields) { invalid.push(...fields); }, staleEt(job, ad) { stale.push(ad); job.artifacts ||= {}; job.artifacts[ad] ||= {}; job.artifacts[ad].stale = true; }, invalid, stale };
}
const job = (ek = {}) => ({ id: "j", durum: "TAMAM", deneme: 3, buyukDeneme: 2, hata: "x", onayIstendi: true, ...ek });

export default async function calistir() {
  grup("rewind — kodla animasyon hattı");
  await test("bilinmeyen hedef ve yarım ücretli işlem reddedilir", async () => {
    await patlar(() => adimaDon(job(), "YOK", artifact()), /bilinmeyen hedef/);
    await patlar(() => adimaDon(job({ op: { tur: "tts" } }), "SESLENDIRME", artifact()), /ücretli işlem/);
  });
  await test("runtime sayaçları temizlenir ve hedef atanır", () => {
    const j = job({ elleOnay: true, sonrakiKontrol: 4 });
    esit(adimaDon(j, "KOD_RENDER", artifact()), "yok");
    esit(j.durum, "KOD_RENDER"); esit(j.deneme, 0); esit(j.buyukDeneme, 0); esit(j.hata, null);
    dogru(!("elleOnay" in j) && !("sonrakiKontrol" in j));
  });
  await test("kod render temizliği yalnız kod çıktılarını bayatlatır", () => {
    const j = job({ kod_render: {}, video_tarama: {}, storyboard_preflight: {}, final_video: "x.mp4", artifacts: { mp4: { stale: false } } });
    kodRenderTemizle(j);
    dogru(!("kod_render" in j) && !("video_tarama" in j) && !("storyboard_preflight" in j));
    esit(j.final_video, null); esit(j.artifacts.mp4.stale, true);
  });
  await test("ses geri sarma ses ve sonraki kod çıktılarını temizler", () => {
    const a = artifact();
    const j = job({ ses_task_id: "t", ses_url: "s", altyazi_srt: "srt", kod_render: {}, final_video: "v.mp4" });
    esit(adimaDon(j, "SESLENDIRME", a), "tts");
    dogru(!("ses_task_id" in j) && !("ses_url" in j) && !("altyazi_srt" in j) && !("kod_render" in j));
    esit(j.final_video, null); dogru(a.stale.includes("ses") && a.invalid.includes("ses"));
  });
  await test("önceki elle sahne planı ses yenilenirken korunur", () => {
    const j = job({ kod_plan: { taslak: { sahneler: [] }, birimMetin: ["a"], elle: true } });
    sesRuntimeTemizle(j);
    esit(j.kod_plan_onceki.elle, true); dogru(!("kod_plan" in j));
  });
  await test("sahne planı geri sarma elle taslağı korur, renderı temizler", () => {
    const j = job({ kod_plan: { elle: true, taslak: {} }, kod_render: {}, kod_taslak_onayi: true, final_video: "v" });
    adimaDon(j, "SAHNE_PLANI_YAZILIYOR", artifact());
    dogru(!!j.kod_plan); dogru(!("kod_render" in j)); dogru(!("kod_taslak_onayi" in j)); esit(j.final_video, null);
  });
  await test("kod hattındaki bütün geri dönüş hedefleri tanımlıdır", () => {
    for (const durum of ["KONU_BULMA", "ONAY_BEKLIYOR_KONU", "ARASTIRMA_YAPILIYOR", "ANLATI_HAZIRLANIYOR", "SENARYO_YAZILIYOR", "GEMINI_KONTROL", "GEMINI_ONAY_BEKLIYOR", "BASLIK_VE_PAKET", "ONAY_BEKLIYOR_BASLIK", "SESLENDIRME", "ACIKLAMA_YAZILIYOR", "SAHNE_PLANI_YAZILIYOR", "KOD_RENDER", "ONAY_BEKLIYOR_TARAMA"])
      dogru(durum in REWIND_POLITIKASI, durum);
  });
  await test("altyazı kapısı yalnız ses sonrası kod durumlarında açılır", () => {
    dogru(!altyaziyaDonulebilir({ durum: "SENARYO_YAZILIYOR", altyazi_srt: "x" }));
    dogru(altyaziyaDonulebilir({ durum: "KOD_RENDER", altyazi_srt: "x" }));
    dogru(altyaziyaDonulebilir({ durum: "HATA", hata_durum: "KOD_RENDER", altyazi_srt: "x" }));
  });
}
