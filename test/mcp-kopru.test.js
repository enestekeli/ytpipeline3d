// Claude Code köprüsü: uzantı tarafı (lib/mcp-kopru.js), yardımcı kuyruğu (ffmpeg-helper/mcp-kopru.js)
// ve MCP sunucusu (ffmpeg-helper/mcp/sunucu.js) uçtan uca.

import http from "node:http";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
import { kararNoktasi, isDetayi, komutCalistir, kopruKur, MCP_IZINLI_MESAJLAR } from "../yt-extension/lib/mcp-kopru.js";

const require = createRequire(import.meta.url);
// Önceki test dosyaları (sunucu/kanal) global fetch'i stub'layıp bırakıyor; MCP sunucusu
// gerçek HTTP ile sahte yardımcıya gider. Gerçek fetch import anında yakalanır, test süresince kurulur.
const fetchGercek = globalThis.fetch;
const yardimciKopru = require("../ffmpeg-helper/mcp-kopru.js");
const mcp = require("../ffmpeg-helper/mcp/sunucu.js");

export default async function calistir() {
  grup("mcp köprüsü — uzantı tarafı");

  await test("karar noktaları: onay kapıları ve video tarama ayrı; çalışan adım null", () => {
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_KONU" }), "konu_sec");
    esit(kararNoktasi({ durum: "GEMINI_ONAY_BEKLIYOR" }), "kalite_karari");
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_BASLIK" }), "baslik_sec");
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_TARAMA" }), "video_tarama");
    esit(kararNoktasi({ durum: "SAHNE_PLANI_YAZILIYOR" }), null);
    esit(kararNoktasi({ durum: "KOD_RENDER" }), null);
    esit(kararNoktasi({ durum: "HATA" }), "hata");
    esit(kararNoktasi({ durum: "TAMAM" }), "tamam");
    esit(kararNoktasi(null), null);
  });

  await test("iş detayı: öneriler 1'den numaralı, konu önerileri yalnız seçim beklerken", () => {
    const d = isDetayi({ id: "j", durum: "ONAY_BEKLIYOR_KONU", konu_onerileri: ["a", { baslik: "b", heroMechanism: "m" }] });
    esit(d.konu_onerileri.map((k) => k.sira), [1, 2]);
    esit(d.konu_onerileri[1].mekanizma, "m");
    dogru(!("konu_onerileri" in isDetayi({ id: "j", durum: "SENARYO_YAZILIYOR", konu_onerileri: ["a"] })), "seçim sonrası öneriler gelmemeli");
    const b = isDetayi({ id: "j", durum: "ONAY_BEKLIYOR_BASLIK", baslik_onerileri: [{ baslikDe: "X", baslikEn: "X-en", kapaklar: [{ de: "K", en: "" }] }] });
    esit(b.baslik_onerileri.map((x) => [x.sira, x.baslik, x.baslik_en, x.kapaklar]), [[1, "X", "X-en", ["K"]]]);
  });

  await test("izinli olmayan komut işleyiciye ulaşmaz; okuma komutları köprüde cevaplanır", async () => {
    let islenen = null;
    const bag = { isle: async (m) => { islenen = m; return { ok: true }; }, tumJoblar: async () => [{ id: "j1", durum: "TAMAM", final_video: "x.mp4" }], loglar: async () => [] };
    const red = await komutCalistir({ tip: "jobIptal", id: "j1" }, bag);
    dogru(!red.ok && /izinli olmayan/.test(red.hata), red.hata);
    esit(islenen, null, "silme komutu işleyiciye gitmemeli");
    dogru(!MCP_IZINLI_MESAJLAR.includes("ayarPatch") && !MCP_IZINLI_MESAJLAR.includes("gecmisiTemizle"));
    for (const tip of ["mcpGorselKaydet", "gorselDegistir", "gorselDegistirToplu", "kapakUret", "mcpKisiKarti"]) {
      dogru(!MCP_IZINLI_MESAJLAR.includes(tip), "kaldırılan görsel hattı mesajı izinli kalmamalı: " + tip);
    }
    const liste = await komutCalistir({ tip: "mcpIsler" }, bag);
    esit(liste.isler[0].karar, "tamam");
    esit(islenen, null, "okuma işleyiciye gitmemeli");
    await komutCalistir({ tip: "onayVer", id: "j1" }, bag);
    esit(islenen, { tip: "onayVer", id: "j1", kaynak: "claude" }, "akış kaydı 'Claude onayladı' diyebilsin");
  });

  await test("yoklama döngüsü: komutları işler, Claude aktifken sürer, değilken durur", async () => {
    const bildirilen = [];
    const zamanlananlar = [];
    let tur = 0;
    const kopru = kopruKur({
      al: async () => (++tur === 1 ? { komutlar: [{ id: "a", mesaj: { tip: "tik" } }], claudeAktif: true } : { komutlar: [], claudeAktif: false }),
      bildir: async (id, c) => bildirilen.push([id, c.ok]),
      calistir: async () => ({ ok: true }),
      zamanla: (fn) => { zamanlananlar.push(fn); return 1; },
    });
    await kopru.yokla();
    await new Promise((r) => setTimeout(r, 0)); // komutlar döngüyü bekletmeden işlenir
    esit(bildirilen, [["a", true]]);
    esit(zamanlananlar.length, 1, "Claude aktifken bir sonraki yoklama kurulmalı");
    await zamanlananlar[0]();
    esit(zamanlananlar.length, 1, "Claude aktif değilken döngü durmalı (alarm devralır)");
  });

  await test("uzun yoklama: yardımcı destekliyorsa beklemeli istekle sürekli bağlı kalır; uzun komut sonrakileri bekletmez", async () => {
    const istenen = [];
    const zamanlananlar = [];
    const bildirilen = [];
    let yavasBitir;
    const kuyruk = [
      { komutlar: [], claudeAktif: false, uzunYoklama: true },
      { komutlar: [{ id: "yavas", mesaj: { tip: "konuYenile" } }], claudeAktif: false, uzunYoklama: true },
      { komutlar: [{ id: "hizli", mesaj: { tip: "mcpIs" } }], claudeAktif: false, uzunYoklama: true },
    ];
    const kopru = kopruKur({
      al: async (bekleMs) => { istenen.push(bekleMs); return kuyruk.shift() || { komutlar: [], uzunYoklama: true }; },
      bildir: async (id) => bildirilen.push(id),
      calistir: (m) => m.tip === "konuYenile" ? new Promise((r) => { yavasBitir = () => r({ ok: true }); }) : Promise.resolve({ ok: true }),
      zamanla: (fn, ms) => { zamanlananlar.push([fn, ms]); return 1; },
    });
    await kopru.yokla();
    esit(istenen, [0], "ilk istek beklemesiz (yardımcının desteği henüz bilinmiyor)");
    esit(zamanlananlar.length, 1, "Claude aktif değilken de uzun yoklama sürer");
    esit(zamanlananlar[0][1], 0, "uzun yoklamada aralık yok");
    await zamanlananlar[0][0]();
    await zamanlananlar[1][0]();
    await new Promise((r) => setTimeout(r, 0));
    esit(istenen, [0, 20000, 20000]);
    esit(bildirilen, ["hizli"], "yavaş komut sürerken hızlı komut cevaplandı");
    yavasBitir();
    await new Promise((r) => setTimeout(r, 0));
    esit(bildirilen, ["hizli", "yavas"]);
  });

  grup("mcp köprüsü — yardımcı kuyruğu");

  await test("komut bir kez teslim edilir, sonuç bekleyen Claude isteğine döner", async () => {
    const k = yardimciKopru.kopruOlustur();
    const bekleyen = k.komutEkle({ tip: "tik" }, 5000);
    await new Promise((r) => setTimeout(r, 10));
    const ilk = k.komutlariVer("kanal-a");
    esit(ilk.komutlar.length, 1);
    esit(ilk.claudeAktif, true);
    esit(k.komutlariVer().komutlar.length, 0, "aynı komut ikinci kez teslim edilmemeli");
    k.sonucYaz(ilk.komutlar[0].id, { ok: true, x: 1 });
    const r = await bekleyen;
    dogru(r.bitti);
    esit(r.cevap, { ok: true, x: 1 });
    esit(k.durum().kanal, "kanal-a");
  });

  await test("uzun yoklama (yardımcı): komut gelince uyanır, yoksa süre dolunca döner, bekleyen varsa hemen döner", async () => {
    const k = yardimciKopru.kopruOlustur();
    let t0 = Date.now();
    const bekle = k.komutBekle(5000);
    setTimeout(() => { k.komutEkle({ tip: "tik" }, 0); }, 30);
    await bekle;
    dogru(Date.now() - t0 < 1000, "komut gelince hemen uyanmalı: " + (Date.now() - t0));
    t0 = Date.now();
    await k.komutBekle(5000);
    dogru(Date.now() - t0 < 50, "bekleyen komut varken beklenmez");
    esit(k.komutlariVer().komutlar.length, 1);
    t0 = Date.now();
    await k.komutBekle(60);
    dogru(Date.now() - t0 >= 50, "komut yoksa süre dolana kadar bekler");
    esit(k.komutlariVer().uzunYoklama, true);
  });

  await test("teslim edilip sonucu gelmeyen komut kayıp sayılır, yeniden gönderilmez", async () => {
    let t = 1000;
    const k = yardimciKopru.kopruOlustur({ simdi: () => t });
    const ekle = await k.komutEkle({ tip: "konuEkle" }, 0);
    k.komutlariVer();
    t += yardimciKopru.KAYIP_MS + 1;
    esit(k.komutlariVer().komutlar.length, 0);
    const r = await k.sonuc(ekle.id, 0);
    dogru(r.bitti && r.cevap.kayip, JSON.stringify(r));
    t += yardimciKopru.CLAUDE_AKTIF_MS + 1;
    esit(k.komutlariVer().claudeAktif, false);
  });

  await test("MCP vazgeçtikten sonra teslim edilmemiş komut iptal olur, uzantı gelince çalışmaz", async () => {
    // Gerçek risk: komut() 4 dk sonra "almadı" der, rehber tekrar çağırtır; kuyrukta kalan ilk komut
    // Chrome açılınca ikinci kez çalışırdı (konuEkle: ikinci iş).
    let t = 1000;
    const k = yardimciKopru.kopruOlustur({ simdi: () => t });
    const ekle = await k.komutEkle({ tip: "konuEkle" }, 0, 60000);
    t += 60000 + yardimciKopru.TESLIM_PAYI_MS + 1;
    esit(k.komutlariVer("kanal-a").komutlar.length, 0, "süresi dolan komut teslim edilmemeli");
    const r = await k.sonuc(ekle.id, 0);
    dogru(r.bitti && r.cevap.suresiDoldu, JSON.stringify(r));
    // Süresi dolmamış komut yine teslim edilir.
    await k.komutEkle({ tip: "tik" }, 0, 60000);
    esit(k.komutlariVer("kanal-a").komutlar.length, 1);
  });

  grup("mcp köprüsü — MCP sunucusu uçtan uca");

  await test("MCP aracı → yardımcı → (sahte) uzantı → cevap; yetkisiz ve tarayıcı istekleri reddedilir", async () => {
    const fetchOnceki = globalThis.fetch; globalThis.fetch = fetchGercek;
    const kopru = yardimciKopru.kopruOlustur();
    const anahtar = "a".repeat(64);
    const jsonOku = (req) => new Promise((coz, red) => { let b = ""; req.on("data", (d) => b += d); req.on("end", () => { try { coz(b ? JSON.parse(b) : {}); } catch (e) { red(e); } }); });
    const cevap = (res, s, g) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(g)); };
    const sunucu = http.createServer(async (req, res) => {
      const islendi = await yardimciKopru.rota(req, res, req.url.split("?")[0], { kopru, mcpAnahtar: anahtar, jsonOku, cevap, uzantiYetkili: () => true });
      if (!islendi) cevap(res, 404, { ok: false });
    });
    await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
    const port = sunucu.address().port;
    // Sahte uzantı: kuyruğu yoklar, işleri listeler.
    const uzanti = setInterval(() => {
      for (const k of kopru.komutlariVer("deneme").komutlar) {
        kopru.sonucYaz(k.id, k.mesaj.tip === "mcpIsler" ? { ok: true, isler: [{ id: "j1", karar: "konu_sec" }] } : { ok: false, hata: "yok" });
      }
    }, 20);
    try {
      // Araçlar gerçek repodaki anahtar dosyalarından yardımcı bulur; testte çalışan gerçek
      // yardımcıya dokunmamak için komut() doğrudan sahte yardımcıya yöneltiliyor.
      const c = await mcp.komut({ port, anahtar }, { tip: "mcpIsler" }, 5000);
      esit(c.isler[0].karar, "konu_sec");
      const yetkisiz = await fetch(`http://127.0.0.1:${port}/mcp/claude/durum`);
      esit(yetkisiz.status, 401);
      const tarayici = await fetch(`http://127.0.0.1:${port}/mcp/claude/durum`, { headers: { Origin: "https://kotu.site", Authorization: "Bearer " + anahtar } });
      esit(tarayici.status, 403);
    } finally {
      clearInterval(uzanti);
      sunucu.closeAllConnections();
      await new Promise((r) => sunucu.close(r));
      // fetch'in bağlantı havuzu kapanışı işlesin: yoksa Windows'ta process.exit libuv iddiasıyla düşüyor.
      await new Promise((r) => setTimeout(r, 100));
      globalThis.fetch = fetchOnceki;
    }
  });

  // Gerçek HTTP üzerinde sahte yardımcı + sahte uzantı. `uzantiCevabi(mesaj)` uzantının cevabı.
  // ekRota(yol, veri) → cevap gövdesi ya da undefined: yardımcının /uretici/* uçlarını taklit eder.
  async function sahteOrtam(uzantiCevabi, ekRota = null) {
    const fetchOnceki = globalThis.fetch; globalThis.fetch = fetchGercek;
    const kopru = yardimciKopru.kopruOlustur();
    const anahtar = "b".repeat(64);
    const gelen = [];
    const jsonOku = (req) => new Promise((coz, red) => { let b = ""; req.on("data", (d) => b += d); req.on("end", () => { try { coz(b ? JSON.parse(b) : {}); } catch (e) { red(e); } }); });
    const cevap = (res, s, g) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(g)); };
    const sunucu = http.createServer(async (req, res) => {
      const yol = req.url.split("?")[0];
      if (ekRota && yol.startsWith("/uretici/")) { const g = await ekRota(yol, await jsonOku(req)); if (g) { cevap(res, 200, g); return; } }
      if (!(await yardimciKopru.rota(req, res, req.url.split("?")[0], { kopru, mcpAnahtar: anahtar, jsonOku, cevap, uzantiYetkili: () => true }))) cevap(res, 404, { ok: false });
    });
    await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
    const h = { port: sunucu.address().port, anahtar };
    const uzanti = setInterval(() => {
      for (const k of kopru.komutlariVer("deneme").komutlar) { gelen.push(k.mesaj); kopru.sonucYaz(k.id, uzantiCevabi(k.mesaj)); }
    }, 15);
    mcp._seciciKur(async () => h);
    mcp._onayBeklemeAyarla(20, 2); // gerçek 5 sn × 18 tur sahte ortamda hiç değişmez; test 90 sn beklemesin
    const arac = async (ad, args) => {
      const r = await mcp.isle({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: ad, arguments: args } });
      return { hata: !!r.isError, metin: r.content[0].text, json: (() => { try { return JSON.parse(r.content[0].text); } catch (e) { return null; } })() };
    };
    const kapat = async () => {
      mcp._seciciKur(null);
      clearInterval(uzanti);
      sunucu.closeAllConnections();
      await new Promise((r) => sunucu.close(r));
      await new Promise((r) => setTimeout(r, 100));
      globalThis.fetch = fetchOnceki;
    };
    return { gelen, arac, kapat };
  }

  await test("bekle: akış duraklatılmışsa bir kez kendisi ilerletir ve karar gelince döner", async () => {
    let tik = 0;
    const o = await sahteOrtam((m) => {
      if (m.tip === "tik") { tik++; return { ok: true }; }
      if (m.tip === "mcpLoglar") return { ok: true, satirlar: [] };
      if (m.tip === "mcpIs") return tik ? { ok: true, is: { id: "j1", durum: "ONAY_BEKLIYOR_TARAMA", karar: "video_tarama" } }
        : { ok: true, is: { id: "j1", durum: "KOD_RENDER", karar: null }, duraklatildi: true };
      return { ok: false, hata: "yok" };
    });
    try {
      const r = await o.arac("bekle", { is_id: "j1", en_fazla_dk: 1 });
      dogru(!r.hata, r.metin);
      esit(r.json.karar, "video_tarama");
      esit(r.json.otomatik_ilerletildi, true);
      esit(tik, 1, "yalnız bir kez ilerletilmeli");
    } finally { await o.kapat(); }
  });

  await test("onayla: video taramasında GenAIPro kredisine bakılmaz; onay bir kez gider, yeni durum söylenir", async () => {
    let onaylandi = false;
    const o = await sahteOrtam((m) => {
      if (m.tip === "onayVer") { onaylandi = true; return { ok: true }; }
      if (m.tip === "mcpIs") return { ok: true, is: onaylandi ? { id: "v", durum: "TAMAM", karar: "tamam" }
        : { id: "v", durum: "ONAY_BEKLIYOR_TARAMA", karar: "video_tarama", senaryo_karakter: 25000 } };
      return m.tip === "kredi" ? { ok: true, kalan: 0 } : { ok: true };
    });
    try {
      const r = await o.arac("onayla", { is_id: "v" });
      dogru(!r.hata && /Onaylandı/.test(r.metin) && /TAMAM/.test(r.metin), r.metin);
      dogru(!o.gelen.some((m) => m.tip === "kredi"), "kredi sorulmamalı");
      esit(o.gelen.filter((m) => m.tip === "onayVer").length, 1);
    } finally { await o.kapat(); }
  });

  await test("is_detay: senaryo ve sahne planı varsayılan gelmez; alanlarla istenince gelir", async () => {
    const is = { id: "j", durum: "ONAY_BEKLIYOR_TARAMA", karar: "video_tarama", senaryo: "s".repeat(27000), senaryo_kelime: 4400,
      kalite_raporu: "[OK]", sahne_plani: { sahneler: Array.from({ length: 300 }, (_, i) => ({ tip: "kesit", birim: i })) } };
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is } : { ok: true });
    try {
      let r = await o.arac("is_detay", { is_id: "j" });
      dogru(!("senaryo" in r.json) && !("sahne_plani" in r.json), "büyük alanlar varsayılan gelmemeli");
      esit([r.json.senaryo_karakter, r.json.kalite_raporu], [27000, "[OK]"]);
      dogru(r.metin.length < 3000, "özet küçük kalmalı: " + r.metin.length);
      r = await o.arac("is_detay", { is_id: "j", alanlar: ["senaryo"] });
      esit(r.json.senaryo.length, 27000);
      dogru(!("sahne_plani" in r.json), "istenmeyen büyük alan gelmemeli");
      r = await o.arac("is_detay", { is_id: "j", alanlar: ["sahne_plani"] });
      esit(r.json.sahne_plani.sahneler.length, 300);
    } finally { await o.kapat(); }
  });

  await test("MCP çıktısında yalnız vekil kod birimleri U+FFFD olur (UTF-8'e yazılabilir)", () => {
    const bozuk = "Hebrew \u05d0 ok, lone \udc90 here, pair \ud83d\ude00 kept";
    const m = mcp._metin(bozuk);
    dogru(!m.includes("\udc90") && m.includes("\ufffd") && m.includes("\ud83d\ude00") && m.includes("\u05d0"), JSON.stringify(m));
    const j = mcp._metin({ p: bozuk });
    dogru(!j.includes("\\udc90"), "kaçış dizisi olarak yalnız vekil kalmamalı: " + j);
    const geri = JSON.parse(j).p;
    dogru(geri.includes("\ufffd") && geri.includes("\ud83d\ude00") && !geri.includes("\udc90"), "JSON geçerli ve temiz kalmalı: " + JSON.stringify(geri));
  });

  await test("isler sadece_aktif: bitmiş işler elenir, sayılar döner", async () => {
    const o = await sahteOrtam((m) => m.tip === "mcpIsler" ? { ok: true, isler: [
      { id: "a", durum: "TAMAM" }, { id: "b", durum: "KOD_RENDER" }, { id: "c", durum: "IPTAL" }, { id: "d", durum: "HATA" }] } : { ok: true });
    try {
      const hepsi = await o.arac("isler", {});
      esit(hepsi.json.length, 4, "varsayılan tümü");
      const aktif = await o.arac("isler", { sadece_aktif: true });
      esit(aktif.json.isler.map((i) => i.id), ["b", "d"], "HATA süren iş sayılır, TAMAM/IPTAL elenir");
      esit(aktif.json.bitmis, 2);
    } finally { await o.kapat(); }
  });

  await test("baslik_sec verilen sırayı korur ve a_basligi'nı geçirir", async () => {
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_BASLIK", karar: "baslik_sec" } } : { ok: true });
    try {
      dogru(!(await o.arac("baslik_sec", { is_id: "j", siralar: [11, 2, 6], a_basligi: "Karşı çerçeve" })).hata);
      const b = o.gelen.find((m) => m.tip === "baslikSec");
      esit(b.indeksler, [10, 1, 5], "sıra numaraya göre dizilmemeli");
      esit(b.aBasligi, "Karşı çerçeve");
      dogru((await o.arac("baslik_sec", { is_id: "j", siralar: [0, 1, 2] })).hata, "0 numara reddedilmeli");
    } finally { await o.kapat(); }
  });

  await test("bekle: iş takıldıysa beklemeden sebebiyle döner", async () => {
    const o = await sahteOrtam((m) => {
      if (m.tip === "mcpIs") return { ok: true, is: { id: "j", durum: "SENARYO_YAZILIYOR", karar: null, takildi: { sebep: "7 dk'dır akış bu işe dokunmadı", dk: 7 } } };
      if (m.tip === "mcpLoglar") return { ok: true, satirlar: [] };
      return { ok: true };
    });
    try {
      const t0 = Date.now();
      const r = await o.arac("bekle", { is_id: "j", en_fazla_dk: 1 });
      dogru(Date.now() - t0 < 5000, "takılan işte 20 sn'lik bekleme döngüsüne girmemeli");
      esit(r.json.takildi.dk, 7);
      dogru(/TAKILDI/.test(r.json.not), r.json.not);
    } finally { await o.kapat(); }
  });

  await test("komutCalistir: takilma bağımlılığı isler ve is'e takildi ekler", async () => {
    const isler = [{ id: "a", durum: "SENARYO_YAZILIYOR" }, { id: "b", durum: "TAMAM" }];
    const deps = { isle: async () => ({ ok: true }), tumJoblar: async () => isler, bul: async (id) => isler.find((x) => x.id === id),
      loglar: async () => [], takilma: async (j) => (j.id === "a" ? { sebep: "x", dk: 6 } : null) };
    const l = await komutCalistir({ tip: "mcpIsler" }, deps);
    esit(l.isler.find((x) => x.id === "a").takildi.dk, 6);
    dogru(!("takildi" in l.isler.find((x) => x.id === "b")));
    esit((await komutCalistir({ tip: "mcpIs", id: "a" }, deps)).is.takildi.sebep, "x");
  });

  await test("talimat: kalite kapısında sağlayıcıya yeniden yazdırma yok, video taramasında tabakalar incelenir", () => {
    dogru(/"duzelt" KULLANMA/.test(mcp.REHBER));
    dogru(/video_tara/.test(mcp.REHBER) && /tabaka/i.test(mcp.REHBER) && /sahne_degistir/.test(mcp.REHBER));
    dogru(/atla_karar/.test(mcp.REHBER) && /a_basligi/.test(mcp.REHBER));
    dogru(/Kapak bu akışta üretilmez/.test(mcp.REHBER), "rehber kapağın üretilmediğini söylemeli");
    dogru(!/gorselleri_kaydet|gorsel_degistir|kapak_uret|kisi_karti/.test(mcp.REHBER), "rehber kaldırılan araçları anmamalı");
    // Claude Code talimatı 2048 karakterde kesiyor: kısa talimat sığmalı ve rehberi işaret etmeli.
    dogru(mcp.TALIMAT.length < 2000, "talimat " + mcp.TALIMAT.length + " karakter");
    dogru(/rehber/.test(mcp.TALIMAT));
  });

  await test("MCP protokolü: initialize talimat verir, araç listesi şemalı, bilinmeyen yöntem hata", async () => {
    const ilk = await mcp.isle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    esit(ilk.protocolVersion, "2025-06-18");
    dogru(/TAM OTOMATİK/.test(ilk.instructions));
    const liste = await mcp.isle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const adlar = liste.tools.map((t) => t.name);
    for (const ad of ["rehber", "yeni_video", "bekle", "konu_sec", "baslik_sec", "onayla", "duzenle", "yeniden_dene", "adima_don", "video_tara", "uretici_kontrol", "kredi"]) dogru(adlar.includes(ad), ad);
    for (const ad of ["gorselleri_kaydet", "flow_kurtar", "gorsel_degistir", "gorsel_render_disi", "kisi_karti", "sahne_ekle", "draft_zamanlama", "kapak_uret"]) {
      dogru(!adlar.includes(ad), "kaldırılan araç listede: " + ad);
    }
    dogru(liste.tools.every((t) => t.inputSchema && t.inputSchema.type === "object"));
    esit(await mcp.isle({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
    let hata = null;
    try { await mcp.isle({ jsonrpc: "2.0", id: 3, method: "yok/boyle" }); } catch (e) { hata = e; }
    esit(hata && hata.code, -32601);
  });

  await test("plan_gonder: derlenmeyen plan düzenlemede durur; ön kontrol hatasında adıma dönülmez; temiz planda sırayla düzenle → ön kontrol → adıma dön", async () => {
    let preflightOk = true;
    const preflightCagri = [];
    const o = await sahteOrtam((m) => {
      if (m.tip === "mcpDuzenle") return m.icerik.sahne_degistir && m.icerik.sahne_degistir["1"] && m.icerik.sahne_degistir["1"].tip === "yok"
        ? { ok: false, hata: "sahne planı reddedildi", derleme_hatalari: ["sahneler[0].tip: unknown scene type"] }
        : { ok: true, ozet: "sahne planı derlendi", sahne_plani: { uyarilar: ["u1"] } };
      if (m.tip === "adimaDon") return { ok: true, maliyet: "yok" };
      return { ok: true };
    }, async (yol, veri) => {
      if (/\/uretici\/is\/[^/]+\/preflight$/.test(yol)) { preflightCagri.push(veri); return { ok: true, preflight: preflightOk ? { ok: true, hatalar: [], uyarilar: [] } : { ok: false, hatalar: ["scene 5 (abKiyas) @ 62.30 s: geometri_kesismesi"], uyarilar: [] } }; }
      return undefined;
    });
    try {
      let r = await o.arac("plan_gonder", { is_id: "job_t1", kanal: "bina", sahne_degistir: { 1: { tip: "yok" } } });
      dogru(r.json, "json dönmeli: " + r.metin);
      esit([r.json.ok, r.json.adim], [false, "duzenle"]);
      dogru(Array.isArray(r.json.derleme_hatalari) && r.json.derleme_hatalari.length === 1, r.metin);
      esit(preflightCagri.length, 0, "derlenmeyince ön kontrol çalışmamalı");
      esit(o.gelen.filter((m) => m.tip === "adimaDon").length, 0, "derlenmeyince adıma dönülmemeli");

      preflightOk = false;
      r = await o.arac("plan_gonder", { is_id: "job_t1", kanal: "bina", sahne_degistir: { 2: { tip: "kapak" } } });
      esit([r.json.ok, r.json.adim, r.json.onkontrol.ok], [false, "onkontrol", false]);
      dogru(/geometri_kesismesi/.test(r.json.onkontrol.hatalar[0]), r.metin);
      esit(preflightCagri[0].profil, "taslak");
      esit(o.gelen.filter((m) => m.tip === "adimaDon").length, 0, "ön kontrol temiz değilken adıma dönülmemeli");

      preflightOk = true;
      r = await o.arac("plan_gonder", { is_id: "job_t1", kanal: "bina", sahne_plani: { sahneler: [] }, not: "n" });
      esit([r.json.ok, r.json.onkontrol.ok], [true, true], r.metin);
      esit(r.json.uyarilar, ["u1"]);
      const sira = o.gelen.filter((m) => m.tip === "mcpDuzenle" || m.tip === "adimaDon").map((m) => m.tip);
      esit(sira.slice(-2), ["mcpDuzenle", "adimaDon"]);
      esit(o.gelen.filter((m) => m.tip === "adimaDon")[0].hedef, "SAHNE_PLANI_YAZILIYOR");

      const n = o.gelen.filter((m) => m.tip === "adimaDon").length;
      r = await o.arac("plan_gonder", { is_id: "job_t1", kanal: "bina", sahne_plani: { sahneler: [] }, onkontrol: false });
      esit(r.json.ok, true);
      esit(preflightCagri.length, 2, "onkontrol: false ön kontrolü atlar");
      esit(o.gelen.filter((m) => m.tip === "adimaDon").length, n + 1);
    } finally { await o.kapat(); }
  });

  await test("inceleme istemleri: senaryo turu 2 izleyici; video turu uzun videoda 4 teknik + 2 izleyici, tabaka aralıkları kesintisiz", () => {
    const { incelemeIstemleri, _araliklar } = require("../ffmpeg-helper/mcp/inceleme.js");
    const s = incelemeIstemleri({ tur: "senaryo", kanal: "k", senaryoDosya: "C:/x/senaryo.txt", basliklar: ["A t", "B t"] });
    esit(s.ajanlar.map((a) => a.ad), ["izleyici-elestirel-senaryo", "izleyici-siradan-senaryo"]);
    dogru(s.ajanlar.every((a) => /KALIP CÜMLE/.test(a.istem) && /META CÜMLE/.test(a.istem) && /"eski"/.test(a.istem)), "senaryo istemleri kalıp/meta denetimi ve duzenle biçimi içermeli");
    const v = incelemeIstemleri({ tur: "video", kanal: "k", video: "v.mp4", tabakaKlasoru: "C:/t", tabakaSayisi: 88, srtDosya: "a.srt", senaryoDosya: "s.txt", ciktiKlasoru: "c" });
    esit(v.ajanlar.length, 6);
    esit(_araliklar(88, 4), [[1, 22], [23, 44], [45, 66], [67, 88]]);
    esit(_araliklar(10, 1), [[1, 10]]);
    dogru(/tabaka-067\.jpg … tabaka-088\.jpg/.test(v.ajanlar[3].istem), v.ajanlar[3].istem.slice(0, 300));
    let hata = null;
    try { incelemeIstemleri({ tur: "video", tabakaSayisi: 0 }); } catch (e) { hata = e; }
    dogru(hata && /tabaka yok/.test(hata.message), "tabakasız video turu hata vermeli");
  });

}
