// Yerel TTS: seslendirmenin bu makinedeki Chatterbox kurulumuyla (kredisiz) yapılması.
//
//   1. Yardımcı (ffmpeg-helper/yerel-tts.js): kelime zamanlarının parça sınırlarına oturtulması, kurulum denetimi
//   2. Uzantı: kanal ayarıyla yol seçimi, başlat → yokla → bitir akışı, hata ve geri sarma davranışı
// Gerçek motor (GPU, ~7 GB model) testte çalıştırılmaz; uçtan uca deneme MCP yerel_tts_kontrol(dene: true) ile yapılır.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import * as yerelSes from "../yt-extension/steps/yerel-ses.js";
import * as audioStep from "../yt-extension/steps/audio-step.js";
import * as workflowEngine from "../yt-extension/lib/workflow-engine.js";
import * as orkestra from "../yt-extension/lib/orkestra.js";
import * as rewind from "../yt-extension/lib/rewind.js";
import * as artifact from "../yt-extension/lib/artifact.js";
import * as mcpKopru from "../yt-extension/lib/mcp-kopru.js";
import * as parsers from "../yt-extension/lib/parsers.js";
import { KANAL_ALANLARI } from "../yt-extension/lib/ayarlar.js";
import { _tokenSifirla } from "../yt-extension/adapters/helper-istemci.js";

const req = createRequire(import.meta.url);
const yerelTts = req("../ffmpeg-helper/yerel-tts.js");

const WORKFLOW = { id: "yerel-kanal", adimlar: ["topic", "script", "audio", "description"] };
const yerelIs = (ek = {}) => ({ id: "job_yerel_1", channelId: "yerel-kanal", konu: "Sheet one the block", senaryo: "Sheet one. The block.", olusturuldu: "2026-11-11T10:00:00.000Z",
  channelSnapshot: { workflow: WORKFLOW, format: { dil: "English" }, yerelTts: { etkin: true, ses: "erkek_tok" } }, durum: "SESLENDIRME", ...ek });

function sahteYardimci(cevaplar) {
  const eski = globalThis.fetch;
  const istekler = [];
  _tokenSifirla();
  globalThis.fetch = async (url, secenekler = {}) => {
    const yol = String(url).replace(/^http:\/\/127\.0\.0\.1:\d+/, "");
    istekler.push({ yol, govde: typeof secenekler.body === "string" && secenekler.body.startsWith("{") ? JSON.parse(secenekler.body) : null });
    if (yol === "/session") return { ok: true, status: 200, async json() { return { ok: true, token: "t".repeat(64) }; } };
    for (const [parca, c] of Object.entries(cevaplar)) {
      if (yol.includes(parca)) {
        const govde = typeof c === "function" ? c(istekler[istekler.length - 1]) : c;
        return { ok: true, status: 200, async json() { return govde; } };
      }
    }
    return { ok: false, status: 404, async json() { return { ok: false, hata: "sahte yardımcı: " + yol }; } };
  };
  return { istekler, kapat() { globalThis.fetch = eski; _tokenSifirla(); } };
}

// gorseldb.sesEkle'nin kullandığı kadar IndexedDB (put). Yazılan kayıtlar `kayitlar`a düşer.
function sahteDepo() {
  const eski = globalThis.indexedDB;
  const kayitlar = [];
  globalThis.indexedDB = { open: () => {
    const r = { result: {
      objectStoreNames: { contains: () => true },
      transaction: () => { const tx = { objectStore: () => ({ put: (k) => { kayitlar.push(k); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); } }) }; return tx; },
      close() {},
    } };
    queueMicrotask(() => r.onsuccess && r.onsuccess());
    return r;
  } };
  return { kayitlar, kapat() { globalThis.indexedDB = eski; } };
}

const runtime = () => ({
  state: { ayarlar: async () => ({}), kaydet: async () => {} },
  opBasla: async () => {}, opBitir: async () => {}, blobIndir: async () => { throw new Error("indirme çağrılmamalı"); },
  sonrakiDurum: workflowEngine.sonrakiDurum, zamanlama: { sesPollAralikMs: 1, sesAzamiBeklemeMs: 1, altyaziAzamiBeklemeMs: 1, altyaziTekrarAralikMs: 1 },
});

const mikroSrt = (kelimeler, bas = 0.1, adim = 0.4) => kelimeler.map((k, i) =>
  `${i + 1}\n${yerelTts.srtZaman(bas + i * adim)} --> ${yerelTts.srtZaman(bas + i * adim + adim * 0.8)}\n${k}\n`).join("\n");

export default async function calistir() {
  grup("yerel TTS — kelime zamanları (yardımcı)");

  const parcalar = [
    { bas: 0.1, bit: 4.9, metin: "This side window looks out at exactly one thing. The wall next door." },
    { bas: 5.4, bit: 9.7, metin: "And on new streets, that is not a mistake. It is the plan." },
  ];
  const asil = parcalar.map((p) => p.metin).join(" ");
  const asilKelime = asil.split(/\s+/);

  await test("Whisper yokken parça süresi kelimelere orantılı dağıtılır; kelimeler parçanın dışına taşmaz", () => {
    const o = yerelTts.parcaliMikroSrt(parcalar, asil, null);
    esit([o.kelime, o.orantiliParca, o.parca], [asilKelime.length, 2, 2]);
    const w = yerelTts.srtKelimeleri(o.srt);
    esit(w.map((x) => x.metin), asilKelime, "cue metni asıl senaryonun kelimeleri");
    esit([w[0].t0, w[12].t1], [0.1, 4.9], "ilk parça 0,1–4,9 sn arasını tam doldurur");
    esit(w[13].t0, 5.4, "ikinci parçanın ilk kelimesi parçanın başında (aradaki duraklama kelimeye yazılmaz)");
    dogru(w.every((x, i) => x.t1 > x.t0 && (i === 0 || x.t0 >= w[i - 1].t0)), "zamanlar artan");
  });

  await test("Whisper zamanı parçanın içinde ve sıralıysa korunur; tek noktaya yığılmış ya da parça dışına taşmışsa o parça orantılı kurulur", () => {
    // 1. parça: düzgün Whisper zamanları. 2. parça: kelimeler 11,36 sn'ye yığılmış (ölçülen gerçek bozulma).
    const iyi = asilKelime.slice(0, 13).map((k, i) => ({ k, t0: 0.2 + i * 0.35, t1: 0.2 + i * 0.35 + 0.3 }));
    const bozuk = asilKelime.slice(13).map((k) => ({ k, t0: 11.36, t1: 11.41 }));
    const whisper = [...iyi, ...bozuk].map((x, i) => `${i + 1}\n${yerelTts.srtZaman(x.t0)} --> ${yerelTts.srtZaman(x.t1)}\n${x.k}\n`).join("\n");
    const o = yerelTts.parcaliMikroSrt(parcalar, asil, whisper);
    esit(o.orantiliParca, 1, "yalnız bozuk parça onarılır");
    const w = yerelTts.srtKelimeleri(o.srt);
    esit(w[3].t0, 1.25, "iyi parçada Whisper zamanı aynen kalır");
    dogru(w[13].t0 === 5.4 && w[w.length - 1].t1 <= 9.7 + 0.001 && w[w.length - 1].t0 > 9.0, "bozuk parça kendi sınırlarına (5,4–9,7) oturtuldu");
    // Kelime sayısı tutmayan Whisper çıktısına hiç güvenilmez
    esit(yerelTts.parcaliMikroSrt(parcalar, asil, whisper.split("\n\n").slice(3).join("\n\n")).orantiliParca, 2);
  });

  await test("telaffuz sözlüğü kelime sayısını değiştirse de kelimeler doğru parçaya düşer", () => {
    // TTS metninde "U.S." → "you ess", "1973" → "nineteen seventy three"; asıl metinde özgün yazım.
    const p = [
      { bas: 0, bit: 4, metin: "In nineteen seventy three the you ess Census counted homes." },
      { bas: 4.5, bit: 7, metin: "Sheet two. The lot." },
    ];
    const asilMetin = "In 1973 the U.S. Census counted homes. Sheet two. The lot.";
    const no = yerelTts.kelimeParcalari(p, asilMetin.split(/\s+/));
    esit(no, [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1], "\"Sheet\" ikinci parçanın ilk kelimesi");
    const w = yerelTts.srtKelimeleri(yerelTts.parcaliMikroSrt(p, asilMetin, null).srt);
    esit([w[6].metin, w[7].metin, w[7].t0], ["homes.", "Sheet", 4.5]);
    dogru(w[6].t1 <= 4.001, "ilk parçanın son kelimesi 4,0 sn'de biter");
  });

  await test("ifade etiketleri ([laugh]) kelime sayılmaz; boş parça listesi boş SRT verir", () => {
    const o = yerelTts.parcaliMikroSrt([{ bas: 0, bit: 2, metin: "Hello [chuckle] there." }], "Hello there.", null);
    esit(yerelTts.srtKelimeleri(o.srt).map((x) => x.metin), ["Hello", "there."]);
    esit(yerelTts.parcaliMikroSrt([], "Hello there.", null).kelime, 0);
    esit(yerelTts.srtZaman(3725.4307), "01:02:05,431");
  });

  await test("üretilen mikro-SRT hattın kendi ayrıştırıcılarından geçer: kelime zamanları ve normal altyazı çıkar", () => {
    const o = yerelTts.parcaliMikroSrt(parcalar, asil, null);
    const mikro = parsers.yapisikKelimeleriAyir(o.srt, asil).srt;
    const kz = parsers.kelimeZamanlariSrtden(mikro);
    esit(kz.length, asilKelime.length);
    esit([kz[0].text, kz[0].start], ["This", 0.1]);
    dogru(parsers.srtCueSayisi(parsers.mikroSrtToNormalSrt(mikro)) >= 2);
  });

  await test("parçanın kayıtlı kelime zamanları Whisper'ın yerine geçer: aynı parça kayınca aynı göreli zamanı verir", () => {
    const p1 = [{ bas: 0.1, bit: 1.6, metin: "One two three." }, { bas: 2.0, bit: 3.6, metin: "Four five six." }];
    const metin = "One two three. Four five six.";
    const ilk = yerelTts.parcaliMikroSrt(p1, metin, mikroSrt(metin.split(" "), 0.1, 0.5));
    esit([ilk.kayittan, ilk.parcaZaman.map((z) => z.kaynak)], [0, ["whisper", "orantili"]], "ikinci parçanın Whisper zamanı parça dışında: orantılı");
    esit(ilk.parcaZaman[0].kelimeler, "one two three");
    // kayıt: ilk parçanın zamanları; parça 1,4 sn kaydı (başa cümle eklendi), Whisper bu kez başka zaman veriyor
    const kayitli = [{ kelimeler: ilk.parcaZaman[0].kelimeler, zaman: ilk.parcaZaman[0].zaman }, null];
    const p2 = p1.map((p) => ({ ...p, bas: +(p.bas + 1.4).toFixed(3), bit: +(p.bit + 1.4).toFixed(3) }));
    const sonra = yerelTts.parcaliMikroSrt(p2, metin, mikroSrt(metin.split(" "), 1.57, 0.47), kayitli);
    esit([sonra.kayittan, sonra.parcaZaman[0].kaynak], [1, "kayit"]);
    esit(sonra.parcaZaman[0].zaman, ilk.parcaZaman[0].zaman, "parça başına göre zamanlar birebir aynı");
    const w1 = yerelTts.srtKelimeleri(ilk.srt), w2 = yerelTts.srtKelimeleri(sonra.srt);
    esit(w2.slice(0, 3).map((x) => +(x.t0 - 1.4).toFixed(3)), w1.slice(0, 3).map((x) => x.t0), "mutlak zaman tam kayma kadar ötelenir");
    // kelimeleri tutmayan ya da parça dışına taşan kayıt kullanılmaz
    esit(yerelTts.parcaliMikroSrt(p2, metin, null, [{ kelimeler: "one two tree", zaman: kayitli[0].zaman }, null]).kayittan, 0);
    esit(yerelTts.parcaliMikroSrt(p2, metin, null, [{ kelimeler: kayitli[0].kelimeler, zaman: [[0, 0.2], [0.3, 0.5], [0.6, 9]] }, null]).kayittan, 0);
    // hepsi kayıtlıysa Whisper'sız kurulur
    const hepsi = yerelTts.parcaliMikroSrt(p1, metin, null, ilk.parcaZaman.map((z) => ({ kelimeler: z.kelimeler, zaman: z.zaman })));
    esit([hepsi.kayittan, hepsi.parca, hepsi.orantiliParca], [2, 2, 0]);
  });

  await test("kısmi hizalama: yalnız kelime zamanı kayıtlı olmayan parçalar kesilir, Whisper zamanları asıl sese taşınır", () => {
    // 4 parça; 0,2 sn ızgarasında başlar. 1. ve 2. parça yeni (art arda: tek dilim), 0. ve 3. kayıtlı.
    const parcalar = [
      { bas: 0.05, bit: 1.5, metin: "One two three.", konum: 0, son: 1.6 },
      { bas: 2.05, bit: 3.4, metin: "Four five.", konum: 2.0, son: 3.5 },
      { bas: 4.05, bit: 5.3, metin: "Six seven.", konum: 4.0, son: 5.4 },
      { bas: 6.05, bit: 7.5, metin: "Eight nine ten.", konum: 6.0, son: 7.6 },
    ];
    const metin = "One two three. Four five. Six seven. Eight nine ten.";
    const kayit = (kelimeler, n) => ({ kelimeler, zaman: Array.from({ length: n }, (_, i) => [i * 0.4, i * 0.4 + 0.3]) });
    const cueler = (liste) => liste.map(([k, t0, t1], i) => [String(i + 1), yerelTts.srtZaman(t0) + " --> " + yerelTts.srtZaman(t1), k, ""].join(String.fromCharCode(10))).join(String.fromCharCode(10));
    const kayitli = [kayit("one two three", 3), null, null, kayit("eight nine ten", 3)];
    const on = yerelTts.parcaliMikroSrt(parcalar, metin, null, kayitli);
    const plan = yerelTts.kismiPlan(parcalar, on);
    esit([plan.yeniKelime, plan.toplamKelime, plan.dilimler.length], [4, 10, 1]);
    esit([plan.dilimler[0].bas, plan.dilimler[0].bit], [2.0, 6.0], "art arda yeni parçalar tek dilim: ilk parçanın başından sonraki kayıtlı parçanın başına");
    // Whisper kısa sesi (4 sn) dinledi: kelimeler kısa sesin zamanında
    const kisa = [["Four", 0.1, 0.5], ["five.", 0.6, 1.2], ["Six", 2.1, 2.5], ["seven.", 2.6, 3.2]];
    const tam = yerelTts.kismiBirlestir(on.srt, plan, cueler(kisa), metin);
    const w = yerelTts.srtKelimeleri(tam);
    esit(w.length, 10);
    esit(w.slice(3, 7).map((x) => [x.metin, x.t0]), [["Four", 2.1], ["five.", 2.6], ["Six", 4.1], ["seven.", 4.6]], "kısa sesin zamanı + dilimin asıl sesteki başı");
    const o = yerelTts.parcaliMikroSrt(parcalar, metin, tam, kayitli);
    esit(o.parcaZaman.map((z) => z.kaynak), ["kayit", "whisper", "whisper", "kayit"]);
    esit(o.orantiliParca, 0);
    // ayrık yeni parçalar ayrı dilim; kısa sesteki zaman dilim sürelerinin toplamı kadar ötelenir
    const on2 = yerelTts.parcaliMikroSrt(parcalar, metin, null, [null, kayit("four five", 2), null, kayit("eight nine ten", 3)]);
    const plan2 = yerelTts.kismiPlan(parcalar, on2);
    esit(plan2.dilimler.map((d) => [d.bas, d.bit]), [[0, 2.0], [4.0, 6.0]]);
    const kisa2 = [["One", 0.1, 0.4], ["two", 0.5, 0.8], ["three.", 0.9, 1.4], ["Six", 2.1, 2.5], ["seven.", 2.6, 3.2]];
    esit(yerelTts.srtKelimeleri(yerelTts.kismiBirlestir(on2.srt, plan2, cueler(kisa2), metin)).slice(5, 7).map((x) => x.t0), [4.1, 4.6]);
    // uygun değil: hiç kayıt yok, konum bilgisi yok, metnin çoğu yeni, cue sayısı tutmuyor
    esit(yerelTts.kismiPlan(parcalar, yerelTts.parcaliMikroSrt(parcalar, metin, null, null)), null);
    esit(yerelTts.kismiPlan(parcalar.map(({ konum, son, ...p }) => p), on), null);
    esit(yerelTts.kismiPlan(parcalar, yerelTts.parcaliMikroSrt(parcalar, metin, null, [null, kayit("four five", 2), null, null])), null);
    esit(yerelTts.kismiBirlestir(on.srt, plan, cueler(kisa.slice(1)), metin), null);
  });

  grup("yerel TTS — kurulum denetimi (yardımcı)");

  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "ytp yerel-tts-"));
  const repo = path.join(gecici, "repo");
  const tts = path.join(gecici, "tts klasoru");
  const kanalYaz = (ad, ayar) => { fs.mkdirSync(path.join(repo, "kanallar", ad), { recursive: true }); fs.writeFileSync(path.join(repo, "kanallar", ad, "ayarlar.json"), JSON.stringify(ayar)); };
  const y = yerelTts.olustur({ repoKok: repo, yuklemeDir: path.join(gecici, "yukleme"), gunluk: () => {}, whisperPython: path.join(gecici, "yok", "python.exe") });

  await test("klasör yokken, ortam eksikken ve seçili ses yokken ne eksik olduğunu söyler", () => {
    kanalYaz("yerel-kanal", { yerelTts: { etkin: true, ses: "erkek_tok", klasor: tts } });
    let k = y.kurulum("yerel-kanal");
    esit([k.etkin, k.kurulu], [true, false]);
    dogru(/TTS klasörü yok/.test(k.eksik[0]), k.eksik.join(" | "));
    fs.mkdirSync(path.join(tts, "voices"), { recursive: true });
    fs.writeFileSync(path.join(tts, "voices", "erkek_es.wav"), "x");
    k = y.kurulum("yerel-kanal");
    dogru(k.eksik.some((e) => /tts_engine\.py yok/.test(e)) && k.eksik.some((e) => /\.venv yok/.test(e)) && k.eksik.some((e) => /"erkek_tok" sesi voices\/ klasöründe yok \(olanlar: erkek_es\)/.test(e)), k.eksik.join(" | "));
    // tam kurulum
    fs.writeFileSync(path.join(tts, "tts_engine.py"), "# sahte");
    const py = process.platform === "win32" ? path.join(tts, ".venv", "Scripts", "python.exe") : path.join(tts, ".venv", "bin", "python");
    fs.mkdirSync(path.dirname(py), { recursive: true });
    fs.writeFileSync(py, "");
    fs.writeFileSync(path.join(tts, "voices", "erkek_tok.wav"), "x");
    k = y.kurulum("yerel-kanal");
    esit([k.kurulu, k.sesVar, k.sesler, k.eksik], [true, true, ["erkek_es", "erkek_tok"], []]);
    esit([k.whisper, k.hizalama], [false, "orantili"], "Whisper ortamı yoksa orantılı zamanlamaya düşülür (engel değil)");
  });

  await test("yerel TTS kapalı kanalda etkin:false döner; geçersiz kanal adı reddedilir", async () => {
    kanalYaz("duz-kanal", { ad: "Düz" });
    esit(y.kurulum("duz-kanal").etkin, false);
    await patlar(() => y.kurulum("../yerel-kanal"), /kanal adı geçersiz/);
    esit(y.durumGorunumu("job_hic").asama, "yok");
    y._test.durumYaz("job_yarim", { asama: "uretim", ilerleme: 0.3 });
    esit(y.durumGorunumu("job_yarim").asama, "kesildi", "yardımcı yeniden başladıysa süren üretim kesilmiş görünür");
  });

  try { fs.rmSync(gecici, { recursive: true, force: true }); } catch (e) {}

  grup("yerel TTS — seslendirme adımı (uzantı)");

  await test("yol seçimi: yalnız kanal profili yerelTts.etkin ise; süren GenAIPro görevi olan iş yolunu değiştirmez", () => {
    dogru(KANAL_ALANLARI.includes("yerelTts"), "kanal profilinden okunan alanlarda");
    const ctx = (yt) => ({ channelId: "k", ayarlar: { yerelTts: yt } });
    esit(yerelSes.etkinMi({}, ctx({ etkin: true })), true);
    esit(yerelSes.etkinMi({}, ctx({ etkin: false, ses: "x" })), false);
    esit(yerelSes.etkinMi({}, ctx(undefined)), false);
    esit(yerelSes.etkinMi({ ses_task_id: "t1" }, ctx({ etkin: true })), false);
    esit(yerelSes.etkinMi({ ses_parcalar: [{ metin: "a" }] }, ctx({ etkin: true })), false);
    esit(yerelSes.etkinMi({}, { channelId: null, ayarlar: { yerelTts: { etkin: true } } }), false, "kanala bağlı olmayan iş");
    esit(["English", "İspanyolca", "Spanish", "Español", "Türkçe", "Almanca", "Deutsch", ""].map(yerelSes.dilKodu), ["en", "es", "es", "es", "tr", "de", "de", "en"]);
  });

  await test("seslendirme adımı yerel TTS'i başlatır, yoklar ve bitince sesi + kelime zamanlarını işe yazar; GenAIPro'ya hiç gidilmez", async () => {
    chromeKur();
    const depo = sahteDepo();
    const kelimeler = ["Sheet", "one.", "The", "block."];
    let asama = "uretim";
    const yardimci = sahteYardimci({
      "/harici-ses": { ok: true, yok: true },
      "/baslat": { ok: true, basladi: true, ses: "erkek_tok", hizalama: "whisper" },
      "/durum": () => ({ ok: true, asama, ilerleme: 0.42, parca: "6/15" }),
      "/sonuc": { ok: true, sesB64: Buffer.from("sahte-mp3").toString("base64"), srt: mikroSrt(kelimeler), sure: 1.8, kelime: 4, eslesme: 0.96, hizalama: "whisper", ses: "erkek_tok", dil: "en", cihaz: "GPU", toplamSn: 100 },
    });
    const job = yerelIs();
    try {
      await audioStep.seslendir(job, runtime());
      esit(job.durum, "SESLENDIRME");
      dogru(job.yerel_tts.baslatildi > 0 && job.sonrakiKontrol > Date.now(), "başlatıldı, yoklama zamanlandı");
      esit(job.ses_model, "yerel:chatterbox:erkek_tok");
      const b = yardimci.istekler.find((i) => i.yol.endsWith("/baslat"));
      esit([b.yol, b.govde.kanal, b.govde.dil, b.govde.metin, b.govde.asilMetin, b.govde.zorla], ["/yerel-tts/is/job_yerel_1/baslat", "yerel-kanal", "en", "Sheet one. The block.", "Sheet one. The block.", false]);
      esit(b.govde.is, "2026-11-11_sheet-one-the-block", "çıktı işin klasörüne yazılır");

      await audioStep.seslendir(job, runtime());
      esit([job.durum, job.yerel_tts.asama, job.yerel_tts.ilerleme, job.yerel_tts.parca], ["SESLENDIRME", "uretim", 0.42, "6/15"]);
      esit(yardimci.istekler.filter((i) => i.yol.endsWith("/baslat")).length, 1, "yoklarken yeniden başlatmaz");
      esit(yardimci.istekler.filter((i) => i.yol.includes("/harici-ses")).length, 1, "üretim sürerken dış ses yeniden sorulmaz");
      esit(mcpKopru.isOzeti(job).ses, "yerel:uretim %42");

      asama = "bitti";
      await audioStep.seslendir(job, runtime());
      esit(job.durum, "ACIKLAMA_YAZILIYOR");
      esit(job.kelime_zamanlari.map((k) => k.text), kelimeler);
      dogru(parsers.srtCueSayisi(job.altyazi_srt) >= 1 && job.altyazi_kaynak_mod === "active_word");
      esit([job.yerel_tts, job.yerel_ses.ses, job.yerel_ses.eslesme, job.yerel_ses.hizalama], [undefined, "erkek_tok", 0.96, "whisper"]);
      esit(depo.kayitlar.length, 1, "ses depoya yazıldı");
      esit([depo.kayitlar[0].tur, depo.kayitlar[0].jobId, depo.kayitlar[0].blob.size], ["ses", "job_yerel_1", 9]);
      esit(job.artifacts.ses.source.motor, "yerel-tts");
      dogru(!job.ses_task_id && !job.ses_url, "GenAIPro görevi açılmadı");
    } finally { yardimci.kapat(); depo.kapat(); }
  });

  await test("iş klasörüne elle konan dış ses yerel TTS'ten önceliklidir", async () => {
    chromeKur();
    const depo = sahteDepo();
    const yardimci = sahteYardimci({
      "/harici-ses": { ok: true, sesB64: Buffer.from("dis-ses").toString("base64"), srt: mikroSrt(["Sheet", "one.", "The", "block."]), sure: 1.8, kelime: 4, eslesme: 0.99, dosya: "harici-ses.mp3" },
    });
    const job = yerelIs();
    try {
      await audioStep.seslendir(job, runtime());
      esit(job.durum, "ACIKLAMA_YAZILIYOR");
      dogru(job.harici_ses && !job.yerel_ses, "dış ses kullanıldı");
      esit(yardimci.istekler.filter((i) => i.yol.includes("/yerel-tts/")).length, 0);
    } finally { yardimci.kapat(); depo.kapat(); }
  });

  await test("kurulum eksikse ve üretim başarısızsa iş otomatik tekrar etmeden durur; meşgulse bekler; yarıda kalan sınırlı kez yeniden başlar", async () => {
    chromeKur();
    const rt = runtime();
    const ctx = { channelId: "yerel-kanal", format: { dil: "English" }, telaffuz: null, ayarlar: { yerelTts: { etkin: true } } };
    const eksik = sahteYardimci({ "/baslat": { ok: true, basladi: false, kuruluDegil: true, eksik: [".venv yok — TTS klasöründe kurulum.bat çalıştırılmalı"] } });
    try { await patlar(() => yerelSes.yerelSeslendir(yerelIs({ anlatim: "A." }), ctx, rt), /YEREL_TTS_ENGEL: yerel TTS kurulu değil — \.venv yok/); } finally { eksik.kapat(); }
    esit(orkestra.hataSinifla("YEREL_TTS_ENGEL: yerel TTS kurulu değil"), orkestra.SINIF.ENGEL, "engel sınıfı: otomatik tekrar yok");
    esit(orkestra.hataMetni("YEREL_TTS_ENGEL: seslendirme başarısız"), "seslendirme başarısız");

    const mesgulIs = yerelIs({ anlatim: "A." });
    const mesgul = sahteYardimci({ "/baslat": { ok: true, basladi: false, mesgul: true, mesgulIs: "baska" } });
    try { await yerelSes.yerelSeslendir(mesgulIs, ctx, rt); } finally { mesgul.kapat(); }
    dogru(!mesgulIs.yerel_tts.baslatildi && mesgulIs.sonrakiKontrol > Date.now() + 20000, "başlatılmadı, yarım dakika sonra denenecek");

    const hatali = yerelIs({ anlatim: "A.", yerel_tts: { baslatildi: 1, asama: "uretim" } });
    const hata = sahteYardimci({ "/durum": { ok: true, asama: "hata", hata: "yerel TTS: FileNotFoundError: Ses bulunamadı: erkek_x" } });
    try { await patlar(() => yerelSes.yerelSeslendir(hatali, ctx, rt), /YEREL_TTS_ENGEL: yerel TTS: FileNotFoundError: Ses bulunamadı/); } finally { hata.kapat(); }
    esit(hatali.yerel_tts, undefined, "yeniden_dene temiz başlar");

    const yarim = yerelIs({ anlatim: "A.", yerel_tts: { baslatildi: 1, asama: "uretim" } });
    const kesik = sahteYardimci({ "/durum": { ok: true, asama: "kesildi" }, "/baslat": { ok: true, basladi: true } });
    try {
      await yerelSes.yerelSeslendir(yarim, ctx, rt);
      esit(yarim.yerel_tts, { yenidenBaslatma: 1 });
      await yerelSes.yerelSeslendir(yarim, ctx, rt);
      await yerelSes.yerelSeslendir(yarim, ctx, rt);
      esit(yarim.yerel_tts, { yenidenBaslatma: 2 });
      await yerelSes.yerelSeslendir(yarim, ctx, rt);
      await patlar(() => yerelSes.yerelSeslendir(yarim, ctx, rt), /YEREL_TTS_ENGEL: seslendirme 2 kez yarıda kaldı/);
    } finally { kesik.kapat(); }
  });

  await test("\"sesi yenile\" hazır kaydı kullanmaz, yeni üretim ister; iş özeti ses sağlayıcısını söyler", async () => {
    chromeKur();
    const job = yerelIs({ durum: "ACIKLAMA_YAZILIYOR", yerel_ses: { ses: "erkek_tok" }, altyazi_srt: "x", kod_plan: { taslak: {} }, artifacts: { ses: { rev: 1, stale: false } } });
    esit(rewind.adimaDon(job, "SESLENDIRME", artifact), "tts");
    esit([job.yerel_tts_zorla, job.yerel_ses, job.yerel_tts, job.altyazi_srt], [true, undefined, undefined, undefined]);
    const yardimci = sahteYardimci({ "/baslat": { ok: true, basladi: true, ses: "erkek_tok" } });
    try {
      await yerelSes.yerelSeslendir(job, { channelId: "yerel-kanal", format: { dil: "English" }, telaffuz: null, ayarlar: { yerelTts: { etkin: true } } }, runtime());
      esit(yardimci.istekler.find((i) => i.yol.endsWith("/baslat")).govde.zorla, true);
      esit(job.yerel_tts_zorla, undefined, "bayrak tek kullanımlık");
    } finally { yardimci.kapat(); }
    esit(mcpKopru.isOzeti(yerelIs()).ses_saglayici, "yerel");
    esit(mcpKopru.isOzeti({ id: "j", durum: "SESLENDIRME", channelSnapshot: { yerelTts: { etkin: false } } }).ses_saglayici, undefined);
  });
}
