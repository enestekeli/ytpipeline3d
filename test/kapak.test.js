// Kapak metni ve sahnesi başlık adımından gelir. Kapak görseli üretimi (Flow) kaldırıldı; kapağı
// operatör kendisi üretir, hat yalnız YAZI1/YAZI2 + sahne önerisini pakete taşır.

import { test, grup, esit, dogru } from "./yardimci.js";
import { baslikOnerileriAyristir } from "../yt-extension/lib/parsers.js";
import { paketleriKur } from "../yt-extension/steps/package-step.js";
import { VARSAYILAN } from "../yt-extension/lib/promptlar.js";

export default async function calistir() {
  grup("kapak metni ve sahnesi (başlık paketi)");

  await test("başlık cevabındaki kapak sahnesi pakete taşınır", () => {
    const cevap = `###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: What Your Doctor Does in the Second Reading That You Skip at Home
BASLIK_EN:
KAPAK1_KANAL: CHECK YOUR BLOOD PRESSURE
KAPAK1_EN:
KAPAK2_KANAL: TWICE AT HOME
KAPAK2_EN:
KAPAK_SAHNE_EN: A relaxed older adult in a cosy armchair beside a home monitor with a blank screen.
###BITIS###`;
    const [o] = baslikOnerileriAyristir(cevap);
    esit(o.kapakSahne, "A relaxed older adult in a cosy armchair beside a home monitor with a blank screen.");
    const [p] = paketleriKur([o]);
    esit(p.kapakSahne, o.kapakSahne);
    esit(p.kapakYazisi2, "TWICE AT HOME");
  });

  await test("başlık promptu kapak sahnesini ister; sahnede yazı/sayı yasak", () => {
    const p = VARSAYILAN.baslik.metin;
    dogru(p.includes("KAPAK_SAHNE_EN:"), "çıktı biçiminde alan");
    dogru(p.includes("yazı, sayı, ekran değeri"), "reddedilme sebebi olan sayılar yasak");
  });
}
