import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import { renderImzasi, videoOnayEngeli, yayinDosyalari, yayinManifesti } from "../yt-extension/lib/yayin.js";
import { baslikOnerileriAyristir } from "../yt-extension/lib/parsers.js";
import { growthRecordOlustur } from "../yt-extension/lib/growth-record.js";
import { onayla } from "../yt-extension/steps/videoqc-step.js";
import { arsivle } from "../yt-extension/lib/kanal-istemci.js";
import { _tokenSifirla } from "../yt-extension/adapters/helper-istemci.js";

function is() {
  const j = { id: "yayin_test", channelId: "test", durum: "TAMAM", baslik: "Why?", senaryo: "Subscribe now.",
    altyazi_srt: "1\n00:00:01,000 --> 00:00:02,000\nSubscribe now.\n\n2\n00:00:02,000 --> 00:00:03,000\nThe answer.\n",
    bolumler: "00:00 Opening\n00:02 Answer", aciklama: "Description\n00:00 Opening\n00:02 Answer",
    kod_plan: { taslak: { sahneler: [{ tip: "bir" }, { tip: "iki" }] } },
    kod_render: { asama: "bitti", profil: "final", revizyon: "rev-12345", zamanlama: { sesGecikme: 0.5, sesBosluklari: [{ t: 2, sure: 3 }] } },
    final_video: "kod. Çıktı: video.mp4", video_tarama: { video: "video.mp4", sure: 8, profil: "final", revizyon: "rev-12345", tamamlandi: true, tabaka_sayisi: 1, ok: true },
    artifacts: { mp4: { rev: 1, stale: false, source: { profil: "final", revizyon: "rev-12345" } } } };
  j.kod_render.girdiImzasi = renderImzasi(j);
  return j;
}

export default async function calistir() {
  grup("yayın bütünlüğü");
  await test("boş çeviri alanları sonraki başlık/kapak etiketini yutmaz (CRLF dahil)", () => {
    for (const eol of ["\n", "\r\n"]) {
      const [o] = baslikOnerileriAyristir(["###ONERI_1###", "BASLIK_KANAL: Why?", "BASLIK_EN: ", "KAPAK1_KANAL: ROOM?", "KAPAK1_EN:", "KAPAK2_KANAL: LOOK", "KAPAK2_EN:", "KAPAK_SAHNE_EN: house", "###BITIS###"].join(eol));
      esit([o.baslikEn, o.kapaklar[0].en, o.kapaklar[1].en, o.kapakSahne], ["", "", "", "house"]);
    }
  });
  await test("eksik, bayat, başka revizyona ait ve yarım taranmış video onaylanamaz", async () => {
    chromeKur();
    const degisiklikler = [j => delete j.final_video, j => delete j.video_tarama,
      j => j.artifacts.mp4.stale = true, j => j.kod_plan.taslak.sahneler.push({ tip: "uc" }),
      j => j.senaryo += " Changed.", j => j.video_tarama.revizyon = "eski", j => j.video_tarama.tamamlandi = false,
      j => j.video_tarama.tabaka_sayisi = 0];
    for (const degistir of degisiklikler) {
      const j = is(); j.durum = "ONAY_BEKLIYOR_TARAMA"; degistir(j);
      dogru(videoOnayEngeli(j));
      await patlar(() => onayla(j, { onayKapisi: async () => true }), /VIDEO_ONAY/);
      esit(j.durum, "ONAY_BEKLIYOR_TARAMA");
    }
  });
  await test("yayın altyazısı, bölüm ve CTA render boşluklarına oturur; kaynak SRT değişmez", () => {
    const j = is(), onceki = j.altyazi_srt;
    const d = yayinDosyalari(j);
    dogru(d.altyazi.includes("00:00:01,500 --> 00:00:02,500"), "bitiş boşluğun önünde kalır");
    dogru(d.altyazi.includes("00:00:05,500 --> 00:00:06,500"), "boşluk sonraki başlangıca eklenir");
    esit(d.bolumler, "00:00 Opening\n00:05 Answer");
    dogru(d.aciklama.endsWith(d.bolumler));
    esit(j.altyazi_srt, onceki);
    const g = growthRecordOlustur(j);
    esit([g.creative.sceneCount, g.pipeline.renderEngine, g.creative.ctaTimestamps[0].start], [2, "kod", 1.5]);
    esit(d.hatalar, []);
    dogru(yayinManifesti(j).hazir);
    j.video_tarama.sure = 4;
    dogru(yayinDosyalari(j).hatalar.length > 0);
    dogru(!yayinManifesti(j).hazir);
  });
  await test("yayın paketi başlık değişince yeni revizyon alır; eski render onayı yeni ses için geçmez", () => {
    const j = is(), m = yayinManifesti(j);
    j.baslik = "New title";
    dogru(yayinManifesti(j).revizyon !== m.revizyon);
    esit(videoOnayEngeli(j), null, "başlık tek başına videoyu yeniden üretmez");
    j.artifacts.ses = { rev: 2 };
    dogru(videoOnayEngeli(j));
  });
  await test("eşzamanlı arşiv yazıları sıraya girer; son metin ve öğrenme kaydı aynı revizyondadır", async () => {
    chromeKur(); _tokenSifirla();
    const eskiFetch = globalThis.fetch, dosyalar = new Map();
    const yazilar = [];
    globalThis.fetch = async (url, o = {}) => {
      if (String(url).endsWith("/session")) return { ok: true, status: 200, json: async () => ({ ok: true, token: "t" }) };
      const b = JSON.parse(o.body || "{}");
      if (b.dosya) { await new Promise(r => setTimeout(r, b.dosya === "02-senaryo.txt" ? 5 : 0)); dosyalar.set(b.dosya, b.icerik); yazilar.push(b.dosya); }
      return { ok: true, status: 200, json: async () => ({ ok: true, yol: "archive" }) };
    };
    try {
      const a = is(), b = is(); b.baslik = "Second title";
      await Promise.all([arsivle(a, ["durum"]), arsivle(b, ["baslik"])]);
      const g = JSON.parse(dosyalar.get("07-growth-record.json")), m = JSON.parse(dosyalar.get("09-yayin-manifest.json"));
      esit(g.creative.title, "Second title");
      esit(g.pipeline.publicationRevision, m.revizyon);
      dogru(m.hazir);
      dogru(dosyalar.get("09-yayin-altyazi.srt").includes("00:00:05,500"));
      dogru(yazilar.indexOf("07-growth-record.json") < yazilar.lastIndexOf("09-yayin-manifest.json"));
    } finally { globalThis.fetch = eskiFetch; _tokenSifirla(); }
  });
}
