// Kod tabanlı video üreticileri (Remotion, three.js, Blender…) için GENEL katman.
//
// Bir kanal görüntüsünü KODLA üretiyorsa ayarlar.json'ında
//     "uretici": { "proje": "pilot-animasyon", "secenekler": { … } }
// yazar. Proje klasöründeki uretici.json bir "üretici paketi"ni tanımlar: hangi komut taslağı
// plana derler, hangisi planı videoya çevirir. Bu modül paketin içini BİLMEZ; yalnız komutları
// çalıştırır, sesi birleştirir ve çıkan videoyu tarar. Yeni bir motor (Blender betiği, başka bir
// Remotion projesi) eklemek = yeni bir klasör + uretici.json; burada kod değişmez.
//
// Paket sözleşmesi (uretici.json):
//   ad, motor                     bilgi
//   katalog                       LLM'e verilecek sahne sözlüğü (proje içi yol, metin)
//   video {genislik,yukseklik,fps,sesli}   beklenen çıktı; sesli:true ise ses birleştirilmez
//   komutlar.derle   (ops.)       taslak + zamanlama → plan.  Son stdout satırı: SONUC {ok,hatalar,uyarilar,ozet}
//   komutlar.render  (zorunlu)    plan → video.  İlerleme: "ILERLEME 0.42" satırları
//   komutlar.kare    (ops.)       plan + saniye → tek kare
//   komutlar.kontrol (ops.)       paketin kendini sınaması.  Son satır: SONUC {…}
//   tarama {kareSaniye,sutun,satir,kareGenislik,donmaSn}
//   Yer tutucular: {taslak} {zamanlama} {secenekler} {plan} {video} {kare} {saniye}
//                   {profil} {genislik} {yukseklik} {fps} {ao} {crf} {es}
//   "node" → yardımcıyı çalıştıran node; kabuk kullanılmaz (yolda boşluk olabilir).
//   özet.sesGecikme (sn) ve özet.sesBosluklari [{t,sure}] verilirse ses birleştirilirken uygulanır.
//   tanim.sesEfektleri {ad:"proje/içi.wav"}; plan sahnelerindeki sfx [{t,tur,ses}] anlatıma ölçülü biçimde karıştırılır.
//
// Uçlar (uzantının oturum anahtarı YA DA MCP anahtarı ile):
//   GET  /uretici/kanal/<kanal>              paket bilgisi + katalog metni
//   POST /uretici/kanal/<kanal>/kontrol      kurulum sınaması (baştan sona)
//   POST /uretici/is/<id>/derle              {kanal, taslak, zamanlama} → {ok:true, derleme:{ok,hatalar,uyarilar,ozet}}
//   POST /uretici/is/<id>/ses?uzanti=mp3     ham ses gövdesi
//   POST /uretici/is/<id>/baslat             {kanal, dosyaAdi, isKlasor}  → render + ses + tarama (arka planda)
//   GET  /uretici/is/<id>/durum
//   POST /uretici/is/<id>/iptal
//   POST /uretici/is/<id>/tara               biten videoyu yeniden tara
//   POST /uretici/is/<id>/kare               {saniye, kaynak: "video" | "plan", kanal}
//   POST /uretici/tara                       {video, cikti?, beklenen?}  herhangi bir video dosyası (yalnız MCP)

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { AsyncLocalStorage } = require("async_hooks");
const { randomUUID, createHash } = require("crypto");
const kanal = require("./kanal.js");
const politika = require("./uretici-politika.cjs");

const IS_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{2,80}$/;
const KANAL_AD = /^[a-z0-9][a-z0-9._-]{0,64}$/;
const VIDEO_UZANTI = /\.(mp4|mov|mkv|webm|m4v)$/i;
const SES_UZANTI = /^(mp3|wav|m4a|aac|ogg|flac|mpeg)$/i;
const CALISAN_ASAMALAR = new Set(["render", "ses", "tarama"]);

const TARAMA_VARSAYILAN = { kareSaniye: 3, sutun: 4, satir: 6, kareGenislik: 480, donmaSn: 5, hedefLufs: -15 };
const STORYBOARD_QC_VARSAYILAN = {
  etkin: false,
  ornekler: [0.15, 0.5, 0.85],
  kareGenislik: 320,
  guvenliAlanlar: [],
  kurallar: ["etiket_cakismasi", "altyazi_guvenli_alani", "capa_gorunurlugu", "metin_tasmasi", "kamera_geometrisi"],
};

/**
 * Motor ve kanal bağımsız storyboard örnekleri. `sinirlar` yalnız zaman eksenidir;
 * Remotion, Blender veya başka bir üreticinin plan biçimini bilmez.
 */
function storyboardQcAyari(ayar = {}) {
  const girdi = ayar && typeof ayar === "object" ? ayar : {};
  const oranlar = Array.isArray(girdi.ornekler) ? girdi.ornekler.map(Number).filter((x) => Number.isFinite(x) && x > 0 && x < 1).slice(0, 5) : [];
  const alanlar = Array.isArray(girdi.guvenliAlanlar) ? girdi.guvenliAlanlar.filter((x) => x && typeof x === "object").map((x) => ({
    ad: String(x.ad || "alan").slice(0, 40),
    x: Math.max(0, Math.min(1, Number(x.x) || 0)), y: Math.max(0, Math.min(1, Number(x.y) || 0)),
    w: Math.max(0, Math.min(1, Number(x.w) || 0)), h: Math.max(0, Math.min(1, Number(x.h) || 0)),
  })).filter((x) => x.w > 0 && x.h > 0) : [];
  return {
    etkin: girdi.etkin === true,
    ornekler: oranlar.length ? oranlar : STORYBOARD_QC_VARSAYILAN.ornekler,
    kareGenislik: Math.max(160, Math.min(640, Math.round(Number(girdi.kareGenislik) || STORYBOARD_QC_VARSAYILAN.kareGenislik))),
    guvenliAlanlar: alanlar,
    kurallar: Array.isArray(girdi.kurallar) ? girdi.kurallar.map(String).filter(Boolean).slice(0, 20) : STORYBOARD_QC_VARSAYILAN.kurallar,
  };
}

function storyboardKareleri(sinirlar, ayar = {}) {
  const a = storyboardQcAyari(ayar);
  if (!a.etkin || !Array.isArray(sinirlar)) return [];
  return sinirlar.filter((s) => s && Number.isFinite(Number(s.bas)) && Number.isFinite(Number(s.bit)) && Number(s.bit) > Number(s.bas)).flatMap((s, i) => {
    const bas = Number(s.bas), bit = Number(s.bit), sure = bit - bas;
    return a.ornekler.map((oran, j) => ({
      sahne: Number.isInteger(s.i) ? s.i : i,
      tip: s.tip == null ? null : String(s.tip),
      ornek: j,
      oran,
      t: +(bas + sure * oran).toFixed(3),
    }));
  });
}

function renderProfili(paket, ad = "final") {
  const tanim = paket.tanim || {};
  const taban = tanim.video || {};
  const profiller = tanim.renderProfilleri || {};
  const paketProfil = profiller[ad] || (ad === "final" ? {} : null);
  if (!paketProfil) throw new Error(`üretici paketinde render profili yok: ${ad}`);
  // Aynı motor/paket başka kanalda farklı tuval, güvenli alan veya QC kuralıyla kullanılabilir.
  // Kanal ayarı yalnız açıkça verdiği alanları ezer; paket taşınabilir varsayılan olarak kalır.
  const kanalSecenek = paket.secenekler || {};
  const kanalProfil = kanalSecenek.renderProfilleri && kanalSecenek.renderProfilleri[ad] || {};
  const secilen = Object.assign({}, paketProfil, kanalProfil);
  return {
    ad,
    genislik: Number(secilen.genislik) || Number(taban.genislik) || 1920,
    yukseklik: Number(secilen.yukseklik) || Number(taban.yukseklik) || 1080,
    fps: Number(secilen.fps) || Number(taban.fps) || 30,
    ao: String(secilen.ao || "ultra"),
    crf: Math.min(40, Math.max(0, Number(secilen.crf) || 18)),
    es: Math.max(0, Math.round(Number(secilen.es) || 0)),
    sesli: secilen.sesli === undefined ? !!taban.sesli : !!secilen.sesli,
    // Bu profil temiz bitince arkada çizilmeye başlanacak profil (taslak → "final"). Bkz. onIsit.
    sonraOnIsit: typeof secilen.sonraOnIsit === "string" && secilen.sonraOnIsit ? secilen.sonraOnIsit : null,
    tarama: Object.assign({}, tanim.tarama || {}, paketProfil.tarama || {}, kanalSecenek.tarama || {}, kanalProfil.tarama || {}),
  };
}

function sonucSatiri(stdout) {
  const satirlar = String(stdout || "").split(/\r?\n/);
  for (let i = satirlar.length - 1; i >= 0; i--) {
    if (satirlar[i].startsWith("SONUC ")) {
      try { return JSON.parse(satirlar[i].slice(6)); } catch (e) { return null; }
    }
  }
  return null;
}

// ---------------------------------------------------------------- ses birleştirme
// gecikme: sesin başına eklenecek boşluk (sn). bosluklar: ses dosyasındaki t anına `sure` sn sessizlik ekle.
function sesFiltresi({ gecikme = 0, bosluklar = [], hedefLufs = -15, normalize = true } = {}) {
  const b = (bosluklar || []).filter((x) => x && x.sure > 0.01 && x.t >= 0).sort((a, c) => a.t - c.t);
  const bicim = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  let zincir;
  if (!b.length) zincir = `[1:a]${bicim}[c]`;
  else {
    const n = b.length;
    const parca = [`[1:a]${bicim},asplit=${n + 1}${Array.from({ length: n + 1 }, (_, i) => `[s${i}]`).join("")}`];
    const sira = [];
    for (let i = 0; i <= n; i++) {
      const bas = i === 0 ? 0 : b[i - 1].t;
      const bit = i < n ? `:end=${b[i].t}` : "";
      parca.push(`[s${i}]atrim=start=${bas}${bit},asetpts=PTS-STARTPTS[p${i}]`);
      sira.push(`[p${i}]`);
      if (i < n) {
        parca.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${b[i].sure},aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[z${i}]`);
        sira.push(`[z${i}]`);
      }
    }
    parca.push(`${sira.join("")}concat=n=${sira.length}:v=0:a=1[c]`);
    zincir = parca.join(";");
  }
  const ms = Math.round(gecikme * 1000);
  const son = [ms > 0 ? `adelay=${ms}:all=1` : null, "apad", normalize ? `loudnorm=I=${hedefLufs}:TP=-1.5:LRA=11` : null, "aresample=48000"].filter(Boolean).join(",");
  return `${zincir};[c]${son}[o]`;
}

function sesMiksFiltresi({ gecikme = 0, bosluklar = [], hedefLufs = -15, normalize = true, efektler = [] } = {}) {
  const taban = sesFiltresi({ gecikme, bosluklar, hedefLufs, normalize });
  if (!efektler.length) return { filtre: taban, cikti: "[o]" };
  const parca = [taban];
  const girisler = ["[o]"];
  efektler.forEach((e, i) => {
    const ms = Math.max(0, Math.round((Number(e.t) || 0) * 1000));
    const ses = Math.max(0.05, Math.min(0.5, Number(e.ses) || 0.16));
    parca.push(`[${i + 2}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${ses},adelay=${ms}:all=1[fx${i}]`);
    girisler.push(`[fx${i}]`);
  });
  parca.push(`${girisler.join("")}amix=inputs=${girisler.length}:duration=first:normalize=0:dropout_transition=0,alimiter=limit=0.95[aout]`);
  return { filtre: parca.join(";"), cikti: "[aout]" };
}

// ---------------------------------------------------------------- tarama çözümleyicileri
/** metadata=print çıktısı → kare başına {t, YAVG, YMIN, YMAX}. */
function kareOlcumleri(stdout) {
  const kareler = new Map();
  let t = null;
  for (const satir of String(stdout || "").split(/\r?\n/)) {
    const k = satir.match(/^frame:\s*\d+\s+pts:\s*-?\d+\s+pts_time:(\d+(?:\.\d+)?)\s*$/);
    if (k) { t = Number(k[1]); continue; }
    if (/pts_time/.test(satir)) { t = null; continue; } // bozuk satır: sonraki değerler bir kareye yazılmaz
    const m = satir.match(/^lavfi\.signalstats\.(YAVG|YMIN|YMAX)=(\d+(?:\.\d+)?)\s*$/);
    if (m && t !== null) {
      const anahtar = t.toFixed(4);
      const o = kareler.get(anahtar) || { t };
      o[m[1]] = Number(m[2]);
      kareler.set(anahtar, o);
    }
  }
  return [...kareler.values()].sort((a, b) => a.t - b.t);
}

function kareKapsamiTam(p, kareler) {
  const son = kareler[kareler.length - 1];
  return !!son && p.fps > 0 && p.sure > 0 && kareler[0].t <= 1 / p.fps
    && kareler.length >= Math.max(1, Math.floor(p.sure * p.fps) - 2)
    && son.t >= p.sure - Math.max(0.1, 2 / p.fps)
    && kareler.every(k => [k.t, k.YAVG, k.YMIN, k.YMAX].every(Number.isFinite));
}

/** Tek karelik parlama/kararma: kare iki komşusundan da belirgin farklı, komşular birbirine yakın. */
function parlamaBul(kareler, esik = 22) {
  const cikti = [];
  for (let i = 1; i < kareler.length - 1; i++) {
    const a = kareler[i - 1].YAVG, b = kareler[i].YAVG, c = kareler[i + 1].YAVG;
    if (a === undefined || b === undefined || c === undefined || !Number.isFinite(kareler[i].t)) continue;
    if (Math.abs(b - a) > esik && Math.abs(b - c) > esik && Math.abs(a - c) < 6 && Math.sign(b - a) === Math.sign(b - c)) {
      cikti.push({ t: kareler[i].t, fark: Math.round(b - a) });
    }
  }
  return cikti;
}

/** Düz (boş) görüntü aralıkları: karenin en koyu ve en açık pikseli arasındaki fark çok dar (tek renk). */
function bosAraliklar(kareler, enAzSn = 0.7, yayilim = 16) {
  const cikti = [];
  let bas = null, son = null;
  const kapat = () => {
    if (bas !== null && son - bas >= enAzSn) cikti.push({ bas, bit: son, sure: +(son - bas).toFixed(2) });
    bas = null;
  };
  for (const k of kareler) {
    const duz = k.YMIN !== undefined && k.YMAX !== undefined && k.YMAX - k.YMIN <= yayilim;
    if (duz) { if (bas === null) bas = k.t; son = k.t; } else kapat();
  }
  kapat();
  return cikti;
}

function stderrCoz(stderr, sure) {
  const metin = String(stderr || "");
  const siyah = [...metin.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g)]
    .map((m) => ({ bas: Number(m[1]), bit: Number(m[2]), sure: Number(m[3]) }));
  const donma = [];
  let acik = null;
  for (const m of metin.matchAll(/freezedetect\.freeze_(start|end|duration):\s*([\d.]+)/g)) {
    if (m[1] === "start") acik = { bas: Number(m[2]) };
    else if (m[1] === "end" && acik) { acik.bit = Number(m[2]); acik.sure = +(acik.bit - acik.bas).toFixed(2); donma.push(acik); acik = null; }
  }
  if (acik && sure > acik.bas) donma.push({ bas: acik.bas, bit: sure, sure: +(sure - acik.bas).toFixed(2) });
  const sessizlik = [];
  let s = null;
  for (const m of metin.matchAll(/silence_(start|end):\s*(-?[\d.]+)/g)) {
    if (m[1] === "start") s = Math.max(0, Number(m[2]));
    else if (s !== null) { sessizlik.push({ bas: s, bit: Number(m[2]), sure: +(Number(m[2]) - s).toFixed(2) }); s = null; }
  }
  if (s !== null && sure > s) sessizlik.push({ bas: s, bit: sure, sure: +(sure - s).toFixed(2) });
  const ozet = metin.slice(metin.lastIndexOf("Summary:"));
  const lufs = metin.includes("Summary:") ? ozet.match(/I:\s+(-?[\d.]+)\s+LUFS/) : null;
  const tepe = metin.includes("Summary:") ? ozet.match(/Peak:\s+(-?[\d.]+)\s+dBFS/) : null;
  return { siyah, donma, sessizlik, lufs: lufs ? Number(lufs[1]) : null, tepe: tepe ? Number(tepe[1]) : null };
}

function yaziTipi() {
  const adaylar = process.platform === "win32"
    ? ["C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeui.ttf"]
    : ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/System/Library/Fonts/Helvetica.ttc", "/Library/Fonts/Arial.ttf"];
  return adaylar.find((a) => fs.existsSync(a)) || null;
}

/** Ölçümlerden hüküm: kritik (yayınlanamaz) ve uyarı (bak) listeleri. Saf işlev (test edilir). */
function hukumVer(olcum, beklenen = {}, ayar = {}) {
  const kritik = [], uyarilar = [];
  const sn = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  const aralik = (a) => `${sn(a.bas)}–${sn(a.bit)} (${a.sure} sn)`;
  if (!olcum.videoVar) { kritik.push("video akışı yok ya da dosya okunamadı"); return { kritik, uyarilar }; }
  if (beklenen.genislik && beklenen.yukseklik && (olcum.genislik !== beklenen.genislik || olcum.yukseklik !== beklenen.yukseklik)) {
    kritik.push(`çözünürlük ${olcum.genislik}×${olcum.yukseklik}; beklenen ${beklenen.genislik}×${beklenen.yukseklik}`);
  }
  if (beklenen.fps && olcum.fps && Math.abs(olcum.fps - beklenen.fps) > 0.5) kritik.push(`kare hızı ${olcum.fps}; beklenen ${beklenen.fps}`);
  if (beklenen.sure && Math.abs(olcum.sure - beklenen.sure) > 0.5) kritik.push(`süre ${olcum.sure.toFixed(2)} sn; plan ${beklenen.sure.toFixed(2)} sn (fark ${(olcum.sure - beklenen.sure).toFixed(2)})`);
  if (beklenen.ses !== false && !olcum.sesVar) kritik.push("ses akışı yok");
  for (const p of olcum.parlama || []) kritik.push(`${sn(p.t)} (${p.t.toFixed(2)} sn): tek karelik parlama/kararma (boş ya da bozuk kare)`);
  for (const a of olcum.bos || []) (a.sure >= 2.5 ? kritik : uyarilar).push(`boş (düz) görüntü ${aralik(a)}`);
  for (const a of olcum.siyah || []) (a.sure >= 2 ? kritik : uyarilar).push(`siyah görüntü ${aralik(a)}`);
  for (const a of olcum.donma || []) uyarilar.push(`görüntü ${aralik(a)} arasında hiç değişmiyor`);
  const sonPay = (olcum.sure || 0) - 6;
  for (const a of olcum.sessizlik || []) {
    if (a.bas >= sonPay) { if (a.sure > 7) uyarilar.push(`sonda ${a.sure} sn sessizlik`); continue; }
    if (a.sure >= 3.5) uyarilar.push(`sessizlik ${aralik(a)}`);
  }
  const hedef = ayar.hedefLufs ?? -15;
  if (olcum.sesVar && olcum.lufs !== null && olcum.lufs !== undefined) {
    if (olcum.lufs < -45) kritik.push(`ses neredeyse sessiz (${olcum.lufs} LUFS)`);
    else if (Math.abs(olcum.lufs - hedef) > 2.5) uyarilar.push(`ses yüksekliği ${olcum.lufs} LUFS; hedef ${hedef}`);
  }
  if (olcum.tepe !== null && olcum.tepe !== undefined && olcum.tepe > -0.3) uyarilar.push(`ses tepe değeri ${olcum.tepe} dBFS (kırpılma riski)`);
  return { kritik, uyarilar };
}

// ---------------------------------------------------------------- modül
const blenderIs = require("./blender-is.js");

function olustur({ repoKok, yuklemeDir, ciktiDir, ffmpeg = "ffmpeg", ffprobe = "ffprobe", gunluk = console.log }) {
  const aktif = new Map(); // isId → { surec, iptal }
  const surecBaglami = new AsyncLocalStorage();
  const yaziliyor = new Set();
  const blenderKuruluyor = new Set();
  // Blender render cache kökü paket ayarından (tanim.blender.cacheKok / secenekler.blender.cacheKok); yoksa üretim varsayılanı.
  const blenderCacheEnv = (paket) => { try { const c = blenderIs.ayar(paket).cacheKok; return c ? { YT_BLENDER_CACHE: c } : {}; } catch (e) { return {}; } };
  // Beklenen onay/durum uyuşmazlığı → 409; gerçek iç hata → 500.
  // Eksik iş dosyaları blender-is.js içinde açık 409'a çevrilir; çıplak ENOENT gerçek iç hatadır.
  const blenderHataKodu = (e) => (e && e.kod === 409) ? 409 : 500;
  // QC yapılan MP4'ün içerik imzası: kullanıcı onayı ve final yetkisi bu baytlara bağlanır.
  const dosyaSha = (p) => new Promise((ok, red) => { const h = createHash("sha256"); fs.createReadStream(p).on("data", (b) => h.update(b)).on("error", red).on("end", () => ok(h.digest("hex"))); });
  const kokDizin = path.join(yuklemeDir, "uretici");
  const dizin = (isId) => path.join(kokDizin, isId);
  const durumYolu = (isId) => path.join(dizin(isId), "durum.json");
  const renderCacheDizini = path.join(kokDizin, "_render-cache");

  function jsonOkuDosya(yol, yoksa = null) {
    try { return JSON.parse(fs.readFileSync(yol, "utf8").replace(/^\uFEFF/, "")); } catch (e) { return yoksa; }
  }
  function dosyaHash(yol) {
    const h = createHash("sha256");
    h.update(fs.readFileSync(yol));
    return h.digest("hex");
  }
  function videoPlanHash(yol) {
    const plan = jsonOkuDosya(yol, null);
    if (!plan) return dosyaHash(yol);
    for (const s of plan.sahneler || []) delete s.sfx;
    return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  }
  function paketKaynakHash(paket) {
    const h = createHash("sha256");
    const kok = path.resolve(paket.proje);
    const gez = (yol) => {
      const tam = path.resolve(yol);
      if (!(tam === kok || tam.startsWith(kok + path.sep)) || !fs.existsSync(tam)) throw new Error("cache kaynağı proje dışında ya da yok: " + yol);
      const st = fs.statSync(tam);
      if (st.isDirectory()) for (const ad of fs.readdirSync(tam).sort()) gez(path.join(tam, ad));
      else { h.update(path.relative(kok, tam)); h.update(fs.readFileSync(tam)); }
    };
    const acik = paket.tanim?.cacheDosyalari || [];
    const komutDosyalari = (paket.tanim?.komutlar?.render || []).filter((ad) => typeof ad === "string" && !ad.includes("{") && fs.existsSync(path.join(kok, ad)));
    const dosyalar = [...new Set([...acik, ...komutDosyalari])];
    for (const ad of dosyalar) gez(path.join(kok, ad));
    return dosyalar.length ? h.digest("hex") : String(paket.tanim?.surum || 0);
  }
  function renderCacheTemizle() {
    if (!fs.existsSync(renderCacheDizini)) return;
    const simdi = Date.now(), azamiYas = 45 * 24 * 60 * 60 * 1000, azamiBoyut = 20 * 1024 * 1024 * 1024;
    const dosyalar = fs.readdirSync(renderCacheDizini).map((ad) => {
      const yol = path.join(renderCacheDizini, ad);
      try { const s = fs.statSync(yol); return s.isFile() ? { yol, boyut: s.size, tarih: s.mtimeMs } : null; } catch (e) { return null; }
    }).filter(Boolean).sort((a, b) => a.tarih - b.tarih);
    let toplam = dosyalar.reduce((s, x) => s + x.boyut, 0);
    for (const x of dosyalar) if (simdi - x.tarih > azamiYas || toplam > azamiBoyut) {
      try { fs.rmSync(x.yol, { force: true }); toplam -= x.boyut; } catch (e) {}
    }
  }
  function sessizRenderCacheAnahtari(planYolu, paket, profil) {
    return createHash("sha256").update(JSON.stringify({
      plan: videoPlanHash(planYolu), profil,
      motor: paket.tanim?.motor || "", kaynak: paketKaynakHash(paket),
      komut: paket.tanim?.komutlar?.render || [],
    })).digest("hex");
  }
  async function cacheVideoGecerliMi(yol, profil) {
    if (!fs.existsSync(yol) || fs.statSync(yol).size < 1024) return false;
    const p = await probe(yol);
    return !!p && p.videoVar && p.genislik === profil.genislik && p.yukseklik === profil.yukseklik
      && Math.abs((p.fps || 0) - profil.fps) <= 0.5;
  }
  function durumOku(isId) { return jsonOkuDosya(durumYolu(isId), null); }
  function durumYaz(isId, yama) {
    const d = Object.assign({}, durumOku(isId) || {}, yama, { guncelleme: Date.now() });
    fs.mkdirSync(dizin(isId), { recursive: true });
    fs.writeFileSync(durumYolu(isId), JSON.stringify(d, null, 1));
    return d;
  }

  function paketCoz(kanalAd) {
    if (!KANAL_AD.test(String(kanalAd || ""))) throw new Error("kanal adı geçersiz");
    const ayar = kanal.oku(repoKok, kanalAd);
    const u = ayar.uretici;
    if (!u || typeof u.proje !== "string" || !u.proje.trim()) {
      throw new Error(`"${kanalAd}" kanalında üretici tanımlı değil (ayarlar.json → uretici.proje)`);
    }
    const proje = path.isAbsolute(u.proje) ? u.proje : path.join(repoKok, u.proje);
    const tanimYol = path.join(proje, "uretici.json");
    if (!fs.existsSync(tanimYol)) throw new Error(`üretici paketi bulunamadı: ${tanimYol}`);
    const tanim = jsonOkuDosya(tanimYol);
    if (!tanim || !tanim.komutlar || !Array.isArray(tanim.komutlar.render) || !tanim.komutlar.render.length) {
      throw new Error("uretici.json geçersiz: komutlar.render (dizi) gerekli");
    }
    for (const [ad, k] of Object.entries(tanim.komutlar)) {
      if (!Array.isArray(k) || !k.length || k.some((x) => typeof x !== "string")) throw new Error(`uretici.json: komutlar.${ad} metin dizisi olmalı`);
    }
    return { kanal: kanalAd, proje, tanim, secenekler: politika.secenekleriBirlestir(tanim, u.secenekler || {}), ayar };
  }

  function katalogOku(paket) {
    if (!paket.tanim.katalog) return "";
    const yol = path.resolve(paket.proje, paket.tanim.katalog);
    if (!yol.startsWith(path.resolve(paket.proje))) throw new Error("katalog proje klasörünün dışında");
    const metin = fs.existsSync(yol) ? fs.readFileSync(yol, "utf8") : "";
    const zorunlu = politika.katalogTalimat(paket.tanim);
    return zorunlu ? zorunlu + "\n" + metin + "\n" + zorunlu : metin + sozlukBolumu(paket);
  }

  // Paket bir anlatım–görsel sözlüğü tanımlıyorsa (uretici.json → gorselSozluk) sahne planını yazan modele
  // katalogun sonunda kısa bir tablo olarak verilir: anlatılan nesne → onu çizen sahne. Derleyici aynı
  // sözlükle uyarı üretir; model baştan bilirse uyarı turuna gerek kalmaz (2026-11-16).
  function sozlukBolumu(paket) {
    if (!paket.tanim.gorselSozluk) return "";
    const yol = path.resolve(paket.proje, paket.tanim.gorselSozluk);
    if (!yol.startsWith(path.resolve(paket.proje)) || !fs.existsSync(yol)) return "";
    // Sözlüğün yanında denetim modülü varsa onun okuyucusu: elle yazılan sözlük + nesne kütüphanesinin
    // kendi kelimeleri birleşik gelir (2026-11-16). Yoksa yalnız JSON.
    let s;
    try {
      const modul = path.join(path.dirname(yol), "gorsel-denetim.mjs");
      s = fs.existsSync(modul) ? require(modul).sozlukOku(yol) : JSON.parse(fs.readFileSync(yol, "utf8"));
    } catch (e) {
      try { s = JSON.parse(fs.readFileSync(yol, "utf8")); } catch (e2) { return ""; }
    }
    const satirlar = (s.nesneler || []).map((n) => `| ${(n.kelimeler || []).slice(0, 4).join(", ")} | ${(n.gosteren || []).join(" or ")} |`);
    const yok = (s.cizilemez || []).map((c) => (c.kelimeler || []).slice(0, 4).join(", "));
    const bas = [
      "", "", "## Narration words → picture", "",
      "When a sentence names one of these objects, the scene playing UNDER that sentence must draw it (\"type:key\" = that option set in p, \"type:key=value\" = set to that value). The compiler warns when it does not.",
      "", "| narration says | scene that draws it |", "|---|---|",
    ];
    const son = yok.length ? ["", "The kit currently cannot draw: " + yok.join("; ") + ". Never rewrite, soften or visually substitute the narration to hide this limitation. Report each missing capability in top-level kitIhtiyaclari so the kit can be extended before rendering."] : [];
    return [...bas, ...satirlar, ...son, ""].join("\n");
  }

  function komutCalistir(paket, ad, degiskenler, { sinirMs = 5 * 60 * 1000, satir = null, isId = null, surecAl = null, ekArg = [] } = {}) {
    return new Promise((resolve, reject) => {
      const kalip = paket.tanim.komutlar[ad];
      if (!kalip) { reject(new Error(`üretici paketinde "${ad}" komutu yok`)); return; }
      const args = kalip.map((a) => a.replace(/\{(\w+)\}/g, (hepsi, k) => (degiskenler[k] !== undefined ? String(degiskenler[k]) : hepsi)));
      const exe = args[0] === "node" ? process.execPath : args[0];
      let p;
      try {
        p = spawn(exe, [...args.slice(1), ...ekArg], { cwd: paket.proje, windowsHide: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"],
          env: Object.assign({}, process.env, { URETICI_KANAL: paket.kanal }, blenderCacheEnv(paket)) });
      } catch (e) { reject(new Error(`"${ad}" komutu başlatılamadı: ${e.message}`)); return; }
      if (isId) aktif.set(isId, Object.assign(aktif.get(isId) || {}, { surec: p }));
      if (surecAl) { try { surecAl(p); } catch (e) {} }
      let stdout = "", stderr = "", yarim = "", bitti = false;
      const zaman = setTimeout(() => { surecOldur(p); stderr += `\n[süre sınırı ${Math.round(sinirMs / 60000)} dk aşıldı]`; }, sinirMs);
      p.stdout.on("data", (v) => {
        const m = v.toString();
        if (stdout.length < 4 * 1024 * 1024) stdout += m;
        if (!satir) return;
        const parcalar = (yarim + m).split(/\r?\n/);
        yarim = parcalar.pop();
        for (const s of parcalar) { try { satir(s); } catch (e) {} }
      });
      p.stderr.on("data", (v) => { stderr = (stderr + v.toString()).slice(-12000); });
      p.on("error", (e) => { if (bitti) return; bitti = true; clearTimeout(zaman); reject(new Error(`"${ad}" komutu çalışmadı (${exe}): ${e.message}`)); });
      p.on("close", (kod) => { if (bitti) return; bitti = true; clearTimeout(zaman); resolve({ kod, stdout, stderr }); });
    });
  }

  function surecOldur(p) {
    if (!p || p.exitCode !== null) return;
    try {
      // Remotion alt süreçler (Chrome) açar; Windows'ta yalnız ebeveyni öldürmek onları yetim bırakır.
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      else { try { process.kill(-p.pid, "SIGKILL"); } catch (e) { p.kill("SIGKILL"); } }
    } catch (e) {}
  }

  function ffCalistir(exe, args, sinirMs = 30 * 60 * 1000) {
    return new Promise((resolve) => {
      const a = aktif.get(surecBaglami.getStore());
      if (a?.iptal) { resolve({ kod: -1, stdout: "", stderr: "iptal edildi" }); return; }
      let p;
      try { p = spawn(exe, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); }
      catch (e) { resolve({ kod: -1, stdout: "", stderr: String(e.message) }); return; }
      if (a) a.surec = p;
      const out = [], err = [];
      let errBoy = 0;
      const zaman = setTimeout(() => { try { p.kill("SIGKILL"); } catch (e) {} }, sinirMs);
      p.stdout.on("data", (v) => out.push(v));
      p.stderr.on("data", (v) => { if (errBoy < 24 * 1024 * 1024) { err.push(v); errBoy += v.length; } });
      p.on("error", (e) => { clearTimeout(zaman); resolve({ kod: -1, stdout: "", stderr: String(e.message) }); });
      p.on("close", (kod) => { clearTimeout(zaman); resolve({ kod, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") }); });
    });
  }

  async function probe(dosya) {
    const r = await ffCalistir(ffprobe, ["-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", dosya], 60000);
    if (r.kod !== 0) return null;
    try {
      const j = JSON.parse(r.stdout);
      const v = (j.streams || []).find((s) => s.codec_type === "video");
      const a = (j.streams || []).find((s) => s.codec_type === "audio");
      let fps = null;
      if (v && v.r_frame_rate) { const [x, y] = v.r_frame_rate.split("/").map(Number); fps = y ? +(x / y).toFixed(3) : x; }
      return { sure: Number(j.format && j.format.duration) || 0, videoVar: !!v, sesVar: !!a, genislik: v ? v.width : 0, yukseklik: v ? v.height : 0, fps };
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- video tarama (her video dosyası için)
  async function tara(video, { kontrolDir, beklenen = {}, ayar = {}, sinirlar = null } = {}) {
    const a = Object.assign({}, TARAMA_VARSAYILAN, ayar || {});
    fs.mkdirSync(kontrolDir, { recursive: true });
    for (const ad of fs.readdirSync(kontrolDir)) {
      if (/^(tabaka-\d+|ozet|storyboard|kare-[\d.]+)\.jpg$/.test(ad) || ad === "storyboard.json" || ad === "rapor.json") { try { fs.rmSync(path.join(kontrolDir, ad), { force: true }); } catch (e) {} }
    }
    const p = await probe(video);
    const olcum = Object.assign({ videoVar: false, sesVar: false, sure: 0 }, p || {});
    const rapor = { ok: false, tamamlandi: false, video, tarih: new Date().toISOString(), beklenen, olcum, kritik: [], uyarilar: [], tabakalar: [], ozetTabaka: null };
    if (!p || !p.videoVar) {
      Object.assign(rapor, hukumVer(olcum, beklenen, a));
      fs.writeFileSync(path.join(kontrolDir, "rapor.json"), JSON.stringify(rapor, null, 1));
      return rapor;
    }
    // 1. ölçüm geçişi: siyah, donma, kare parlaklıkları, sessizlik, ses yüksekliği
    const vf = `blackdetect=d=0.4:pix_th=0.08,freezedetect=n=0.002:d=${a.donmaSn},scale=160:90,signalstats,`
      // TEK yazıcı: üç ayrı metadata=print aynı stdout'a yazınca uzun videoda satırlar birbirine
      // karışıyordu ("pts_time:" yarım kalıyor, zaman NaN oluyordu; ölçüldü 2026-11-11, 17 dk video).
      + "metadata=print:file=-";
    const args = ["-hide_banner", "-nostats", "-v", "info", "-i", video, "-vf", vf,
      ...(p.sesVar ? ["-af", "silencedetect=n=-45dB:d=2,ebur128=peak=true"] : ["-an"]), "-f", "null", "-"];
    const r = await ffCalistir(ffmpeg, args);
    if (r.kod !== 0) rapor.kritik.push("ölçüm geçişi tamamlanamadı: " + r.stderr.slice(-300).replace(/\s+/g, " "));
    const kareler = kareOlcumleri(r.stdout);
    const kareKapsami = kareKapsamiTam(p, kareler);
    if (!kareKapsami) rapor.kritik.push("ölçüm bütün video karelerini kapsamıyor");
    Object.assign(olcum, stderrCoz(r.stderr, p.sure), { parlama: parlamaBul(kareler), bos: bosAraliklar(kareler), olculenKare: kareler.length });

    // 2. kontak tabakaları: videonun TAMAMI, saniyede kareSaniye kare, her karede zaman damgası
    const font = yaziTipi();
    const damga = font
      ? `,drawtext=fontfile='${font.replace(/:/g, "\\:")}':text='%{pts\\:hms}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`
      : "";
    const adet = a.sutun * a.satir;
    const t1 = await ffCalistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-i", video, "-an",
      "-vf", `fps=${a.kareSaniye},scale=${a.kareGenislik}:-2${damga},tile=${a.sutun}x${a.satir}`, "-q:v", "5", path.join(kontrolDir, "tabaka-%03d.jpg")]);
    if (t1.kod !== 0) rapor.kritik.push("kontak tabakaları üretilemedi: " + t1.stderr.slice(-300).replace(/\s+/g, " "));
    const dilim = adet / a.kareSaniye;
    const dosyalar = fs.readdirSync(kontrolDir).filter((x) => /^tabaka-\d+\.jpg$/.test(x)).sort();
    rapor.tabakalar = dosyalar.map((ad, i) => ({ dosya: path.join(kontrolDir, ad), bas: +(i * dilim).toFixed(2), bit: +Math.min((i + 1) * dilim, p.sure).toFixed(2) }));
    const tabakaKapsami = dosyalar.length >= Math.ceil(Math.round(p.sure * a.kareSaniye) / adet)
      && dosyalar.every((ad, i) => ad === `tabaka-${String(i + 1).padStart(3, "0")}.jpg`);
    if (!tabakaKapsami) rapor.kritik.push("kontak tabakaları bütün videoyu kapsamıyor");
    // 3. genel bakış: tüm videodan 48 kare tek tabakada
    const ozetYol = path.join(kontrolDir, "ozet.jpg");
    const adim = Math.max(p.sure / 48, 0.2);
    const t2 = await ffCalistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-i", video, "-an",
      "-vf", `fps=1/${adim.toFixed(3)},scale=320:-2${damga},tile=8x6`, "-frames:v", "1", "-q:v", "5", ozetYol]);
    if (t2.kod === 0 && fs.existsSync(ozetYol)) rapor.ozetTabaka = ozetYol;

    const h = hukumVer(olcum, beklenen, a);
    rapor.kritik.push(...h.kritik);
    rapor.uyarilar.push(...h.uyarilar);
    if (!rapor.tabakalar.length) rapor.kritik.push("kontak tabakası üretilemedi; görüntü incelenemez");
    // şüpheli anların hangi tabakada olduğu (incelemede önce bunlara bakılır; tabakaların TAMAMI yine görülür)
    const tabakaNo = (t) => Math.min(rapor.tabakalar.length, Math.floor(t / dilim) + 1);
    rapor.supheli = [
      ...(olcum.parlama || []).map((x) => ({ t: x.t, tur: "parlama", tabaka: tabakaNo(x.t) })),
      ...(olcum.bos || []).map((x) => ({ t: x.bas, tur: "bos", tabaka: tabakaNo(x.bas) })),
      ...(olcum.siyah || []).map((x) => ({ t: x.bas, tur: "siyah", tabaka: tabakaNo(x.bas) })),
      ...(olcum.donma || []).map((x) => ({ t: x.bas, tur: "donma", tabaka: tabakaNo(x.bas) })),
    ];
    if (sinirlar) rapor.sahneler = sinirlar.map((s) => Object.assign({}, s, { tabaka: tabakaNo(s.bas) }));
    rapor.tamamlandi = r.kod === 0 && t1.kod === 0 && kareKapsami && tabakaKapsami;
    rapor.ok = rapor.tamamlandi && rapor.kritik.length === 0;
    fs.writeFileSync(path.join(kontrolDir, "rapor.json"), JSON.stringify(rapor, null, 1));
    return rapor;
  }

  function raporOzeti(rapor) {
    if (!rapor) return null;
    return { ok: rapor.ok, tamamlandi: rapor.tamamlandi, kritik: rapor.kritik, uyarilar: rapor.uyarilar, sure: rapor.olcum && rapor.olcum.sure,
      lufs: rapor.olcum && rapor.olcum.lufs, tabakaSayisi: (rapor.tabakalar || []).length,
      supheli: (rapor.supheli || []).slice(0, 40), raporDosyasi: rapor.raporDosyasi || null, kontrolDir: rapor.kontrolDir || null };
  }

  function kontrolDizini(isId, paket, isKlasor) {
    if (isKlasor && paket) {
      try {
        const ad = kanal.adDogrula(isKlasor, "iş");
        const isDizin = path.join(kanal.kanalDizin(repoKok, paket.kanal), "isler", ad);
        if (fs.existsSync(isDizin)) return path.join(isDizin, "kontrol");
      } catch (e) {}
    }
    return path.join(dizin(isId), "kontrol");
  }

  function sesDosyasi(isId) {
    try { const ad = fs.readdirSync(dizin(isId)).find((x) => /^ses\.[a-z0-9]+$/i.test(x)); return ad ? path.join(dizin(isId), ad) : null; }
    catch (e) { return null; }
  }

  function sesEfektleriCoz(planYolu, paket) {
    const plan = jsonOkuDosya(planYolu, {}) || {};
    const sinirlar = plan._derleme?.sinirlar || [];
    const harita = paket.tanim?.sesEfektleri || {};
    const kok = path.resolve(paket.proje);
    const sonuc = [];
    for (const [i, s] of (plan.sahneler || []).entries()) for (const fx of s.sfx || []) {
      const goreli = harita[fx.tur];
      if (!goreli) throw new Error(`ses efekti pakette tanımlı değil: ${fx.tur}`);
      const yol = path.resolve(kok, goreli);
      if (!yol.startsWith(kok + path.sep) || !fs.existsSync(yol)) throw new Error(`ses efekti proje dışında ya da yok: ${goreli}`);
      sonuc.push({ yol, t: Math.max(0, Number(sinirlar[i]?.bas || 0) + Number(fx.t || 0)), ses: fx.ses });
    }
    return sonuc;
  }

  async function sesBirlestir(sessiz, ses, cikti, { gecikme, bosluklar, hedefLufs, normalize, efektler = [] }) {
    const p = await probe(sessiz);
    if (!p || !p.videoVar) throw new Error("render çıktısı okunamadı");
    const miks = sesMiksFiltresi({ gecikme, bosluklar, hedefLufs, normalize, efektler });
    const girdiler = efektler.flatMap((e) => ["-i", e.yol]);
    const r = await ffCalistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-i", sessiz, "-i", ses, ...girdiler, "-filter_complex", miks.filtre,
      "-map", "0:v", "-map", miks.cikti, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", p.sure.toFixed(3), "-movflags", "+faststart", cikti]);
    if (r.kod !== 0 || !fs.existsSync(cikti)) throw new Error("ses birleştirilemedi: " + r.stderr.slice(-400).replace(/\s+/g, " "));
  }

  // ---------------------------------------------------------------- final ön ısıtması
  // Taslak render temiz bitince final profili ARKADA, düşük öncelikle çizilmeye başlar (profil.sonraOnIsit).
  // İnceleme (ajanlar, kullanıcı) sürerken final hazırlanır: onay verilince final adımı sessiz videoyu
  // önbellekte bulur, yalnız ses ve tarama kalır (ölçüldü 2026-11-18: 9 dk'lık video için final ~15 dk).
  // Plan değişirse ön ısıtma durur; biten sahneler paketin kendi sahne önbelleğinde kaldığı için yeni
  // planın final'i yalnız değişen sahneleri çizer. Durumu durum.json'a YAZMAZ: uzantı onu görmez.
  const onIsitma = new Map(); // isId → { iptal, surec, anahtar, planHash, profil, ilerleme, soz }
  function onIsitmaDurdur(isId = null, haric = null) {
    let durdu = 0;
    for (const [id, a] of [...onIsitma]) {
      if ((isId && id !== isId) || a === haric) continue;
      a.iptal = true;
      surecOldur(a.surec);
      onIsitma.delete(id);
      durdu++;
      gunluk(`[uretici] ${id}: ${a.profil} ön ısıtması durduruldu`);
    }
    return durdu;
  }
  async function onIsit(isId, paket, profilAdi) {
    if (onIsitma.size || aktif.size || blenderKuruluyor.size) return { basladi: false, sebep: "meşgul" };
    if ((paket.secenekler || {}).onIsitma === false) return { basladi: false, sebep: "kanalda kapalı" };
    let profil;
    try { profil = renderProfili(paket, profilAdi); } catch (e) { return { basladi: false, sebep: e.message }; }
    const d = dizin(isId);
    const planAsil = path.join(d, "plan.json");
    if (!fs.existsSync(planAsil)) return { basladi: false, sebep: "plan yok" };
    planPolitikasiDogrula(isId,paket);
    if (blenderIs.sahneler(jsonOkuDosya(planAsil)).length) return {basladi:false,sebep:"Blender finali yalnız taslak onayından sonra"};
    const anahtar = sessizRenderCacheAnahtari(planAsil, paket, profil);
    const cacheVideo = path.join(renderCacheDizini, anahtar + ".mp4");
    if (await cacheVideoGecerliMi(cacheVideo, profil)) return { basladi: false, sebep: "hazır" };
    // Planın KOPYASI çizilir: sonradan gelen derleme plan.json'ı silip yeniden yazar.
    const calisma = path.join(d, "onisitma");
    try { fs.rmSync(calisma, { recursive: true, force: true }); } catch (e) {}
    fs.mkdirSync(calisma, { recursive: true });
    fs.copyFileSync(planAsil, path.join(calisma, "plan.json"));
    const kayit = { iptal: false, surec: null, anahtar, planHash: videoPlanHash(planAsil), profil: profil.ad, ilerleme: 0, baslangic: Date.now(), soz: null };
    onIsitma.set(isId, kayit);
    const ozet = (jsonOkuDosya(path.join(d, "derleme.json"), {}) || {}).ozet || {};
    const sinirMs = Math.max(30, Number(paket.tanim.sinirDk) || Math.ceil(((ozet.sure || 600) / 60) * 12) + 20) * 60 * 1000;
    kayit.soz = (async () => {
      try {
        gunluk(`[uretici] ${isId}: ${profil.ad} ön ısıtması başladı (inceleme sürerken arkada çiziliyor)`);
        const ham = path.join(calisma, "video.mp4");
        const r = await komutCalistir(paket, "render", {
          plan: path.join(calisma, "plan.json"), video: ham, profil: profil.ad, genislik: profil.genislik,
          yukseklik: profil.yukseklik, fps: profil.fps, ao: profil.ao, crf: profil.crf, es: profil.es,
        }, {
          sinirMs,
          surecAl: (p) => { kayit.surec = p; try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {} },
          satir: (s) => { const m = s.match(/^ILERLEME\s+([\d.]+)/); if (m) kayit.ilerleme = Math.min(1, Number(m[1])); },
        });
        if (kayit.iptal) return false;
        if (r.kod !== 0 || !(await cacheVideoGecerliMi(ham, profil))) {
          gunluk(`[uretici] ${isId}: ${profil.ad} ön ısıtması başarısız (final adımı kendi render'ını alır): ` + (r.stderr || r.stdout).slice(-300).replace(/\s+/g, " "));
          return false;
        }
        fs.mkdirSync(renderCacheDizini, { recursive: true });
        const gecici = cacheVideo + "." + process.pid + ".on.tmp";
        fs.copyFileSync(ham, gecici);
        try { fs.renameSync(gecici, cacheVideo); }
        catch (e) { try { fs.rmSync(gecici, { force: true }); } catch (_) {} if (!fs.existsSync(cacheVideo)) throw e; }
        gunluk(`[uretici] ${isId}: ${profil.ad} ön ısıtması bitti (${Math.round((Date.now() - kayit.baslangic) / 1000)} sn); onayda final yalnız ses + tarama`);
        return true;
      } catch (e) {
        gunluk(`[uretici] ${isId}: ${profil.ad} ön ısıtması hata — ${e.message}`);
        return false;
      } finally {
        if (onIsitma.get(isId) === kayit) onIsitma.delete(isId);
        try { fs.rmSync(calisma, { recursive: true, force: true }); } catch (e) {}
      }
    })();
    return { basladi: true, profil: profil.ad };
  }

  // ---------------------------------------------------------------- iş akışı
  async function derle(isId, paket, { taslak, zamanlama, secenekler, isKlasor }) {
    if (aktif.has(isId)) throw new Error("render sürerken plan değiştirilemez");
    const d = dizin(isId);
    fs.mkdirSync(d, { recursive: true });
    const yol = (ad) => path.join(d, ad);
    fs.writeFileSync(yol("taslak.json"), JSON.stringify(taslak, null, 1));
    fs.writeFileSync(yol("zamanlama.json"), JSON.stringify(zamanlama || {}, null, 1));
    const etkinSecenekler = politika.secenekleriBirlestir(paket.tanim, paket.secenekler, secenekler || {});
    fs.writeFileSync(yol("secenekler.json"), JSON.stringify(etkinSecenekler, null, 1));
    fs.writeFileSync(yol("paket.json"), JSON.stringify({ kanal: paket.kanal, proje: paket.proje, tanim: paket.tanim,
      secenekler: etkinSecenekler, ...(isKlasor?{blenderIsKlasor:isKlasor}:{}) }, null, 1));
    try { fs.rmSync(yol("plan.json"), { force: true }); } catch (e) {}
    const politikaHatalari = politika.planHatalari(paket.tanim, taslak);
    if (politikaHatalari.length) {
      const red = {ok:false, derlemeId:randomUUID(), hatalar:politikaHatalari, uyarilar:[], ozet:null};
      fs.writeFileSync(yol("derleme.json"), JSON.stringify(red, null, 1));
      onIsitmaDurdur(isId);
      return red;
    }
    if (!paket.tanim.komutlar.derle) {
      // Derleme adımı olmayan paket: taslak doğrudan plandır.
      fs.writeFileSync(yol("plan.json"), JSON.stringify(taslak, null, 1));
      const s = { ok: true, derlemeId: randomUUID(), hatalar: [], uyarilar: [], ozet: null };
      fs.writeFileSync(yol("derleme.json"), JSON.stringify(s, null, 1));
      return s;
    }
    const r = await komutCalistir(paket, "derle", { taslak: yol("taslak.json"), zamanlama: yol("zamanlama.json"), secenekler: yol("secenekler.json"), plan: yol("plan.json") }, { sinirMs: 2 * 60 * 1000 });
    const s = sonucSatiri(r.stdout);
    if (!s) throw new Error(`derleme komutu sonuç vermedi (çıkış ${r.kod}): ${(r.stderr || r.stdout).slice(-500).replace(/\s+/g, " ")}`);
    const sonuc = { ok: r.kod === 0 && !!s.ok && fs.existsSync(yol("plan.json")), derlemeId: randomUUID(), hatalar: s.hatalar || [], uyarilar: s.uyarilar || [], ozet: s.ozet || null };
    if (Array.isArray(s.kitIhtiyaclari) && s.kitIhtiyaclari.length) sonuc.kitIhtiyaclari = s.kitIhtiyaclari;
    if (s.ok && !sonuc.ok) sonuc.hatalar.push("derleme ok dedi ama plan dosyası yazılmadı");
    if (sonuc.ok) {
      const h = politika.planHatalari(paket.tanim, jsonOkuDosya(yol("plan.json")));
      if (h.length) { sonuc.ok = false; sonuc.hatalar.push(...h); fs.rmSync(yol("plan.json"), {force:true}); }
    }
    fs.writeFileSync(yol("derleme.json"), JSON.stringify(sonuc, null, 1));
    // Plan değiştiyse eski planın ön ısıtması boşa çalışır (aynı plan yeniden derlendiyse sürer).
    const on = onIsitma.get(isId);
    if (on && (!sonuc.ok || videoPlanHash(yol("plan.json")) !== on.planHash)) onIsitmaDurdur(isId);
    return sonuc;
  }

  const blenderPlanVar=isId=>blenderIs.sahneler(jsonOkuDosya(path.join(dizin(isId),"plan.json"))).length>0;
  function planPolitikasiDogrula(isId,paket) {
    // Read current package policy too: old job snapshots cannot bypass a cutover.
    const guncel = paketCoz(paket.kanal);
    const plan = jsonOkuDosya(path.join(dizin(isId),"plan.json"));
    const h = [...politika.planHatalari(paket.tanim,plan), ...politika.planHatalari(guncel.tanim,plan)];
    if (guncel.tanim.sahnePolitikasi && path.resolve(guncel.proje) !== path.resolve(paket.proje)) h.push("Üretici değişti; sahne planını yeniden derle");
    if (h.length) throw Object.assign(new Error("BLENDER_POLITIKA: " + [...new Set(h)].join(" · ")), {kod:409});
  }
  function blenderKok(isId,paket) {
    return path.join(path.dirname(kontrolDizini(isId,paket,paket.blenderIsKlasor)),"blender");
  }
  async function blenderKilit(isId,paket,imza) {
    planPolitikasiDogrula(isId,paket);
    if(!blenderPlanVar(isId))return null;
    return blenderIs.kilitDogrula(dizin(isId),blenderKok(isId,paket),paket,imza);
  }

  /** Planı tam video oluşturmadan düşük çözünürlüklü sahne kareleriyle sınar. */
  async function preflight(isId, paket, profilAdi = "taslak", blenderImza) {
    const plan = path.join(dizin(isId), "plan.json");
    if (!fs.existsSync(plan)) return { ok: false, planYok: true, hatalar: ["plan yok"], uyarilar: [] };
    const profil = renderProfili(paket, profilAdi);
    const ayar = storyboardQcAyari(profil.tarama?.storyboardQc);
    let bKilit;
    try { bKilit=await blenderKilit(isId,paket,blenderImza); }
    catch(e) { if (e.kod===409) return {ok:false,hatalar:[e.message],uyarilar:[]}; throw e; }
    if (!ayar.etkin && !bKilit) return { ok: true, atlandi: true, hatalar: [], uyarilar: [], ozet: null };
    if (!paket.tanim.komutlar.preflight) return { ok: false, hatalar: ["storyboard QC açık fakat üretici paketinde komutlar.preflight yok"], uyarilar: [] };
    const klasor = path.join(dizin(isId), "preflight");
    fs.mkdirSync(klasor, { recursive: true });
    const ayarYol = path.join(klasor, "ayar.json");
    const tabanGenislik = Number(paket.tanim.video?.genislik) || profil.genislik;
    fs.writeFileSync(ayarYol, JSON.stringify(Object.assign({}, ayar, { scale: Math.min(1, profil.genislik / tabanGenislik) }), null, 1));
    const r = await komutCalistir(paket, "preflight", { plan, storyboard: klasor, ayar: ayarYol, profil: profil.ad,
      genislik: profil.genislik, yukseklik: profil.yukseklik, fps: profil.fps, ao: profil.ao }, { sinirMs: 10 * 60 * 1000, ekArg:blenderIs.cli(bKilit,"preflight") });
    const sonuc = sonucSatiri(r.stdout) || { ok: false, hatalar: [r.stderr.slice(-500).replace(/\s+/g, " ") || "preflight sonucu okunamadı"], uyarilar: [] };
    const kayit = Object.assign({}, sonuc, { profil: profil.ad, tarih: new Date().toISOString() });
    fs.writeFileSync(path.join(dizin(isId), "preflight.json"), JSON.stringify(kayit, null, 1));
    return kayit;
  }

  function mesgulIs() {
    for (const [id, a] of aktif) if (a && a.calisiyor) return id;
    return null;
  }

  function dosyaAdiTemizle(ad, yedek) {
    const temiz = String(ad || "").normalize("NFKD").replace(/[^\w .-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
    return temiz || yedek;
  }

  async function uret(isId, paket, secenekler) {
    return surecBaglami.run(isId, () => uretim(isId, paket, secenekler));
  }

  async function uretim(isId, paket, { dosyaAdi, isKlasor, profil: profilAdi = "final", blenderImza }) {
    const d = dizin(isId);
    const yol = (ad) => path.join(d, ad);
    const derleme = jsonOkuDosya(yol("derleme.json"), {}) || {};
    const ozet = derleme.ozet || {};
    const tanim = paket.tanim;
    const profil = renderProfili(paket, profilAdi);
    const kayit = aktif.get(isId);
    const iptalMi = () => { if (kayit.iptal) throw new Error("iptal edildi"); };
    try {
      // 1. render
      durumYaz(isId, { asama: "render", profil: profil.ad, ilerleme: 0, hata: null, video: null, videoSha: null, rapor: null, baslangic: Date.now(), kanal: paket.kanal });
      const ham = yol("video-ham.mp4");
      try { fs.rmSync(ham, { force: true }); } catch (e) {}
      const bKilit=await blenderKilit(isId,paket,blenderImza);
      // Blender full-length renders can exceed the old Remotion-oriented ceiling.
      const dk = Number(paket.secenekler?.sinirDk) || Number(tanim.sinirDk) || Math.ceil(((ozet.sure || 600) / 60) * (bKilit&&profil.ad==='final'?60:12)) + 20;
      const sinirMs = Math.min(2_147_000_000,Math.max(30,dk)*60_000);
      if(bKilit&&profil.ad==="final")await blenderIs.finalDogrula(d,{imza:blenderImza,girdiImzasi:kayit.girdiImzasi});
      // Blender own media/segment caches are authoritative; never reuse whole helper MP4.
      const cacheAnahtari = bKilit ? null : sessizRenderCacheAnahtari(yol("plan.json"), paket, profil);
      const cacheVideo = path.join(renderCacheDizini, cacheAnahtari + ".mp4");
      renderCacheTemizle();
      // Aynı planın bu profili arkada çiziliyorsa (ön ısıtma) bitmesi beklenir; başka her ön ısıtma durur.
      const on = onIsitma.get(isId);
      if (on && !on.iptal && on.anahtar === cacheAnahtari) {
        onIsitmaDurdur(null, on);
        const iz = setInterval(() => { try { durumYaz(isId, { ilerleme: on.ilerleme || 0, onIsitma: true }); } catch (e) {} }, 2000);
        try { await on.soz; } finally { clearInterval(iz); }
        iptalMi();
      } else onIsitmaDurdur();
      let cacheKullanildi = false;
      if (!bKilit && await cacheVideoGecerliMi(cacheVideo, profil)) {
        fs.copyFileSync(cacheVideo, ham);
        cacheKullanildi = true;
        durumYaz(isId, { ilerleme: 1, cache: "tam" });
      } else {
        let sonYazim = 0;
        const r = await komutCalistir(paket, "render", {
          plan: yol("plan.json"), video: ham, profil: profil.ad, genislik: profil.genislik,
          yukseklik: profil.yukseklik, fps: profil.fps, ao: profil.ao, crf: profil.crf, es: profil.es,
        }, {
          sinirMs, isId, ekArg:blenderIs.cli(bKilit,profil.ad),
          satir: (s) => {
            const m = s.match(/^ILERLEME\s+([\d.]+)/);
            if (m && Date.now() - sonYazim > 2000) { sonYazim = Date.now(); durumYaz(isId, { ilerleme: Math.min(1, Number(m[1])) }); }
          },
        });
        iptalMi();
        if (r.kod !== 0 || !fs.existsSync(ham)) throw new Error("render başarısız: " + (r.stderr || r.stdout).slice(-700).replace(/\s+/g, " "));
        if (!(await cacheVideoGecerliMi(ham, profil))) throw new Error(`render çıktısı ${profil.genislik}×${profil.yukseklik}/${profil.fps} fps profiline uymuyor`);
        if(bKilit) await blenderKilit(isId,paket,blenderImza);
        if(!bKilit){
        fs.mkdirSync(renderCacheDizini, { recursive: true });
        const geciciCache = cacheVideo + "." + process.pid + ".tmp";
        fs.copyFileSync(ham, geciciCache);
        try { fs.renameSync(geciciCache, cacheVideo); }
        catch (e) {
          if (!fs.existsSync(cacheVideo)) throw e;
          try { fs.rmSync(geciciCache, { force: true }); } catch (_) {}
        }
        }
      }
      // 2. ses
      durumYaz(isId, { asama: "ses", ilerleme: 1 });
      fs.mkdirSync(ciktiDir, { recursive: true });
      const profilEtiketi = tanim.renderProfilleri ? `-${profil.ad}` : "";
      const cikti = path.join(ciktiDir, dosyaAdiTemizle(dosyaAdi, isId) + profilEtiketi + (kayit.revizyon ? "-" + kayit.revizyon : "") + ".mp4");
      const ses = sesDosyasi(isId);
      const sesli = profil.sesli;
      const sesAyar = paket.secenekler.ses || {};
      if (!sesli && ses) {
        await sesBirlestir(ham, ses, cikti, { gecikme: Number(ozet.sesGecikme) || 0, bosluklar: ozet.sesBosluklari || [],
          hedefLufs: sesAyar.hedefLufs ?? TARAMA_VARSAYILAN.hedefLufs, normalize: sesAyar.normalize !== false,
          efektler: sesEfektleriCoz(yol("plan.json"), paket) });
      } else fs.copyFileSync(ham, cikti);
      iptalMi();
      // 3. tarama
      durumYaz(isId, { asama: "tarama", video: cikti });
      const videoSha = await dosyaSha(cikti);
      const kontrolDir = kontrolDizini(isId, paket, isKlasor);
      const beklenen = Object.assign({ genislik: profil.genislik, yukseklik: profil.yukseklik, fps: profil.fps },
        ozet.sure ? { sure: ozet.sure } : {}, { ses: sesli || !!ses });
      const rapor = await tara(cikti, { kontrolDir, beklenen, sinirlar: ozet.sinirlar || null,
        ayar: Object.assign({}, profil.tarama, { hedefLufs: sesAyar.hedefLufs ?? TARAMA_VARSAYILAN.hedefLufs }) });
      iptalMi();
      if (await dosyaSha(cikti) !== videoSha) throw new Error("video tarama sırasında değişti");
      if (!sesli && !ses) rapor.uyarilar.push("ses dosyası yüklenmemişti; video sessiz üretildi");
      rapor.kontrolDir = kontrolDir;
      rapor.raporDosyasi = path.join(kontrolDir, "rapor.json");
      // kayıt: plan ve taslak iş klasörüne (varsa)
      if (kontrolDir !== path.join(d, "kontrol")) {
        for (const ad of ["plan.json", "taslak.json"]) { try { fs.copyFileSync(yol(ad), path.join(path.dirname(kontrolDir), "sahne-" + ad)); } catch (e) {} }
      }
      durumYaz(isId, { asama: "bitti", profil: profil.ad, video: cikti, videoSha, rapor: raporOzeti(rapor), cacheKullanildi, bitis: Date.now() });
      gunluk(`[uretici] ${isId}: ${profil.ad} bitti → ${cikti} (${cacheKullanildi ? "tam cache · " : ""}${rapor.ok ? "tarama temiz" : rapor.kritik.length + " kritik"})`);
      // Taslak temizse final arkada başlar (iş kaydı kapandıktan sonra: aktif boşalmış olmalı).
      if (!bKilit && profil.sonraOnIsit && rapor.ok && !kayit.iptal) setTimeout(() => { onIsit(isId, paket, profil.sonraOnIsit).then((r) => { if (r && !r.basladi && r.sebep !== "hazır") gunluk(`[uretici] ${isId}: ön ısıtma başlamadı (${r.sebep})`); }).catch((e) => gunluk(`[uretici] ${isId}: ön ısıtma başlatılamadı — ${e.message}`)); }, 250);
    } catch (e) {
      durumYaz(isId, { asama: kayit.iptal ? "iptal" : "hata", hata: String((e && e.message) || e), bitis: Date.now() });
      gunluk(`[uretici] ${isId}: ${kayit.iptal ? "iptal" : "HATA"} — ${e.message}`);
    } finally {
      aktif.delete(isId);
    }
  }

  function durumGorunumu(isId) {
    const d = durumOku(isId);
    if (!d) return { ok: true, asama: "yok" };
    // Yardımcı yeniden başladıysa süren iş kaybolmuştur: durum dosyası "render" der ama süreç yoktur.
    if (CALISAN_ASAMALAR.has(d.asama) && !aktif.has(isId)) return Object.assign({ ok: true }, d, { asama: "kesildi", hata: "yardımcı yeniden başlamış; render yarıda kaldı" });
    return Object.assign({ ok: true }, d);
  }

  async function kurulumKontrol(kanalAd, { kare = false } = {}) {
    const adimlar = [], hatalar = [], uyarilar = [];
    const ekle = (ad, ok, ayrinti) => { adimlar.push({ ad, ok, ayrinti: ayrinti || "" }); if (!ok) hatalar.push(`${ad}: ${ayrinti}`); };
    let paket = null;
    try { paket = paketCoz(kanalAd); ekle("üretici paketi", true, `${paket.tanim.ad || "?"} (${paket.tanim.motor || "?"}) — ${paket.proje}`); }
    catch (e) { ekle("üretici paketi", false, e.message); }
    const surum = await ffCalistir(ffmpeg, ["-version"], 15000);
    ekle("ffmpeg", surum.kod === 0, surum.kod === 0 ? surum.stdout.split(/\r?\n/)[0] : "ffmpeg çalışmıyor");
    const ps = await ffCalistir(ffprobe, ["-version"], 15000);
    ekle("ffprobe", ps.kod === 0, ps.kod === 0 ? "" : "ffprobe çalışmıyor");
    if (paket) {
      const t = paket.tanim;
      if (t.komutlar.derle) {
        const k = katalogOku(paket);
        ekle("sahne kataloğu", k.trim().length > 200, k.trim().length > 200 ? `${k.length} karakter` : "katalog dosyası yok ya da boş (LLM sahne yazamaz)");
      }
      const adimListesi = (paket.ayar.workflow && paket.ayar.workflow.adimlar || []).map((a) => (typeof a === "string" ? a : a && a.id));
      const gerekli = ["sceneplan", "coderender", "videoqc"];
      const eksik = gerekli.filter((a) => !adimListesi.includes(a));
      ekle("workflow adımları", !eksik.length, eksik.length ? `workflow.json'da eksik: ${eksik.join(", ")}` : adimListesi.join(" → "));
      const cakisan = ["visual", "media", "render"].filter((a) => adimListesi.includes(a));
      if (cakisan.length) uyarilar.push(`workflow'da emekliye ayrılmış adımlar var (${cakisan.join(", ")}); yalnız kod üretici adımlarını kullanın`);
      if (!adimListesi.includes("audio") && !(t.video && t.video.sesli)) uyarilar.push("workflow'da ses adımı yok; video sessiz üretilir");
      const a = paket.ayar;
      if (!(a.claude && (a.claude.projectUuid || a.claude.projectUrl))) uyarilar.push("kanalın Claude Project bağlantısı yok (claude.projectUuid / projectUrl)");
      const yerelSes = a.yerelTts && a.yerelTts.etkin === true;
      if (adimListesi.includes("audio") && !yerelSes && !(a.genaipro && a.genaipro.voiceId)) uyarilar.push("seslendirme sesi seçilmemiş (genaipro.voiceId) ve yerel TTS kapalı (yerelTts.etkin)");
      if (yerelSes) adimlar.push({ ad: "seslendirme", ok: true, ayrinti: `yerel TTS (${a.yerelTts.ses || "varsayılan ses"}) — kurulum için yerel_tts_kontrol` });
      if (t.komutlar.kontrol) {
        try {
          const r = await komutCalistir(paket, "kontrol", {}, { sinirMs: 6 * 60 * 1000 });
          const s = sonucSatiri(r.stdout);
          if (!s) ekle("paketin kendini sınaması", false, `sonuç vermedi (çıkış ${r.kod}): ${(r.stderr || "").slice(-300).replace(/\s+/g, " ")}`);
          else {
            ekle("paketin kendini sınaması", !!s.ok, s.ok ? JSON.stringify(s.ozet || {}) : (s.hatalar || []).join("; "));
            uyarilar.push(...(s.uyarilar || []));
          }
        } catch (e) { ekle("paketin kendini sınaması", false, e.message); }
      }
      if (kare && t.komutlar.kontrol && !hatalar.length) {
        try {
          const kalip = t.komutlar.kontrol;
          const gecici = Object.assign({}, paket, { tanim: Object.assign({}, t, { komutlar: Object.assign({}, t.komutlar, { kontrolKare: [...kalip, "--kare"] }) }) });
          const r = await komutCalistir(gecici, "kontrolKare", {}, { sinirMs: 8 * 60 * 1000 });
          const s = sonucSatiri(r.stdout);
          ekle("deneme karesi", !!(s && s.ok && s.ozet && s.ozet.kare), s && s.ok ? String(s.ozet && s.ozet.kare) : ((s && s.hatalar) || [r.stderr.slice(-300)]).join("; "));
        } catch (e) { ekle("deneme karesi", false, e.message); }
      }
    }
    return { ok: hatalar.length === 0, kanal: kanalAd, adimlar, hatalar, uyarilar };
  }

  // ---------------------------------------------------------------- HTTP
  async function rota(req, res, url, { yetkili, mcpMi, jsonOku, cevap, akisiDosyayaYaz }) {
    const yolAdi = url.split("?")[0];
    if (!yolAdi.startsWith("/uretici/")) return false;
    if (!yetkili(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return true; }
    let m;

    m = yolAdi.match(/^\/uretici\/kanal\/([^/]+)$/);
    if (req.method === "GET" && m) {
      try {
        const paket = paketCoz(m[1]);
        cevap(res, 200, { ok: true, var: true, ad: paket.tanim.ad || "", motor: paket.tanim.motor || "", video: paket.tanim.video || null,
          derlemeVar: !!paket.tanim.komutlar.derle, katalog: katalogOku(paket), secenekler: paket.secenekler });
      } catch (e) { cevap(res, 200, { ok: true, var: false, hata: e.message }); }
      return true;
    }
    m = yolAdi.match(/^\/uretici\/kanal\/([^/]+)\/kontrol$/);
    if (req.method === "POST" && m) {
      const veri = await jsonOku(req).catch(() => ({}));
      cevap(res, 200, { ok: true, kontrol: await kurulumKontrol(m[1], { kare: !!(veri && veri.kare) }) });
      return true;
    }

    if (req.method === "POST" && yolAdi === "/uretici/tara") {
      if (!mcpMi(req)) { cevap(res, 403, { ok: false, hata: "serbest dosya taraması yalnız MCP anahtarıyla" }); return true; }
      const veri = await jsonOku(req);
      const video = path.resolve(String(veri.video || ""));
      if (!VIDEO_UZANTI.test(video) || !fs.existsSync(video)) { cevap(res, 400, { ok: false, hata: "video dosyası bulunamadı (mp4/mov/mkv/webm): " + video }); return true; }
      const kontrolDir = veri.cikti ? path.resolve(String(veri.cikti)) : path.join(kokDizin, "_serbest", path.basename(video).replace(/[^\w.-]+/g, "_"));
      const rapor = await tara(video, { kontrolDir, beklenen: Object.assign({ ses: true }, veri.beklenen || {}), ayar: veri.ayar || {} });
      rapor.kontrolDir = kontrolDir;
      cevap(res, 200, { ok: true, rapor });
      return true;
    }

    m = yolAdi.match(/^\/uretici\/is\/([^/]+)\/([a-z]+)$/);
    if (!m) { cevap(res, 404, { ok: false, hata: "bilinmeyen üretici ucu" }); return true; }
    const isId = m[1], islem = m[2];
    if (!IS_ID.test(isId) || isId.includes("..")) { cevap(res, 400, { ok: false, hata: "iş kimliği geçersiz" }); return true; }

    if (req.method === "GET" && islem === "durum") { cevap(res, 200, durumGorunumu(isId)); return true; }
    if (req.method !== "POST") { cevap(res, 405, { ok: false, hata: "POST gerekli" }); return true; }

    if (islem === "ses") {
      if (aktif.has(isId) || yaziliyor.has(isId)) { cevap(res, 409, { ok: false, hata: "iş meşgul; ses değiştirilemez" }); return true; }
      yaziliyor.add(isId);
      try {
      const uzanti = String(new URL(req.url, "http://x").searchParams.get("uzanti") || "mp3").toLowerCase();
      if (!SES_UZANTI.test(uzanti)) { cevap(res, 400, { ok: false, hata: "ses uzantısı geçersiz" }); return true; }
      fs.mkdirSync(dizin(isId), { recursive: true });
      fs.rmSync(path.join(dizin(isId), "derleme.json"), { force: true });
      const eski = sesDosyasi(isId);
      if (eski) { try { fs.rmSync(eski, { force: true }); } catch (e) {} }
      const hedef = path.join(dizin(isId), "ses." + uzanti);
      const boyut = await akisiDosyayaYaz(req, hedef);
      const p = await probe(hedef);
      if (!p || !p.sesVar) { try { fs.rmSync(hedef, { force: true }); } catch (e) {} cevap(res, 400, { ok: false, hata: "yüklenen dosyada ses akışı yok" }); return true; }
      cevap(res, 200, { ok: true, boyut, sure: p.sure });
      return true;
      } finally { yaziliyor.delete(isId); }
    }

    const veri = await jsonOku(req, 8 * 1024 * 1024).catch(() => ({}));
    if (islem === "iptal") {
      const a = aktif.get(isId);
      onIsitmaDurdur(isId);
      if (a) { a.iptal = true; surecOldur(a.surec); }
      if (a?.bitti) {
        let timer;
        await Promise.race([a.bitti, new Promise((r) => { timer = setTimeout(r, 20000); })]);
        clearTimeout(timer);
      }
      cevap(res, 200, { ok: true, calisiyordu: !!a, durdu: !aktif.has(isId) });
      return true;
    }
    if (islem === "derle") {
      if (aktif.has(isId) || yaziliyor.has(isId)) { cevap(res, 409, { ok: false, hata: "iş meşgul; plan değiştirilemez" }); return true; }
      yaziliyor.add(isId);
      try {
      if (!veri.taslak || typeof veri.taslak !== "object") { cevap(res, 400, { ok: false, hata: "taslak gerekli" }); return true; }
      const paket = paketCoz(veri.kanal);
      // ok:true = uç çalıştı; taslağın kabul edilip edilmediği derleme.ok alanında.
      cevap(res, 200, { ok: true, derleme: await derle(isId, paket, veri) });
      return true;
      } finally { yaziliyor.delete(isId); }
    }
    if (["blendersahneleri","blenderdurum","blenderkilitle"].includes(islem)) {
      if (!fs.existsSync(path.join(dizin(isId),"plan.json"))) { cevap(res,409,{ok:false,hata:"güncel plan yok"});return true; }
      const paket=jsonOkuDosya(path.join(dizin(isId),"paket.json"));
      if(!paket||paket.kanal!==veri.kanal){cevap(res,409,{ok:false,hata:"plan başka kanala ait"});return true;}
      if(islem==="blenderkilitle") {
        if(!mcpMi(req)){cevap(res,403,{ok:false,hata:"Blender prova/kilit yalnız MCP"});return true;}
        if(aktif.size||blenderKuruluyor.size||yaziliyor.has(isId)){cevap(res,409,{ok:false,hata:"iş meşgul"});return true;}
        yaziliyor.add(isId);blenderKuruluyor.add(isId);
        try{onIsitmaDurdur();cevap(res,200,{ok:true,blender:await blenderIs.kilitle(dizin(isId),blenderKok(isId,paket),paket,{onayImzasi:veri.onayImzasi})});}
        catch(e){cevap(res,blenderHataKodu(e),{ok:false,hata:String(e.message||e)});}
        finally{yaziliyor.delete(isId);blenderKuruluyor.delete(isId);}
      }else if(islem==="blendersahneleri"){
        cevap(res,200,{ok:true,blender:await blenderIs.sahneBilgisi(dizin(isId),blenderKok(isId,paket),paket)});
      }else{
        const r=await blenderIs.durum(dizin(isId),blenderKok(isId,paket),paket);
        cevap(res,200,{ok:true,blender:r});
      }
      return true;
    }
    if (islem === "blendertaslakonay") {
      if(aktif.has(isId)||yaziliyor.has(isId)){cevap(res,409,{ok:false,hata:"iş meşgul"});return true;}
      const paket=jsonOkuDosya(path.join(dizin(isId),"paket.json"));
      if(!paket||paket.kanal!==veri.kanal||!blenderPlanVar(isId)){cevap(res,409,{ok:false,hata:"güncel Blender planı yok"});return true;}
      yaziliyor.add(isId);
      try{await blenderIs.taslakOnayla(dizin(isId),blenderKok(isId,paket),paket,veri,durumOku(isId));cevap(res,200,{ok:true});}
      catch(e){cevap(res,blenderHataKodu(e),{ok:false,hata:String(e.message||e)});}
      finally{yaziliyor.delete(isId);}
      return true;
    }
    if (islem === "preflight") {
      if (aktif.has(isId) || yaziliyor.has(isId)) { cevap(res, 409, { ok: false, hata: "iş meşgul; preflight başlatılamaz" }); return true; }
      yaziliyor.add(isId);
      try {
        const paket = jsonOkuDosya(path.join(dizin(isId), "paket.json")) || paketCoz(veri.kanal);
        if (paket.kanal !== veri.kanal) { cevap(res, 409, { ok: false, hata: "plan başka kanala ait" }); return true; }
        cevap(res, 200, { ok: true, preflight: await preflight(isId, paket, String(veri.profil || "taslak"),veri.blenderImza) });
        return true;
      } finally { yaziliyor.delete(isId); }
    }
    if (islem === "baslat") {
      const paket = jsonOkuDosya(path.join(dizin(isId), "paket.json")) || paketCoz(veri.kanal);
      if (paket.kanal !== veri.kanal) { cevap(res, 409, { ok: false, hata: "plan başka kanala ait" }); return true; }
      if (yaziliyor.has(isId)) { cevap(res, 409, { ok: false, hata: "plan/ses yükleniyor" }); return true; }
      const revizyon = veri.revizyon;
      const profil = String(veri.profil || "final");
      try { renderProfili(paket, profil); } catch (e) { cevap(res, 400, { ok: false, hata: e.message }); return true; }
      if (revizyon != null && !/^[a-zA-Z0-9-]{8,64}$/.test(revizyon)) { cevap(res, 400, { ok: false, hata: "render revizyonu geçersiz" }); return true; }
      if (aktif.has(isId)) {
        const a = aktif.get(isId);
        if (a.iptal || a.revizyon !== revizyon || a.girdiImzasi !== veri.girdiImzasi || a.profil !== profil) { cevap(res, 409, { ok: false, hata: "başka render revizyonu/profili sürüyor; önce durdur" }); return true; }
        cevap(res, 200, { ok: true, zatenCalisiyor: true, revizyon, profil, girdiImzasi: a.girdiImzasi }); return true;
      }
      // Validate before completed-render shortcut as well, including legacy-only plans.
      if (fs.existsSync(path.join(dizin(isId),"plan.json"))) {
        try { planPolitikasiDogrula(isId,paket); }
        catch(e) { cevap(res,blenderHataKodu(e),{ok:false,hata:e.message}); return true; }
      }
      const bVar=blenderPlanVar(isId);
      if(bVar){
        if(!revizyon||!veri.girdiImzasi||!veri.derlemeId){cevap(res,409,{ok:false,hata:"Blender render revizyon/girdi/derleme kimliği gerekli"});return true;}
        try{
          await blenderKilit(isId,paket,veri.blenderImza);
          if(profil==="final")await blenderIs.finalDogrula(dizin(isId),{imza:veri.blenderImza,girdiImzasi:veri.girdiImzasi});
        }catch(e){cevap(res,blenderHataKodu(e),{ok:false,hata:String(e.message||e)});return true;}
        // Async hashing can overlap a new request; recheck ownership before starting.
        if(yaziliyor.has(isId)||aktif.has(isId)||blenderKuruluyor.size){cevap(res,409,{ok:false,hata:"iş meşgul"});return true;}
      }
      const onceki = durumOku(isId);
      if (revizyon && onceki?.asama === "bitti" && onceki.revizyon === revizyon && onceki.girdiImzasi === veri.girdiImzasi && onceki.profil === profil && fs.existsSync(onceki.video || "")) {
        cevap(res, 200, { ok: true, zatenCalisiyor: true, tamamlandi: true, revizyon, profil, girdiImzasi: veri.girdiImzasi }); return true;
      }
      if (!fs.existsSync(path.join(dizin(isId), "plan.json"))) { cevap(res, 200, { ok: true, basladi: false, planYok: true }); return true; }
      const derlenmis = jsonOkuDosya(path.join(dizin(isId), "derleme.json"));
      if (derlenmis?.ok !== true || (revizyon && derlenmis.derlemeId !== veri.derlemeId)) { cevap(res, 409, { ok: false, hata: "güncel derleme kaydı uyuşmuyor; plan/ses yeniden hazırlanmalı" }); return true; }
      if (veri.taslak && JSON.stringify(veri.taslak) !== JSON.stringify(jsonOkuDosya(path.join(dizin(isId), "taslak.json")))) {
        cevap(res, 409, { ok: false, hata: "derlenmiş plan güncel taslakla uyuşmuyor" }); return true;
      }
      const mesgul = mesgulIs();
      if(blenderKuruluyor.size){cevap(res,200,{ok:true,basladi:false,mesgul:true});return true;}
      if (mesgul) { cevap(res, 200, { ok: true, basladi: false, mesgul: true, mesgulIs: mesgul }); return true; }
      const a = { calisiyor: true, iptal: false, surec: null, revizyon, profil, girdiImzasi: veri.girdiImzasi };
      aktif.set(isId, a);
      if(bVar&&profil==="taslak") {try{await blenderIs.finalOnaySil(dizin(isId));}catch(e){aktif.delete(isId);throw e;}}
      durumYaz(isId, { blenderImza:bVar?veri.blenderImza:null, asama: "render", revizyon: revizyon || null, profil, girdiImzasi: veri.girdiImzasi || null, ilerleme: 0, hata: null, video: null, videoSha: null, rapor: null, baslangic: Date.now(), kanal: paket.kanal });
      a.bitti = uret(isId, paket, { dosyaAdi: veri.dosyaAdi, isKlasor: veri.isKlasor, profil, blenderImza:veri.blenderImza });
      cevap(res, 200, { ok: true, basladi: true, revizyon, profil, girdiImzasi: veri.girdiImzasi });
      return true;
    }
    if (islem === "tara") {
      if (aktif.has(isId)) { cevap(res, 409, { ok: false, hata: "render sürerken yeniden taranamaz" }); return true; }
      const d = durumOku(isId);
      if (!d || !d.video || !fs.existsSync(d.video)) { cevap(res, 409, { ok: false, hata: "bu işin bitmiş videosu yok" }); return true; }
      let paket = null;
      try { paket = paketCoz(veri.kanal || d.kanal); } catch (e) {}
      const derleme = jsonOkuDosya(path.join(dizin(isId), "derleme.json"), {}) || {};
      const ozet = derleme.ozet || {};
      const tanim = paket ? paket.tanim : {};
      const kontrolDir = kontrolDizini(isId, paket, veri.isKlasor);
      const rapor = await tara(d.video, { kontrolDir, sinirlar: ozet.sinirlar || null, ayar: tanim.tarama || {},
        beklenen: Object.assign({}, tanim.video ? { genislik: tanim.video.genislik, yukseklik: tanim.video.yukseklik, fps: tanim.video.fps } : {}, ozet.sure ? { sure: ozet.sure } : {}) });
      rapor.kontrolDir = kontrolDir;
      rapor.raporDosyasi = path.join(kontrolDir, "rapor.json");
      durumYaz(isId, { rapor: raporOzeti(rapor) });
      cevap(res, 200, { ok: true, rapor });
      return true;
    }
    if (islem === "kare") {
      const saniye = Number(veri.saniye);
      if (!(saniye >= 0)) { cevap(res, 400, { ok: false, hata: "saniye gerekli" }); return true; }
      const d = durumOku(isId) || {};
      let paket = null;
      try { paket = paketCoz(veri.kanal || d.kanal); } catch (e) {}
      const kontrolDir = kontrolDizini(isId, paket, veri.isKlasor);
      fs.mkdirSync(kontrolDir, { recursive: true });
      const hedef = path.join(kontrolDir, `kare-${saniye.toFixed(2)}.jpg`);
      if (veri.kaynak === "plan") {
        if (!paket || !paket.tanim.komutlar.kare) { cevap(res, 400, { ok: false, hata: "üretici paketinde kare komutu yok" }); return true; }
        const kayitliPaket=jsonOkuDosya(path.join(dizin(isId),"paket.json"))||paket;
        const bDurum=blenderPlanVar(isId)?await blenderIs.durum(dizin(isId),blenderKok(isId,kayitliPaket),kayitliPaket):null;
        const bKilit=await blenderKilit(isId,kayitliPaket,bDurum?.imza);
        const r = await komutCalistir(kayitliPaket, "kare", { plan: path.join(dizin(isId), "plan.json"), saniye: String(saniye), kare: hedef }, { sinirMs: 6 * 60 * 1000, ekArg:blenderIs.cli(bKilit,"kare") });
        if (r.kod !== 0 || !fs.existsSync(hedef)) { cevap(res, 200, { ok: false, hata: "kare çizilemedi: " + r.stderr.slice(-400).replace(/\s+/g, " ") }); return true; }
      } else {
        if (!d.video || !fs.existsSync(d.video)) { cevap(res, 409, { ok: false, hata: "bu işin bitmiş videosu yok (kaynak: \"plan\" ile plandan çizilebilir)" }); return true; }
        const r = await ffCalistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-ss", saniye.toFixed(3), "-i", d.video, "-frames:v", "1", "-q:v", "2", hedef], 60000);
        if (r.kod !== 0 || !fs.existsSync(hedef)) { cevap(res, 200, { ok: false, hata: "kare alınamadı: " + r.stderr.slice(-300).replace(/\s+/g, " ") }); return true; }
      }
      cevap(res, 200, { ok: true, dosya: hedef, saniye });
      return true;
    }
    cevap(res, 404, { ok: false, hata: "bilinmeyen üretici işlemi: " + islem });
    return true;
  }

  return { rota, paketCoz, katalogOku, derle, preflight, tara, kurulumKontrol, durumGorunumu, aktifIsler: () => [...aktif.keys()], kokDizin,
    onIsitmaDurdur, onIsitmaIsleri: () => [...onIsitma.keys()],
    _test: { uret, aktif, sesBirlestir, probe, dizin, onIsit, onIsitma } };
}

module.exports = { olustur, renderProfili, sesFiltresi, sesMiksFiltresi, sonucSatiri, kareOlcumleri, kareKapsamiTam, parlamaBul, bosAraliklar, stderrCoz, hukumVer,
  storyboardQcAyari, storyboardKareleri, TARAMA_VARSAYILAN, STORYBOARD_QC_VARSAYILAN };
