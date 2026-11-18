// YT Pipeline — yerel ses, ffmpeg ve kod üretici yardımcısı.
"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const kanal = require("./kanal.js");
const mcpKopruModul = require("./mcp-kopru.js");

// Kanal profillerinin kökü REPO KÖKÜ, çıktı klasörü değil. Sebep görünürlük: operatör
// projeyi açtığında kanal klasörünü orada görmeli (bkz. kanallar/OKUBENI.md). İçeriği
// .gitignore'da; repo boru hattıdır, kanal anlık görüntüsü değil.
const REPO_KOK = path.join(__dirname, "..");

const PORT = parseInt(process.env.PORT || "8765", 10);
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";
const TOKEN = crypto.randomBytes(32).toString("hex");
// Claude Code köprüsü (bkz. mcp-kopru.js): MCP sunucusunun anahtarı uzantınınkinden ayrı.
const MCP_ANAHTAR = crypto.randomBytes(32).toString("hex");
const mcpKopru = mcpKopruModul.kopruOlustur();
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const ENV_EXTENSION_ID = String(process.env.EXTENSION_ID || "").trim();
// Uzantı kimliği helper'ın kendi konumundan hesaplanır (bkz. uzanti-kimligi.js): manifest'te key
// varsa sabit kimlik, yoksa yt-extension klasörünün yol kimliği. EXTENSION_ID ortam değişkeni
// verilirse o kazanır. Başlatıcılarda kimlik yazmak artık gerekmiyor.
const uzantiKimligi = require("./uzanti-kimligi.js");
const ETKIN_KIMLIK = /^[a-p]{32}$/.test(ENV_EXTENSION_ID) ? ENV_EXTENSION_ID : uzantiKimligi.etkinKimlik(path.join(__dirname, ".."));
let bagliOrigin = ETKIN_KIMLIK ? "chrome-extension://" + ETKIN_KIMLIK : null;
// Anahtar uçları YALNIZ bu origin'lere cevap verir (Origin'siz istek de reddedilir). Geçişte iki
// kimlik birden: bugünkü (yol) ve sabit (manifest key'i yazılınca).
const ANAHTAR_ORIGINLERI = new Set([ETKIN_KIMLIK, ...uzantiKimligi.gecerliKimlikler(path.join(__dirname, ".."))]
  .filter((x) => /^[a-p]{32}$/.test(String(x || ""))).map((x) => "chrome-extension://" + x));
// STRICT_ORIGIN=1 → yalnızca gerçek chrome-extension origin'i oturum anahtarı alabilir.
const KATI_ORIGIN = /^(1|true|evet)$/i.test(String(process.env.STRICT_ORIGIN || ""));
// Origin'siz kaç kez oturum anahtarı verildi. /health üzerinden okunuyor: STRICT_ORIGIN'i
// açmadan önce "extension Origin gönderiyor mu" sorusunun ÖLÇÜLMÜŞ cevabı gerekiyor.
let originsizOturum = 0;
const IZINLI_HOSTLAR = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const MAKS_DOSYA = 64 * 1024 * 1024;
const MAKS_JSON = 2 * 1024 * 1024;
// Timing algoritması sürümü: değişince önbellekteki eski MP4'ler geçersizleşir.
const TIMING_REV = 4;
const TIMING_SOURCE = {
  SEMANTIC_SCENE_PLAN: "semantic_scene_plan",
  SPEECH_AWARE_FALLBACK: "speech_aware_fallback",
  EQUAL_DISTRIBUTION: "equal_distribution"
};
// Saniye başına sabit zoom artışı: kısa sahnede hızlı, uzun sahnede ağır zoom — tempo tutarlı.
const ZOOM_HIZI = 0.02;
const ALTYAZI_PRESETLERI    = new Set(["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"]);
const ALTYAZI_ANIMASYONLARI = new Set(["none", "fade"]);
const ALTYAZI_MODLARI       = new Set(["phrase", "active_word"]);

const INDIR = path.join(os.homedir(), "Downloads");
const CIKTI_DIR = fs.existsSync(INDIR) ? path.join(INDIR, "yt-pipeline") : path.join(__dirname, "cikti");
const VARSAYILAN_YUKLEME_DIR = process.platform === "win32" ? "C:\\ytp" : path.join(os.tmpdir(), "yt-pipeline");
const YUKLEME_DIR = process.env.YUKLEME_DIR || VARSAYILAN_YUKLEME_DIR;
// Kod tabanlı video üreticileri (Remotion / three.js / Blender paketleri): bkz. uretici.js
const uretici = require("./uretici.js").olustur({ repoKok: REPO_KOK, yuklemeDir: YUKLEME_DIR, ciktiDir: CIKTI_DIR, ffmpeg: FFMPEG, ffprobe: FFPROBE });
// Yerel TTS (bu makinedeki Chatterbox kurulumu; kanal ayarı yerelTts.etkin): bkz. yerel-tts.js
const yerelTts = require("./yerel-tts.js").olustur({ repoKok: REPO_KOK, yuklemeDir: YUKLEME_DIR, ffmpeg: FFMPEG, ffprobe: FFPROBE,
  sesBaslarken: () => uretici.onIsitmaDurdur() });
fs.mkdirSync(CIKTI_DIR, { recursive: true });
fs.mkdirSync(YUKLEME_DIR, { recursive: true });

const aktifRenderlar = new Map();
const aktifYuklemeler = new Set();
// İptal desteği: operatör render'ı yarıda kesip altyazı stilini değiştirmek isteyebiliyor.
// Süreçler isId başına tutulur (iki geçişli render aynı anda birden fazla ffmpeg açar).

function ffmpegSurum() {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, ["-version"]);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(null));
      p.on("close", (c) => resolve(c === 0 ? (out.split("\n")[0] || "ffmpeg").trim() : null));
    } catch (e) { resolve(null); }
  });
}

// filter_complex_script / NVENC denemeleri FFmpeg render yoluyla birlikte kaldırıldı.

function pythonCalistir(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("python", args, { windowsHide: true });
    let out = "", err = "";
    const zamanlayici = setTimeout(() => { try { p.kill(); } catch (e) {} reject(new Error("tts: 10 dakikada tamamlanmadı")); }, 10 * 60 * 1000);
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", () => { clearTimeout(zamanlayici); reject(new Error("tts: python çalıştırılamadı — PATH'te python var mı?")); });
    p.on("close", (kod) => {
      clearTimeout(zamanlayici);
      if (kod === 0) resolve(out);
      else reject(new Error("tts: python çıkış kodu " + kod + " — " + (err || out).slice(0, 300)));
    });
  });
}

// Takılan ffmpeg/ffprobe süreci isteği sonsuza dek askıda bırakmasın: /durum yoklaması her
// 15 sn'de yarım yazılmış mp4'leri ffprobe'luyor. Süre dolunca kill; "close" yine gelir.
function surecSinirla(p, ms) {
  const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch (e) {} }, ms);
  p.on("close", () => clearTimeout(t));
  return p;
}
const FFPROBE_SINIR_MS = 60 * 1000;
const FFMPEG_KISA_SINIR_MS = 5 * 60 * 1000;

function ffprobeJson(dosya) {
  return new Promise((resolve) => {
    try {
      // codec_type + süre FFmpeg çıktı doğrulaması için yetiyordu; CapCut export doğrulaması
      // ayrıca çözünürlük ve fps istiyor (operatör export ayarını yanlış seçebiliyor).
      const p = surecSinirla(spawn(FFPROBE, ["-v", "error", "-show_entries",
        "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", dosya]), FFPROBE_SINIR_MS);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(null));
      p.on("close", (code) => {
        if (code !== 0) { resolve(null); return; }
        try { resolve(JSON.parse(out)); } catch (e) { resolve(null); }
      });
    } catch (e) { resolve(null); }
  });
}

function sesSuresiOlc(dosya) {
  return new Promise((resolve) => {
    try {
      const p = surecSinirla(spawn(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", dosya]), FFPROBE_SINIR_MS);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(0));
      p.on("close", () => { const s = parseFloat((out || "").trim()); resolve(Number.isFinite(s) && s > 0 ? s : 0); });
    } catch (e) { resolve(0); }
  });
}

// ASS stil tablosu — üst seviye sabit; test doğrudan Object.keys() ile kontrol eder.
// Renkler AABBGGRR (ASS): AA=alpha (00=opak, 80=yarı), BB=mavi, GG=yeşil, RR=kırmızı.
const ALTYAZI_STILLERI = {
  classic:      { fontName: "Arial", fontSize: 66, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 2, shadow: 0, alignment: 2, marginV: 150 },
  youtube_bold: { fontName: "Arial", fontSize: 56, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 4, shadow: 0, alignment: 2, marginV: 55 },
  documentary:  { fontName: "Arial", fontSize: 32, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 1, shadow: 1, alignment: 2, marginV: 40 },
  impact:       { fontName: "Arial", fontSize: 68, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 3, shadow: 0, alignment: 2, marginV: 55 },
  box:          { fontName: "Arial", fontSize: 44, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 3, outline: 0, shadow: 0, alignment: 2, marginV: 55 },
  minimal:      { fontName: "Arial", fontSize: 26, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 1, shadow: 1, alignment: 2, marginV: 35 },
  neon:         { fontName: "Arial", fontSize: 50, bold: -1, primaryColour: "&H0000FFFF", outlineColour: "&H00003C3C", backColour: "&H80000000", borderStyle: 1, outline: 3, shadow: 0, alignment: 2, marginV: 55 },
};

// Preset adından ASS stil parametrelerini döndürür. Bilinmeyen preset → classic.
function altyaziPresetStili(preset) {
  return ALTYAZI_STILLERI[preset] || ALTYAZI_STILLERI.classic;
}

function altyaziStilDegerleri(preset) {
  const st = altyaziPresetStili(preset);
  return {
    fontName: st.fontName,
    fontSize: st.fontSize,
    bold: st.bold,
    primaryColour: st.primaryColour,
    outlineColour: st.outlineColour,
    backColour: st.backColour,
    borderStyle: st.borderStyle,
    outline: st.outline,
    shadow: st.shadow,
    alignment: st.alignment,
    marginV: st.marginV
  };
}

const evidenceDogrulayici = require("./evidence.js");
const metaYolu = (isId) => path.join(YUKLEME_DIR, isId, "meta.json");
const isKlasoru = (isId) => path.join(YUKLEME_DIR, isId);
const dosyaVar = (p) => { try { return fs.statSync(p).size > 0; } catch (e) { return false; } };

function metaOku(isId) {
  try { return JSON.parse(fs.readFileSync(metaYolu(isId), "utf8")); } catch (e) { return null; }
}

function metaYaz(isId, meta) {
  const klasor = isKlasoru(isId);
  fs.mkdirSync(klasor, { recursive: true });
  const gecici = path.join(klasor, "meta." + crypto.randomBytes(6).toString("hex") + ".tmp");
  fs.writeFileSync(gecici, JSON.stringify(meta), "utf8");
  const hedef = metaYolu(isId);
  // rename hedefin üzerine yazar (Windows'ta da); önce silmek meta'nın yok olduğu bir pencere
  // açıyordu ve eşzamanlı /durum "capcut işi bulunamadı" diyebiliyordu.
  fs.renameSync(gecici, hedef);
}

// Render ayarları uzaktan geliyor; sınırsız kabul edilirse `genislik: 100000` veya `fps: 10000`
// gibi bir değer makineyi kilitleyebilir. Aralık dışındaki her alan sessizce güvenli değere çekilir.
function sayiSinirla(deger, min, max, varsayilan) {
  const n = Number(deger);
  if (!Number.isFinite(n)) return varsayilan;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// Efekt adı serbest metin: uzunluk sınırlı, kontrol karakteri yok. Katalogda ARANIYOR,
// doğrudan dosya yoluna girmiyor — yine de sınırsız kabul edilmemeli.
function animasyonAdi(ham) {
  const s = String(ham || "").replace(/[\u0000-\u001f]/g, "").trim();
  return s.length > 0 && s.length <= 64 ? s : "";
}

function ayarlariSinirla(ham) {
  const a = Object.assign({}, ham || {});
  a.genislik = sayiSinirla(a.genislik, 256, 3840, 1920);
  a.yukseklik = sayiSinirla(a.yukseklik, 144, 2160, 1080);
  a.fps = sayiSinirla(a.fps, 10, 60, 30);
  // Shorts: dikey tuval işareti ve kapanış kartı. Metin kısa, kontrol karakteri yok; süre 1-5 sn.
  a.dikey = a.dikey === true;
  // Sahne alt süresi: eklenti planlayıcısıyla aynı değer. Aralık dışı → uzun-form varsayılanı.
  { const mk = Number(a.minKlip); a.minKlip = Number.isFinite(mk) && mk >= 1.5 && mk <= 6 ? mk : 4.5; }
  if (a.kapanisKarti && typeof a.kapanisKarti === "object") {
    const km = String(a.kapanisKarti.metin || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
    const ks = Number(a.kapanisKarti.sure);
    a.kapanisKarti = km ? { metin: km, sure: Number.isFinite(ks) ? Math.min(5, Math.max(1, ks)) : 2.5 } : null;
  } else {
    a.kapanisKarti = null;
  }
  // Çıkış bölümü (bitiş ekranı): süre 5-40 sn, son paragraf başlangıcı (sn) ya da null, kanal adı
  // (referans/cikis.* ve referans/cikis-muzik.* için). Yoksa çıkış eklenmez.
  if (a.cikis && typeof a.cikis === "object") {
    const cs = Number(a.cikis.sure);
    const spb = Number(a.cikis.sonParagrafBas);
    const kn = String(a.cikis.kanal || "");
    a.cikis = {
      sure: Number.isFinite(cs) ? Math.min(40, Math.max(5, cs)) : 20,
      sonParagrafBas: Number.isFinite(spb) && spb >= 0 ? Math.round(spb * 1000) / 1000 : null,
      kanal: /^[a-z0-9][a-z0-9._-]{0,64}$/.test(kn) && !kn.includes("..") ? kn : null,
    };
  } else {
    a.cikis = null;
  }
  const p  = String((a.altyaziStili && a.altyaziStili.preset)    || "");
  const an = String((a.altyaziStili && a.altyaziStili.animation) || "");
  const mo = String((a.altyaziStili && a.altyaziStili.mode)      || "");
  const preset = ALTYAZI_PRESETLERI.has(p) ? p : "classic";
  // fontSize ve primaryColour KORUNUR. Buradan düşürüldüklerinde dashboard'daki boyut ve
  // renk seçicileri fiilen ölü kalıyordu: kullanıcı seçiyor, motor uygulamıyordu.
  const hamBoyut = Number(a.altyaziStili && a.altyaziStili.fontSize);
  const hamRenk  = String((a.altyaziStili && a.altyaziStili.primaryColour) || "");
  a.altyaziStili = {
    preset,
    animation: ALTYAZI_ANIMASYONLARI.has(an) ? an : (preset === "classic" ? "none" : "fade"),
    mode:      ALTYAZI_MODLARI.has(mo)       ? mo : "phrase",
    // Altyazıyı görsel olarak düşürür; SRT yine zamanlamayı besler.
    ...(a.altyaziStili && a.altyaziStili.kapali === true ? { kapali: true } : {}),
    // Sınırlar dashboard'ınkiyle aynı; geçersiz değer preset varsayılanına bırakılır.
    ...(Number.isFinite(hamBoyut) && hamBoyut >= 8 && hamBoyut <= 120 ? { fontSize: Math.round(hamBoyut) } : {}),
    ...(/^&H[0-9A-Fa-f]{8}$/.test(hamRenk) ? { primaryColour: hamRenk } : {}),
    // Katalogdan seçilen animasyon ADLARI. Kimlik değil ad taşınıyor: kimlikler makineye
    // ve CapCut sürümüne göre değişebilir, ad operatörün arayüzde gördüğü şey.
    ...(animasyonAdi(a.altyaziStili && a.altyaziStili.animasyonGiris) ? { animasyonGiris: animasyonAdi(a.altyaziStili.animasyonGiris) } : {}),
    ...(animasyonAdi(a.altyaziStili && a.altyaziStili.animasyonCikis) ? { animasyonCikis: animasyonAdi(a.altyaziStili.animasyonCikis) } : {}),
  };
  a.altyaziStilDegerleri = altyaziStilDegerleri(a.altyaziStili.preset);
  // kelime_zamanlari zaten ses.js kelimeDogrula'dan geçti; burada sadece tip denetimi.
  a.kelimeZamanlari = Array.isArray(a.kelimeZamanlari) ? a.kelimeZamanlari : null;
  // Aktif kelime vurgusunun öne çekilmesi (sn). Üst sınır 0,5: daha fazlası vurguyu sesten
  // gözle görülür şekilde ÖNE geçirir ki bu da en az gecikme kadar rahatsız eder.
  const ko = Number(a.kelimeOnceleme);
  a.kelimeOnceleme = Number.isFinite(ko) ? Math.min(0.5, Math.max(0, ko)) : 0.08;
  const zh = Number(a.zoomHedef);
  a.zoomHedef = Number.isFinite(zh) ? Math.min(2, Math.max(1, zh)) : 1.4;
  const gs = Number(a.gecisSuresi);
  a.gecisSuresi = Number.isFinite(gs) ? Math.min(2, Math.max(0.1, gs)) : 0.7;
  // FFmpeg render yoluna özgü alanlar (crf, encoder preset, zoomRenk, sesMastering) 2026-10-15'ten
  // beri hiçbir yerde okunmuyor; eski bir uzantı gönderirse süzülmeden taşınmasın.
  delete a.crf; delete a.preset; delete a.zoomRenk; delete a.sesMastering;
  return a;
}

function jsonOku(req, limit = MAKS_JSON) {
  return new Promise((resolve, reject) => {
    const parcalar = [];
    let boyut = 0, bitti = false;
    const hata = (e) => { if (!bitti) { bitti = true; reject(e); } };
    req.on("data", (c) => {
      boyut += c.length;
      if (boyut > limit) { hata(new Error("JSON gövdesi çok büyük")); req.destroy(); return; }
      parcalar.push(c);
    });
    req.on("end", () => {
      if (bitti) return;
      try {
        const j = JSON.parse(Buffer.concat(parcalar).toString("utf8"));
        bitti = true;
        resolve(j);
      }
      catch (e) { hata(new Error("geçersiz JSON")); }
    });
    req.on("error", hata);
    req.on("aborted", () => hata(new Error("istek yarıda kesildi")));
  });
}

// İstek gövdesini bellekte toplamadan doğrudan geçici dosyaya aktarır ve atomik olarak yerine koyar.
function akisiDosyayaYaz(req, hedef, limit = MAKS_DOSYA) {
  return new Promise((resolve, reject) => {
    const gecici = hedef + "." + crypto.randomBytes(6).toString("hex") + ".upload";
    const out = fs.createWriteStream(gecici, { flags: "wx" });
    let boyut = 0, bitti = false;
    const temizle = () => { try { fs.rmSync(gecici, { force: true }); } catch (e) {} };
    const hata = (e) => {
      if (bitti) return;
      bitti = true;
      try { req.unpipe(out); } catch (x) {}
      out.destroy();
      temizle();
      reject(e);
    };
    req.on("data", (c) => {
      boyut += c.length;
      if (boyut > limit) hata(new Error("dosya çok büyük (>64 MB)"));
    });
    req.on("aborted", () => hata(new Error("yükleme yarıda kesildi")));
    req.on("error", hata);
    out.on("error", hata);
    out.on("finish", () => {
      if (bitti) return;
      if (!boyut) { hata(new Error("boş dosya")); return; }
      try {
        if (fs.existsSync(hedef)) fs.rmSync(hedef, { force: true });
        fs.renameSync(gecici, hedef);
        bitti = true;
        resolve(boyut);
      } catch (e) { hata(e); }
    });
    req.pipe(out);
  });
}

// --- Akilli sahne zamanlama (V1: SRT-tabanli kesim noktasi tespiti) ---
// SRT cue zamanlamasindan konusma durakları ve cümle sonlarini bulur; esit-dagilim yerine
// dogal gecis noktalari secer. SRT yoksa ya da basarisizsa esit dagilima duser.

function srtParse(srt) {
  const cueler = [];
  const bloklar = String(srt || "").split(/\n[ \t]*\n/);
  const zamanRe = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})/;
  for (const blok of bloklar) {
    const satirlar = blok.trim().split(/\r?\n/);
    for (let j = 0; j < satirlar.length; j++) {
      const m = satirlar[j].match(zamanRe);
      if (!m) continue;
      const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
      const end   = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      const metin = satirlar.slice(j + 1).join("\n").replace(/<[^>]+>/g, "").trim();
      if (end > start) cueler.push({ start, end, metin });
      break; // Her blokta bir zaman satiri
    }
  }
  return cueler;
}

function noktalamaSkoru(metin) {
  const s = String(metin || "").replace(/<[^>]+>/g, "").trimEnd();
  if (!s) return 0;
  const son = s[s.length - 1];
  if (".?!…".includes(son)) return 40; // . ? ! …
  if (";:".includes(son)) return 20;
  if (son === ",") return 5;
  return 0;
}

function kandidatKesimler(cueler) {
  const adaylar = [];
  for (let i = 0; i < cueler.length; i++) {
    const c = cueler[i];
    const gap = i + 1 < cueler.length ? cueler[i + 1].start - c.end : 0;
    let skor = noktalamaSkoru(c.metin);
    if (gap >= 1.0) skor += 100;      // Uzun sessizlik
    else if (gap >= 0.5) skor += 80;  // Belirgin sessizlik
    else if (gap >= 0.25) skor += 60; // Kisa sessizlik
    adaylar.push({ zaman: c.end, skor });
  }
  return adaylar; // cueler sirali → adaylar da sirali
}

function kelimeSay(metin) {
  return String(metin || "").trim().split(/\s+/).filter(Boolean).length;
}

// Sahne sürelerini boundary modeliyle hesaplar: görsel i, kendine atanmış ilk cue
// konuşulmaya başladığında ekrana geçer; cue aralarındaki sessizlikler bir önceki
// görselde kalır. Böylece sum(sureler) === sesSn garantisi sağlanır.
// v2 (kesin çapa planı) kalem başına startSec taşır: sınır o saniyedir, cue başı değil.
const KESIN_MIN_KLIP = 1.0;
const sahneBaslangici = (s, cues) => (typeof s.startSec === "number" ? s.startSec : cues[s.cueStart].start);
function scenePlanSureleri(plan, cues, sesSn) {
  return plan.map((s, i) => {
    const baslangic = i === 0 ? 0 : sahneBaslangici(plan[i], cues);
    const bitis = i === plan.length - 1 ? sesSn : sahneBaslangici(plan[i + 1], cues);
    return bitis - baslangic;
  });
}

// v2: kareler çapa cümlesinin söylendiği saniyede başlar (lib/parsers.js capaKesinBaslangiclari).
// Üst sınır YOK: uzun sahne senaryonun kendisi; alt sınır yalnız sınır bütünlüğü (1 sn).
function kesinPlanRedSebebi(plan, gorselSayisi, sesSn) {
  if (plan.length !== gorselSayisi) return `plan ${plan.length} sahne ama ${gorselSayisi} görsel var`;
  for (let i = 0; i < plan.length; i++) {
    const s = plan[i];
    if (s.imageIndex !== i) return `sahne ${i}: imageIndex=${s.imageIndex} (beklenen ${i})`;
    if (typeof s.startSec !== "number" || !Number.isFinite(s.startSec)) return `sahne ${i}: startSec sayı değil`;
    if (i === 0 && s.startSec !== 0) return `ilk sahne startSec=${s.startSec} (0 olmalı)`;
  }
  const sureler = scenePlanSureleri(plan, null, sesSn);
  for (let i = 0; i < sureler.length; i++) {
    if (sureler[i] < KESIN_MIN_KLIP - 1e-6) return `sahne ${i}: ${sureler[i].toFixed(2)}s — ${KESIN_MIN_KLIP}s alt sınırın altında (ya da sıra bozuk)`;
  }
  return null;
}

// scenePlan defensive validator — extension doğrulasa bile server kendi kontrol yapar.
// Hatalıysa exception değil false döner; caller speech_aware_fallback zamanlamaya düşer.
// RET SEBEBİ DÖNER, null = geçerli.
// Eskiden düz `false` dönüyordu: on ayrı ret koşulundan hangisine takıldığı hiçbir yere
// yazılmıyordu ve operatör yalnızca genel fallback satırını görüyordu.
// Sebep görünmeyince plan önbellekte kalıyor, her render aynı şekilde düşüyor ve neyin
// düzeltileceği bilinemiyor. Sebep artık log'a taşınıyor.
function scenePlanRedSebebi(scenePlan, cues, gorselSayisi, sesSn, minKlip = 4.5) {
  try {
    if (!scenePlan || !Array.isArray(scenePlan.plan)) return "plan dizisi yok";
    if (scenePlan.scenePlanVersion === 2) return kesinPlanRedSebebi(scenePlan.plan, gorselSayisi, sesSn);
    if (scenePlan.scenePlanVersion !== 1) return `scenePlanVersion=${scenePlan.scenePlanVersion} (beklenen 1 ya da 2)`;
    const plan = scenePlan.plan;
    if (plan.length !== gorselSayisi) return `plan ${plan.length} sahne ama ${gorselSayisi} görsel var`;
    const MIN_KLIP = minKlip;
    const MAX_KLIP = (sesSn / gorselSayisi) * 2.5;
    for (let i = 0; i < plan.length; i++) {
      const s = plan[i];
      if (s.imageIndex !== i) return `sahne ${i}: imageIndex=${s.imageIndex} (beklenen ${i})`;
      if (typeof s.cueStart !== "number" || typeof s.cueEnd !== "number") return `sahne ${i}: cueStart/cueEnd sayı değil`;
      if (s.cueStart >= s.cueEnd) return `sahne ${i}: cueStart(${s.cueStart}) >= cueEnd(${s.cueEnd})`;
      if (s.cueStart < 0 || s.cueEnd > cues.length) return `sahne ${i}: cue aralığı [${s.cueStart},${s.cueEnd}] altyazı sınırı dışında (${cues.length} cue)`;
      if (i === 0 && s.cueStart !== 0) return `ilk sahne cueStart=${s.cueStart} (0 olmalı)`;
      if (i === plan.length - 1 && s.cueEnd !== cues.length) return `son sahne cueEnd=${s.cueEnd} (${cues.length} olmalı)`;
      if (i > 0 && s.cueStart !== plan[i - 1].cueEnd) return `sahne ${i}: cueStart=${s.cueStart}, önceki sahnenin cueEnd'i ${plan[i - 1].cueEnd} — boşluk/çakışma`;
    }
    // Gerçek output sürelerini boundary modeliyle hesapla; cue-span değil.
    const sureler = scenePlanSureleri(plan, cues, sesSn);
    // Son klip, altyazının bittiği andan SESİN bittiği ana kadar ekranda kalır. Aradaki
    // sondaki sessizlik planlayıcının hatası değil ve hiçbir plan onu kısaltamaz; bu yüzden
    // yalnızca son klibin üst sınırına o kadar pay eklenir. Extension bu farkı bilemez
    // (sesSn'ye erişimi yok), pay olmadan geçerli planlar burada reddediliyordu.
    const sondakiSessizlik = Math.max(0, sesSn - cues[cues.length - 1].end);
    for (let i = 0; i < plan.length; i++) {
      const ustSinir = i === plan.length - 1 ? MAX_KLIP + sondakiSessizlik : MAX_KLIP;
      if (sureler[i] < MIN_KLIP)
        return `sahne ${i}: ${sureler[i].toFixed(1)}s — ${MIN_KLIP}s alt sınırın altında (görsel sayısı sese göre fazla)`;
      if (sureler[i] > ustSinir)
        return `sahne ${i}: ${sureler[i].toFixed(1)}s — ${ustSinir.toFixed(1)}s üst sınırın üstünde (görsel sayısı sese göre az)`;
    }
    return null;
  } catch (e) { return "beklenmedik hata: " + (e && e.message || String(e)); }
}

// Geriye dönük ad: dışarıya boolean sözleşmesiyle açılmıştı.
function scenePlanGecerli(scenePlan, cues, gorselSayisi, sesSn, minKlip = 4.5) {
  return scenePlanRedSebebi(scenePlan, cues, gorselSayisi, sesSn, minKlip) === null;
}

// scenePlan geçerliyse SRT cue zamanlarından timing üret.
// Süreler boundary modeliyle: sum(targetOutputSureler) === sesSn.
// gecisler: komşu kliplerin min süresinin %12'si (speech_aware_fallback mantığıyla aynı).
function srtSceneTiming(scenePlan, cues, sesSn, gecisHedefSn) {
  const plan = scenePlan.plan;
  const targetOutputSureler = scenePlanSureleri(plan, cues, sesSn);
  const gecisler = [0];
  for (let i = 1; i < plan.length; i++) {
    const g = Math.min(gecisHedefSn, Math.min(targetOutputSureler[i - 1], targetOutputSureler[i]) * 0.12);
    gecisler.push(Math.max(0.1, g));
  }
  return { gecerli: true, kaynak: TIMING_SOURCE.SEMANTIC_SCENE_PLAN, timingRev: TIMING_REV, targetOutputSureler, gecisler };
}

// `bilgi` verilirse ret sebebi ve kullanılan zamanlama kaynağı oraya yazılır.
// Sebep eskiden YALNIZCA helper konsoluna düşüyordu; uzantı planın reddedildiğini hiç
// öğrenmiyor, iş TAMAM görünüyor ve senkronsuz video sessizce yayına hazır sayılıyordu.
// Sessiz düşüş, bozuk çıktıdan daha pahalı: kimse aramadığı hatayı bulamaz.
function timingPlani(srt, gorselSayisi, sesSn, gecisHedefSn, scenePlan, bilgi, minKlip = 4.5) {
  // Basarili: { gecerli: true, targetOutputSureler: number[], gecisler: number[] }
  // Basarisiz: { gecerli: false }
  try {
    if (!srt || !srt.trim()) return { gecerli: false };
    const cueler = srtParse(srt);
    // V2.0 Scene Plan: extension'dan gelen cue mapping geçerliyse direkt kullan.
    if (scenePlan) {
      const redSebebi = scenePlanRedSebebi(scenePlan, cueler, gorselSayisi, sesSn, minKlip);
      if (redSebebi === null) {
        console.log("[timing] scene plan gecerli — SRT cue mapping kullaniliyor (v" + (scenePlan.scenePlanVersion || 1) + ")");
        if (bilgi) { bilgi.kaynak = TIMING_SOURCE.SEMANTIC_SCENE_PLAN; bilgi.revizyon = TIMING_REV; }
        return srtSceneTiming(scenePlan, cueler, sesSn, gecisHedefSn);
      }
      const girdiOzeti = gorselSayisi + " gorsel · " + cueler.length + " cue · ses " + sesSn.toFixed(1) + "s · ortalama " + (sesSn / gorselSayisi).toFixed(1) + "s/gorsel";
      console.log("[timing] scene plan REDDEDILDI → speech_aware_fallback deneniyor. Sebep: " + redSebebi);
      console.log("[timing]   girdi: " + girdiOzeti);
      if (bilgi) { bilgi.scenePlanRedSebebi = redSebebi; bilgi.girdiOzeti = girdiOzeti; }
    }
    const idealSure = sesSn / gorselSayisi;
    if (idealSure < minKlip || cueler.length < gorselSayisi) return { gecerli: false };
    // SRT coverage: son cue'nun sesi ne kadar kapsamasi gerekiyor?
    // Kelime-oranli idealT, SRT'nin otesine cikamaz; gap > %8 veya > 5s ise fallback.
    const eksikSon = sesSn - cueler[cueler.length - 1].end;
    if (eksikSon > Math.min(10, sesSn * 0.08)) return { gecerli: false };
    const MIN_KLIP = minKlip;
    const MAX_KLIP = idealSure * 1.7; // tek klibin maksimum suresi
    const PENCERE = idealSure * 0.35;
    const UZAKLIK = 8; // skor/saniye uzaklik cezasi
    const adaylar = kandidatKesimler(cueler);

    // Kelime-oranli idealT: k/N kadar kelime konusuldugunda gecis yapilmali.
    // Ham zaman yerine icerik miktari kullanilir — konusma hizi bolumlere gore degisiyorsa
    // zamansal esit-dagilim kayar, kelime-oranli hizalama gorsel siralamasiyla uyumlu kalir.
    const kumKelime = [];
    let toplamKelime = 0;
    for (const c of cueler) { toplamKelime += kelimeSay(c.metin); kumKelime.push(toplamKelime); }
    const kelimeIdealT = (k) => {
      if (toplamKelime === 0) return k * idealSure; // fallback: zaman-tabanli
      const hedef = (k / gorselSayisi) * toplamKelime;
      for (let i = 0; i < cueler.length; i++) { if (kumKelime[i] >= hedef) return cueler[i].end; }
      return cueler[cueler.length - 1].end;
    };

    // N-1 kesim noktasi sec — strictly increasing, her klip en az MIN_KLIP.
    // minT: onceki sinirdan MIN_KLIP sonrasi; maxT: kalan klipler icin yeterli alan.
    // Ayni aday iki ardisik sinir icin secilmesini ve MIN_KLIP ihlaline engeller.
    const sinirlar = [0];
    for (let k = 1; k < gorselSayisi; k++) {
      const idealT = kelimeIdealT(k);
      const kalanKlip = gorselSayisi - k;
      const minT = Math.max(sinirlar[k - 1] + MIN_KLIP, sesSn - kalanKlip * MAX_KLIP);
      const maxT = Math.min(sinirlar[k - 1] + MAX_KLIP, sesSn - kalanKlip * MIN_KLIP);
      // idealT, MAX_KLIP kistasi nedeniyle feasible bolgeden cikabilir.
      // Uzaklik cezasini her zaman gercekten ulasabilecegimiz en iyi noktaya gore hesapla.
      const merkezT = Math.min(maxT, Math.max(minT, idealT));
      let enIyi = null;
      for (const a of adaylar) {
        if (a.zaman < minT || a.zaman > maxT) continue;
        const uzak = Math.abs(a.zaman - merkezT);
        if (uzak > PENCERE) continue;
        const net = a.skor - uzak * UZAKLIK;
        if (!enIyi || net > enIyi.net) enIyi = { zaman: a.zaman, net };
      }
      sinirlar.push(enIyi ? enIyi.zaman : merkezT);
    }
    sinirlar.push(sesSn);

    // Sinirlar 0'dan sesSn'ye kadar → toplam otomatik sesSn, scaling gereksiz.
    const targetOutputSureler = [];
    for (let i = 0; i < gorselSayisi; i++) {
      targetOutputSureler.push(sinirlar[i + 1] - sinirlar[i]);
    }

    // Per-boundary gecis sureleri: gecisler[0] = 0 (ilk klip oncesi gecis yok)
    const gecisler = [0];
    for (let i = 1; i < gorselSayisi; i++) {
      const g = Math.min(gecisHedefSn, Math.min(targetOutputSureler[i - 1], targetOutputSureler[i]) * 0.12);
      gecisler.push(Math.max(0.1, g));
    }
    return { gecerli: true, kaynak: TIMING_SOURCE.SPEECH_AWARE_FALLBACK, timingRev: TIMING_REV, targetOutputSureler, gecisler };
  } catch (e) {
    console.log("[timing] SRT analizi basarisiz → esit dagilima donuluyor:", String(e.message || e));
    return { gecerli: false };
  }
}

// montajYap / renderla (FFmpeg render) 2026-10-15'te kaldırıldı — tek motor CapCut.

function hostGecerli(req) {
  const ham = String(req.headers.host || "");
  if (!ham) return false;
  const ad = ham.replace(/:\d+$/, "").toLowerCase();
  return IZINLI_HOSTLAR.has(ad);
}

function izinliOrigin(req) {
  const origin = String(req.headers.origin || "");
  // Origin YOK: web sayfası DEĞİL (tarayıcı, web fetch'ine cross-origin Origin'i HER ZAMAN ekler).
  // Extension service worker'ın localhost fetch'i Origin göndermeyebilir → yerel/SW kabul et.
  if (!origin) return "*";
  // Origin VAR ama chrome-extension değil → web sayfası → reddet.
  if (!EXTENSION_ORIGIN.test(origin)) return null;
  // Başka bir extension'a kilitliyse reddet.
  if (bagliOrigin && origin !== bagliOrigin) return null;
  return origin;
}

function corsAyarla(req, res) {
  const origin = izinliOrigin(req);
  if (!origin) return null;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  return origin;
}

// API anahtarı uçları: oturum jetonu + SABİT uzantı origin'i, ikisi birden. Origin'siz istek
// (curl, yerel süreç, MCP) jetonu ele geçirse bile anahtar alamaz.
function anahtarYetkili(req) {
  return ANAHTAR_ORIGINLERI.has(String(req.headers.origin || "")) && tokenGecerli(req);
}

function tokenGecerli(req) {
  const gelen = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (gelen.length !== TOKEN.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(gelen), Buffer.from(TOKEN)); } catch (e) { return false; }
}

function cevap(res, status, govde) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(govde));
}

function eskiYuklemeleriTemizle() {
  const sinir = Date.now() - 48 * 60 * 60 * 1000;
  try {
    for (const ad of fs.readdirSync(YUKLEME_DIR)) {
      if (aktifRenderlar.has(ad)) continue;
      const p = path.join(YUKLEME_DIR, ad);
      // tts/ ve ses-parca/ kapsayıcı klasörler: her yeni dosyayla mtime'ları tazelendiği için
      // 48 saat sınırına hiç düşmüyor, içleri birikiyordu. İçindekiler tek tek yaşlandırılır.
      if (ad === "tts" || ad === "ses-parca" || ad === "uretici" || ad === "yerel-tts") {
        try {
          for (const alt of fs.readdirSync(p)) {
            if (ad === "uretici" && uretici.aktifIsler().includes(alt)) continue;
            if (ad === "yerel-tts" && yerelTts.aktifIsler().includes(alt)) continue;
            const q = path.join(p, alt);
            try { if (fs.statSync(q).mtimeMs < sinir) fs.rmSync(q, { recursive: true, force: true }); } catch (e) {}
          }
        } catch (e) {}
        continue;
      }
      try {
        if (fs.statSync(p).mtimeMs >= sinir) continue;
        fs.rmSync(p, { recursive: true, force: true });
      } catch (e) {}
    }
  } catch (e) {}
}

const sunucu = http.createServer(async (req, res) => {
  if (!hostGecerli(req)) {
    cevap(res, 403, { ok: false, hata: "geçersiz Host — bu servise yalnızca 127.0.0.1 üzerinden erişilir" });
    return;
  }
  const origin = corsAyarla(req, res);
  const url = (req.url || "").split("?")[0];
  try {
    if (req.method === "OPTIONS") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "origin reddedildi" }); return; }
      res.writeHead(204); res.end(); return;
    }
    if (req.method === "GET" && url === "/health") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "yalnızca Chrome extension erişebilir" }); return; }
      const surum = await ffmpegSurum();
      // Origin TANISI. STRICT_ORIGIN=1'i körlemesine açmak riskli: extension service
      // worker'ının localhost fetch'inde Origin gönderip göndermediği doğrulanmadan
      // açılırsa boru hattı komple kırılır. "Eklenti çalışıyor" da kanıt DEĞİL — Origin
      // yoksa sunucu `*` dönüyor ve tarayıcı bunu kabul ediyor. Bu alanlar ölçüm sağlar:
      // bagliOrigin doluysa extension gerçekten Origin gönderiyor demektir.
      cevap(res, 200, { ok: true, ffmpeg: !!surum, surum, ciktiDir: CIKTI_DIR,
        origin: { kati: KATI_ORIGIN, bagli: bagliOrigin || null, originsizOturum } });
      return;
    }
    if (req.method === "GET" && url === "/session") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "yalnızca Chrome extension erişebilir" }); return; }
      // Origin'siz istekler (curl, aynı makinedeki başka bir yerel süreç) da token alabiliyor.
      // Doğrulandı: Origin başlığı olmayan bir curl isteği geçerli token aldı ve render başlattı.
      // Sert engelleme VARSAYILAN DEĞİL, çünkü extension service worker'ının localhost fetch'inde
      // Origin gönderip göndermediği bu kurulumda doğrulanamadı; yanlış varsayım boru hattını
      // komple kırar. STRICT_ORIGIN=1 ile açılır (bkz. README).
      if (origin === "*") {
        if (KATI_ORIGIN) {
          cevap(res, 403, { ok: false, hata: "STRICT_ORIGIN açık: oturum anahtarı yalnızca chrome-extension origin'ine verilir" });
          return;
        }
        originsizOturum++;
        console.log("UYARI: Origin'siz isteğe oturum anahtarı verildi. Aynı makinedeki her yerel süreç bunu yapabilir.");
        console.log("  Extension çalıştığını doğruladıktan sonra STRICT_ORIGIN=1 ile kapatabilirsin.");
      }
      // EXTENSION_ID verilmemişse ilk yetkili extension origin'ine kilitlenir. Bu bir zafiyettir:
      // makinedeki başka bir extension önce davranırsa helper'ı sahiplenebilir.
      if (!bagliOrigin && origin !== "*") {
        bagliOrigin = origin;
        console.log("Extension origin kilitlendi: " + bagliOrigin);
        if (!ENV_EXTENSION_ID) console.log("  UYARI: EXTENSION_ID verilmedi → ilk isteyen extension kilidi aldı. start.bat içinde ayarla.");
      }
      cevap(res, 200, { ok: true, token: TOKEN });
      return;
    }
    // /evidence/ de listede: dış ağa 25 URL'ye kadar istek attırıyor; tokensız açık kalınca
    // aynı makinedeki herhangi bir sayfa no-cors POST ile tetikleyebiliyordu.
    if (url.startsWith("/tts") || url.startsWith("/ses/") || url.startsWith("/evidence/")) {
      if (req.headers.origin && !origin) { cevap(res, 403, { ok: false, hata: "origin reddedildi" }); return; }
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
    }

    // --- Parçalı seslendirme (eleven_v4: istek başına 10.000 karakter) -------------
    // Parçalar ayrı ayrı yüklenir, ffmpeg concat ile tek mp3 yapılır; her parçanın ffprobe
    // SÜRESİ döner ki altyazı ve kelime zamanları tam ofsetle kaydırılsın (VTT'nin son cue'su
    // sesin sonu değildir; kuyruk sessizliği parça başına 0,2–0,5 sn kayma yapardı).
    if (req.method === "POST" && url.split("?")[0] === "/ses/parca") {
      const q = new URL(req.url, "http://x").searchParams;
      const id = String(q.get("id") || ""), sira = Number(q.get("sira"));
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(id) || !Number.isInteger(sira) || sira < 0 || sira > 99) throw new Error("ses parça: id/sıra geçersiz");
      const dizin = path.join(YUKLEME_DIR, "ses-parca", id);
      fs.mkdirSync(dizin, { recursive: true });
      const boyut = await akisiDosyayaYaz(req, path.join(dizin, String(sira).padStart(2, "0") + ".mp3"));
      cevap(res, 200, { ok: true, boyut });
      return;
    }
    if (req.method === "POST" && url === "/ses/birlestir") {
      const veri = await jsonOku(req);
      const id = String(veri.id || ""), adet = Number(veri.adet);
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(id) || !Number.isInteger(adet) || adet < 1 || adet > 100) throw new Error("ses birleştir: id/adet geçersiz");
      const dizin = path.join(YUKLEME_DIR, "ses-parca", id);
      const parcalar = Array.from({ length: adet }, (_, i) => path.join(dizin, String(i).padStart(2, "0") + ".mp3"));
      const eksik = parcalar.filter((p) => !fs.existsSync(p));
      if (eksik.length) throw new Error("ses birleştir: eksik parça " + eksik.map((p) => path.basename(p)).join(", "));
      const sureler = [];
      for (const p of parcalar) {
        const j = await ffprobeJson(p);
        const d = Number(j && j.format && j.format.duration);
        if (!(d > 0)) throw new Error("ses birleştir: süre okunamadı " + path.basename(p));
        sureler.push(d);
      }
      const liste = path.join(dizin, "liste.txt");
      fs.writeFileSync(liste, parcalar.map((p) => "file '" + p.replace(/\\/g, "/").replace(/'/g, "'\\''") + "'").join("\n") + "\n", "utf8");
      const cikti = path.join(dizin, "birlesik.mp3");
      await new Promise((resolve, reject) => {
        const c = surecSinirla(spawn(FFMPEG, ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", liste, "-c", "copy", cikti]), FFMPEG_KISA_SINIR_MS);
        let err = "";
        c.stderr.on("data", (d) => (err += d));
        c.on("error", reject);
        c.on("close", (code) => (code === 0 ? resolve() : reject(new Error("ffmpeg concat " + code + ": " + err.slice(0, 200)))));
      });
      const toplam = await ffprobeJson(cikti);
      cevap(res, 200, { ok: true, sesB64: fs.readFileSync(cikti).toString("base64"), sureler, toplam: Number(toplam && toplam.format && toplam.format.duration) || null });
      try { fs.rmSync(dizin, { recursive: true, force: true }); } catch (e) {}
      return;
    }

    // --- Yerel test seslendirmesi ---------------------------------------
    //
    // YALNIZCA test işleri için. GenAIPro uzun-formda video başına ~25 bin karakter yiyor;
    // senkron denemelerinde bu maliyet üretime hiç dönüşmüyor. edge-tts ücretsiz ve
    // KELİME DÜZEYİ zaman veriyor — GenAIPro'nun mikro-SRT'siyle aynı şekil, yani
    // pipeline'ın ayrıştırıcıları (kelimeZamanlariSrtden / mikroSrtToNormalSrt) değişmeden
    // çalışıyor ve active_word altyazı modu da test edilebiliyor.
    if (req.method === "POST" && url === "/tts") {
      const veri = await jsonOku(req);
      const metin = String(veri.metin || "").trim();
      const sesAdi = String(veri.ses || "tr-TR-AhmetNeural").trim();
      if (!metin) throw new Error("tts: metin boş");
      if (!/^[a-zA-Z]{2}-[a-zA-Z]{2,3}-[A-Za-z]+$/.test(sesAdi)) throw new Error("tts: ses adı geçersiz");
      const id = crypto.randomBytes(16).toString("hex");
      const dizin = path.join(YUKLEME_DIR, "tts");
      fs.mkdirSync(dizin, { recursive: true });
      const metinYolu = path.join(dizin, id + ".txt");
      const sesYolu = path.join(dizin, id + ".mp3");
      const srtYolu = path.join(dizin, id + ".srt");
      fs.writeFileSync(metinYolu, metin, "utf8");
      const cikti = await pythonCalistir([path.join(__dirname, "tts_yerel.py"), metinYolu, sesYolu, srtYolu, sesAdi]);
      let ozet;
      // Script tek satirlik JSON basiyor; kacis dizisi kullanmadan son { isaretinden
      // itibaren okumak hem basit hem de olasi uyari satirlarina dayanikli.
      const ham = String(cikti).trim();
      try { ozet = JSON.parse(ham.slice(ham.lastIndexOf("{"))); }
      catch (e) { throw new Error("tts: script çıktısı okunamadı — " + String(cikti).slice(0, 200)); }
      if (!ozet.ok) throw new Error("tts: " + (ozet.hata || "bilinmeyen hata"));
      try { fs.unlinkSync(metinYolu); } catch (e) {}
      // Ses GÖVDEDE base64 olarak dönüyor, ayrı bir .mp3 URL'i olarak DEĞİL. Sebebi somut:
      // indirme yöneticileri (IDM vb.) tarayıcının .mp3 isteklerini kapıyor ve eklentinin
      // fetch'i sesi hiç alamıyor — üretimde tam bu oldu. Gövdede taşımak o katmanı
      // tamamen aradan çıkarıyor. URL ucu yine duruyor (elle dinlemek/onarım için).
      cevap(res, 200, {
        ok: true,
        url: "http://127.0.0.1:" + PORT + "/tts/" + id + ".mp3",
        sesB64: fs.readFileSync(sesYolu).toString("base64"),
        srt: fs.readFileSync(srtYolu, "utf8"),
        sure: ozet.sure,
        kelime: ozet.kelime,
      });
      return;
    }
    // Ses dosyası ayrı uçtan servis ediliyor: eklenti onu mevcut blobIndir yoluyla çekip
    // IndexedDB'ye yazıyor, yani montaj tarafında hiçbir şey değişmiyor.
    {
      const t = url.match(/^\/tts\/([a-f0-9]{32})\.mp3$/);
      if (req.method === "GET" && t) {
        const yol = path.join(YUKLEME_DIR, "tts", t[1] + ".mp3");
        if (!fs.existsSync(yol)) { cevap(res, 404, { ok: false, hata: "ses bulunamadı" }); return; }
        res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
        fs.createReadStream(yol).pipe(res);
        return;
      }
    }

    // --- Kanıt doğrulama ---------------------------------------------------
    // Modelin BULDUĞU aday kaynakların gerçekten var olup olmadığını burada belirliyoruz.
    // URL'ler model üretimi olduğu için evidence.js SSRF denetimini her hop'ta uyguluyor;
    // bu uç o denetimi ASLA atlamamalı (bkz. ffmpeg-helper/evidence.js tehdit modeli).
    if (req.method === "POST" && url === "/evidence/dogrula") {
      const veri = await jsonOku(req);
      const adaylar = Array.isArray(veri.adaylar) ? veri.adaylar : [];
      if (!adaylar.length) throw new Error("doğrulanacak aday yok");
      if (adaylar.length > 25) throw new Error("aday sayısı sınırı aşıldı (en çok 25)");
      const sonuclar = await evidenceDogrulayici.hepsiniDogrula(adaylar);
      const gecen = sonuclar.filter((s) => s.ok).length;
      console.log("[evidence] " + gecen + "/" + sonuclar.length + " aday doğrulandı");
      cevap(res, 200, { ok: true, sonuclar });
      return;
    }

    // --- Kanal profilleri
    // --- Kanal profilleri ---
    // Rota eşleşmesi İSTEĞE ÖZEL olmalı: `let` olmadan (2026-10-15 FFmpeg temizliğinde bildirim
    // silinmişti) sloppy modda örtük GLOBAL oluyordu; await'ten sonra m[1] okuyan rotalar
    // eşzamanlı başka bir isteğin eşleşmesini görebilirdi.
    let m;
    // Ayarların ASIL KAYNAĞI disk; chrome.storage yalnızca son başarılı okumanın önbelleği.
    // Bu uçlar olmadan uzantı önbellekle çalışmaya devam eder (ayarsız kalmaz), o turda
    // iş arşivine kayıt düşmez.
    if (req.method === "GET" && url === "/kanal") {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      cevap(res, 200, { ok: true, kanallar: kanal.liste(REPO_KOK), kok: kanal.kok(REPO_KOK) });
      return;
    }

    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      // Okuma hatası (elle düzenlenmiş bozuk JSON) SESSİZCE boş ayar dönmemeli: uzantı
      // bunu "ayarlarım silinmiş" sanıp önbelleği ezerdi. 422 ile hata metnini geçiriyoruz.
      let ayarlar;
      try { ayarlar = kanal.oku(REPO_KOK, m[1]); }
      catch (e) { cevap(res, 422, { ok: false, hata: "kanal profili okunamadı: " + e.message }); return; }
      cevap(res, 200, { ok: true, kanal: m[1], ayarlar, dizin: kanal.kanalDizin(REPO_KOK, m[1]) });
      return;
    }

    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      kanal.yaz(REPO_KOK, m[1], veri.ayarlar || {});
      cevap(res, 200, { ok: true, dizin: kanal.kanalDizin(REPO_KOK, m[1]) });
      return;
    }

    // İş arşivi: "hangi kanaldan ne girdi ne çıktı". Aşama sırasını bilen taraf uzantı
    // olduğu için dosya adını o veriyor (01-konu.json, 02-senaryo.txt ...).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      const yol = kanal.isYaz(REPO_KOK, m[1], veri.is, veri.dosya, veri.icerik);
      cevap(res, 200, { ok: true, yol });
      return;
    }

    // Görsel onayı için kareler iş klasörüne (Claude Code görsün diye; bkz. kanal.isGorselYolu).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is-gorsel$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const q = new URL(req.url, "http://x").searchParams;
      const hedef = kanal.isGorselYolu(REPO_KOK, m[1], q.get("is"), q.get("ad"));
      fs.mkdirSync(path.dirname(hedef), { recursive: true });
      await akisiDosyayaYaz(req, hedef);
      cevap(res, 200, { ok: true, yol: hedef });
      return;
    }

    // Konu seçilince geçici "<tarih>_is" klasörü sabit ada taşınır (bkz. kanal.isKlasoruTasi).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is-tasi$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      cevap(res, 200, { ok: true, ...kanal.isKlasoruTasi(REPO_KOK, m[1], veri.eski, veri.yeni) });
      return;
    }

    // İş geçmişi diskten (konu tekrar kontrolü, başlık kalıbı sınırı; bkz. kanal.gecmisOku).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/gecmis$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      cevap(res, 200, { ok: true, isler: kanal.gecmisOku(REPO_KOK, m[1]) });
      return;
    }
    // Arşivlenmiş işin kelime zamanları (analiz: tutma düşüşünü cümleye eşlemek için).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is-kelime$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const q = new URL(req.url, "http://x").searchParams;
      cevap(res, 200, { ok: true, kelimeZamanlari: kanal.isKelimeZamanlariOku(REPO_KOK, m[1], q.get("is")) });
      return;
    }

    // Claude Code'un iş klasörlerine bıraktığı düzenleme dosyaları (bkz. kanal.js).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/duzenlemeler$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      cevap(res, 200, { ok: true, duzenlemeler: kanal.duzenlemeleriListele(REPO_KOK, m[1]) });
      return;
    }
    // Görsel içe aktarma: iş klasörünün ice-aktar/ alt klasöründen tek görsel (bkz. kanal.iceAktarOku).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/ice-aktar$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      try { cevap(res, 200, { ok: true, ...kanal.iceAktarOku(REPO_KOK, m[1], veri.is, { no: veri.no, ad: veri.ad }) }); }
      catch (e) { cevap(res, 400, { ok: false, hata: String((e && e.message) || e) }); }
      return;
    }
    // Dışarıdan alınan seslendirme (2026-11-09): iş klasöründeki harici-ses.* dosyası senaryoya
    // faster-whisper ile kelime kelime hizalanır (ses_hizala.py, ~/.ytp-whisper Python 3.12 ortamı).
    // Dosya yoksa { yok: true }: seslendirme adımı normal GenAIPro yoluna devam eder.
    // Hizalama ~10–20 dk sürebilir; sonuç harici-ses.srt olarak önbelleğe yazılır.
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/harici-ses$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      try {
        const sesYolu = kanal.hariciSesYolu(REPO_KOK, m[1], veri.is);
        if (!sesYolu) { cevap(res, 200, { ok: true, yok: true }); return; }
        const metin = String(veri.metin || "").trim();
        if (!metin) throw new Error("harici ses: senaryo metni boş");
        const dil = /^[a-z]{2}$/.test(String(veri.dil || "")) ? veri.dil : "en";
        const klasor = path.dirname(sesYolu);
        const srtYolu = path.join(klasor, "harici-ses.srt");
        const ozetYolu = path.join(klasor, "harici-ses.ozet.json");
        const metinYolu = path.join(klasor, "harici-ses.metin.txt");
        const metinAyni = fs.existsSync(metinYolu) && fs.readFileSync(metinYolu, "utf8") === metin;
        const taze = metinAyni && fs.existsSync(srtYolu) && fs.existsSync(ozetYolu)
          && fs.statSync(srtYolu).mtimeMs > fs.statSync(sesYolu).mtimeMs;
        let ozet;
        if (taze) ozet = JSON.parse(fs.readFileSync(ozetYolu, "utf8"));
        else {
          fs.writeFileSync(metinYolu, metin, "utf8");
          const py = path.join(os.homedir(), ".ytp-whisper", "Scripts", "python.exe");
          if (!fs.existsSync(py)) throw new Error("harici ses: " + py + " yok (Python 3.12 + faster-whisper ortamı)");
          const cikti = await new Promise((resolve, reject) => {
            const p = spawn(py, ["-I", path.join(__dirname, "ses_hizala.py"), sesYolu, metinYolu, srtYolu, dil, "small"], { windowsHide: true });
            let out = "", err = "";
            const z = setTimeout(() => { try { p.kill(); } catch (e) {} reject(new Error("harici ses: 40 dakikada bitmedi")); }, 40 * 60 * 1000);
            p.stdout.on("data", (d) => { out += d; });
            p.stderr.on("data", (d) => { err += d; });
            p.on("error", (e) => { clearTimeout(z); reject(e); });
            p.on("close", (kod) => { clearTimeout(z); kod === 0 ? resolve(out) : reject(new Error("harici ses: hizalama çıkış " + kod + " — " + (err || out).slice(-300))); });
          });
          const ham = String(cikti).trim();
          ozet = JSON.parse(ham.slice(ham.lastIndexOf("{")));
          if (!ozet.ok) throw new Error("harici ses: " + (ozet.hata || "hizalama başarısız"));
          fs.writeFileSync(ozetYolu, JSON.stringify(ozet), "utf8");
        }
        // Montaj mp3 bekliyor; mp3 değilse çevir.
        let mp3 = sesYolu;
        if (!/\.(mp3|mpeg)$/i.test(sesYolu)) {
          mp3 = path.join(klasor, "harici-ses.donusum.mp3");
          await new Promise((resolve, reject) => {
            const c = spawn("ffmpeg", ["-y", "-v", "error", "-i", sesYolu, "-codec:a", "libmp3lame", "-b:a", "192k", mp3], { windowsHide: true });
            c.on("error", reject); c.on("close", (k) => (k === 0 ? resolve() : reject(new Error("harici ses: mp3 dönüşümü " + k))));
          });
        }
        console.log("[harici-ses] " + m[1] + "/" + veri.is + " · " + ozet.kelime + " kelime · eşleşme " + ozet.eslesme + (taze ? " (önbellek)" : ""));
        cevap(res, 200, { ok: true, sesB64: fs.readFileSync(mp3).toString("base64"), srt: fs.readFileSync(srtYolu, "utf8"),
          sure: ozet.sure, kelime: ozet.kelime, eslesme: ozet.eslesme, dosya: path.basename(sesYolu) });
      } catch (e) { cevap(res, 400, { ok: false, hata: String((e && e.message) || e) }); }
      return;
    }
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/duzenleme-sonuc$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      const ad = kanal.duzenlemeSonucuYaz(REPO_KOK, m[1], veri.is, veri.durum, veri.mesaj, veri.mtimeMs);
      cevap(res, 200, { ok: true, ad });
      return;
    }

    // API anahtarları (kanallar/<kanal>/secrets/anahtarlar.json). CORS başlığı GÖNDERİLMEZ: uzantı
    // host_permissions ile CORS'a takılmıyor; başka her origin'in tarayıcıda cevabı okuması engellenir.
    // Yalnız POST: uzantı service worker'ı GET isteğinde Origin başlığı GÖNDERMİYOR (ölçüldü
    // 2026-10-22: /session GET'leri Origin'siz geldi; host izni olan uzantı isteği CORS sayılmıyor,
    // Fetch kuralı Origin'i GET'te yalnız CORS modunda ekliyor). POST'ta Origin her zaman eklenir.
    // Gövde: { islem: "oku" } ya da { islem: "yaz", anahtarlar: {...} }.
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/anahtarlar$/);
    if (m) {
      for (const h of ["Access-Control-Allow-Origin", "Access-Control-Allow-Methods", "Access-Control-Allow-Headers", "Access-Control-Allow-Private-Network", "Vary"]) res.removeHeader(h);
      if (req.method !== "POST") { cevap(res, 405, { ok: false, hata: "yalnız POST" }); return; }
      if (!anahtarYetkili(req)) {
        // Tanı (değer değil): neden reddedildiği konsolda görünsün.
        console.log("[anahtar] istek reddedildi: Origin=" + (req.headers.origin ? String(req.headers.origin) : "YOK")
          + ", jeton=" + (tokenGecerli(req) ? "geçerli" : "geçersiz") + ", kabul edilen: " + [...ANAHTAR_ORIGINLERI].join(" "));
        cevap(res, 403, { ok: false, hata: "yalnız bu kurulumun uzantı kimliği + oturum jetonu" });
        return;
      }
      const veri = await jsonOku(req);
      if (veri.islem === "oku") { cevap(res, 200, { ok: true, ...kanal.anahtarlarOku(REPO_KOK, m[1]) }); return; }
      if (veri.islem !== "yaz") { cevap(res, 400, { ok: false, hata: "islem: oku | yaz" }); return; }
      const kayit = kanal.anahtarlarYaz(REPO_KOK, m[1], veri.anahtarlar || {});
      console.log("[anahtar] " + m[1] + ": diske yazıldı (" + Object.keys(kayit).join(", ") + ")");
      // Değer YAZILMAZ: yalnız hangi grupların dolu olduğu.
      cevap(res, 200, { ok: true, gruplar: Object.keys(kayit) });
      return;
    }

    // Aktif kanalın stil referansı. Görsel kanal varlığı extension içine gömülmez; kanal
    // değişince promptlar ve referans görsel aynı klasörden gelir.
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/referans\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,80})$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const ref = kanal.referansOku(REPO_KOK, m[1], m[2]);
      if (!ref) { cevap(res, 200, { ok: true, var: false }); return; }
      cevap(res, 200, { ok: true, var: true, ...ref });
      return;
    }

    // Üretici uçları hem uzantıya (oturum anahtarı) hem Claude Code MCP sürecine (köprü anahtarı) açık.
    {
      const mcpMi = (q) => !q.headers.origin && mcpKopruModul.anahtarGecerli(q, MCP_ANAHTAR);
      if (await uretici.rota(req, res, url, {
        jsonOku, cevap, akisiDosyayaYaz, mcpMi,
        yetkili: (q) => mcpMi(q) || (!(q.headers.origin && !origin) && tokenGecerli(q)),
      })) return;
      if (await yerelTts.rota(req, res, url, {
        jsonOku, cevap,
        yetkili: (q) => mcpMi(q) || (!(q.headers.origin && !origin) && tokenGecerli(q)),
      })) return;
    }

    if (await mcpKopruModul.rota(req, res, url, {
      kopru: mcpKopru, mcpAnahtar: MCP_ANAHTAR, jsonOku, cevap,
      // Uzantının MCP'ye döndürdüğü her sonuçta diskteki anahtar değerleri maskelenir.
      gizliler: () => { try { return kanal.gizliDegerler(REPO_KOK); } catch (e) { return []; } },
      uzantiYetkili: (q) => !(q.headers.origin && !origin) && tokenGecerli(q),
    })) return;

    cevap(res, 404, { ok: false, hata: "bilinmeyen uç" });
  } catch (e) {
    console.error("[hata]", e.message);
    if (!res.headersSent && !res.destroyed) cevap(res, 500, { ok: false, hata: String((e && e.message) || e) });
  }
});

sunucu.on("error", (e) => {
  console.error("Sunucu başlatılamadı:", e.message);
  process.exitCode = 1;
});

if (require.main === module) {
  sunucu.listen(PORT, "127.0.0.1", async () => {
    eskiYuklemeleriTemizle();
    const surum = await ffmpegSurum();
    console.log("YT Pipeline FFmpeg yardımcısı → http://127.0.0.1:" + PORT);
    console.log("Güvenlik: " + (bagliOrigin || "ilk chrome-extension origin'ine kilitlenecek") + " + geçici Bearer token");
    console.log("Çıktı klasörü: " + CIKTI_DIR);
    console.log(surum ? ("FFmpeg: " + surum) : "⚠️ FFmpeg BULUNAMADI — winget install Gyan.FFmpeg");
    try {
      const dosya = mcpKopruModul.anahtarDosyasiYaz(REPO_KOK, PORT, MCP_ANAHTAR);
      console.log("Claude Code köprüsü hazır → " + dosya);
    } catch (e) { console.log("⚠️ Claude Code köprü anahtarı yazılamadı: " + e.message); }
  });

  setInterval(eskiYuklemeleriTemizle, 60 * 60 * 1000).unref();
}

module.exports = {
  sayiSinirla, ayarlariSinirla,
  altyaziStilDegerleri,
  izinliOrigin, tokenGecerli, hostGecerli,
  _test: {
    token: () => TOKEN,
    bagliOriginAl: () => bagliOrigin,
    bagliOriginKur: (v) => { bagliOrigin = v; },
    katiOrigin: () => KATI_ORIGIN,
    yuklemeDir: () => YUKLEME_DIR,
    eskiYuklemeleriTemizle,
    srtParse,
    noktalamaSkoru,
    kandidatKesimler,
    kelimeSay,
    timingPlani,
    scenePlanSureleri,
    scenePlanGecerli,
    scenePlanRedSebebi,
    TIMING_SOURCE,
    srtSceneTiming,
    TIMING_REV
  }
};
