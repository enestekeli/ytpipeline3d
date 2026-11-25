// Kod üretici katmanı: görüntüsü KODLA üretilen kanallar (Remotion / three.js / Blender paketleri).
//
//   1. Yardımcı modülü (ffmpeg-helper/uretici.js): ses filtresi, tarama çözümleyicileri, hüküm kuralları
//   2. Sahte bir üretici paketiyle uçtan uca: derle → render → ses birleştir → tara (ffmpeg varsa)
//   3. Uzantı: anlatım birimleri, sahne planı düzenleme, workflow geçişleri, render ve tarama adımları
//   4. Bina kiti derleyicisi (pilot-animasyon/araclar/plan-derle.mjs; klasör varsa)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import * as kodPlan from "../yt-extension/lib/kod-plan.js";
import * as diskDuzenleme from "../yt-extension/lib/disk-duzenleme.js";
import * as workflow from "../yt-extension/lib/workflow.js";
import * as workflowEngine from "../yt-extension/lib/workflow-engine.js";
import * as legacyState from "../yt-extension/steps/legacy-state.js";
import * as registry from "../yt-extension/steps/registry.js";
import * as coderenderStep from "../yt-extension/steps/coderender-step.js";
import * as sceneplanStep from "../yt-extension/steps/sceneplan-step.js";
import * as kitcheck from "../yt-extension/steps/kitcheck.js";
import * as videoqcStep from "../yt-extension/steps/videoqc-step.js";
import * as mcpKopru from "../yt-extension/lib/mcp-kopru.js";
import * as rewind from "../yt-extension/lib/rewind.js";
import * as artifact from "../yt-extension/lib/artifact.js";
import { renderImzasi } from "../yt-extension/lib/yayin.js";
import { AKIS_DURUMLARI, ONAY_GIRDISI, atilBekliyor } from "../yt-extension/lib/sozlesme.js";
import { _tokenSifirla } from "../yt-extension/adapters/helper-istemci.js";

const req = createRequire(import.meta.url);
const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const uretici = req("../ffmpeg-helper/uretici.js");
const mcp = req("../ffmpeg-helper/mcp/sunucu.js");

const KOD_WORKFLOW = { id: "kod-kanal", adimlar: ["topic", "script", "quality", "package", "audio", "description", "sceneplan", "coderender", "videoqc"] };
const kodIs = (ek = {}) => ({ id: "job_kod_1", channelId: "kod-kanal", channelSnapshot: { workflow: KOD_WORKFLOW }, ...ek });

// Yardımcının /uretici uçlarını taklit eden fetch. cevaplar: yol parçası → gövde (ya da işlev).
function sahteYardimci(cevaplar) {
  const eski = globalThis.fetch;
  const istekler = [];
  let renderKimligi = {};
  _tokenSifirla();
  globalThis.fetch = async (url, secenekler = {}) => {
    const yol = String(url).replace(/^http:\/\/127\.0\.0\.1:\d+/, "");
    istekler.push({ yol, yontem: secenekler.method || "GET", govde: typeof secenekler.body === "string" ? JSON.parse(secenekler.body) : null });
    if (yol === "/session") return { ok: true, status: 200, async json() { return { ok: true, token: "t".repeat(64) }; } };
    for (const [parca, c] of Object.entries(cevaplar)) {
      if (yol.includes(parca)) {
        let govde = typeof c === "function" ? c(istekler[istekler.length - 1]) : c;
        if (yol.endsWith("/baslat")) {
          const v = istekler[istekler.length - 1].govde;
          renderKimligi = { revizyon: v.revizyon, girdiImzasi: v.girdiImzasi, profil: v.profil };
          govde = { ...renderKimligi, ...govde };
        } else if (yol.endsWith("/durum")) govde = { ...renderKimligi, ...govde };
        return { ok: true, status: 200, async json() { return govde; } };
      }
    }
    return { ok: false, status: 404, async json() { return { ok: false, hata: "sahte yardımcı: " + yol }; } };
  };
  return { istekler, kapat() { globalThis.fetch = eski; _tokenSifirla(); } };
}

function sahteRuntime() {
  const kayitlar = [];
  return {
    kayitlar,
    state: { ayarlar: async () => ({}), kaydet: async (j) => { kayitlar.push(j.durum); } },
    sonrakiDurum: workflowEngine.sonrakiDurum,
    onayKapisi: async (job) => { if (job.elleOnay) { job.elleOnay = false; return true; } return false; },
  };
}

const ffmpegVar = spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0;

// ses-db.sesOku'nun kullandığı kadar IndexedDB: işin ses kaydını döndürür.
function sahteSesDeposu(kayitlar) {
  const eski = { indexedDB: globalThis.indexedDB, IDBKeyRange: globalThis.IDBKeyRange };
  const istek = (sonuc) => { const r = { result: sonuc }; queueMicrotask(() => r.onsuccess && r.onsuccess()); return r; };
  globalThis.IDBKeyRange = { only: (v) => v };
  globalThis.indexedDB = { open: () => istek({
    objectStoreNames: { contains: () => true },
    transaction: () => ({ objectStore: () => ({
      // ses-db.sesOku: anahtar "ses:<jobId>"; eski kayıtlar ses türüyle de eşleşir.
      get: (id) => istek(kayitlar.find((k) => k.id === id || (`ses:${k.jobId}` === id && (k.tur === "ses" || k.idx === -1))) || undefined),
      index: () => ({ getAll: (jobId) => istek(kayitlar.filter((k) => k.jobId === jobId)) }),
    }) }),
    close() {},
  }) };
  return () => { globalThis.indexedDB = eski.indexedDB; globalThis.IDBKeyRange = eski.IDBKeyRange; };
}

const SRT_ORNEK = "1\n00:00:00,100 --> 00:00:03,000\nThis side window looks out at one thing.\n\n2\n00:00:03,400 --> 00:00:07,000\nThe wall of the house next door.\n";
const sesKaydi = [{ id: "ses:job_kod_1", jobId: "job_kod_1", idx: -1, tur: "ses", blob: new Blob([new Uint8Array(64)], { type: "audio/mpeg" }), mime: "audio/mpeg" }];
const hazirlamaCevaplari = { "/ses": { ok: true, sure: 7.4 }, "/derle": { ok: true, derleme: { ok: true, ozet: { sure: 108, sesGecikme: 0.5, sesBosluklari: [] } } },
  "/preflight": { ok: true, preflight: { ok: true, hatalar: [], uyarilar: [], ozet: { kare: 39, sahne: 13, manifest: "C:\\k\\preflight\\manifest.json" } } } };

export default async function calistir() {
  // ================================================================ 1. yardımcı: saf işlevler
  grup("kod üretici — ses filtresi ve tarama çözümleyicileri");
  await test("render profili: taslak düşük çözünürlük/fps, final paket varsayılanını ve profil taramasını kullanır", async () => {
    const paket = { tanim: { video: { genislik: 1920, yukseklik: 1080, fps: 30 }, tarama: { kareSaniye: 3 },
      renderProfilleri: { taslak: { genislik: 960, yukseklik: 540, fps: 15, ao: "medium", crf: 25, es: 4, tarama: { kareGenislik: 320 } }, final: { es: 4 } } } };
    const t = uretici.renderProfili(paket, "taslak"), f = uretici.renderProfili(paket, "final");
    esit([t.genislik, t.yukseklik, t.fps, t.ao, t.crf, t.es, t.tarama.kareGenislik], [960, 540, 15, "medium", 25, 4, 320]);
    esit([f.genislik, f.yukseklik, f.fps, f.es, f.tarama.kareSaniye], [1920, 1080, 30, 4, 3]);
    await patlar(() => uretici.renderProfili(paket, "yok"), /render profili yok/);
    const baskaKanal = { ...paket, secenekler: { tarama: { storyboardQc: { etkin: true, ornekler: [0.25, 0.75] } },
      renderProfilleri: { taslak: { genislik: 720, yukseklik: 1280, tarama: { kareGenislik: 240 } } } } };
    const d = uretici.renderProfili(baskaKanal, "taslak");
    esit([d.genislik, d.yukseklik, d.tarama.kareGenislik, d.tarama.storyboardQc.ornekler], [720, 1280, 240, [0.25, 0.75]], "aynı paket kanal ayarıyla dikey formata ve başka QC'ye uyar");
  });
  await test("storyboard QC motor ve kanal bağımsız sahne örnekleri üretir; kurallar JSON'dan gelir", () => {
    const ayar = uretici.storyboardQcAyari({ etkin: true, ornekler: [0.2, 0.5, 0.8, 4, -1], kareGenislik: 999,
      guvenliAlanlar: [{ ad: "subtitle", x: 0.1, y: 0.82, w: 0.8, h: 0.16 }], kurallar: ["text_overflow", "safe_zone"] });
    esit([ayar.etkin, ayar.ornekler, ayar.kareGenislik, ayar.kurallar], [true, [0.2, 0.5, 0.8], 640, ["text_overflow", "safe_zone"]]);
    const kareler = uretici.storyboardKareleri([{ i: 7, tip: "custom-scene", bas: 10, bit: 20 }, { i: 8, tip: "other-engine", bas: 20, bit: 24 }], ayar);
    esit(kareler.map((x) => [x.sahne, x.tip, x.t]), [[7, "custom-scene", 12], [7, "custom-scene", 15], [7, "custom-scene", 18], [8, "other-engine", 20.8], [8, "other-engine", 22], [8, "other-engine", 23.2]]);
    esit(uretici.storyboardKareleri([{ bas: 0, bit: 10 }], { etkin: false }), []);
  });
  await test("tarama kapsamı: eksik baş/son, kesik metadata ve boş ölçüm temiz sayılamaz", () => {
    const p = { fps: 30, sure: 2 };
    const k = Array.from({ length: 60 }, (_, i) => ({ t: i / 30, YAVG: 100, YMIN: 10, YMAX: 240 }));
    esit(uretici.kareKapsamiTam(p, k), true);
    esit(uretici.kareKapsamiTam(p, k.slice(4)), false);
    esit(uretici.kareKapsamiTam(p, k.slice(0, 45)), false);
    esit(uretici.kareKapsamiTam(p, k.map((x, i) => i === 30 ? { t: x.t } : x)), false);
    esit(uretici.kareKapsamiTam(p, []), false);
  });

  await test("ses filtresi: boşluk yokken tek zincir; gecikme adelay olur, ses apad ile video boyuna uzar", () => {
    const f = uretici.sesFiltresi({ gecikme: 0.5, bosluklar: [], hedefLufs: -15 });
    dogru(f.startsWith("[1:a]aresample=48000"), f);
    dogru(f.includes("adelay=500:all=1") && f.includes("apad") && f.includes("loudnorm=I=-15"), f);
    dogru(!f.includes("concat"), "boşluk yokken concat olmamalı");
    dogru(!uretici.sesFiltresi({ normalize: false }).includes("loudnorm"), "normalize:false loudnorm'u düşürür");
  });

  await test("ses filtresi: her boşluk sesi böler ve araya sessizlik koyar (parça sayısı 2n+1)", () => {
    const f = uretici.sesFiltresi({ bosluklar: [{ t: 30, sure: 1.2 }, { t: 10, sure: 0.8 }, { t: 5, sure: 0 }] });
    dogru(f.includes("asplit=3[s0][s1][s2]"), f);
    dogru(f.includes("[s0]atrim=start=0:end=10") && f.includes("[s1]atrim=start=10:end=30") && f.includes("[s2]atrim=start=30,"), "boşluklar zamana göre sıralanır: " + f);
    dogru(f.includes("atrim=duration=0.8") && f.includes("atrim=duration=1.2"), f);
    dogru(f.includes("concat=n=5:v=0:a=1[c]"), f);
  });
  await test("ses filtresi: ölçülü efektleri mutlak zamanda anlatıma karıştırır ve tepeyi sınırlar", () => {
    const m = uretici.sesMiksFiltresi({ efektler: [{ t: 2.25, ses: 0.16 }, { t: 8, ses: 0.22 }] });
    esit(m.cikti, "[aout]");
    dogru(m.filtre.includes("[2:a]") && m.filtre.includes("adelay=2250:all=1") && m.filtre.includes("volume=0.16"));
    dogru(m.filtre.includes("[3:a]") && m.filtre.includes("adelay=8000:all=1") && m.filtre.includes("alimiter=limit=0.95"));
  });

  await test("SONUC satırı: son satır okunur, bozuk JSON null döner", () => {
    esit(uretici.sonucSatiri("ILERLEME 0.5\nSONUC {\"ok\":false}\nbaşka\nSONUC {\"ok\":true,\"ozet\":{\"sure\":3}}\n").ozet.sure, 3);
    esit(uretici.sonucSatiri("hiçbir şey"), null);
    esit(uretici.sonucSatiri("SONUC {bozuk"), null);
  });

  const kareDizisi = (degerler) => degerler.map((y, i) => ({ t: i / 30, YAVG: y, YMIN: 10, YMAX: 240 }));

  await test("tek karelik parlama yakalanır; sert kesme ve yavaş geçiş parlama sayılmaz", () => {
    const parlama = uretici.parlamaBul(kareDizisi([120, 121, 120, 235, 121, 120]));
    esit(parlama.length, 1);
    esit(Math.round(parlama[0].t * 30), 3);
    esit(uretici.parlamaBul(kareDizisi([120, 120, 120, 200, 200, 200])).length, 0, "sert kesme");
    esit(uretici.parlamaBul(kareDizisi([120, 140, 160, 180, 200, 220])).length, 0, "beyaza dip");
    esit(uretici.parlamaBul(kareDizisi([120, 121, 20, 122, 120])).length, 1, "tek karelik kararma");
  });

  await test("boş görüntü: yalnız TEK RENK kareler sayılır; az nesneli sahne boş değildir", () => {
    const duz = Array.from({ length: 60 }, (_, i) => ({ t: i / 30, YAVG: 230, YMIN: 226, YMAX: 234 }));
    const b = uretici.bosAraliklar(duz);
    esit(b.length, 1);
    dogru(b[0].sure > 1.9, "2 saniyelik düz görüntü: " + JSON.stringify(b));
    // zemin + küçük bir nesne + altyazı: ortalama parlak ama en koyu piksel koyu
    const azNesne = Array.from({ length: 60 }, (_, i) => ({ t: i / 30, YAVG: 225, YMIN: 40, YMAX: 240 }));
    esit(uretici.bosAraliklar(azNesne).length, 0);
    esit(uretici.bosAraliklar(duz.slice(0, 10)).length, 0, "0,3 sn'lik geçiş karesi sayılmaz");
  });

  await test("ffmpeg günlüğü çözülür: siyah, donma (sonu açık kalan dahil), sessizlik, ses yüksekliği", () => {
    const gunluk = [
      "[blackdetect @ 0x1] black_start:12.5 black_end:14.75 black_duration:2.25",
      "[freezedetect @ 0x2] lavfi.freezedetect.freeze_start: 20.0",
      "[freezedetect @ 0x2] lavfi.freezedetect.freeze_duration: 6.5",
      "[freezedetect @ 0x2] lavfi.freezedetect.freeze_end: 26.5",
      "[freezedetect @ 0x2] lavfi.freezedetect.freeze_start: 55.0",
      "[silencedetect @ 0x3] silence_start: 30.2",
      "[silencedetect @ 0x3] silence_end: 34.2 | silence_duration: 4",
      "[Parsed_ebur128_1 @ 0x4] Summary:\n\n  Integrated loudness:\n    I:         -15.3 LUFS\n    Threshold: -25.6 LUFS\n\n  True peak:\n    Peak:       -1.4 dBFS",
    ].join("\n");
    const c = uretici.stderrCoz(gunluk, 60);
    esit(c.siyah, [{ bas: 12.5, bit: 14.75, sure: 2.25 }]);
    esit(c.donma.length, 2);
    esit(c.donma[1], { bas: 55, bit: 60, sure: 5 });
    esit(c.sessizlik, [{ bas: 30.2, bit: 34.2, sure: 4 }]);
    esit(c.lufs, -15.3);
    esit(c.tepe, -1.4);
  });

  await test("hüküm: süre farkı, çözünürlük, ses yokluğu, parlama ve uzun siyah KRİTİK; donma ve sessizlik uyarı", () => {
    const temiz = { videoVar: true, sesVar: true, sure: 100, genislik: 1920, yukseklik: 1080, fps: 30, lufs: -15.2, tepe: -1.5, parlama: [], bos: [], siyah: [], donma: [], sessizlik: [] };
    const beklenen = { sure: 100.2, genislik: 1920, yukseklik: 1080, fps: 30 };
    esit(uretici.hukumVer(temiz, beklenen), { kritik: [], uyarilar: [] });
    const k = uretici.hukumVer({ ...temiz, sure: 97, genislik: 1280, yukseklik: 720, sesVar: false,
      parlama: [{ t: 12.4, fark: 80 }], siyah: [{ bas: 5, bit: 8, sure: 3 }, { bas: 20, bit: 20.6, sure: 0.6 }],
      donma: [{ bas: 40, bit: 47, sure: 7 }], sessizlik: [{ bas: 50, bit: 55, sure: 5 }, { bas: 95, bit: 97, sure: 2 }] }, beklenen);
    dogru(k.kritik.some((x) => /süre/.test(x)) && k.kritik.some((x) => /çözünürlük/.test(x)) && k.kritik.some((x) => /ses akışı yok/.test(x)), JSON.stringify(k.kritik));
    dogru(k.kritik.some((x) => /parlama/.test(x)) && k.kritik.some((x) => /siyah görüntü 0:05/.test(x)), JSON.stringify(k.kritik));
    dogru(k.uyarilar.some((x) => /siyah görüntü 0:20/.test(x)), "kısa siyah uyarıdır");
    dogru(k.uyarilar.some((x) => /hiç değişmiyor/.test(x)) && k.uyarilar.some((x) => /sessizlik 0:50/.test(x)), JSON.stringify(k.uyarilar));
    dogru(!k.uyarilar.some((x) => /sonda/.test(x)), "sondaki kısa sessizlik normal (kapanış payı)");
    dogru(uretici.hukumVer({ ...temiz, lufs: -22 }, beklenen).uyarilar.some((x) => /LUFS/.test(x)), "ses yüksekliği sapması uyarıdır");
    dogru(uretici.hukumVer({ videoVar: false }, beklenen).kritik.length === 1, "okunamayan dosya tek kritik");
  });

  await test("MCP görünümü: tabakalar numaralı ve zaman aralıklı; inceleme talimatı tamamını ister", () => {
    const g = mcp.taramaGorunumu({ ok: false, video: "v.mp4", kritik: ["x"], uyarilar: [], olcum: { sure: 20, genislik: 1920, yukseklik: 1080, fps: 30, sesVar: true, lufs: -15 },
      supheli: [{ t: 12.4, tur: "parlama", tabaka: 2 }], sahneler: [{ i: 0, tip: "sokak", bas: 0, bit: 9.5, tabaka: 1 }],
      tabakalar: [{ dosya: path.join("k", "tabaka-001.jpg"), bas: 0, bit: 8 }, { dosya: path.join("k", "tabaka-002.jpg"), bas: 8, bit: 16 }, { dosya: path.join("k", "tabaka-003.jpg"), bas: 16, bit: 20 }] });
    esit(g.temiz, false);
    esit(g.tabakalar, ["1. tabaka-001.jpg 0:00–0:08", "2. tabaka-002.jpg 0:08–0:16", "3. tabaka-003.jpg 0:16–0:20"]);
    esit(g.supheli_anlar, ["0:12 parlama → tabaka 2"]);
    esit(g.sahneler, ["1. sokak 0:00–0:09 → tabaka 1"]);
    dogru(/3 tabakanın TAMAMINI/.test(g.inceleme), g.inceleme);
    esit(mcp.ureticiIsKimligi("job:2026/11 abc"), "job_2026_11_abc");
    esit(mcp.kanalKlasoru({ kanal: "aktif-kanal" }, { kanal: "8770" }), "aktif-kanal", "port verilince uzantının bildirdiği kanal");
    esit(mcp.kanalKlasoru({ kanal: "aktif-kanal" }, { kanal: "bina-sirlari" }), "bina-sirlari");
  });

  // ================================================================ 2. sahte paketle uçtan uca
  grup("kod üretici — sahte paketle derle → render → ses → tara");

  if (!ffmpegVar) {
    console.log("  atlandı: ffmpeg yok (uçtan uca üretici testi ffmpeg ister)");
  } else {
    const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "ytp uretici-"));  // boşluklu yol: kabuk kullanılmadığının sınaması
    const repo = path.join(gecici, "repo");
    const paket = path.join(repo, "paket");
    const kanalDizin = path.join(repo, "kanallar", "kod-kanal");
    fs.mkdirSync(paket, { recursive: true });
    fs.mkdirSync(path.join(kanalDizin, "isler", "2026-11-11-deneme"), { recursive: true });
    fs.writeFileSync(path.join(kanalDizin, "ayarlar.json"), JSON.stringify({ ad: "Kod Kanal", uretici: { proje: "paket", secenekler: { ses: { hedefLufs: -16 } } } }));
    fs.writeFileSync(path.join(kanalDizin, "workflow.json"), JSON.stringify(KOD_WORKFLOW));
    fs.writeFileSync(path.join(paket, "KATALOG.md"), "# Sahte katalog\n" + "Tek sahne tipi: renk. ".repeat(20));
    esit(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.12", path.join(paket, "tik.wav")], { windowsHide: true }).status, 0);
    fs.writeFileSync(path.join(paket, "uretici.json"), JSON.stringify({
      ad: "sahte-paket", motor: "ffmpeg-testsrc", katalog: "KATALOG.md",
      sesEfektleri: { tik: "tik.wav" },
      video: { genislik: 320, yukseklik: 180, fps: 30, sesli: false },
      komutlar: {
        derle: ["node", "derle.cjs", "{taslak}", "{zamanlama}", "{plan}"],
        preflight: ["node", "preflight.cjs", "{plan}", "{storyboard}", "{ayar}"],
        render: ["node", "render.cjs", "{plan}", "{video}"],
        kontrol: ["node", "kontrol.cjs"],
      },
      tarama: { kareSaniye: 2, sutun: 3, satir: 2, kareGenislik: 160, donmaSn: 30,
        storyboardQc: { etkin: true, ornekler: [0.2, 0.5, 0.8], kareGenislik: 180,
          guvenliAlanlar: [{ ad: "subtitle", x: 0.1, y: 0.8, w: 0.8, h: 0.18 }], kurallar: ["safe_zone"] } },
    }));
    // Derleyici: tip "renk" olmayan sahneyi reddeder; süre = ses + 0,5 baş + 0,5 kuyruk.
    fs.writeFileSync(path.join(paket, "derle.cjs"), `
      const fs = require("fs");
      const [taslakYol, zamanYol, planYol] = process.argv.slice(2);
      const t = JSON.parse(fs.readFileSync(taslakYol, "utf8")), z = JSON.parse(fs.readFileSync(zamanYol, "utf8"));
      const hatalar = (t.sahneler || []).filter((s) => s.tip !== "renk").map((s, i) => "sahneler[" + i + "].tip: unknown scene type " + s.tip);
      const sure = z.sure + 1.0;
      if (!hatalar.length) fs.writeFileSync(planYol, JSON.stringify({ sure, sahneler: t.sahneler }));
      console.log("SONUC " + JSON.stringify({ ok: !hatalar.length, hatalar, uyarilar: ["sahte uyarı"], ozet: { sure, kare: Math.round(sure * 30), fps: 30, sahne: t.sahneler.length, sesGecikme: 0.5, sesBosluklari: [{ t: 1.0, sure: 0.5 }], sinirlar: [{ i: 0, tip: "renk", bas: 0, bit: sure }] } }));
    `);
    // Render: plan süresi kadar hareketli test deseni (sessiz).
    fs.writeFileSync(path.join(paket, "render.cjs"), `
      const { spawnSync } = require("child_process");
      const fs = require("fs");
      const [planYol, video] = process.argv.slice(2);
      const plan = JSON.parse(fs.readFileSync(planYol, "utf8"));
      console.log("ILERLEME 0.50");
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=" + plan.sure, "-pix_fmt", "yuv420p", video], { windowsHide: true });
      console.log("ILERLEME 1.00");
      process.exit(r.status);
    `);
    fs.writeFileSync(path.join(paket, "preflight.cjs"), `
      const fs = require("fs"), path = require("path");
      const [plan, klasor, ayar] = process.argv.slice(2);
      fs.mkdirSync(klasor, { recursive: true });
      const a = JSON.parse(fs.readFileSync(ayar, "utf8"));
      const manifest = path.join(klasor, "manifest.json");
      fs.writeFileSync(manifest, JSON.stringify({ plan, ornekler: a.ornekler }));
      console.log("SONUC " + JSON.stringify({ ok: true, hatalar: [], uyarilar: [], ozet: { manifest, klasor, kare: 3, sahne: 1 } }));
    `);
    fs.writeFileSync(path.join(paket, "kontrol.cjs"), `console.log("SONUC " + JSON.stringify({ ok: true, hatalar: [], uyarilar: [], ozet: { tip: 1 } }));`);

    const u = uretici.olustur({ repoKok: repo, yuklemeDir: path.join(gecici, "yukleme"), ciktiDir: path.join(gecici, "cikti"), gunluk: (s) => { if (process.env.YTP_TEST_GUNLUK) console.log(s); } });
    const ISID = "job_sahte_1";

    await test("paket çözülür: katalog okunur; üreticisiz ve eksik paketli kanal açık hata verir", async () => {
      const p = u.paketCoz("kod-kanal");
      esit(p.tanim.ad, "sahte-paket");
      dogru(u.katalogOku(p).includes("Sahte katalog"));
      fs.mkdirSync(path.join(repo, "kanallar", "duz-kanal"), { recursive: true });
      fs.writeFileSync(path.join(repo, "kanallar", "duz-kanal", "ayarlar.json"), JSON.stringify({ ad: "Düz" }));
      await patlar(() => u.paketCoz("duz-kanal"), /üretici tanımlı değil/);
      fs.writeFileSync(path.join(repo, "kanallar", "duz-kanal", "ayarlar.json"), JSON.stringify({ uretici: { proje: "yok-paket" } }));
      await patlar(() => u.paketCoz("duz-kanal"), /üretici paketi bulunamadı/);
      await patlar(() => u.paketCoz("../kod-kanal"), /kanal adı geçersiz/);
    });

    await test("kurulum sınaması: paket, ffmpeg, katalog, workflow adımları ve paketin kendi sınaması raporlanır", async () => {
      const k = await u.kurulumKontrol("kod-kanal");
      esit(k.ok, true, JSON.stringify(k.hatalar));
      esit(k.adimlar.map((a) => a.ad), ["üretici paketi", "ffmpeg", "ffprobe", "sahne kataloğu", "workflow adımları", "paketin kendini sınaması"]);
      dogru(k.uyarilar.some((x) => /Claude Project/.test(x)), "profil eksikleri uyarı olarak görünür");
      // workflow'da kod adımları yoksa kurulum HAZIR DEĞİL
      fs.writeFileSync(path.join(kanalDizin, "workflow.json"), JSON.stringify({ id: "x", adimlar: ["topic", "script", "audio"] }));
      const k2 = await u.kurulumKontrol("kod-kanal");
      esit(k2.ok, false);
      dogru(k2.hatalar.some((x) => /sceneplan, coderender, videoqc/.test(x)), JSON.stringify(k2.hatalar));
      fs.writeFileSync(path.join(kanalDizin, "workflow.json"), JSON.stringify(KOD_WORKFLOW));
    });

    const zamanlama = { sure: 3.0, birimler: [{ bas: 0.1, bit: 1.4, metin: "Bir." }, { bas: 1.6, bit: 2.9, metin: "İki." }] };

    await test("derleme: reddedilen taslak plan yazmaz ve hataları döndürür; kabul edilen plan ve özet yazılır", async () => {
      const red = await u.derle(ISID, u.paketCoz("kod-kanal"), { taslak: { sahneler: [{ birim: 0, tip: "yok" }] }, zamanlama });
      esit(red.ok, false);
      dogru(/unknown scene type yok/.test(red.hatalar[0]), red.hatalar[0]);
      dogru(!fs.existsSync(path.join(u._test.dizin(ISID), "plan.json")), "reddedilen taslak plan bırakmaz");
      const ok = await u.derle(ISID, u.paketCoz("kod-kanal"), { taslak: { sahneler: [{ birim: 0, tip: "renk", sfx: [{ t: 1.2, tur: "tik", ses: 0.16 }] }] }, zamanlama });
      esit(ok.ok, true);
      esit(ok.ozet.sure, 4);
      esit(ok.uyarilar, ["sahte uyarı"]);
      dogru(fs.existsSync(path.join(u._test.dizin(ISID), "plan.json")));
    });

    await test("preflight tam renderden önce plan karelerini üretici adaptöründen alır", async () => {
      const p = await u.preflight(ISID, u.paketCoz("kod-kanal"), "final");
      dogru(p.ok && p.ozet.kare === 3, JSON.stringify(p));
      dogru(fs.existsSync(p.ozet.manifest) && fs.existsSync(path.join(u._test.dizin(ISID), "preflight.json")), "preflight çıktısı ve kaydı diskte");
    });

    await test("üretim: render → ses (gecikme + boşluk + ses yüksekliği) → tarama; video plan süresinde ve sesli, tabakalar iş klasöründe", async () => {
      // 3 sn'lik ton: yüklenmiş seslendirmenin yerine
      const ses = path.join(u._test.dizin(ISID), "ses.wav");
      const s = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ar", "44100", ses], { windowsHide: true });
      esit(s.status, 0, "test sesi üretilemedi");
      u._test.aktif.set(ISID, { calisiyor: true, iptal: false, surec: null });
      await u._test.uret(ISID, u.paketCoz("kod-kanal"), { dosyaAdi: "Deneme Video: 1", isKlasor: "2026-11-11-deneme" });
      const d = u.durumGorunumu(ISID);
      esit(d.asama, "bitti", d.hata || "");
      dogru(d.video.endsWith("Deneme Video 1.mp4"), "dosya adı temizlenir: " + d.video);
      const p = await u._test.probe(d.video);
      dogru(p.videoVar && p.sesVar, "video ve ses akışı var");
      dogru(Math.abs(p.sure - 4.0) < 0.15, "video plan süresinde (4 sn): " + p.sure);
      esit(d.rapor.ok, true, JSON.stringify(d.rapor.kritik));
      const kontrol = path.join(kanalDizin, "isler", "2026-11-11-deneme", "kontrol");
      esit(d.rapor.kontrolDir, kontrol, "tabakalar iş klasörüne yazılır");
      const rapor = JSON.parse(fs.readFileSync(path.join(kontrol, "rapor.json"), "utf8"));
      esit(rapor.tabakalar.length, 2, "4 sn × 2 kare/sn = 8 kare, 3×2'lik tabakalarla 2 tabaka");
      dogru(rapor.tabakalar.every((t) => fs.existsSync(t.dosya)) && fs.existsSync(rapor.ozetTabaka), "tabaka dosyaları diskte");
      esit([rapor.tabakalar[0].bas, rapor.tabakalar[0].bit, rapor.tabakalar[1].bas], [0, 3, 3]);
      dogru(Math.abs(rapor.olcum.lufs - -16) < 2.5, "ses kanalın hedef yüksekliğine çekilir: " + rapor.olcum.lufs);
      dogru(rapor.olcum.olculenKare >= 115, "her kare ölçülür: " + rapor.olcum.olculenKare);
      esit(rapor.sahneler[0].tabaka, 1);
      dogru(fs.existsSync(path.join(kanalDizin, "isler", "2026-11-11-deneme", "sahne-plan.json")), "plan iş klasörüne kaydedilir");
      esit(u.aktifIsler(), [], "iş bitince aktif listeden düşer");
      u._test.aktif.set(ISID, { calisiyor: true, iptal: false, surec: null });
      await u._test.uret(ISID, u.paketCoz("kod-kanal"), { dosyaAdi: "Deneme Video: 1", isKlasor: "2026-11-11-deneme" });
      esit(u.durumGorunumu(ISID).cacheKullanildi, true, "aynı plan/profilde sessiz render tam önbellekten kullanılır");
    });

    await test("final ön ısıtması: taslak temiz bitince final arkada çizilir, onayda tam önbellekten gelir; plan değişince durur", async () => {
      // ikinci kanal: aynı sahte paket + taslak/final profilleri (taslak bitince final ön ısıtılır)
      const paket2 = path.join(repo, "paket2");
      fs.cpSync(paket, paket2, { recursive: true });
      const tanim2 = JSON.parse(fs.readFileSync(path.join(paket, "uretici.json"), "utf8"));
      tanim2.renderProfilleri = { taslak: { sonraOnIsit: "final" }, final: {} };
      fs.writeFileSync(path.join(paket2, "uretici.json"), JSON.stringify(tanim2));
      const kanal2 = path.join(repo, "kanallar", "kod-kanal-2");
      fs.mkdirSync(kanal2, { recursive: true });
      fs.writeFileSync(path.join(kanal2, "ayarlar.json"), JSON.stringify({ ad: "Kod Kanal 2", uretici: { proje: "paket2" } }));
      const ID2 = "job_sahte_2", p2 = () => u.paketCoz("kod-kanal-2");
      // plan ilk kanalın testindekinden farklı olmalı: aynı plan + aynı paket kaynağı aynı önbellek anahtarını verir
      const taslak1 = { sahneler: [{ birim: 0, tip: "renk" }, { birim: 1, tip: "renk", not: "ön ısıtma" }] };
      esit((await u.derle(ID2, p2(), { taslak: taslak1, zamanlama })).ok, true);
      u._test.aktif.set(ID2, { calisiyor: true, iptal: false, surec: null });
      await u._test.uret(ID2, p2(), { dosyaAdi: "On Isitma", profil: "taslak" });
      esit([u.durumGorunumu(ID2).asama, u.durumGorunumu(ID2).profil], ["bitti", "taslak"]);
      // taslak bitti → ön ısıtma kendiliğinden başlar (iş kaydı kapandıktan sonra)
      let on = null;
      for (let i = 0; i < 400 && !on; i++) { on = u._test.onIsitma.get(ID2); if (!on) await new Promise((r) => setTimeout(r, 15)); }
      dogru(!!on && on.profil === "final", "taslak bitince final ön ısıtması başladı");
      esit(u.durumGorunumu(ID2).asama, "bitti", "ön ısıtma işin durumunu değiştirmez");
      esit(await on.soz, true, "ön ısıtma sessiz final videosunu önbelleğe yazdı");
      esit(u.onIsitmaIsleri(), []);
      dogru(!fs.existsSync(path.join(u._test.dizin(ID2), "onisitma")), "çalışma klasörü temizlenir");
      // onay: final adımı render almaz, sessiz videoyu önbellekte bulur
      u._test.aktif.set(ID2, { calisiyor: true, iptal: false, surec: null });
      await u._test.uret(ID2, p2(), { dosyaAdi: "On Isitma", profil: "final" });
      const d = u.durumGorunumu(ID2);
      esit([d.asama, d.profil, d.cacheKullanildi], ["bitti", "final", true]);
      esit(u._test.onIsitma.size, 0, "final bitince yeniden ön ısıtma başlamaz (final profilinde sonraOnIsit yok)");
      // plan değişirse süren ön ısıtma durur; aynı plan yeniden derlenirse sürer
      const sahte = () => { const k = { iptal: false, surec: null, anahtar: "x", planHash: "eski-plan", profil: "final" }; u._test.onIsitma.set(ID2, k); return k; };
      const k1 = sahte();
      esit((await u.derle(ID2, p2(), { taslak: { sahneler: [{ birim: 0, tip: "renk" }, { birim: 1, tip: "renk" }, { birim: 2, tip: "renk" }] }, zamanlama })).ok, true);
      esit([k1.iptal, u._test.onIsitma.size], [true, 0], "plan değişti: ön ısıtma durdu");
      // yeni ses başlarken (yerel TTS kancası) hepsi durur
      const k2 = sahte();
      esit(u.onIsitmaDurdur(), 1);
      esit([k2.iptal, u.onIsitmaIsleri()], [true, []]);
    });

    await test("yardımcı yeniden başladıysa süren render 'kesildi' görünür (durum dosyası yalan söylemez)", () => {
      const yol = path.join(u._test.dizin("job_yarim"), "durum.json");
      fs.mkdirSync(path.dirname(yol), { recursive: true });
      fs.writeFileSync(yol, JSON.stringify({ asama: "render", ilerleme: 0.4 }));
      esit(u.durumGorunumu("job_yarim").asama, "kesildi");
      esit(u.durumGorunumu("job_hic").asama, "yok");
    });

    await test("tarama gerçek kusuru yakalar: tek karelik beyaz parlama ve 3 sn siyah KRİTİK çıkar", async () => {
      const kusurlu = path.join(gecici, "kusurlu.mp4");
      // 0–2 sn desen (30. karesi bembeyaz), 2–5 sn siyah, 5–6 sn desen; sessiz
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
        "testsrc2=s=320x180:r=30:d=6,drawbox=enable='eq(n,30)':color=white:t=fill,drawbox=enable='between(t,2,5)':color=black:t=fill",
        "-pix_fmt", "yuv420p", kusurlu], { windowsHide: true });
      esit(r.status, 0, String(r.stderr));
      const rapor = await u.tara(kusurlu, { kontrolDir: path.join(gecici, "kusurlu-kontrol"), beklenen: { ses: false }, ayar: { kareSaniye: 2, sutun: 3, satir: 2, kareGenislik: 160 } });
      esit(rapor.ok, false);
      dogru(rapor.kritik.some((x) => /0:01 \(1\.00 sn\): tek karelik parlama/.test(x)), JSON.stringify(rapor.kritik));
      dogru(rapor.kritik.some((x) => /siyah görüntü 0:02/.test(x)), JSON.stringify(rapor.kritik));
      dogru(rapor.supheli.some((x) => x.tur === "parlama" && x.tabaka === 1) && rapor.supheli.some((x) => x.tur === "siyah"), JSON.stringify(rapor.supheli));
      esit(rapor.tabakalar.length, 2);
    });

    await test("gerçek render iptali süreci bitirir; aktif işe plan/ses yazılamaz ve başka revizyon bağlanamaz", async () => {
      const taslak = { sahneler: [{ birim: 0, tip: "renk" }] };
      const d = await u.derle(ISID, u.paketCoz("kod-kanal"), { taslak, zamanlama });
      fs.writeFileSync(path.join(paket, "render.cjs"), "setInterval(() => {}, 1000);");
      const rota = async (islem, veri = {}) => {
        let sonuc;
        const req = { method: "POST", url: `/uretici/is/${ISID}/${islem}` };
        await u.rota(req, {}, req.url, { yetkili: () => true, mcpMi: () => true, jsonOku: async () => veri,
          cevap: (_, status, body) => { sonuc = { status, body }; }, akisiDosyayaYaz: () => { throw new Error("ses yazılmamalı"); } });
        return sonuc;
      };
      const v = { kanal: "kod-kanal", revizyon: "render-test-123", girdiImzasi: "girdi", derlemeId: d.derlemeId, taslak };
      const bas = await rota("baslat", v);
      esit(bas.body.revizyon, v.revizyon);
      const p = u._test.aktif.get(ISID).surec;
      try {
        esit((await rota("baslat", v)).body.zatenCalisiyor, true);
        esit((await rota("baslat", { ...v, revizyon: "render-test-456" })).status, 409);
        esit((await rota("derle", { kanal: "kod-kanal", taslak, zamanlama })).status, 409);
        esit((await rota("ses")).status, 409);
      } finally {
        const iptal = await rota("iptal");
        esit(iptal.body.durdu, true);
      }
      esit(u.aktifIsler(), []);
      dogru(p.exitCode !== null || p.signalCode !== null, "iptal cevabı süreç kapandıktan sonra gelir");
      esit(u.durumGorunumu(ISID).asama, "iptal");
    });

    try { fs.rmSync(gecici, { recursive: true, force: true }); } catch (e) {}
  }

  // ================================================================ 3. uzantı
  grup("kod üretici — anlatım birimleri");

  const kelimeler = (metin, bas = 0, adim = 0.4) => metin.split(" ").map((w, i) => ({ text: w, start: +(bas + i * adim).toFixed(3), end: +(bas + i * adim + adim * 0.8).toFixed(3) }));

  await test("kelime zamanlarından cümle birimleri: kısaltma cümle bölmez, kısa cümle kendi birimidir, kırıntı sonrakine eklenir", () => {
    const metin = "In 1973 the U.S. Census counted fifteen hundred square feet. Sheet one. The block. Lots did not grow over the decades.";
    const b = kodPlan.birimleriKur("", kelimeler(metin));
    esit(b.map((x) => x.metin), [
      "In 1973 the U.S. Census counted fifteen hundred square feet.",
      "Sheet one.",
      "The block.",
      "Lots did not grow over the decades.",
    ]);
    esit(kodPlan.birimleriKur("", kelimeler(metin), { enAzSn: 1.2 }).map((x) => x.metin)[1], "Sheet one. The block.", "eşik yükseltilince kısa cümleler birleşir");
    esit(kodPlan.birimleriKur("", kelimeler("Yes. Lots did not grow.", 0, 0.2)).map((x) => x.metin), ["Yes. Lots did not grow."], "0,35 sn'den kısa kırıntı tek başına birim olmaz");
    esit(b[0].bas, 0);
    dogru(b[1].bas > b[0].bit && b[3].bit > b[3].bas);
  });

  await test("uzun cümle ortaya en yakın virgülden bölünür; kelime zamanı yoksa altyazı satırlarından kurulur", () => {
    const uzun = "Every lot needs a road in front and sewer lines underneath and power above, and each new home along that street pays a smaller share of that shared cost over the many years to come.";
    const b = kodPlan.birimleriKur("", kelimeler(uzun, 0, 0.5));
    esit(b.length, 2);
    dogru(b[0].metin.endsWith("above,"), b[0].metin);
    const srt = "1\n00:00:00,100 --> 00:00:02,000\nThis side window looks out\n\n2\n00:00:02,000 --> 00:00:04,500\nat exactly one thing.\n\n3\n00:00:04,900 --> 00:00:07,000\nThe wall next door.\n";
    const c = kodPlan.birimleriKur(srt, null);
    esit(c.map((x) => x.metin), ["This side window looks out at exactly one thing.", "The wall next door."]);
    esit([c[0].bas, c[0].bit, c[1].bas], [0.1, 4.5, 4.9]);
    const z = kodPlan.zamanlamaKur(srt, null, 7.4);
    esit([z.sure, z.birimler.length, z.altyazi.length], [7.4, 2, 2], "altyazı satırları birimlerden kurulur, cümle sınırını aşmaz");
    const uzunZ = kodPlan.zamanlamaKur("", kelimeler(uzun + " Sheet two. The lot.", 0, 0.5), 0);
    dogru(uzunZ.altyazi.every((a) => a.metin.length <= 96), "uzun cümle satırlara bölünür: " + uzunZ.altyazi.map((a) => a.metin.length).join(","));
    esit(uzunZ.altyazi.slice(-2).map((a) => a.metin), ["Sheet two.", "The lot."]);
    dogru(uzunZ.altyazi.every((a, i) => i === 0 || a.bas >= uzunZ.altyazi[i - 1].bit - 0.001), "satırlar zamanda üst üste binmez");
    esit(kodPlan.zamanlamaKur(srt, null, 0).sure, 7.3, "ses süresi bilinmiyorsa son birim + pay");
    esit(kodPlan.birimMetni(c), "b0 [4.4s] This side window looks out at exactly one thing.\nb1 [2.1s] The wall next door.");
  });

  await test("ses yeniden alınınca plan yeni birimlere taşınır: bölünen, silinen, eklenen ve baştan yazılan cümle", () => {
    const eski = ["Snow settles on two roofs.", "Right? Today the code asks for twice that.", "Write it on the sheet.", "This one will be cut.", "Two attics sit side by side.", "The end."];
    const taslak = { baslik: "x", sahneler: [
      { birim: 0, tip: "a", p: { t: "b0+0.5", metin: "b2b sales", deger: "b12 x" } },
      { birim: 1, tip: "b", p: { tSag: "b1+3", liste: [{ t: "b2" }, { t: 1.5 }] } },
      { birim: 3, tip: "c", p: { t: "b3+1" } },
      { birim: 4, tip: "d", p: { t: "b5-0.5" } },
    ] };
    // "Right?" ayrı birim oldu (+1), 3. cümle silindi (−1), sona yeni cümle eklendi
    const yeni = ["Snow settles on two roofs.", "Right?", "Today the code asks for twice that.", "Write it on the sheet.", "Two attics sit side by side.", "The end.", "Thanks for watching."];
    const e = kodPlan.birimEslestir(eski, yeni);
    esit(e.harita, [0, 2, 3, 4, 4, 5], "bölünen cümle kelimelerinin çoğunun düştüğü birime, silinen cümle sonrakine gider");
    esit(e.silinen, [3]);
    const t = kodPlan.taslakTasi(taslak, eski, yeni);
    dogru(t.ok && t.degisti && t.dusenSahne === 1, "bütün cümlesi silinen sahne düşer");
    esit(t.taslak.sahneler.map((s) => s.birim), [0, 2, 4]);
    esit(t.taslak.sahneler[1].p, { tSag: "b2+3", liste: [{ t: "b3" }, { t: 1.5 }] }, "yalnız bN atıfları kayar; sahne içi saniye aynı kalır");
    esit(t.taslak.sahneler[0].p, { t: "b0+0.5", metin: "b2b sales", deger: "b12 x" }, "birim atfı olmayan metne dokunulmaz");
    esit(t.taslak.sahneler[2].p.t, "b5-0.5");
    // aynı yerde baştan yazılan cümle: karşılığı olmayan eski birim, karşılığı olmayan yeni birimle eşlenir
    esit(kodPlan.birimEslestir(["One two three.", "Completely different words here.", "Seven eight nine."], ["One two three.", "Another sentence entirely.", "Seven eight nine."]).harita, [0, 1, 2]);
    // senaryo baştan yazıldıysa taşınmaz
    const baska = kodPlan.taslakTasi(taslak, eski, ["An entirely new script about something else.", "Nothing in common at all with it."]);
    dogru(!baska.ok && /aynı kaldı/.test(baska.sebep), "ortak kelime payı düşükse plan taşınmaz, baştan yazdırılır");
    dogru(!kodPlan.taslakTasi({ sahneler: [] }, eski, yeni).ok);
  });

  await test("ses geri sarılınca plan atılmaz: birim metinleriyle saklanır; metni olmayan eski plan saklanamaz", () => {
    const j = { kod_plan: { taslak: { sahneler: [{ birim: 0, tip: "a" }] }, birimMetin: ["One.", "Two."], elle: true }, altyazi_srt: "x" };
    rewind.sesRuntimeTemizle(j);
    dogru(!j.kod_plan && !j.altyazi_srt);
    esit(j.kod_plan_onceki, { taslak: { sahneler: [{ birim: 0, tip: "a" }] }, birimMetin: ["One.", "Two."], elle: true });
    rewind.sesRuntimeTemizle(j); // ikinci geri sarma saklananı silmez
    dogru(!!j.kod_plan_onceki);
    const eskiIs = { kod_plan: { taslak: { sahneler: [{ birim: 0, tip: "a" }] } } };
    rewind.sesRuntimeTemizle(eskiIs);
    dogru(!eskiIs.kod_plan && !eskiIs.kod_plan_onceki);
  });

  grup("kod üretici — sahne planı düzenleme (duzenle.json / MCP duzenle)");

  await test("sahne_plani tam taslağı, sahne_degistir tek sahneyi çözer; null siler; biçim hatası reddedilir", () => {
    const job = { kod_plan: { taslak: { baslik: "B", sahneler: [{ birim: 0, tip: "sokak" }, { birim: 2, tip: "kapak" }, { birim: 3, tip: "pafta" }] } } };
    const tam = diskDuzenleme.duzenlemeyiCoz({ sahne_plani: { sahneler: [{ birim: 0, tip: "kesit" }] }, not: "yeniden" }, job);
    esit(tam.ok, true);
    esit(tam.sahnePlani.sahneler.length, 1);
    esit(Object.keys(tam.degisiklikler).length, 0, "sahne planı jobPatch alanı değil, ayrı döner");
    const tek = diskDuzenleme.duzenlemeyiCoz({ sahne_degistir: { "1": { birim: 0, tip: "kesit" }, "3": null } }, job);
    esit(tek.ok, true);
    esit(tek.sahnePlani.sahneler.map((s) => s.tip), ["kesit", "kapak"]);
    esit(job.kod_plan.taslak.sahneler.length, 3, "işin kaydı çözümde değişmez (derleme sonrası yazılır)");
    dogru(/sahne 1, 3/.test(tek.ozet.join(" ")), tek.ozet.join(" "));
    esit(diskDuzenleme.duzenlemeyiCoz({ sahne_degistir: { "9": { tip: "kesit" } } }, job).ok, false, "aralık dışı numara");
    esit(diskDuzenleme.duzenlemeyiCoz({ sahne_degistir: { "1": "kesit" } }, job).ok, false);
    esit(diskDuzenleme.duzenlemeyiCoz({ sahne_plani: { sahneler: [] } }, job).ok, false);
    esit(diskDuzenleme.duzenlemeyiCoz({ sahne_degistir: { "1": { tip: "kesit" } } }, {}).ok, false, "plan yokken tek sahne düzenlenemez");
  });

  grup("kod üretici — workflow, durumlar ve adımlar");

  await test("kod kanalı workflow'u geçerli; yeni adımlar kayıtlı ve sözleşmede; CapCut adımlarından sonra sıralanır", () => {
    esit(workflow.dogrula(KOD_WORKFLOW), []);
    for (const a of ["sceneplan", "coderender", "videoqc"]) dogru(registry.adimBul(a), a + " kayıtlı");
    for (const d of ["SAHNE_PLANI_YAZILIYOR", "KOD_RENDER", "ONAY_BEKLIYOR_TARAMA"]) {
      dogru(AKIS_DURUMLARI.includes(d), d + " akış durumlarında");
      dogru(legacyState.durumEslemesi(d), d + " adım eşlemesinde");
    }
    esit(legacyState.durumEslemesi("KOD_RENDER"), { adim: "coderender", islem: "uret" });
    dogru(workflow.dogrula({ id: "ters", adimlar: ["topic", "sceneplan", "audio"] }).some((h) => /sırası ters/.test(h)), "plan sesten önce olamaz");
    esit(registry.adimBul("coderender").ucretliIslemBaslatabilir, false);
    esit(registry.adimBul("sceneplan").providerCapability, "kodPlan");
  });

  await test("kod kanalında geçişler: açıklama → sahne planı → kod render → tarama onayı; Flow/CapCut durumlarına hiç girilmez", () => {
    esit(workflowEngine.sonrakiDurum(kodIs({ durum: "ONAY_BEKLIYOR_BASLIK" }), "SESLENDIRME"), "SESLENDIRME", "başlıktan sonra ses gelir");
    esit(workflowEngine.sonrakiDurum(kodIs({ durum: "SESLENDIRME" }), "ACIKLAMA_YAZILIYOR"), "ACIKLAMA_YAZILIYOR");
    esit(workflowEngine.sonrakiDurum(kodIs({ durum: "ACIKLAMA_YAZILIYOR" }), "SAHNE_PLANI_YAZILIYOR"), "SAHNE_PLANI_YAZILIYOR");
    esit(workflowEngine.sonrakiDurum(kodIs({ durum: "SAHNE_PLANI_YAZILIYOR" }), "KOD_RENDER"), "KOD_RENDER");
    esit(workflowEngine.sonrakiDurum(kodIs({ durum: "KOD_RENDER" }), "ONAY_BEKLIYOR_TARAMA"), "ONAY_BEKLIYOR_TARAMA");
  });

  await test("tarama onayı bir onay kapısıdır: girdi gelene kadar iş atıl, karar noktası video_tarama", () => {
    dogru(typeof ONAY_GIRDISI.ONAY_BEKLIYOR_TARAMA === "function");
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_TARAMA" }), true);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_TARAMA", elleOnay: true }), false);
    esit(atilBekliyor({ durum: "KOD_RENDER" }), false);
    esit(mcpKopru.kararNoktasi({ durum: "ONAY_BEKLIYOR_TARAMA" }), "video_tarama");
    esit(mcpKopru.kararNoktasi({ durum: "KOD_RENDER" }), null);
    const ozet = mcpKopru.isOzeti({ id: "j", durum: "KOD_RENDER", kod_render: { asama: "render", ilerleme: 0.42 } });
    esit(ozet.render, "kod:render %42");
    esit(mcpKopru.isOzeti({ id: "j", durum: "ONAY_BEKLIYOR_TARAMA", video_tarama: { ok: false, kritik: ["a", "b"] } }).tarama, "2 kritik");
  });

  await test("iş detayı: sahne planı ve tarama görünür; anlatım birimleri yalnız plan aşamalarında eklenir", () => {
    const srt = "1\n00:00:00,100 --> 00:00:03,000\nThe wall next door.\n";
    const is = { id: "j", durum: "ONAY_BEKLIYOR_TARAMA", altyazi_srt: srt, kod_plan: { uretici: "bina-kit", taslak: { sahneler: [{ birim: 0, tip: "sokak" }] }, ozet: { sure: 4, tipSayisi: 1 }, uyarilar: ["u"], hatalar: [] },
      video_tarama: { ok: true, kritik: [], uyarilar: [] }, kod_render: { asama: "bitti", ilerleme: 1 } };
    const d = mcpKopru.isDetayi(is);
    esit(d.sahne_plani.sahne, 1);
    esit(d.sahne_plani.taslak.sahneler[0].tip, "sokak");
    esit(d.anlatim_birimleri, "b0 [2.9s] The wall next door.");
    esit(d.video_tarama.ok, true);
    dogru(mcpKopru.isDetayi({ ...is, durum: "TAMAM" }).anlatim_birimleri === undefined, "bitmiş işte birim listesi gelmez");
    dogru(mcpKopru.isDetayi({ id: "j", durum: "FLOW_URETIM" }).sahne_plani === undefined, "Flow kanalında alan hiç yok");
    const hata = mcpKopru.isDetayi({ ...is, durum: "HATA", hata_durum: "SAHNE_PLANI_YAZILIYOR" });
    dogru(hata.anlatim_birimleri, "plan hatasında birimler gelir (Claude planı düzeltebilsin)");
  });

  await test("geri sarma: plan adımı modelin taslağını siler, elle taslağı korur; render dönüşü planı korur; ses değişince plan düşer", () => {
    const yeni = (elle) => ({ id: "j", durum: "ONAY_BEKLIYOR_TARAMA", final_video: "kod. Çıktı: v.mp4", kod_taslak_onayi: { girdiImzasi: "eski" }, kod_plan: { taslak: { sahneler: [] }, elle },
      kod_render: { baslatildi: 1, asama: "bitti" }, video_tarama: { ok: true }, artifacts: { mp4: { rev: 1, stale: false }, sahnePlani: { rev: 1, stale: false } } });
    const a = yeni(false);
    esit(rewind.adimaDon(a, "SAHNE_PLANI_YAZILIYOR", artifact), "yok");
    esit([a.durum, a.kod_plan, a.kod_render, a.video_tarama, a.final_video], ["SAHNE_PLANI_YAZILIYOR", undefined, undefined, undefined, null]);
    esit(a.artifacts.mp4.stale, true);
    const b = yeni(true);
    rewind.adimaDon(b, "SAHNE_PLANI_YAZILIYOR", artifact);
    dogru(b.kod_plan && b.kod_plan.elle, "elle verilen taslak korunur (modele gitmeden derlenir)");
    const c = yeni(false);
    rewind.adimaDon(c, "KOD_RENDER", artifact);
    dogru(c.kod_plan && !c.kod_render && !c.kod_taslak_onayi && c.final_video === null, "elle render dönüşü yeni taslak QC turu açar");
    const d = yeni(true);
    rewind.adimaDon(d, "SESLENDIRME", artifact);
    esit(d.kod_plan, undefined, "plan birim numaralarına bağlı: ses değişince geçersiz");
  });

  await test("kod render adımı: başlatır, yoklar, bitince videoyu ve tarama raporunu işe yazıp tarama onayına geçer", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const rt = sahteRuntime();
    const job = kodIs({ durum: "KOD_RENDER", altyazi_srt: SRT_ORNEK, baslik: "Why Houses", olusturuldu: "2026-11-11T10:00:00.000Z", kod_plan: { uretici: "bina-kit", taslak: { sahneler: [{}] }, ozet: { sahne: 13, sure: 108 } } });
    let asama = "render";
    const y = sahteYardimci({
      ...hazirlamaCevaplari,
      "/baslat": { ok: true, basladi: true },
      "/durum": () => (asama === "bitti"
        ? { ok: true, asama: "bitti", ilerleme: 1, video: "C:\\cikti\\why-houses.mp4", rapor: { ok: true, tamamlandi: true, kritik: [], uyarilar: ["sessizlik 0:50–0:54 (4 sn)"], sure: 108.5, lufs: -15.1, tabakaSayisi: 14, supheli: [], raporDosyasi: "C:\\k\\rapor.json", kontrolDir: "C:\\k" } }
        : { ok: true, asama, ilerleme: 0.42 }),
    });
    try {
      await coderenderStep.calistir(job, rt);
      esit(job.durum, "KOD_RENDER");
      dogru(job.kod_render.baslatildi > 0 && job.sonrakiKontrol > Date.now(), "başlatıldı ve yoklama zamanlandı");
      const pfNo = y.istekler.findIndex((i) => i.yol.endsWith("/preflight"));
      const baslatNo = y.istekler.findIndex((i) => i.yol.endsWith("/baslat"));
      dogru(pfNo >= 0 && pfNo < baslatNo && job.storyboard_preflight?.ok === true, "preflight tam renderden önce çalışır");
      const b = y.istekler.find((i) => i.yol.endsWith("/baslat"));
      esit(b.govde.kanal, "kod-kanal");
      esit(b.govde.profil, "taslak");
      dogru(/^2026-11-11_why-houses$/.test(b.govde.dosyaAdi) && b.govde.isKlasor === b.govde.dosyaAdi, "çıktı adı ve kontrol klasörü iş klasörü adından: " + b.govde.dosyaAdi);
      dogru(b.yol.startsWith("/uretici/is/job_kod_1/"), b.yol);

      await coderenderStep.calistir(job, rt);
      esit([job.durum, job.kod_render.asama, job.kod_render.ilerleme], ["KOD_RENDER", "render", 0.42]);
      esit(y.istekler.filter((i) => i.yol.endsWith("/baslat")).length, 1, "yoklarken yeniden başlatmaz");

      asama = "bitti";
      await coderenderStep.calistir(job, rt);
      esit(job.durum, "ONAY_BEKLIYOR_TARAMA");
      esit(job.final_video, "kod. Çıktı: C:\\cikti\\why-houses.mp4");
      esit([job.video_tarama.ok, job.video_tarama.tabaka_sayisi, job.video_tarama.kontrol_klasoru], [true, 14, "C:\\k"]);
      esit([job.video_tarama.profil, job.artifacts.mp4.source.profil], ["taslak", "taslak"]);
      esit(job.artifacts.mp4.source.motor, "kod");
      esit(job.elleOnay, false);

      job.kod_taslak_onayi = { girdiImzasi: renderImzasi(job), revizyon: job.video_tarama.revizyon };
      delete job.kod_render; delete job.video_tarama; job.final_video = null; job.durum = "KOD_RENDER"; asama = "render";
      await coderenderStep.calistir(job, rt);
      esit(job.kod_render.profil, "final");
      asama = "bitti";
      await coderenderStep.calistir(job, rt);
      esit([job.durum, job.video_tarama.profil, job.elleOnay], ["ONAY_BEKLIYOR_TARAMA", "final", true], "temiz final videoqc otomasyonuna seçilebilir kalır");
      await videoqcStep.onayla(job, rt);
      esit([job.durum, job.elleOnay], ["TAMAM", false]);
    } finally { y.kapat(); depo(); }
  });

  await test("kod render preflight kritik bulguda pahalı renderı başlatmaz", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const rt = sahteRuntime();
    const job = kodIs({ durum: "KOD_RENDER", altyazi_srt: SRT_ORNEK, kod_plan: { uretici: "bina-kit", taslak: { sahneler: [{}] }, ozet: { sahne: 1, sure: 7 } } });
    const y = sahteYardimci({ ...hazirlamaCevaplari,
      "/preflight": { ok: true, preflight: { ok: false, hatalar: ["scene 1: etiket_cakismasi"], uyarilar: [], ozet: { kare: 3 } } },
      "/baslat": { ok: true, basladi: true } });
    try {
      await patlar(() => coderenderStep.calistir(job, rt), /PREFLIGHT_RED.*etiket_cakismasi/);
      esit(y.istekler.filter((i) => i.yol.endsWith("/baslat")).length, 0, "tam render çağrılmadı");
      esit(job.storyboard_preflight.ok, false);
    } finally { y.kapat(); depo(); }
  });

  await test("kod render adımı: plan yoksa plan adımına döner; yardımcı meşgulse bekler; yarıda kalan render sınırlı kez yeniden başlar; hata işi durdurur", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const rt = sahteRuntime();
    const plansiz = kodIs({ durum: "KOD_RENDER" });
    const y0 = sahteYardimci({});
    try { await coderenderStep.calistir(plansiz, rt); } finally { y0.kapat(); }
    esit(plansiz.durum, "SAHNE_PLANI_YAZILIYOR");

    const plan = { uretici: "bina-kit", taslak: { sahneler: [{}] }, ozet: {} };
    const mesgul = kodIs({ durum: "KOD_RENDER", altyazi_srt: SRT_ORNEK, kod_plan: plan });
    const y1 = sahteYardimci({ ...hazirlamaCevaplari, "/baslat": { ok: true, basladi: false, mesgul: true, mesgulIs: "baska" } });
    try { await coderenderStep.calistir(mesgul, rt); } finally { y1.kapat(); }
    dogru(!mesgul.kod_render.baslatildi && mesgul.sonrakiKontrol > Date.now() + 20000, "başlatılmadı, yarım dakika sonra yeniden denenecek");

    const yarim = kodIs({ durum: "KOD_RENDER", altyazi_srt: SRT_ORNEK, kod_plan: plan, kod_render: { baslatildi: 1, revizyon: "eski-render", asama: "render" } });
    const y2 = sahteYardimci({ ...hazirlamaCevaplari, "/durum": { ok: true, asama: "kesildi", hata: "yardımcı yeniden başlamış" }, "/baslat": { ok: true, basladi: true } });
    try {
      await coderenderStep.calistir(yarim, rt);
      esit(yarim.kod_render, { yenidenBaslatma: 1 }, "iz temizlenir, sonraki tik yeniden başlatır");
      await coderenderStep.calistir(yarim, rt);
      dogru(yarim.kod_render.baslatildi > 1 && yarim.kod_render.yenidenBaslatma === 1);
      await coderenderStep.calistir(yarim, rt);
      esit(yarim.kod_render, { yenidenBaslatma: 2 });
      await coderenderStep.calistir(yarim, rt);
      await patlar(() => coderenderStep.calistir(yarim, rt), /2 kez yarıda kaldı/);
    } finally { y2.kapat(); }

    const hatali = kodIs({ durum: "KOD_RENDER", kod_plan: plan, kod_render: { baslatildi: 1, revizyon: "eski-render", asama: "render" } });
    const y3 = sahteYardimci({ "/durum": { ok: true, asama: "hata", hata: "render başarısız: Unknown scene" } });
    try { await patlar(() => coderenderStep.calistir(hatali, rt), /KOD_RENDER: render başarısız: Unknown scene/); } finally { y3.kapat(); }
    esit(hatali.kod_render, undefined, "yeniden_dene temiz başlasın diye iz silinir");
    depo();
  });

  await test("tarama onayı adımı: taslak onayı finali sıraya alır; temiz final ikinci insan onayı olmadan tamamlanır", async () => {
    chromeKur();
    const rt = sahteRuntime();
    const job = kodIs({ durum: "ONAY_BEKLIYOR_TARAMA", final_video: "kod. Çıktı: v.mp4",
      altyazi_srt: SRT_ORNEK,
      kod_render: { asama: "bitti", profil: "taslak", revizyon: "r1" }, artifacts: { mp4: { stale: false, source: { profil: "taslak", revizyon: "r1" } } },
      video_tarama: { ok: true, tamamlandi: true, profil: "taslak", revizyon: "r1", video: "v.mp4", sure: 10, tabaka_sayisi: 2, kritik: [] } });
    job.kod_render.girdiImzasi = renderImzasi(job);
    await videoqcStep.onayla(job, rt);
    esit(job.durum, "ONAY_BEKLIYOR_TARAMA");
    job.elleOnay = true;
    await videoqcStep.onayla(job, rt);
    esit(job.durum, "KOD_RENDER");
    dogru(job.kod_taslak_onayi && !job.kod_render && !job.video_tarama && job.final_video === null, "taslak izi korunur, final temiz başlar");

    job.durum = "ONAY_BEKLIYOR_TARAMA";
    job.final_video = "kod. Çıktı: final.mp4";
    job.kod_render = { asama: "bitti", profil: "final", revizyon: "r2", girdiImzasi: renderImzasi(job) };
    job.video_tarama = { ok: true, tamamlandi: true, profil: "final", revizyon: "r2", video: "final.mp4", sure: 10, tabaka_sayisi: 2, kritik: [] };
    job.artifacts.mp4 = { stale: false, source: { profil: "final", revizyon: "r2" } };
    await videoqcStep.onayla(job, rt);
    esit(job.durum, "TAMAM");
    dogru(job.video_tarama.onaylandi, "final otomatik onay zamanı kayıtta kalır");
  });

  grup("kod üretici — sahne planı adımı (model + derleyici döngüsü)");

  // Model yerine sıradaki taslağı veren adimiCalistir; kaç kez çağrıldığını sayar.
  const planRuntime = (taslaklar) => {
    const rt = sahteRuntime();
    rt.modelCagrisi = 0;
    rt.adimiCalistir = async (adim, _job, promptAnahtari) => {
      esit([adim, promptAnahtari], ["kodPlan", "kodPlan"]);
      return { sonuc: taslaklar[Math.min(rt.modelCagrisi++, taslaklar.length - 1)], saglayici: "claude" };
    };
    return rt;
  };
  const paketCevabi = { ok: true, var: true, ad: "sahte-paket", motor: "x", derlemeVar: true, katalog: "KATALOG" };

  await test("erken kit kapısı senaryoyu değiştirmeden TTS öncesi durur; kit gelişince aynı metinle devam eder", async () => {
    chromeKur();
    const yardimci = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi });
    const ihtiyac = { birim: null, iddia: "Water evaporates inside the wall.", eksik: "evaporation animation", onerilen: "generic phase-change overlay", kabul: ["droplets visibly become vapour"] };
    let modelSonucu = { kitIhtiyaclari: [ihtiyac] };
    let modelCagrisi = 0;
    const runtime = {
      ...sahteRuntime(),
      adimiCalistir: async (adim) => {
        esit(adim, "kitKontrol");
        modelCagrisi++;
        return { sonuc: modelSonucu, saglayici: "claude" };
      },
    };
    const metin = "Water evaporates inside the wall without changing the narration.";
    const job = kodIs({ senaryo: metin,
      channelSnapshot: { workflow: KOD_WORKFLOW, uretici: { proje: "paket" } } });
    try {
      await patlar(() => kitcheck.kontrolEt(job, runtime), /KIT_EKSIK_ERKEN: metin: evaporation animation/);
      esit(job.senaryo, metin, "erken kontrol senaryoya dokunmamalı");
      esit([job.kit_kontrol.durum, job.kit_kontrol.kitIhtiyaclari], ["eksik", [ihtiyac]]);

      modelSonucu = { kitIhtiyaclari: [] };
      await kitcheck.kontrolEt(job, runtime);
      esit([job.kit_kontrol.durum, job.senaryo], ["uygun", metin]);
      await kitcheck.kontrolEt(job, runtime);
      esit(modelCagrisi, 2, "aynı senaryo için temiz kontrol yeniden token harcamamalı");

      const detay = mcpKopru.isDetayi(job);
      esit(detay.kit_kontrol.durum, "uygun");
    } finally { yardimci.kapat(); }
  });

  await test("reddedilen taslak yeniden yazdırılır; kabul edilen taslak işe yazılır ve iş kod render'a geçer", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const kotu = { sahneler: [{ birim: 0, tip: "yok" }] }, iyi = { sahneler: [{ birim: 0, tip: "sokak" }, { birim: 1, tip: "kesit" }] };
    const rt = planRuntime([kotu, iyi]);
    let derleme = 0;
    const y = sahteYardimci({
      "/uretici/kanal/kod-kanal": paketCevabi,
      "/ses": { ok: true, sure: 7.4, boyut: 64 },
      "/derle": () => (++derleme === 1
        ? { ok: true, derleme: { ok: false, hatalar: ["sahneler[0].tip: unknown scene type \"yok\""], uyarilar: [] } }
        : { ok: true, derleme: { ok: true, hatalar: [], uyarilar: ["u1"], ozet: { sure: 8.8, kare: 264, fps: 30, sahne: 2, tipSayisi: 2, sesGecikme: 0.5, sesBosluklari: [], sinirlar: [] } } }),
    });
    const job = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", baslik: "Why", altyazi_srt: SRT_ORNEK, final_video: "eski", kod_render: { baslatildi: 1 }, video_tarama: { ok: true } });
    try {
      await sceneplanStep.calistir(job, rt);
      esit(rt.modelCagrisi, 2, "ilk taslak reddedildi, ikincisi istendi");
      const derlemeler = y.istekler.filter((i) => i.yol.endsWith("/derle"));
      esit(derlemeler.map((d) => d.govde.taslak.sahneler[0].tip), ["yok", "sokak"]);
      esit(derlemeler[0].govde.zamanlama.sure, 7.4, "ses süresi yardımcının ölçtüğü değer");
      esit(derlemeler[0].govde.zamanlama.birimler.length, 2);
      esit(y.istekler.find((i) => i.yol.includes("/ses?")).yol, "/uretici/is/job_kod_1/ses?uzanti=mp3");
      esit(job.durum, "KOD_RENDER");
      esit([job.kod_plan.taslak.sahneler.length, job.kod_plan.elle, job.kod_plan.ozet.sahne, job.kod_plan.uyarilar], [2, false, 2, ["u1"]]);
      esit([job.kod_render, job.video_tarama, job.final_video], [undefined, undefined, null], "eski render izi ve video kaydı düşer");
      esit(job.artifacts.sahnePlani.stale, false);
    } finally { y.kapat(); depo(); }
  });

  await test("kit eksikliği senaryoyu değiştirmeden renderı durdurur ve ihtiyacı işte saklar", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const ihtiyac = { birim: 1, iddia: "The trap seal evaporates.", eksik: "evaporation level animation", onerilen: "extend siphon detail", kabul: ["water level visibly falls"] };
    const rt = planRuntime([{ sahneler: [], kitIhtiyaclari: [ihtiyac] }]);
    const y = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi, "/ses": { ok: true, sure: 7.4 } });
    const job = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK, senaryo: "Immutable narration." });
    try {
      await patlar(() => sceneplanStep.calistir(job, rt), /KIT_EKSIK: b1: evaporation level animation/);
      esit(rt.modelCagrisi, 1, "kit ihtiyacı yeniden yazdırma döngüsüne sokulmaz");
      esit(job.senaryo, "Immutable narration.", "senaryo dokunulmadan kalır");
      esit(job.durum, "SAHNE_PLANI_YAZILIYOR", "render adımına geçilmez");
      esit(job.kod_plan.kitIhtiyaclari, [ihtiyac]);
      dogru(!y.istekler.some((i) => i.yol.endsWith("/derle")), "eksik kabiliyet varken derleme/render başlamaz");
    } finally { y.kapat(); depo(); }
  });

  await test("üç denemede derlenmeyen plan işi KOD_PLAN_RED ile durdurur; hatalar ve son taslak işte kalır", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const rt = planRuntime([{ sahneler: [{ birim: 0, tip: "yok" }] }]);
    const y = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi, "/ses": { ok: true, sure: 7.4 }, "/derle": { ok: true, derleme: { ok: false, hatalar: ["e1", "e2"], uyarilar: [] } } });
    const job = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK });
    try {
      await patlar(() => sceneplanStep.calistir(job, rt), /KOD_PLAN_RED: sahne planı 3 denemede derlenemedi — e1 · e2/);
      esit(rt.modelCagrisi, 3);
      esit([job.durum, job.kod_plan.hatalar, job.kod_plan.taslak.sahneler[0].tip], ["SAHNE_PLANI_YAZILIYOR", ["e1", "e2"], "yok"]);
    } finally { y.kapat(); depo(); }
  });

  await test("elle verilen taslak modele gitmeden derlenir; derlenmezse iş durur ve taslak korunur", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const rt = planRuntime([]);
    const elle = { sahneler: [{ birim: 0, tip: "kesit" }] };
    let ok = true;
    const y = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi, "/ses": { ok: true, sure: 7.4 },
      "/derle": () => ({ ok: true, derleme: ok ? { ok: true, hatalar: [], uyarilar: [], ozet: { sure: 8, sahne: 1, tipSayisi: 1 } } : { ok: false, hatalar: ["bozuk"], uyarilar: [] } }) });
    try {
      const job = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK, kod_plan: { taslak: elle, elle: true } });
      await sceneplanStep.calistir(job, rt);
      esit([rt.modelCagrisi, job.durum, job.kod_plan.elle, job.kod_plan.taslak.sahneler[0].tip], [0, "KOD_RENDER", true, "kesit"]);
      ok = false;
      const job2 = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK, kod_plan: { taslak: elle, elle: true } });
      await patlar(() => sceneplanStep.calistir(job2, rt), /KOD_PLAN_RED: elle verilen sahne planı derlenmedi — bozuk/);
      esit([rt.modelCagrisi, job2.kod_plan.taslak.sahneler[0].tip, job2.kod_plan.hatalar], [0, "kesit", ["bozuk"]]);
    } finally { y.kapat(); depo(); }
  });

  await test("ses yeniden alındıysa önceki plan taşınır ve model çağrılmaz; derlenmezse modele önceki taslak olarak gider", async () => {
    chromeKur();
    const depo = sahteSesDeposu(sesKaydi);
    const yeniBirimler = kodPlan.zamanlamaKur(SRT_ORNEK, null, 0).birimler.map((b) => b.metin);
    // eski seste başta fazladan bir cümle vardı: bütün birimler bir kayık
    const onceki = () => ({ taslak: { sahneler: [{ birim: 0, tip: "kapak" }, { birim: 1, tip: "sokak", p: { t: "b1+0.5" } }, { birim: 2, tip: "kesit", p: { t: "b2" } }] },
      birimMetin: ["A sentence that was cut from the script.", ...yeniBirimler], elle: true });
    let derlenir = true;
    const y = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi, "/ses": { ok: true, sure: 7.4 },
      "/derle": () => ({ ok: true, derleme: derlenir ? { ok: true, hatalar: [], uyarilar: [], ozet: { sure: 8, sahne: 2, tipSayisi: 2 } } : { ok: false, hatalar: ["kayık"], uyarilar: [] } }) });
    try {
      const rt = planRuntime([]);
      const job = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK, kod_plan_onceki: onceki() });
      await sceneplanStep.calistir(job, rt);
      esit([rt.modelCagrisi, job.durum, job.kod_plan.elle, job.kod_plan_onceki], [0, "KOD_RENDER", true, undefined], "taşınan plan derlendi: model yok, elle işareti korunur");
      esit(job.kod_plan.taslak.sahneler, [{ birim: 0, tip: "sokak", p: { t: "b0+0.5" } }, { birim: 1, tip: "kesit", p: { t: "b1" } }], "cümlesi silinen sahne düşer, atıflar kayar");
      esit(job.kod_plan.birimMetin, yeniBirimler, "yeni birim metinleri planla saklanır");
      derlenir = false;
      const rt2 = planRuntime([{ sahneler: [{ birim: 0, tip: "sokak" }] }]);
      const gidenOnceki = [];
      const asil = rt2.adimiCalistir;
      rt2.adimiCalistir = async (...a) => { derlenir = true; return asil(...a); };
      const job2 = kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK, kod_plan_onceki: onceki() });
      await sceneplanStep.calistir(job2, rt2);
      esit([rt2.modelCagrisi, job2.durum, job2.kod_plan.elle, job2.kod_plan_onceki], [1, "KOD_RENDER", false, undefined], "taşınan plan derlenmedi: model bir kez çağrıldı");
      void gidenOnceki;
    } finally { y.kapat(); depo(); }
  });

  await test("ön koşullar: üreticisiz kanal, altyazısız iş ve depoda olmayan ses açık hata verir", async () => {
    chromeKur();
    const rt = planRuntime([]);
    const y1 = sahteYardimci({ "/uretici/kanal/kod-kanal": { ok: true, var: false, hata: "\"kod-kanal\" kanalında üretici tanımlı değil" } });
    try { await patlar(() => sceneplanStep.calistir(kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK }), rt), /KOD_PLAN: .*üretici tanımlı değil/); } finally { y1.kapat(); }
    const y2 = sahteYardimci({ "/uretici/kanal/kod-kanal": paketCevabi });
    try {
      await patlar(() => sceneplanStep.calistir(kodIs({ durum: "SAHNE_PLANI_YAZILIYOR" }), rt), /SES_ALTYAZI_YOK/);
      const depo = sahteSesDeposu([]);
      try { await patlar(() => sceneplanStep.calistir(kodIs({ durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK }), rt), /ses dosyası depoda yok/); } finally { depo(); }
    } finally { y2.kapat(); }
    await patlar(() => sceneplanStep.calistir({ id: "job_x", durum: "SAHNE_PLANI_YAZILIYOR", altyazi_srt: SRT_ORNEK }, rt), /iş bir kanala bağlı değil/);
  });

  // ================================================================ 4. bina kiti derleyicisi
  const derleyici = path.join(KOK, "pilot-animasyon", "araclar", "plan-derle.mjs");
  if (!fs.existsSync(derleyici)) {
    console.log("\nbina kiti derleyicisi — atlandı (pilot-animasyon klasörü yok)");
    return;
  }
  grup("bina kiti — plan derleyici (pilot-animasyon/araclar/plan-derle.mjs)");
  const { derle } = await import(pathToFileURL(derleyici).href);
  const ornek = (ad) => JSON.parse(fs.readFileSync(path.join(KOK, "pilot-animasyon", "araclar", "ornek", ad), "utf8"));
  const kopya = (x) => JSON.parse(JSON.stringify(x));
  const taslak = ornek("taslak.json"), zaman = ornek("zamanlama.json");

  await test("örnek taslak derlenir: hafif bölüm antetleri anlatıyı kesmez, kart geçişleri kare kare uyumludur", () => {
    const r = derle(kopya(taslak), zaman, {});
    esit(r.ok, true, r.hatalar.join(" | "));
    const p = r.plan, o = r.ozet;
    esit([p.kimlik, p.altyazi, p.fps, p.sahneler.length], ["pafta", true, 30, 8]);
    esit(p.sahneler[0].gecis, "beyaz");
    esit(p.sahneler.map((s) => s.gecis), ["beyaz", "aydinger", "beyaz", "beyaz", "beyaz", "beyaz", "beyaz", "aydinger"], "kâğıt geçişi yalnız kartlara girerken kullanılır");
    // BinaVideo'nun hesabı: toplam = Σ round(sure·fps) − Σ örtüşme
    const toplam = p.sahneler.reduce((t, s, i) => t + Math.round(s.sure * 30) - (i > 0 && s.gecis === "aydinger" ? 24 : 0), 0);
    esit(toplam, o.kare, "sahne süreleri toplamı plan karesine eşit");
    const bosluk = o.sesBosluklari.reduce((n, x) => n + x.sure, 0);
    esit(o.sesBosluklari.length, 0, "hafif bölüm antetleri sesi durdurmaz");
    dogru(Math.abs(o.sure - (o.sesGecikme + zaman.sure + bosluk + 2.8)) < 0.05, "süre = baş boşluğu + ses + eklenen sessizlikler + kapanış payı");
    const bolum = p.sahneler[2];
    esit([bolum.tip, bolum.bolum.ust, bolum.bolum.ad], ["veriIzgara", "A-1", "Block"]);
    esit(o.sinirlar[1].bas, +(o.sinirlar[0].bit).toFixed(2), "sahneler arasında boşluk yok");
  });

  await test("zaman ifadeleri ve çapalar çözülür: bN sahne içi saniyeye, çapa adı koordinata", () => {
    const p = derle(kopya(taslak), zaman, {}).plan;
    const sokak = p.sahneler[0];
    esit(sokak.kamera[0].t, 0);
    dogru(Math.abs(sokak.kamera[1].t - (zaman.birimler[0].bas + 0.5 + 4.4)) < 0.02, "b0+4.4 → baş boşluğu dahil sahne içi an");
    dogru(Math.abs(sokak.kamera[3].t - (sokak.sure - 0.8)) < 0.02, "son → sahnenin görünen sonu (örtüşme hariç)");
    const ev = p.sahneler[6];
    esit(ev.p.isaretler[0].n, [2.72, 4.5, -1.2], "yan-pencere-ust çapası");
    dogru(ev.p.isaretler[1].t > ev.p.isaretler[0].t);
    const izgara = p.sahneler[2];
    dogru(Math.abs(izgara.p.adimlar[1].t - (zaman.birimler[5].bas - zaman.birimler[3].bas + 0.45 + 0.4)) < 1 / 30, "beyaz geçişte b5+0.4 olay zamanı bir kare toleransıyla sese oturur");
  });

  await test("altyazılar sahnelere dağıtılır: sahne sınırını aşmaz, uzun satır bölünür, kapatılabilir", () => {
    const p = derle(kopya(taslak), zaman, {}).plan;
    for (const s of p.sahneler) for (const a of s.altyazi || []) {
      dogru(a.t >= 0 && a.t + a.sure <= s.sure + 0.001, `${s.tip}: altyazı sahne içinde`);
      dogru(a.metin.length <= 96, "satır uzunluğu: " + a.metin.length);
    }
    esit(p.sahneler[4].altyazi.length, 4, "uzun cümleler okunabilir parçalara bölündü");
    const kapali = derle(kopya(taslak), zaman, { altyazi: false }).plan;
    dogru(kapali.altyazi === false && kapali.sahneler.every((s) => !s.altyazi));
  });

  await test("derleyici modelin tipik hatalarını İngilizce ve yerini göstererek reddeder", () => {
    const boz = (fn) => { const t = kopya(taslak); fn(t); const r = derle(t, zaman, {}); esit(r.ok, false); esit(r.plan, null); return r.hatalar.join("\n"); };
    dogru(/unknown scene type "drone"; available: /.test(boz((t) => { t.sahneler[2].tip = "drone"; })));
    dogru(/sahneler\[2\]\.p\.adimlar\[1\]\.t: "b9" refers to unit b9, but this scene only covers b3\.\.b5/.test(boz((t) => { t.sahneler[2].p.adimlar[1].t = "b9"; })));
    dogru(/is 35 characters; the limit is 14/.test(boz((t) => { t.sahneler[3].p.etiket = "A label that is far too long to fit"; })));
    dogru(/unknown anchor "cati-penceresi"; available: .*yan-pencere-ust/.test(boz((t) => { t.sahneler[6].p.isaretler[0].n = "cati-penceresi"; })));
    dogru(/sahneler\[2\]\.p\.renkk: unknown field; allowed: adimlar/.test(boz((t) => { t.sahneler[2].p.renkk = "#fff"; })));
    dogru(/the last scene must be "asBuilt"/.test(boz((t) => { t.sahneler.pop(); })));
    dogru(/exactly one "kapak"/.test(boz((t) => { t.sahneler.splice(1, 1); })));
    dogru(/opens with a 3D cold-open scene/.test(boz((t) => { t.sahneler[0] = { birim: 0, tip: "pafta", p: { no: "A-0", ad: "X", olcek: "1:1" } }; })));
    dogru(/must be greater than the previous scene's unit/.test(boz((t) => { t.sahneler[3].birim = 3; })));
    dogru(/sheet number "A-1" is used twice/.test(boz((t) => { t.sahneler[3].bolum.ust = "A-1"; })));
    dogru(/so the screen sits still until then/.test(boz((t) => { for (const a of t.sahneler[2].p.adimlar) a.t = "son-0.5"; })), "veri sahnesinde ilk olay geç");
    dogru(/needs at least 6 s to play/.test(boz((t) => { t.sahneler.splice(5, 1, { birim: 13, tip: "gunesAcisi", p: { acilar: [{ t: 0, aci: 40 }] } }, { birim: 14, tip: "kesit" }); })), "çok kısa 3D sahne");
  });

  await test("kart sahnesi uzun tutulamaz; kaşe konumu derleyicide sabitlenir", () => {
    const birimler = Array.from({ length: 12 }, (_, i) => ({ bas: i * 6 + 0.1, bit: i * 6 + 5.6, metin: "Sentence number " + i + "." }));
    const z = { sure: 12 * 6, birimler };
    const sahneler = [{ birim: 0, tip: "sokak", p: { evler: ["kutu", "kutu", "egimli"] } }, { birim: 1, tip: "kapak", p: { baslik: "Q?" } },
      { birim: 2, tip: "pafta", p: { no: "A-1", ad: "One", olcek: "1:100" } }, { birim: 5, tip: "kesit" },
      { birim: 7, tip: "pafta", p: { no: "A-2", ad: "Two", olcek: "1:50" } }, { birim: 8, tip: "parselPlan" }, { birim: 11, tip: "asBuilt", p: { cevap: "Because." } }];
    const r = derle({ sahneler }, z, { kimlik: "referans" });
    esit(r.ok, false);
    dogru(r.hatalar.some((h) => /sahneler\[2\].*"pafta" card would hold the screen for 1\d(\.\d)? s \(limit 6\.5 s\)/.test(h)), r.hatalar.join(" | "));
    dogru(!r.hatalar.some((h) => /sahneler\[4\]/.test(h)), "tek birimlik kart sınırın altında");
    const p = derle(kopya(taslak), zaman, {}).plan;
    const k = p.sahneler.flatMap((s) => s.kase || []);
    dogru(k.length > 0 && k.every((x) => x.x === undefined && x.y === undefined), "kaşe x/y yok sayılır");
  });

  await test("temelKesit: kolon/çapa tutarlılığı ve boş açılış derleyicide yakalanır", () => {
    const birimler = Array.from({ length: 10 }, (_, i) => ({ bas: i * 6 + 0.1, bit: i * 6 + 5.6, metin: "Sentence number " + i + "." }));
    const z = { sure: 60, birimler };
    const kur = (tp) => ({ sahneler: [{ birim: 0, tip: "temelKesit", p: tp }, { birim: 2, tip: "kapak", p: { baslik: "Q?" } },
      { birim: 3, tip: "pafta", p: { no: "A-1", ad: "One", olcek: "1:100" } }, { birim: 4, tip: "kesit" },
      { birim: 6, tip: "pafta", p: { no: "A-2", ad: "Two", olcek: "1:50" } }, { birim: 7, tip: "parselPlan" }, { birim: 9, tip: "asBuilt", p: { cevap: "Because." } }] });
    const iyi = derle(kur({ kolonlar: [{ tip: "bodrum", merdiven: true }, { tip: "serit", derinlik: 0.45, tugla: true, t: "b1" }], donHatti: { derinlik: 1.07, etiket: "Frost line" },
      etiketler: [{ t: 1, kolon: 0, n: "merdiven", metin: "Stairs" }, { t: 2, kolon: 1, n: "temel", metin: "Strip footing" }] }), z, { kimlik: "referans" });
    dogru(iyi.ok, iyi.hatalar.join(" | "));
    const kotu = derle(kur({ kolonlar: [{ tip: "serit", merdiven: true, t: 4 }], olcu: { kolon: 2, metin: "1 m" },
      etiketler: [{ t: 1, n: "bosluk", metin: "Gap" }, { t: 1, n: "don-hatti", metin: "Frost" }] }), z, { kimlik: "referans" });
    esit(kotu.ok, false);
    const h = kotu.hatalar.join("\n");
    dogru(/first column appears at 4 s/.test(h), "boş açılış");
    dogru(/olcu\.kolon: column 2 does not exist/.test(h), "olmayan kolon");
    dogru(/stairs only go into a "bodrum"/.test(h) && /"bosluk" \(the crawl gap\) only exists/.test(h) && /"don-hatti" needs p\.donHatti/.test(h), h);
  });

  await test("çeşitlilik kuralı: bir sahne tipi 3D sahnelerin %30'unu aşarsa taslak reddedilir, art arda aynı tip uyarı verir", () => {
    const birimler = Array.from({ length: 24 }, (_, i) => ({ bas: i * 6 + 0.1, bit: i * 6 + 5.6, metin: "Sentence number " + i + "." }));
    const z = { sure: 24 * 6, birimler };
    const sahneler = [{ birim: 0, tip: "sokak", p: { evler: ["kutu", "kutu", "egimli"] } }, { birim: 1, tip: "kapak", p: { baslik: "Q?" } },
      { birim: 2, tip: "pafta", p: { no: "A-1", ad: "One", olcek: "1:100" } }];
    for (let i = 3; i < 12; i++) sahneler.push({ birim: i, tip: "kesit" });
    sahneler.push({ birim: 12, tip: "pafta", p: { no: "A-2", ad: "Two", olcek: "1:50" } }, { birim: 13, tip: "parselPlan" }, { birim: 23, tip: "asBuilt", p: { cevap: "Because." } });
    const r = derle({ sahneler }, z, {});
    esit(r.ok, false);
    dogru(r.hatalar.some((h) => /variety: "kesit" is 9 of 11 scenes/.test(h)), r.hatalar.join(" | "));
    dogru(r.uyarilar.some((u) => /same scene type "kesit" twice in a row/.test(u)));
  });

  await test("ritim kuralları kanal ayarlıdır: açılış vuruş aralığı ve art arda sakin sahne uyarı ya da hata olabilir", () => {
    const uyari = derle(kopya(taslak), zaman, { ritim: { bilgiAraligi: 2, ilkPencereSeviye: "uyari" } });
    esit(uyari.ok, true, uyari.hatalar.join(" | "));
    dogru(uyari.uyarilar.some((u) => /rhythm: no new visual beat/.test(u)), uyari.uyarilar.join(" | "));
    const red = derle(kopya(taslak), zaman, { ritim: { bilgiAraligi: 2, ilkPencereSeviye: "hata" } });
    esit(red.ok, false);
    dogru(red.hatalar.some((h) => /rhythm: no new visual beat/.test(h)), red.hatalar.join(" | "));
  });

  await test("görsel hafıza: varlık şablonu sahne parametrelerine, kanal renk dili plana taşınır", () => {
    const t = kopya(taslak);
    t.varliklar = { ana_ev: { tipler: { sokak: { evler: ["kutu", "egimli", "kutu"] } } } };
    t.sahneler[0].varlik = "ana_ev";
    delete t.sahneler[0].p.evler;
    const r = derle(t, zaman, { gorselDil: { kavramRenkleri: { su: "#2255aa" } } });
    esit(r.ok, true, r.hatalar.join(" | "));
    esit(r.plan.sahneler[0].p.evler, ["kutu", "egimli", "kutu"]);
    esit(r.plan.sahneler[0].varlik, "ana_ev");
    esit(r.plan.gorselDil.kavramRenkleri.su, "#2255aa");
  });


  await test("şema ile kit aynı sahne tiplerini konuşur ve katalog hepsini anlatır", () => {
    const sema = JSON.parse(fs.readFileSync(path.join(KOK, "pilot-animasyon", "src", "bina-kit", "katalog.sema.json"), "utf8"));
    const kaynak = fs.readFileSync(path.join(KOK, "pilot-animasyon", "src", "bina-kit", "BinaVideo.tsx"), "utf8");
    const katalog = fs.readFileSync(path.join(KOK, "pilot-animasyon", "src", "bina-kit", "KATALOG.md"), "utf8");
    const blok = kaynak.slice(kaynak.indexOf("SAHNE_TIPLERI"), kaynak.indexOf("};", kaynak.indexOf("SAHNE_TIPLERI")));
    for (const tip of Object.keys(sema.tipler)) {
      dogru(new RegExp("^\\s*" + tip + ":", "m").test(blok), tip + " BinaVideo'da kayıtlı");
      dogru(katalog.includes("`" + tip + "`"), tip + " katalogda anlatılıyor");
    }
    const paket = JSON.parse(fs.readFileSync(path.join(KOK, "pilot-animasyon", "uretici.json"), "utf8"));
    for (const k of ["derle", "render", "kare", "kontrol"]) dogru(fs.existsSync(path.join(KOK, "pilot-animasyon", paket.komutlar[k][1])), k + " komutunun betiği var");
    dogru(fs.existsSync(path.join(KOK, "pilot-animasyon", paket.katalog)));
  });
}
