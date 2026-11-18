// Yerel TTS: seslendirmeyi GenAIPro yerine bu makinedeki Chatterbox kurulumuyla üretir (kredi yok).
//
// TTS ayrı bir klasörde yaşar (kendi .venv'i, ~7 GB model); buraya KOPYALANMAZ ve o klasöre hiçbir
// şey yazılmaz. Yardımcı, o klasörün Python'uyla yerel_tts_uret.py işçisini çalıştırır; işçi
// oradaki tts_engine.py'yi içe aktarır. Çıkan ses, dışarıdan alınan seslendirmeyle AYNI yoldan
// (ses_hizala.py, faster-whisper) senaryoya kelime kelime hizalanır; uzantıya GenAIPro'nun
// mikro-SRT'siyle aynı biçimde döner. Whisper ortamı yoksa motorun kendi parça zamanlarından
// orantılı bir mikro-SRT kurulur (kelime zamanı ±0,5 sn; altyazı ve sahne zamanı için yeterli).
//
// Kanal ayarı (kanallar/<kanal>/ayarlar.json):
//   "yerelTts": { "etkin": true, "ses": "erkek_tok", "dil": "en",
//                 "klasor": "C:\\Users\\...\\Desktop\\tts",        // ops.; yoksa YEREL_TTS_DIR, o da yoksa Masaüstü\tts
//                 "temperature": 0.8, "exaggeration": 0.5, "cfg": 0.5, "hizalama": "whisper" | "orantili",
//                 "izgaraSn": 0.2 }   // ops.; parça başlangıç ızgarası (0 = sabit 0,25 sn ara). Bkz. yerel_tts_uret.py
//
// PARÇA ÖNBELLEĞİ (<yükleme>/yerel-tts/<iş>/parca-onbellek): her 1-2 cümlelik parçanın sesi (.flac) ve
// Whisper'dan gelen kelime zamanları (.zaman.json). Senaryoda birkaç cümle değişip ses yeniden istenince
// yalnız o parçalar üretilir; gerisi sesiyle ve zamanıyla aynen gelir.
//
// Uçlar (uzantının oturum anahtarı ya da MCP anahtarı):
//   GET  /yerel-tts/kanal/<kanal>             kurulum durumu (klasör, Python, sesler, Whisper)
//   POST /yerel-tts/kanal/<kanal>/dene        kısa bir cümleyi gerçekten seslendirir (kurulum sınaması)
//   POST /yerel-tts/is/<id>/baslat            {kanal, is, metin, asilMetin, dil, zorla} → arka planda üretim
//   GET  /yerel-tts/is/<id>/durum             asama: yok | uretim | donusum | hizalama | bitti | hata | iptal | kesildi
//   GET  /yerel-tts/is/<id>/sonuc             {sesB64, srt, sure, kelime, eslesme, hizalama, ses}
//   POST /yerel-tts/is/<id>/iptal

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const kanal = require("./kanal.js");

const IS_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{2,80}$/;
const KANAL_AD = /^[a-z0-9][a-z0-9._-]{0,64}$/;
const CALISAN = new Set(["uretim", "donusum", "hizalama"]);
const SES_AD = /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,80}$/;

const srtZaman = (sn) => {
  const ms = Math.max(0, Math.round(sn * 1000));
  const p = (n, u) => String(n).padStart(u, "0");
  return `${p(Math.floor(ms / 3600000), 2)}:${p(Math.floor(ms / 60000) % 60, 2)}:${p(Math.floor(ms / 1000) % 60, 2)},${p(ms % 1000, 3)}`;
};

// Motorun parça zamanlarından kelime başına bir cue: parçanın süresi kelimelere karakter
// uzunluğuyla orantılı dağıtılır. Whisper hizalaması yokken kullanılan yedek.
function orantiliMikroSrt(parcalar) {
  const satirlar = [];
  let n = 0;
  for (const p of parcalar || []) {
    const kelimeler = String(p.metin || "").replace(/\[[^\]]+\]/g, " ").split(/\s+/).filter(Boolean);
    if (!kelimeler.length || !(p.bit > p.bas)) continue;
    const toplam = kelimeler.reduce((t, k) => t + k.length + 1, 0);
    let t = p.bas;
    for (const k of kelimeler) {
      const son = t + ((p.bit - p.bas) * (k.length + 1)) / toplam;
      satirlar.push(`${++n}\n${srtZaman(t)} --> ${srtZaman(son)}\n${k}\n`);
      t = son;
    }
  }
  return { srt: satirlar.join("\n"), kelime: n };
}

const normKelime = (k) => String(k || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const kelimelereBol = (metin) => String(metin || "").replace(/\[[^\]]+\]/g, " ").split(/\s+/).filter(Boolean);

// Asıl senaryonun her kelimesi motorun hangi parçasında söylendi?
// Parçalar TTS metninden (telaffuz sözlüğü uygulanmış) gelir; asıl metinle çoğu yerde aynıdır.
// Sözlüğün değiştirdiği yerde (kelime sayısı da değişebilir) ileri bakılarak yeniden eşitlenir.
function kelimeParcalari(parcalar, asilKelimeler) {
  const tts = [];
  (parcalar || []).forEach((p, pi) => { for (const k of kelimelereBol(p.metin)) tts.push({ n: normKelime(k), p: pi }); });
  const asil = asilKelimeler.map(normKelime);
  const sonuc = new Array(asil.length).fill(0);
  if (!tts.length) return sonuc;
  const PENCERE = 8;
  let i = 0, j = 0;
  while (i < asil.length) {
    if (j >= tts.length) { sonuc[i++] = tts[tts.length - 1].p; continue; }
    if (asil[i] === tts[j].n) { sonuc[i++] = tts[j++].p; continue; }
    // eşitlenme noktası ara: en yakın (di + dj) çift
    let bulunan = null;
    for (let toplam = 1; toplam <= 2 * PENCERE && !bulunan; toplam++) {
      for (let di = Math.max(0, toplam - PENCERE); di <= Math.min(PENCERE, toplam); di++) {
        const dj = toplam - di;
        if (i + di >= asil.length || j + dj >= tts.length) continue;
        if (asil[i + di] && asil[i + di] === tts[j + dj].n
          && (i + di + 1 >= asil.length || j + dj + 1 >= tts.length || asil[i + di + 1] === tts[j + dj + 1].n)) { bulunan = { di, dj }; break; }
      }
    }
    if (!bulunan) { sonuc[i++] = tts[j++].p; continue; }
    for (let k = 0; k < bulunan.di; k++) sonuc[i + k] = tts[Math.min(j + k, tts.length - 1)].p;
    i += bulunan.di; j += bulunan.dj;
  }
  for (let k = 1; k < sonuc.length; k++) if (sonuc[k] < sonuc[k - 1]) sonuc[k] = sonuc[k - 1]; // parça sırası geri gitmez
  return sonuc;
}

function srtKelimeleri(srt) {
  const cikti = [];
  const re = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})\s*\r?\n([^\r\n]*)/g;
  let m;
  while ((m = re.exec(String(srt || "")))) {
    cikti.push({ t0: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, "0") / 1000, t1: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8].padEnd(3, "0") / 1000, metin: m[9].trim() });
  }
  return cikti;
}

// Kelime zamanlarını motorun PARÇA SINIRLARINA oturtur. Parça sınırları sentezden gelir, kesindir;
// Whisper'ın kelime zamanları parçanın içinde güvenilirse korunur, değilse (parça dışına taşan,
// tek noktaya yığılan zamanlar) parçanın süresi kelimelere karakter uzunluğuyla orantılı dağıtılır.
// whisperSrt null ise bütün parçalar orantılı kurulur. Çıktı: asıl senaryonun kelimesi başına bir cue.
// kayitli[parça no] = {kelimeler, zaman: [[bas, bit] parça başına göre]}: parçanın daha önce hesaplanmış kelime
// zamanları (parça önbelleği). Kelimeleri tutuyorsa Whisper'a bakılmaz: aynı parça her çalıştırmada aynı zamanı
// verir, böylece değişmeyen cümlelerin sahneleri derleyiciden birebir aynı çıkar (render önbelleği tutar).
function parcaliMikroSrt(parcalar, asilMetin, whisperSrt = null, kayitli = null) {
  const kelimeler = kelimelereBol(asilMetin);
  if (!kelimeler.length || !(parcalar || []).length) return { srt: "", kelime: 0, orantiliParca: 0, parca: 0 };
  const parcaNo = kelimeParcalari(parcalar, kelimeler);
  let w = whisperSrt ? srtKelimeleri(whisperSrt) : null;
  if (w && w.length !== kelimeler.length) w = null; // hizalayıcı senaryo kelimesi başına bir cue yazar; tutmuyorsa güvenme
  const zaman = new Array(kelimeler.length);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const parcaZaman = [];
  let kayittan = 0;
  let orantiliParca = 0, i = 0;
  while (i < kelimeler.length) {
    let son = i;
    while (son + 1 < kelimeler.length && parcaNo[son + 1] === parcaNo[i]) son++;
    const p = parcalar[parcaNo[i]];
    const adet = son - i + 1;
    const kelimeAnahtari = kelimeler.slice(i, son + 1).map(normKelime).join(" ");
    const kay = kayitli && kayitli[parcaNo[i]];
    const kayitGecerli = !!(kay && kay.kelimeler === kelimeAnahtari && Array.isArray(kay.zaman) && kay.zaman.length === adet
      && kay.zaman.every((z) => Array.isArray(z) && z[0] >= -0.3 && z[1] >= z[0] && z[1] <= p.bit - p.bas + 0.4));
    let gecerli = !kayitGecerli && !!w && p.bit > p.bas;
    if (gecerli) {
      let artan = 0;
      for (let k = i; k <= son; k++) {
        if (w[k].t0 < p.bas - 0.25 || w[k].t1 > p.bit + 0.35 || w[k].t1 < w[k].t0) { gecerli = false; break; }
        if (k > i && w[k].t0 > w[k - 1].t0 + 0.01) artan++;
      }
      if (gecerli && adet > 1 && artan < Math.floor((adet - 1) * 0.8)) gecerli = false;
    }
    let kaynak = "orantili";
    if (kayitGecerli) {
      for (let k = i; k <= son; k++) zaman[k] = [r3(p.bas + kay.zaman[k - i][0]), r3(p.bas + kay.zaman[k - i][1])];
      kaynak = "kayit"; kayittan++;
    } else if (gecerli) {
      kaynak = "whisper";
      let onceki = p.bas;
      for (let k = i; k <= son; k++) {
        const t0 = Math.min(Math.max(w[k].t0, onceki), p.bit - 0.02);
        const t1 = Math.min(Math.max(w[k].t1, t0 + 0.02), p.bit);
        zaman[k] = [t0, t1];
        onceki = t0;
      }
    } else {
      orantiliParca++;
      const toplam = kelimeler.slice(i, son + 1).reduce((t, k) => t + k.length + 1, 0);
      let t = p.bas;
      for (let k = i; k <= son; k++) {
        const bit = t + ((p.bit - p.bas) * (kelimeler[k].length + 1)) / toplam;
        zaman[k] = [t, bit];
        t = bit;
      }
    }
    parcaZaman.push({ parca: parcaNo[i], kelimeler: kelimeAnahtari, kaynak, zaman: zaman.slice(i, son + 1).map(([a, b]) => [r3(a - p.bas), r3(b - p.bas)]) });
    i = son + 1;
  }
  const srt = kelimeler.map((k, n) => `${n + 1}\n${srtZaman(zaman[n][0])} --> ${srtZaman(zaman[n][1])}\n${k}\n`).join("\n");
  return { srt, kelime: kelimeler.length, orantiliParca, parca: new Set(parcaNo).size, kayittan, parcaZaman };
}

// KISMİ HİZALAMA. Kelime zamanı kayıtlı parçalar Whisper'a hiç verilmez: yalnız yeni parçaların sesi kesilip
// uç uca eklenir, Whisper o kısa sesi dinler (9 dk'lık anlatımda ~2,5 dk yerine saniyeler).
// kismiPlan: hangi ses aralıkları (dilim) kesilecek, her dilimde hangi kelimeler var.
//   on = parcaliMikroSrt(parcalar, metin, null, kayitli) (kayıtlı parçalar "kayit", gerisi "orantili")
// Dönen null ise kısmi hizalama uygun değil (kayıt yok, konum bilgisi yok, metnin çoğu yeni): tam hizalama yapılır.
function kismiPlan(parcalar, on, enCokYeniOran = 0.6) {
  if (!on || !on.kayittan || !Array.isArray(on.parcaZaman)) return null;
  if ((parcalar || []).some((p) => !Number.isFinite(p.konum) || !Number.isFinite(p.son) || !(p.son > p.konum))) return null;
  let i0 = 0;
  const gruplar = on.parcaZaman.map((z) => { const g = { parca: z.parca, bas: i0, adet: z.zaman.length, yeni: z.kaynak !== "kayit" }; i0 += g.adet; return g; });
  const yeniKelime = gruplar.reduce((n, g) => n + (g.yeni ? g.adet : 0), 0);
  if (!yeniKelime || yeniKelime > i0 * enCokYeniOran) return null;
  const dilimler = [];
  for (const g of gruplar) {
    if (!g.yeni) continue;
    const p = parcalar[g.parca], sonraki = parcalar[g.parca + 1];
    const bit = sonraki ? sonraki.konum : p.son; // sonraki parçanın başına kadar: aradaki sessizlik de girer
    const son = dilimler[dilimler.length - 1];
    if (son && son.sonParca === g.parca - 1) { son.bit = bit; son.sonParca = g.parca; son.gruplar.push(g); } // art arda yeni parçalar tek dilim
    else dilimler.push({ bas: p.konum, bit, sonParca: g.parca, gruplar: [g] });
  }
  if (!dilimler.length || dilimler.length > 60) return null;
  return { dilimler, yeniKelime, toplamKelime: i0 };
}

// Kısa sesin Whisper cue'larını (yeni kelime başına bir cue, kısa sesin zamanında) asıl sesin zamanına
// taşır ve bütün kelimeleri kapsayan mikro-SRT'yi kurar (kayıtlı parçaların kelimeleri onSrt'den gelir;
// parcaliMikroSrt onları zaten kayıttan okur). Cue sayısı tutmuyorsa null.
function kismiBirlestir(onSrt, plan, kisaSrt, asilMetin) {
  const kelimeler = kelimelereBol(asilMetin);
  const tum = srtKelimeleri(onSrt).map((x) => [x.t0, x.t1]);
  const cue = srtKelimeleri(kisaSrt);
  if (tum.length !== kelimeler.length || cue.length !== plan.yeniKelime) return null;
  let kisaBas = 0, c = 0;
  for (const d of plan.dilimler) {
    for (const g of d.gruplar) for (let k = 0; k < g.adet; k++) { const q = cue[c++]; tum[g.bas + k] = [q.t0 - kisaBas + d.bas, q.t1 - kisaBas + d.bas]; }
    kisaBas += d.bit - d.bas;
  }
  return kelimeler.map((k, n) => `${n + 1}\n${srtZaman(tum[n][0])} --> ${srtZaman(tum[n][1])}\n${k}\n`).join("\n");
}

function imzaHesapla(parcalar) {
  return crypto.createHash("sha256").update(JSON.stringify(parcalar)).digest("hex").slice(0, 24);
}

function sonucSatiri(stdout) {
  const satirlar = String(stdout || "").split(/\r?\n/);
  for (let i = satirlar.length - 1; i >= 0; i--) {
    if (satirlar[i].startsWith("SONUC ")) { try { return JSON.parse(satirlar[i].slice(6)); } catch (e) { return null; } }
  }
  return null;
}

function olustur({ repoKok, yuklemeDir, ffmpeg = "ffmpeg", ffprobe = "ffprobe", gunluk = console.log, sesBaslarken = null,
  whisperPython = path.join(os.homedir(), ".ytp-whisper", process.platform === "win32" ? "Scripts" : "bin", process.platform === "win32" ? "python.exe" : "python"),
  isci = path.join(__dirname, "yerel_tts_uret.py"), hizalayici = path.join(__dirname, "ses_hizala.py") } = {}) {
  const aktif = new Map(); // isId → { surec, iptal }
  const kokDizin = path.join(yuklemeDir, "yerel-tts");
  const durumYolu = (isId) => path.join(kokDizin, isId, "durum.json");
  const oku = (yol, yoksa = null) => { try { return JSON.parse(fs.readFileSync(yol, "utf8").replace(/^\uFEFF/, "")); } catch (e) { return yoksa; } };
  function durumYaz(isId, yama) {
    const d = Object.assign({}, oku(durumYolu(isId)) || {}, yama, { guncelleme: Date.now() });
    fs.mkdirSync(path.dirname(durumYolu(isId)), { recursive: true });
    fs.writeFileSync(durumYolu(isId), JSON.stringify(d, null, 1));
    return d;
  }

  function ayarCoz(kanalAd) {
    if (!KANAL_AD.test(String(kanalAd || ""))) throw new Error("kanal adı geçersiz");
    const a = kanal.oku(repoKok, kanalAd).yerelTts;
    return a && typeof a === "object" ? a : {};
  }
  const klasorCoz = (a) => path.resolve(String((a && a.klasor) || process.env.YEREL_TTS_DIR || path.join(os.homedir(), "Desktop", "tts")));
  const pythonYolu = (klasor) => (process.platform === "win32" ? path.join(klasor, ".venv", "Scripts", "python.exe") : path.join(klasor, ".venv", "bin", "python"));
  function sesListesi(klasor) {
    try { return fs.readdirSync(path.join(klasor, "voices")).filter((d) => /\.wav$/i.test(d)).map((d) => d.replace(/\.wav$/i, "")).sort(); }
    catch (e) { return []; }
  }

  function kurulum(kanalAd) {
    const a = ayarCoz(kanalAd);
    const klasor = klasorCoz(a);
    const eksik = [];
    const motor = fs.existsSync(path.join(klasor, "tts_engine.py"));
    const python = fs.existsSync(pythonYolu(klasor));
    if (!fs.existsSync(klasor)) eksik.push(`TTS klasörü yok: ${klasor}`);
    else {
      if (!motor) eksik.push("tts_engine.py yok (yanlış klasör?)");
      if (!python) eksik.push(".venv yok — TTS klasöründe kurulum.bat çalıştırılmalı");
    }
    const sesler = sesListesi(klasor);
    const ses = String(a.ses || "");
    const sesVar = !ses || sesler.some((s) => s.toLowerCase() === ses.toLowerCase());
    if (ses && !sesVar) eksik.push(`"${ses}" sesi voices/ klasöründe yok (olanlar: ${sesler.join(", ") || "yok"})`);
    const whisper = fs.existsSync(whisperPython) && fs.existsSync(hizalayici);
    return { etkin: !!a.etkin, kurulu: eksik.length === 0, klasor, python, motor, sesler, ses: ses || null, sesVar, dil: a.dil || null,
      whisper, hizalama: a.hizalama === "orantili" || !whisper ? "orantili" : "whisper", eksik };
  }

  function calistir(exe, args, { sinirMs, satir = null, isId = null, env = null } = {}) {
    return new Promise((resolve) => {
      let p;
      try { p = spawn(exe, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: Object.assign({}, process.env, env || {}) }); }
      catch (e) { resolve({ kod: -1, stdout: "", stderr: String(e.message) }); return; }
      if (isId && aktif.has(isId)) aktif.get(isId).surec = p;
      let stdout = "", stderr = "", yarim = "";
      const zaman = setTimeout(() => { oldur(p); stderr += "\n[süre sınırı aşıldı]"; }, sinirMs);
      p.stdout.on("data", (v) => {
        const m = v.toString();
        if (stdout.length < 2 * 1024 * 1024) stdout += m;
        if (!satir) return;
        const parca = (yarim + m).split(/\r?\n/);
        yarim = parca.pop();
        for (const s of parca) { try { satir(s); } catch (e) {} }
      });
      p.stderr.on("data", (v) => { stderr = (stderr + v.toString()).slice(-8000); });
      p.on("error", (e) => { clearTimeout(zaman); resolve({ kod: -1, stdout, stderr: String(e.message) }); });
      p.on("close", (kod) => { clearTimeout(zaman); resolve({ kod, stdout, stderr }); });
    });
  }
  function oldur(p) {
    if (!p || p.exitCode !== null) return;
    try {
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      else p.kill("SIGKILL");
    } catch (e) {}
  }

  // Yalnız yeni parçaların sesini kesip Whisper'a verir. Dönen: { srt (bütün kelimeler), eslesme, kelime } | null.
  async function kismiHizala({ parcalar, on, asilMetin, y, dil, model, isId }) {
    const wav = y("yerel-ses.wav");
    const plan = fs.existsSync(wav) ? kismiPlan(parcalar, on) : null;
    if (!plan) return null;
    const kisaWav = y("yerel-ses.kismi.wav"), kisaMetin = y("yerel-ses.kismi.txt"), kisaSrt = y("yerel-ses.kismi.srt");
    const temizle = () => { for (const d of [kisaWav, kisaMetin, kisaSrt]) { try { fs.rmSync(d, { force: true }); } catch (e) {} } };
    try {
      const n = plan.dilimler.length;
      const suzgec = plan.dilimler.map((d, i) => `[0:a]atrim=start=${d.bas.toFixed(6)}:end=${d.bit.toFixed(6)},asetpts=PTS-STARTPTS[s${i}]`).join(";")
        + ";" + plan.dilimler.map((_, i) => `[s${i}]`).join("") + `concat=n=${n}:v=0:a=1[o]`;
      const c = await calistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-i", wav, "-filter_complex", suzgec, "-map", "[o]", kisaWav], { sinirMs: 5 * 60 * 1000 });
      if (c.kod !== 0 || !fs.existsSync(kisaWav)) return null;
      const kelimeler = kelimelereBol(asilMetin);
      fs.writeFileSync(kisaMetin, plan.dilimler.flatMap((d) => d.gruplar.flatMap((g) => kelimeler.slice(g.bas, g.bas + g.adet))).join(" "), "utf8");
      const h = await calistir(whisperPython, ["-I", hizalayici, kisaWav, kisaMetin, kisaSrt, dil, model], { sinirMs: 30 * 60 * 1000, isId });
      let ho = null;
      try { const ham = String(h.stdout).trim(); ho = JSON.parse(ham.slice(ham.lastIndexOf("{"))); } catch (e) {}
      if (h.kod !== 0 || !ho || !ho.ok || !fs.existsSync(kisaSrt) || !((ho.eslesme || 0) >= 0.6)) return null;
      const srt = kismiBirlestir(on.srt, plan, fs.readFileSync(kisaSrt, "utf8"), asilMetin);
      return srt ? { srt, eslesme: ho.eslesme, kelime: plan.yeniKelime, dilim: n } : null;
    } finally { temizle(); }
  }

  // İşçiyi çalıştırır: metin → wav + parça zamanları.
  async function sentezle({ klasor, a, metinYolu, wav, parcalarYolu, dil, isId = null, ilerleme = null, onbellek = null }) {
    const args = [isci, "--tts-klasor", klasor, "--metin", metinYolu, "--cikti", wav, "--parcalar", parcalarYolu, "--dil", dil];
    if (onbellek) {
      args.push("--onbellek", onbellek);
      if (Number.isFinite(Number(a.izgaraSn)) && a.izgaraSn !== null && a.izgaraSn !== "") args.push("--izgara", String(Number(a.izgaraSn)));
    }
    if (a.ses) args.push("--ses", String(a.ses));
    for (const [bayrak, alan] of [["--temperature", "temperature"], ["--exaggeration", "exaggeration"], ["--cfg", "cfg"], ["--top-p", "topP"], ["--repetition-penalty", "repetitionPenalty"]]) {
      if (Number.isFinite(Number(a[alan])) && a[alan] !== null && a[alan] !== "") args.push(bayrak, String(Number(a[alan])));
    }
    const r = await calistir(pythonYolu(klasor), args, { sinirMs: 4 * 60 * 60 * 1000, isId, env: { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
      satir: (s) => { const m = s.match(/^ILERLEME\s+(\d+)\/(\d+)/); if (m && ilerleme) ilerleme(Number(m[1]), Number(m[2])); } });
    const s = sonucSatiri(r.stdout);
    if (!s) throw new Error(`yerel TTS işçisi sonuç vermedi (çıkış ${r.kod}): ${(r.stderr || r.stdout).slice(-400).replace(/\s+/g, " ")}`);
    if (!s.ok || !fs.existsSync(wav)) throw new Error("yerel TTS: " + (s.hata || "ses dosyası yazılmadı"));
    return s;
  }

  function ciktiDizini(isId, kanalAd, isKlasor) {
    if (isKlasor) {
      try {
        const d = path.join(kanal.kanalDizin(repoKok, kanalAd), "isler", kanal.adDogrula(isKlasor, "iş"));
        if (fs.existsSync(d)) return d;
      } catch (e) {}
    }
    return path.join(kokDizin, isId);
  }

  async function uret(isId, kanalAd, { isKlasor, metin, asilMetin, dil, zorla }) {
    const kayit = aktif.get(isId);
    const iptalMi = () => { if (kayit.iptal) throw new Error("iptal edildi"); };
    const t0 = Date.now();
    try {
      const a = ayarCoz(kanalAd);
      const k = kurulum(kanalAd);
      if (!k.kurulu) throw new Error("yerel TTS kurulu değil: " + k.eksik.join("; "));
      const klasor = k.klasor;
      const hedefDil = /^[a-z]{2}$/.test(String(a.dil || dil || "")) ? String(a.dil || dil) : "en";
      const dizin = ciktiDizini(isId, kanalAd, isKlasor);
      fs.mkdirSync(dizin, { recursive: true });
      const y = (ad) => path.join(dizin, ad);
      const hizalamaMetni = String(asilMetin || metin);
      const imza = imzaHesapla([metin, hizalamaMetni, hedefDil, a.ses || "", a.temperature ?? null, a.exaggeration ?? null, a.cfg ?? null, a.topP ?? null, a.repetitionPenalty ?? null]);
      durumYaz(isId, { asama: "uretim", ilerleme: 0, hata: null, kanal: kanalAd, dizin, baslangic: t0, ses: a.ses || null, dil: hedefDil });

      const eski = oku(y("yerel-ses.ozet.json"));
      if (!zorla && eski && eski.imza === imza && fs.existsSync(y("yerel-ses.mp3")) && fs.existsSync(y("yerel-ses.srt"))) {
        durumYaz(isId, { asama: "bitti", ilerleme: 1, onbellek: true, ozet: eski, bitis: Date.now() });
        gunluk(`[yerel-tts] ${isId}: aynı metin ve ses için hazır kayıt kullanıldı (${Math.round(eski.sure)} sn)`);
        return;
      }
      for (const ad of ["yerel-ses.mp3", "yerel-ses.srt", "yerel-ses.whisper.srt", "yerel-ses.ozet.json", "yerel-ses.wav", "yerel-ses.parcalar.json"]) { try { fs.rmSync(y(ad), { force: true }); } catch (e) {} }
      // PARÇA ÖNBELLEĞİ: senaryoda birkaç cümle değişince yalnız o parçalar üretilir (ölçüldü 2026-11-18:
      // 103 parçalık anlatım her seferinde baştan ~11 dk; bir videoda ses 4 kez alındı). İş klasörüne değil
      // yardımcının çalışma klasörüne yazılır. Metin ve ayarlar AYNIYKEN "zorla" = kullanıcı başka bir okuma
      // istiyor: önbellek boşaltılır, hepsi yeniden üretilir.
      const parcaOnbellek = path.join(kokDizin, isId, "parca-onbellek");
      if (zorla && eski && eski.imza === imza) { try { fs.rmSync(parcaOnbellek, { recursive: true, force: true }); } catch (e) {} }
      fs.writeFileSync(y("yerel-ses.metin.txt"), metin, "utf8");
      fs.writeFileSync(y("yerel-ses.asil.txt"), hizalamaMetni, "utf8");

      // 1. sentez
      let sonYazim = 0;
      const s = await sentezle({ klasor, a, metinYolu: y("yerel-ses.metin.txt"), wav: y("yerel-ses.wav"), parcalarYolu: y("yerel-ses.parcalar.json"), dil: hedefDil, isId, onbellek: parcaOnbellek,
        ilerleme: (i, n) => { if (Date.now() - sonYazim > 3000) { sonYazim = Date.now(); durumYaz(isId, { ilerleme: +(i / n).toFixed(3), parca: `${i}/${n}` }); } } });
      iptalMi();

      // 2. mp3 (montaj ve tarayıcı için; 24 kHz mono kaynak → 44,1 kHz mono 128 kbps)
      durumYaz(isId, { asama: "donusum", ilerleme: 1 });
      const c = await calistir(ffmpeg, ["-hide_banner", "-v", "error", "-y", "-i", y("yerel-ses.wav"), "-ac", "1", "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", "128k", y("yerel-ses.mp3")], { sinirMs: 10 * 60 * 1000 });
      if (c.kod !== 0 || !fs.existsSync(y("yerel-ses.mp3"))) throw new Error("yerel TTS: mp3 dönüşümü başarısız — " + c.stderr.slice(-300).replace(/\s+/g, " "));
      iptalMi(); // wav hizalamadan sonra silinir: kısmi hizalama parçaları ondan keser

      // 3. hizalama: Whisper (kelime düzeyi) → olmazsa motorun parça zamanlarından orantılı
      durumYaz(isId, { asama: "hizalama" });
      const parcalar = oku(y("yerel-ses.parcalar.json"), []) || [];
      let hizalama = "orantili", eslesme = null, uyari = null, whisperSrt = null, kismi = null;
      // Parçaların kayıtlı kelime zamanları (önceki çalıştırmadan). Hepsi kayıtlıysa Whisper hiç çalışmaz.
      const zamanYolu = (p) => (p && /^[0-9a-f]{16,64}$/.test(String(p.anahtar || "")) ? path.join(parcaOnbellek, p.anahtar + ".zaman.json") : null);
      const kayitli = parcalar.map((p) => { const yz = zamanYolu(p); return yz ? oku(yz) : null; });
      const on = parcaliMikroSrt(parcalar, hizalamaMetni, null, kayitli);
      const hepsiKayitli = on.kelime > 0 && on.kayittan === on.parca;
      if (hepsiKayitli) { hizalama = "onbellek"; eslesme = eski && Number.isFinite(eski.eslesme) ? eski.eslesme : null; }
      else if (k.hizalama === "whisper") {
        // Önce kısmi: yalnız yeni parçalar. Olmazsa (ya da sonuç zayıfsa) aşağıdaki tam hizalama.
        try { kismi = await kismiHizala({ parcalar, on, asilMetin: hizalamaMetni, y, dil: hedefDil, model: String(a.whisperModel || "small"), isId }); }
        catch (e) { kismi = null; }
        iptalMi();
      }
      if (kismi) { hizalama = "whisper"; eslesme = kismi.eslesme; whisperSrt = kismi.srt; }
      else if (!hepsiKayitli && k.hizalama === "whisper") {
        const h = await calistir(whisperPython, ["-I", hizalayici, y("yerel-ses.mp3"), y("yerel-ses.asil.txt"), y("yerel-ses.whisper.srt"), hedefDil, String(a.whisperModel || "small")], { sinirMs: 60 * 60 * 1000, isId });
        let ho = null;
        try { const ham = String(h.stdout).trim(); ho = JSON.parse(ham.slice(ham.lastIndexOf("{"))); } catch (e) {}
        if (h.kod === 0 && ho && ho.ok && fs.existsSync(y("yerel-ses.whisper.srt"))) { hizalama = "whisper"; eslesme = ho.eslesme; whisperSrt = fs.readFileSync(y("yerel-ses.whisper.srt"), "utf8"); }
        else uyari = "Whisper hizalaması başarısız, orantılı zamanlama kullanıldı: " + ((ho && ho.hata) || (h.stderr || h.stdout).slice(-200).replace(/\s+/g, " "));
      }
      iptalMi();
      try { fs.rmSync(y("yerel-ses.wav"), { force: true }); } catch (e) {}
      // Kelime zamanları motorun kesin parça sınırlarına oturtulur; Whisper yalnız parça İÇİNİ inceltir.
      const o = parcaliMikroSrt(parcalar, hizalamaMetni, whisperSrt, kayitli);
      for (const z of o.parcaZaman) {
        const yz = z.kaynak === "whisper" ? zamanYolu(parcalar[z.parca]) : null;
        if (yz) { try { fs.writeFileSync(yz, JSON.stringify({ kelimeler: z.kelimeler, zaman: z.zaman })); } catch (e) {} }
      }
      if (!o.kelime) throw new Error("yerel TTS: altyazı zamanları kurulamadı (parça listesi boş)");
      fs.writeFileSync(y("yerel-ses.srt"), o.srt, "utf8");
      const kelime = o.kelime;
      const ozet = { imza, sure: s.sure, kelime, eslesme, hizalama, orantiliParca: o.orantiliParca, uyari, ses: a.ses || null, dil: hedefDil, cihaz: s.cihaz, parca: s.parca,
        uretimSn: s.uretim_sn, toplamSn: Math.round((Date.now() - t0) / 1000), tarih: new Date().toISOString(),
        onbellekten: s.onbellekten ?? null, uretilen: s.uretilen ?? null, zamanKayittan: o.kayittan,
        hizalananKelime: kismi ? kismi.kelime : (hizalama === "whisper" ? kelime : 0) };
      fs.writeFileSync(y("yerel-ses.ozet.json"), JSON.stringify(ozet, null, 1), "utf8");
      durumYaz(isId, { asama: "bitti", ilerleme: 1, onbellek: false, ozet, bitis: Date.now() });
      gunluk(`[yerel-tts] ${isId}: ${Math.round(s.sure)} sn ses, ${ozet.toplamSn} sn'de (${s.cihaz}, hizalama: ${hizalama}`
        + (s.onbellekten != null ? `, ${s.uretilen} parça üretildi, ${s.onbellekten} önbellekten` : "")
        + (kismi ? `, yalnız ${kismi.kelime} kelime hizalandı` : "") + ")");
    } catch (e) {
      durumYaz(isId, { asama: kayit.iptal ? "iptal" : "hata", hata: String((e && e.message) || e), bitis: Date.now() });
      gunluk(`[yerel-tts] ${isId}: ${kayit.iptal ? "iptal" : "HATA"} — ${e.message}`);
    } finally {
      aktif.delete(isId);
    }
  }

  function durumGorunumu(isId) {
    const d = oku(durumYolu(isId));
    if (!d) return { ok: true, asama: "yok" };
    if (CALISAN.has(d.asama) && !aktif.has(isId)) return Object.assign({ ok: true }, d, { asama: "kesildi", hata: "yardımcı yeniden başlamış; seslendirme yarıda kaldı" });
    return Object.assign({ ok: true }, d);
  }

  // Kurulum sınaması: kısa bir cümleyi gerçekten üretir (model yükleme dahil ~1-2 dk).
  async function dene(kanalAd, metin) {
    const a = ayarCoz(kanalAd);
    const k = kurulum(kanalAd);
    if (!k.kurulu) return { ok: false, hata: "yerel TTS kurulu değil: " + k.eksik.join("; "), kurulum: k };
    const dil = /^[a-z]{2}$/.test(String(a.dil || "")) ? a.dil : "en";
    const dizin = path.join(kokDizin, "_deneme");
    fs.mkdirSync(dizin, { recursive: true });
    const y = (ad) => path.join(dizin, ad);
    fs.writeFileSync(y("metin.txt"), String(metin || (dil === "es" ? "Esta es una prueba de la voz local." : "This is a test of the local voice.")), "utf8");
    const t0 = Date.now();
    const s = await sentezle({ klasor: k.klasor, a, metinYolu: y("metin.txt"), wav: y("deneme.wav"), parcalarYolu: y("parcalar.json"), dil });
    return { ok: true, dosya: y("deneme.wav"), sure: s.sure, cihaz: s.cihaz, toplamSn: Math.round((Date.now() - t0) / 1000), ses: a.ses || null, dil, kurulum: k };
  }

  async function rota(req, res, url, { yetkili, jsonOku, cevap }) {
    const yolAdi = url.split("?")[0];
    if (!yolAdi.startsWith("/yerel-tts/")) return false;
    if (!yetkili(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return true; }
    let m = yolAdi.match(/^\/yerel-tts\/kanal\/([^/]+)$/);
    if (req.method === "GET" && m) {
      try { cevap(res, 200, { ok: true, kurulum: kurulum(m[1]) }); } catch (e) { cevap(res, 400, { ok: false, hata: e.message }); }
      return true;
    }
    m = yolAdi.match(/^\/yerel-tts\/kanal\/([^/]+)\/dene$/);
    if (req.method === "POST" && m) {
      const veri = await jsonOku(req).catch(() => ({}));
      if ([...aktif.values()].length) { cevap(res, 200, { ok: true, deneme: { ok: false, hata: "şu an bir seslendirme sürüyor; bitince dene" } }); return true; }
      try { cevap(res, 200, { ok: true, deneme: await dene(m[1], veri && veri.metin) }); }
      catch (e) { cevap(res, 200, { ok: true, deneme: { ok: false, hata: String((e && e.message) || e) } }); }
      return true;
    }
    m = yolAdi.match(/^\/yerel-tts\/is\/([^/]+)\/([a-z]+)$/);
    if (!m) { cevap(res, 404, { ok: false, hata: "bilinmeyen yerel TTS ucu" }); return true; }
    const isId = m[1], islem = m[2];
    if (!IS_ID.test(isId) || isId.includes("..")) { cevap(res, 400, { ok: false, hata: "iş kimliği geçersiz" }); return true; }

    if (req.method === "GET" && islem === "durum") { cevap(res, 200, durumGorunumu(isId)); return true; }
    if (req.method === "GET" && islem === "sonuc") {
      const d = oku(durumYolu(isId));
      if (!d || d.asama !== "bitti" || !d.dizin) { cevap(res, 409, { ok: false, hata: "bu işin bitmiş seslendirmesi yok" }); return true; }
      const mp3 = path.join(d.dizin, "yerel-ses.mp3"), srt = path.join(d.dizin, "yerel-ses.srt");
      if (!fs.existsSync(mp3) || !fs.existsSync(srt)) { cevap(res, 409, { ok: false, hata: "seslendirme dosyaları silinmiş; yeniden üret" }); return true; }
      const o = d.ozet || {};
      cevap(res, 200, { ok: true, sesB64: fs.readFileSync(mp3).toString("base64"), srt: fs.readFileSync(srt, "utf8"), sure: o.sure, kelime: o.kelime,
        eslesme: o.eslesme, hizalama: o.hizalama, uyari: o.uyari || null, ses: o.ses, dil: o.dil, cihaz: o.cihaz, toplamSn: o.toplamSn, onbellek: !!d.onbellek, dosya: mp3 });
      return true;
    }
    if (req.method !== "POST") { cevap(res, 405, { ok: false, hata: "POST gerekli" }); return true; }
    const veri = await jsonOku(req, 4 * 1024 * 1024).catch(() => ({}));
    if (islem === "iptal") {
      const a = aktif.get(isId);
      if (a) { a.iptal = true; oldur(a.surec); }
      cevap(res, 200, { ok: true, calisiyordu: !!a });
      return true;
    }
    if (islem === "baslat") {
      const metin = String(veri.metin || "").trim();
      if (!metin) { cevap(res, 400, { ok: false, hata: "metin boş" }); return true; }
      if (aktif.has(isId)) { cevap(res, 200, { ok: true, zatenCalisiyor: true }); return true; }
      let k;
      try { k = kurulum(veri.kanal); } catch (e) { cevap(res, 400, { ok: false, hata: e.message }); return true; }
      if (!k.kurulu) { cevap(res, 200, { ok: true, basladi: false, kuruluDegil: true, eksik: k.eksik }); return true; }
      const mesgul = [...aktif.keys()][0];
      if (mesgul) { cevap(res, 200, { ok: true, basladi: false, mesgul: true, mesgulIs: mesgul }); return true; }
      if (veri.ses !== undefined && !SES_AD.test(String(veri.ses))) { cevap(res, 400, { ok: false, hata: "ses adı geçersiz" }); return true; }
      aktif.set(isId, { iptal: false, surec: null });
      // Ses modeli ekran kartını ister; arkada süren final ön ısıtması (uretici.js) varsa durur — ses zaten planı değiştirecek.
      if (sesBaslarken) { try { sesBaslarken(isId); } catch (e) {} }
      durumYaz(isId, { asama: "uretim", ilerleme: 0, hata: null, kanal: veri.kanal, baslangic: Date.now(), onbellek: false, ozet: null });
      uret(isId, veri.kanal, { isKlasor: veri.is, metin, asilMetin: String(veri.asilMetin || "").trim() || metin, dil: veri.dil, zorla: !!veri.zorla });
      cevap(res, 200, { ok: true, basladi: true, ses: k.ses, hizalama: k.hizalama });
      return true;
    }
    cevap(res, 404, { ok: false, hata: "bilinmeyen yerel TTS işlemi: " + islem });
    return true;
  }

  return { rota, kurulum, dene, durumGorunumu, aktifIsler: () => [...aktif.keys()], kokDizin, _test: { uret, aktif, durumYaz, ciktiDizini } };
}

module.exports = { olustur, orantiliMikroSrt, parcaliMikroSrt, kelimeParcalari, srtKelimeleri, imzaHesapla, srtZaman, kismiPlan, kismiBirlestir };
