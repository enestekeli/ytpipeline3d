#!/usr/bin/env node
// YT Pipeline — Claude Code MCP sunucusu (stdio).
//
// Claude Code bu süreci başlatır (repo kökündeki .mcp.json). Süreç uzantıya doğrudan
// ulaşamaz: komutu yerel yardımcının köprü kuyruğuna bırakır (../mcp-kopru.js), uzantı
// kuyruğu yoklar, dashboard düğmeleriyle AYNI işleyiciden geçirip sonucu yazar.
// Harici bağımlılık yok: MCP'nin stdio JSON-RPC'si elle konuşuluyor. stdout YALNIZ protokol
// içindir; her tanı mesajı stderr'e gider.

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { incelemeIstemleri } = require("./inceleme.js");

const REPO_KOK = path.join(__dirname, "..", "..");
const ANAHTAR_DIZIN = path.join(REPO_KOK, ".mcp");
const SURUM = "1.0.0";

const log = (...a) => process.stderr.write("[yt-pipeline-mcp] " + a.join(" ") + "\n");
const uyu = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Yardımcıyı bulma ----------------------------------------------------------------------

async function istek(h, yol, secenekler = {}, timeoutMs = 150000) {
  const ac = new AbortController();
  const zaman = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(`http://127.0.0.1:${h.port}${yol}`, {
      ...secenekler, signal: ac.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + h.anahtar, ...(secenekler.headers || {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.hata || "HTTP " + r.status);
    return j;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error(`yardımcı (port ${h.port}) cevap vermedi`);
    if (e && /fetch failed|ECONNREFUSED/i.test(String(e.message || e.cause))) throw new Error(`yardımcı (port ${h.port}) kapalı — start.bat açık mı?`);
    throw e;
  } finally { clearTimeout(zaman); }
}

async function yardimcilar() {
  let dosyalar = [];
  try { dosyalar = fs.readdirSync(ANAHTAR_DIZIN).filter((d) => /^helper-\d+\.json$/.test(d)); } catch (e) {}
  const sonuc = [];
  await Promise.all(dosyalar.map(async (d) => {
    let k;
    try { k = JSON.parse(fs.readFileSync(path.join(ANAHTAR_DIZIN, d), "utf8")); } catch (e) { return; }
    const h = { port: Number(k.port), anahtar: String(k.anahtar || "") };
    try {
      const durum = await istek(h, "/mcp/claude/durum", { method: "GET" }, 3000);
      sonuc.push({ ...h, kanal: durum.kanal, uzanti_son_gorulme_sn: durum.uzanti_son_gorulme_sn });
    } catch (e) { /* kapalı ya da eski anahtar: yok say */ }
  }));
  return sonuc.sort((a, b) => a.port - b.port);
}

async function yardimciSec(kanal) {
  const liste = await yardimcilar();
  if (!liste.length) {
    throw new Error("Çalışan YT Pipeline yardımcısı bulunamadı. Kanalın start.bat'ını aç (yardımcı açılınca .mcp/helper-<port>.json yazar), Chrome'da uzantı açık olsun.");
  }
  if (kanal) {
    const k = String(kanal).trim();
    const h = liste.find((x) => x.kanal === k || String(x.port) === k);
    if (!h) throw new Error(`"${k}" kanalı/portu için çalışan yardımcı yok. Açık olanlar: ${liste.map((x) => `${x.kanal || "?"} (port ${x.port})`).join(", ")}`);
    return h;
  }
  if (liste.length > 1) {
    throw new Error(`Birden fazla kanal açık; kanal parametresi ver: ${liste.map((x) => `${x.kanal || "?"} (port ${x.port})`).join(", ")}`);
  }
  return liste[0];
}

// Testler sahte yardımcıya yönlendirebilsin diye araçlar seçiciyi buradan çağırır.
let secici = yardimciSec;
// onayla sonrası durum değişimi beklemesi (test kancası: _onayBeklemeAyarla).
let onayBekleme = { aralikMs: 5000, tur: 18 };

// Komutu kuyruğa bırakır ve sonucu bekler. Worker uyuyorsa teslim ~1 dk sürebilir.
async function komut(h, mesaj, enFazlaMs = 4 * 60 * 1000) {
  const bitis = Date.now() + enFazlaMs;
  let r = await istek(h, "/mcp/claude/komut", { method: "POST", body: JSON.stringify({ mesaj, bekleMs: Math.min(60000, enFazlaMs), enFazlaMs }) });
  while (!r.bitti && Date.now() < bitis) {
    r = await istek(h, `/mcp/claude/sonuc/${r.id}?bekle=${Math.min(60000, Math.max(1000, bitis - Date.now()))}`, { method: "GET" });
  }
  if (!r.bitti) {
    throw new Error(`uzantı komutu ${Math.round(enFazlaMs / 1000)} sn içinde ${r.teslim ? "bitirmedi (işliyor olabilir — işin durumunu kontrol et, körlemesine tekrarlama)" : "almadı — Chrome ve uzantı açık mı?"}`);
  }
  return r.cevap;
}

// Uzantı cevabı ok:false ise anlamlı hata metni.
function cevapOk(c, ne) {
  if (c && c.ok) return c;
  const e = new Error(`${ne}: ${(c && c.hata) || "bilinmeyen hata"}`);
  e.cevap = c;
  throw e;
}

const sira = (n, ad = "sira") => {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1) throw new Error(`${ad} 1'den başlayan tam sayı olmalı`);
  return v - 1;
};

// "1-40,55" → [0..39, 54] (0 tabanlı, sıralı, tekrarsız). toplam verilirse dışı reddedilir.

function araligiCoz(metin, toplam = Infinity) {
  if (Array.isArray(metin)) metin = metin.join(",");
  const out = new Set();
  for (const parca of String(metin || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = parca.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`aralık anlaşılamadı: "${parca}" (örnek: "1-40,55")`);
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a < 1 || b < a || b > toplam) throw new Error(`aralık geçersiz: "${parca}" (1-${toplam})`);
    // Üst sınır bilinmiyorken "1-9999999999" senkron döngüyle stdio sunucusunu kilitliyordu.
    if (b - a > 2000) throw new Error(`aralık çok geniş: "${parca}" (en fazla 2000 kare)`);
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

// is_detay alanları. Senaryo (~27 bin) ve promptlar (~77 bin karakter) yalnız istenince gelir:
// hepsi birden tek cevapta araç sınırını aşıyordu.
const DETAY_ALANLARI = {
  konu_onerileri: ["konu_onerileri"],
  baslik_onerileri: ["baslik_onerileri"],
  baslik_paketleri: ["baslik_paketleri"],
  senaryo: ["senaryo"],
  kalite_raporu: ["kalite_raporu", "kalite_karari"],
  aciklama: ["aciklama"],
  video: ["altyazi_stili", "video_health"],
  // Kod üretici kanalları. sahne_plani BÜYÜK (taslağın tamamı + anlatım birimleri): yalnız istenince gelir.
  sahne_plani: ["kit_kontrol", "sahne_plani", "anlatim_birimleri"],
  tarama: ["video_tarama", "kod_render"],
};
const BUYUK_ALANLAR = ["senaryo", "sahne_plani"];
const OZET_ALANLARI = ["id", "baslik", "durum", "karar", "hata", "hata_durum", "test", "render", "final_video", "guncellendi", "secilen_konu", "tarama", "ses_saglayici", "ses", "ses_model"];

function detaySuz(is, alanlar) {
  const out = {};
  for (const k of OZET_ALANLARI) if (is[k] !== undefined) out[k] = is[k];
  out.senaryo_kelime = is.senaryo_kelime;
  out.senaryo_karakter = is.senaryo ? String(is.senaryo).length : 0;
  const secilen = alanlar && alanlar.length ? alanlar
    : Object.keys(DETAY_ALANLARI).filter((a) => !BUYUK_ALANLAR.includes(a));
  for (const ad of secilen) {
    const karsilik = DETAY_ALANLARI[ad];
    if (!karsilik) throw new Error(`bilinmeyen alan: ${ad} — geçerli: ${Object.keys(DETAY_ALANLARI).join(", ")}`);
    for (const k of karsilik) if (is[k] !== undefined) out[k] = is[k];
  }
  if (!alanlar || !alanlar.length) out.not = "senaryo ve sahne_plani varsayılan olarak gelmez; alanlar: [\"senaryo\"] / [\"sahne_plani\"] ile iste.";
  return out;
}

// Ayet kontrolü: senaryodaki alıntıları kanalın kendi İncil metniyle (kanallar/<kanal>/kaynak/
// ayet-kontrol.json) karşılaştırır — kalite raporu yapay zekânın bilgisinden çalıştığı için bu
// adım gerçek metne dayanan ikinci denetim. Rapor iş klasörüne 02e-ayet-kontrol.txt olarak yazılır.
function ayetKontrolu(is) {
  if (!is || !is.kanal || !is.senaryo) return null;
  const kanalKaynak = path.join(REPO_KOK, "kanallar", is.kanal, "kaynak", "ayet-kontrol.json");
  if (!fs.existsSync(kanalKaynak)) return null;
  const { execFileSync } = require("child_process");
  const gecici = path.join(require("os").tmpdir(), `ayet-kontrol-${process.pid}-${Date.now()}.txt`);
  const isKlasoru = is.is_klasoru ? path.join(REPO_KOK, "kanallar", is.kanal, "isler", is.is_klasoru) : null;
  try {
    fs.writeFileSync(gecici, String(is.senaryo), "utf8");
    const arg = ["-I", path.join(REPO_KOK, "kanallar", "araclar", "ayet-kontrol.py"), gecici, "--kanal", is.kanal];
    if (isKlasoru && fs.existsSync(isKlasoru)) arg.push("--rapor", path.join(isKlasoru, "02e-ayet-kontrol.txt"));
    const cikti = execFileSync("python", arg, { encoding: "utf8", timeout: 60000, windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    const satirlar = cikti.split(/\r?\n/);
    return {
      ozet: (satirlar.find((s) => s.startsWith("Özet:")) || "").trim(),
      sorunlar: satirlar.filter((s) => /^\[(KRİTİK|UYARI)\]/.test(s)).slice(0, 40),
      not: "Gerçek metne karşı denetim. KRİTİK satırları kalite raporuyla birlikte duzenle 'degistir' ile düzelt; UYARI'ları göz at.",
    };
  } catch (e) {
    return { hata: String(e.message || e).slice(0, 300) };
  } finally {
    try { fs.unlinkSync(gecici); } catch {}
  }
}


// --- Araçlar ---------------------------------------------------------------------------------

const KANAL = { kanal: { type: "string", description: "Kanal klasör adı ya da yardımcı portu. Tek kanal açıksa gerekmez." } };
const IS = { is_id: { type: "string", description: "İşin kimliği (isler aracından)." } };

// --- Kod üretici kanalları (yardımcının /uretici/* uçları; uzantıya gitmez) -----------------------

// Yardımcıdaki çalışma klasörünün adı (yt-extension/adapters/uretici.js isKimligi ile AYNI kural).
function ureticiIsKimligi(isId) {
  const ham = String(isId || "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[^A-Za-z0-9]+/, "");
  if (ham.length < 3) throw new Error("iş kimliği geçersiz");
  return ham.slice(0, 80);
}

// Üretici uçları kanal KLASÖR adını ister. kanal parametresi port verilmişse ya da hiç verilmemişse
// yardımcıya bağlı uzantının bildirdiği aktif kanal kullanılır.
function kanalKlasoru(h, a, istegeBagli = false) {
  const verilen = a && a.kanal && !/^\d+$/.test(String(a.kanal).trim()) ? String(a.kanal).trim() : "";
  const ad = verilen || h.kanal || "";
  if (!ad && !istegeBagli) throw new Error("kanal klasör adı belirlenemedi (uzantı bağlı değil); kanal parametresine klasör adını ver");
  return ad;
}

const dkSn = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function taramaGorunumu(rapor) {
  const o = rapor.olcum || {};
  const tabakalar = rapor.tabakalar || [];
  return {
    temiz: !!rapor.ok,
    video: rapor.video,
    kritik: rapor.kritik || [],
    uyarilar: rapor.uyarilar || [],
    olcum: { sure_sn: o.sure, cozunurluk: o.genislik ? `${o.genislik}x${o.yukseklik}` : null, fps: o.fps, ses: !!o.sesVar, lufs: o.lufs, tepe_dbfs: o.tepe },
    supheli_anlar: (rapor.supheli || []).slice(0, 40).map((x) => `${dkSn(x.t)} ${x.tur} → tabaka ${x.tabaka}`),
    sahneler: rapor.sahneler ? rapor.sahneler.map((x) => `${x.i + 1}. ${x.tip} ${dkSn(x.bas)}–${dkSn(x.bit)} → tabaka ${x.tabaka}`) : undefined,
    genel_bakis: rapor.ozetTabaka || null,
    tabaka_klasoru: rapor.kontrolDir || (tabakalar[0] ? path.dirname(tabakalar[0].dosya) : null),
    tabakalar: tabakalar.map((x, i) => `${i + 1}. ${path.basename(x.dosya)} ${dkSn(x.bas)}–${dkSn(x.bit)}`),
    inceleme: `Otomatik tarama ${rapor.ok ? "temiz" : "KRİTİK bulgu verdi"}. Gözle inceleme ŞART: ${tabakalar.length} tabakanın TAMAMINI sırayla Read ile aç (klasör + dosya adı), atlamadan. Ara: üst üste binen ya da iç içe geçen nesne/yazı, kadraj dışına taşan ya da altyazıya binen etiket, boş ya da yarım çizilmiş sahne, anlatımla ilgisiz sahne, art arda aynı görüntü, okunmayan yazı. Şüpheli anı video_kare ile tam çözünürlükte gör.`,
  };
}

// Kanalın üretici paketi: proje klasörü + uretici.json (katalog, görsel sözlük). Kod üretmeyen kanalda tanim null.
function ureticiPaketi(kanalDir) {
  let ayar = {};
  try { ayar = JSON.parse(fs.readFileSync(path.join(kanalDir, "ayarlar.json"), "utf8")); } catch (e) {}
  const out = { ayar, proje: null, tanim: null };
  if (ayar.uretici && ayar.uretici.proje) {
    try {
      out.proje = path.join(REPO_KOK, ayar.uretici.proje);
      out.tanim = JSON.parse(fs.readFileSync(path.join(out.proje, "uretici.json"), "utf8"));
    } catch (e) { out.tanim = null; }
  }
  return out;
}

// Paketin anlatım–görsel sözlüğü ve denetim modülü (sözlüğün yanındaki gorsel-denetim.mjs). Yoksa null.
function gorselDenetimi(paket) {
  if (!paket || !paket.proje || !paket.tanim || !paket.tanim.gorselSozluk) return null;
  const sozlukYol = path.join(paket.proje, paket.tanim.gorselSozluk);
  const modul = path.join(path.dirname(sozlukYol), "gorsel-denetim.mjs");
  if (!fs.existsSync(sozlukYol) || !fs.existsSync(modul)) return null;
  try {
    const m = require(modul);
    return { m, sozluk: m.sozlukOku(sozlukYol) };
  } catch (e) { return null; }
}

const ARACLAR = [
  {
    name: "kanallar",
    description: "Açık YT Pipeline kanallarını (yerel yardımcıları) ve uzantının en son ne zaman bağlandığını listeler.",
    inputSchema: { type: "object", properties: {} },
    async calistir() {
      const liste = await yardimcilar();
      if (!liste.length) return "Çalışan yardımcı yok. Kanalın start.bat'ını aç.";
      return liste.map(({ anahtar, ...x }) => x);
    },
  },
  {
    name: "isler",
    description: "Kanaldaki video işlerinin özeti: durum, 'karar' (işin şu an beklediği karar: konu_sec, kalite_karari, baslik_sec, blender_kurulum, video_tarama, video_onayi, hata, tamam; null = akış kendisi ilerliyor), görsel ilerlemesi. Takip ederken sadece_aktif: true kullan; bitmiş (TAMAM/IPTAL) işler gelmez.",
    inputSchema: { type: "object", properties: { ...KANAL,
      sadece_aktif: { type: "boolean", description: "true: yalnız süren ve karar bekleyen işler (TAMAM/IPTAL dışarıda). Varsayılan false: tümü." } } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const isler = cevapOk(await komut(h, { tip: "mcpIsler" }), "isler").isler;
      if (!a.sadece_aktif) return isler;
      const aktif = isler.filter((i) => !["TAMAM", "IPTAL"].includes(i.durum));
      return { adet: aktif.length, bitmis: isler.length - aktif.length, isler: aktif };
    },
  },
  {
    name: "is_detay",
    description: "Bir işin karar için gereken içeriği. Varsayılan: özet + konu/başlık önerileri, paketler, kalite raporu, açıklama, tarama. Senaryo ve sahne planı BÜYÜK; yalnız alanlar ile istenince gelir.",
    inputSchema: { type: "object", properties: { ...IS,
      alanlar: { type: "array", items: { type: "string", enum: ["konu_onerileri", "baslik_onerileri", "baslik_paketleri", "senaryo", "kalite_raporu", "aciklama", "video", "sahne_plani", "tarama"] },
        description: "Yalnız bu alanlar (özet her zaman gelir)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "is_detay").is;
      const out = detaySuz(is, a.alanlar);
      if (!(a.alanlar && a.alanlar.length) || a.alanlar.includes("kalite_raporu")) {
        const ak = ayetKontrolu(is);
        if (ak) out.ayet_kontrolu = ak;
      }
      return out;
    },
  },
  {
    name: "akis_kaydi",
    description: "Uzantının akış kaydının son satırları (isteğe bağlı tek iş için). Hata teşhisinde kullan.",
    inputSchema: { type: "object", properties: { ...IS, adet: { type: "integer", description: "Satır sayısı (varsayılan 40, en fazla 200)." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id || null, adet: a.adet }), "akis_kaydi").satirlar.join("\n");
    },
  },
  {
    name: "bekle",
    description: "İş bir karar noktasına (konu_sec, kalite_karari, baslik_sec, video_tarama, video_onayi, hata, tamam) gelene kadar bekler. Akış saatler sürebilir: zaman aşımında 'karar: null' döner, tekrar çağır.",
    inputSchema: { type: "object", properties: { ...IS,
      en_fazla_dk: { type: "number", description: "En fazla bekleme (dk, varsayılan 8, en fazla 25)." },
      atla_karar: { type: "string", description: "Az önce geçilen karar noktası (ör. kalite_karari): depo henüz güncellenmediyse ilk 2 dk bu karar yok sayılır." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const bitis = Date.now() + Math.min(25, Math.max(0.5, Number(a.en_fazla_dk) || 8)) * 60000;
      const atlaBitis = Date.now() + 2 * 60000;
      let is = null;
      let duraklatildi = false;
      let otomatikIlerletildi = false;
      for (;;) {
        const c = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "bekle");
        is = c.is; duraklatildi = !!c.duraklatildi;
        const bayatKarar = a.atla_karar && is.karar === a.atla_karar && Date.now() < atlaBitis;
        if (is.karar && !bayatKarar) break;
        // Chrome yeniden açılınca uzantı akışı duraklatıyor (yasam.duraklat); her seferinde Claude'un
        // ilerlet çağırması gerekiyordu. Bir kez kendimiz ilerletip beklemeye devam ediyoruz.
        if (duraklatildi && !otomatikIlerletildi) {
          otomatikIlerletildi = true;
          try { cevapOk(await komut(h, { tip: "tik" }), "bekle/ilerlet"); } catch (e) { break; }
          await uyu(5000);
          continue;
        }
        if (duraklatildi) break;
        // Akış bu işe dokunmuyorsa (takildi) beklemek boşuna: sebebiyle dön.
        if (is.takildi) break;
        if (Date.now() + 20000 > bitis) break;
        await uyu(20000);
      }
      const kayit = cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id, adet: 8 }), "bekle").satirlar;
      const { id, baslik, durum, karar, hata, render, final_video } = is;
      const not = karar ? undefined
        : is.takildi && !duraklatildi ? "İş TAKILDI: " + is.takildi.sebep + ". akis_kaydi ile bak; ilerlet çağır, op izi varsa iş HATA'ya düşer → yeniden_dene."
        : duraklatildi ? (otomatikIlerletildi ? "Akış DURAKLATILMIŞ; bir kez otomatik ilerletildi ama hâlâ duraklatılmış. Chrome/uzantıyı kontrol et, sonra ilerlet." : "Akış DURAKLATILMIŞ (Chrome/uzantı yeniden açılmış). ilerlet çağır, sonra bekle.")
        : "Henüz karar noktası yok; akış çalışıyor. bekle'yi tekrar çağır.";
      return { id, baslik, durum, karar, duraklatildi: duraklatildi || undefined, otomatik_ilerletildi: otomatikIlerletildi || undefined, takildi: is.takildi || undefined,
        hata, render, final_video, not, son_kayitlar: kayit };
    },
  },
  {
    name: "yeni_video",
    description: "Yeni video işi açar (dashboard'daki 'Yeni yayın'). Konu verilmezse uzantı 15 konu önerisi üretir ve iş konu_sec kararında durur.",
    inputSchema: { type: "object", properties: {
      konu: { type: "string", description: "İsteğe bağlı sabit konu. Boş = öneri üretilsin." },
      test: { type: "boolean", description: "Test işi: başlık paketi, açıklama ve kalite raporu atlanır (yayınlanmayacak deneme)." },
      ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "konuEkle", konu: String(a.konu || ""), testModu: !!a.test }), "yeni_video");
      return { is_id: c.id, kanal: h.kanal, not: "İş açıldı. bekle ile ilk karar noktasını bekle." };
    },
  },
  {
    name: "konu_sec",
    description: "15 konu önerisinden birini seçer (sira 1-15, is_detay'daki konu_onerileri). Senaryo üretimi başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "konuSec", id: a.is_id, indeks: sira(a.sira) }), "konu_sec");
      return "Konu seçildi; araştırma ve senaryo başladı.";
    },
  },
  {
    name: "konu_yenile",
    description: "Konu önerilerini beğenmediysen 15 yeni öneri ürettirir.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "konuYenile", id: a.is_id }, 10 * 60 * 1000), "konu_yenile");
      return "Yeni öneriler hazır; is_detay ile oku.";
    },
  },
  {
    name: "kalite_karari",
    description: "Kalite raporu kapısı: 'devam' raporu kabul eder; 'duzelt' bulguları senaryo sağlayıcısına gönderip senaryoyu yeniden yazdırır.",
    inputSchema: { type: "object", properties: { ...IS, karar: { type: "string", enum: ["devam", "duzelt"] }, ...KANAL }, required: ["is_id", "karar"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const tip = a.karar === "duzelt" ? "geminiDuzelt" : "geminiOnayla";
      cevapOk(await komut(h, { tip, id: a.is_id }), "kalite_karari");
      return a.karar === "duzelt" ? "Senaryo düzeltmeye gönderildi." : "Rapor kabul edildi; akış devam ediyor.";
    },
  },
  {
    name: "baslik_sec",
    description: "Başlık önerilerinden TAM 3 tanesini seçer; VERİLEN SIRA korunur: siralar[0] = A, [1] = B, [2] = C (1'den başlayan numaralar, is_detay'daki baslik_onerileri). a_basligi verilirse A başlığı olarak bu serbest metin kullanılır (öneri yerine kendi karşı-çerçeveli başlığın).",
    inputSchema: { type: "object", properties: { ...IS,
      siralar: { type: "array", items: { type: "integer" }, minItems: 3, maxItems: 3, description: "[A, B, C] sırasıyla öneri numaraları." },
      a_basligi: { type: "string", description: "İsteğe bağlı: A başlığının metni (siralar[0] yerine geçer). Kapak yazılarını da değiştirmek için a_kapak1 / a_kapak2." },
      a_kapak1: { type: "string", description: "İsteğe bağlı: A paketinin 1. kapak yazısı (verilmezse siralar[0] önerisinden kalır)." },
      a_kapak2: { type: "string", description: "İsteğe bağlı: A paketinin 2. kapak yazısı." },
      ...KANAL }, required: ["is_id", "siralar"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const indeksler = (a.siralar || []).map((n) => sira(n, "siralar"));
      const mesaj = { tip: "baslikSec", id: a.is_id, indeksler };
      if (String(a.a_basligi || "").trim()) mesaj.aBasligi = String(a.a_basligi).trim();
      if (String(a.a_kapak1 || "").trim()) mesaj.aKapak1 = String(a.a_kapak1).trim();
      if (String(a.a_kapak2 || "").trim()) mesaj.aKapak2 = String(a.a_kapak2).trim();
      cevapOk(await komut(h, mesaj), "baslik_sec");
      const ek = [mesaj.aBasligi ? "serbest başlık" : "", mesaj.aKapak1 || mesaj.aKapak2 ? "serbest kapak yazısı" : ""].filter(Boolean).join(" + ");
      return `Başlıklar seçildi (A=${indeksler[0] + 1}${ek ? " → " + ek : ""}, B=${indeksler[1] + 1}, C=${indeksler[2] + 1}); akış seslendirmeye geçiyor.`;
    },
  },
  {
    name: "duzenle",
    description: "İş içeriğini değiştirir (duzenle.json ile aynı biçim ve kurallar, sonuç anında döner). Örnek: {\"degistir\": [{\"alan\": \"senaryo\", \"eski\": \"tam bir kez geçen parça\", \"yeni\": \"...\"}]}, {\"baslik\": \"...\"}, {\"aciklama\": \"...\"}, \"not\": \"neden\". Kod üretici kanalında sahne planı: {\"sahne_degistir\": {\"12\": {sahne}, \"13\": null}} (tek sahne; null siler) ya da {\"sahne_plani\": {tam taslak}} — taslak önce DERLENİR, derlenmezse hiçbir şey değişmez ve derleme_hatalari döner. Video için sahne planını duzenle ile DEĞİL plan_gonder ile ver (derle → ön kontrol → adıma dön tek adımda). Ayrıntı: kanallar/OKUBENI.md 'Claude ile düzenleme'.",
    inputSchema: { type: "object", properties: { ...IS, degisiklikler: { type: "object", description: "duzenle.json içeriği." }, ...KANAL }, required: ["is_id", "degisiklikler"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpDuzenle", id: a.is_id, icerik: a.degisiklikler }), "duzenle");
    },
  },
  {
    name: "onayla",
    description: "Video tarama onayını geçer; iş TAMAM olur. Önce video_tara ile rapora ve kontak tabakalarının tamamına bak.",
    inputSchema: { type: "object", properties: { ...IS,
      altyazi_stili: { type: "object", description: "İsteğe bağlı altyazı stili: {preset, animation, mode, fontSize, primaryColour, kapali}." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "onayla").is;
      const mesaj = { tip: "onayVer", id: a.is_id };
      if (a.altyazi_stili && typeof a.altyazi_stili === "object") mesaj.altyaziStili = a.altyazi_stili;
      const c = await komut(h, mesaj);
      cevapOk(c, "onayla");
      // Onaydan hemen sonra depo hâlâ eski durumu gösteriyor (geçiş sonraki tikte): hemen çağrılan
      // bekle aynı karar noktasını geri veriyordu. Durum değişene kadar (≤90 sn) burada beklenir.
      const oncekiKarar = is.karar;
      let yeni = null;
      for (let d = 0; d < onayBekleme.tur; d++) {
        await uyu(onayBekleme.aralikMs);
        const s = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "onayla").is;
        if (s.karar !== oncekiKarar || s.durum !== is.durum) { yeni = s; break; }
      }
      const gecis = yeni ? ` Durum: ${yeni.durum}${yeni.karar ? ` (karar: ${yeni.karar})` : ""}.` : " Durum henüz değişmedi; bekle(atla_karar: \"" + oncekiKarar + "\") ile izle.";
      return (c.yenidenSes ? "Aktif kelime altyazısı için altyazı yeniden çekiliyor (kredi harcanmaz)." : "Onaylandı; akış devam ediyor.") + gecis;
    },
  },
  {
    name: "yeniden_dene",
    description: "HATA'daki işi kaldığı yerden yeniden dener.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const mesaj = { tip: "yenidenDene", id: a.is_id };
      cevapOk(await komut(h, mesaj), "yeniden_dene");
      return "Yeniden deneniyor.";
    },
  },
  {
    name: "aciklama_yenile",
    description: "YouTube açıklamasını ve bölümleri yeniden üretir; ses, altyazı ve kod render çıktısına dokunmaz.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "artifactYenile", id: a.is_id, dan: "aciklama" }), "aciklama_yenile");
      return "Açıklama yeniden üretiliyor; bekle ile izle.";
    },
  },
  {
    name: "adima_don",
    description: "İşi önceki bir adıma döndürür. Hedefler: ONAY_BEKLIYOR_KONU, ARASTIRMA, SENARYO_YAZILIYOR, GEMINI_KONTROL, BASLIK_VE_PAKET, SESLENDIRME, ACIKLAMA, SAHNE_PLANI_YAZILIYOR, BLENDER_KURULUM, KOD_RENDER ve VIDEO_TARAMA.",
    inputSchema: { type: "object", properties: { ...IS, hedef: { type: "string" }, ...KANAL }, required: ["is_id", "hedef"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "adimaDon", id: a.is_id, hedef: String(a.hedef) }), "adima_don");
      return `İş ${a.hedef} adımına döndü (maliyet: ${c.maliyet || "?"}).`;
    },
  },
  {
    name: "ilerlet",
    description: "Akışı hemen ilerletir (dashboard'daki 'Akışı şimdi ilerlet'; duraklatılmış akışı da sürdürür).",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "tik" }), "ilerlet");
      return "Akış ilerletildi.";
    },
  },
  {
    name: "analiz",
    description: "Kanalın YouTube verisi (YouTube Analytics/Data/Reporting API, yalnız okuma; anahtar dönmez). tur: videolar (videolar: görüntüleme, izlenme, ort. izlenme, abone, gösterim, CTR) · video (tek video özeti) · tutma (100 noktalık eğri, 0:30/1:00/%25/%50/%75'te kalan, en dik 5 düşüş — işin kelime zamanlarıyla cümleye eşlenir) · trafik (kaynaklar; video_id ile öneren videolar ve aramalar) · gunluk (gün gün) · kitle (yaş, cinsiyet, cihaz, ülke, abone payı). Gösterim/CTR Reporting API'den 1-2 gün geriden gelir; A/B testi, Studio'nun 'normalden %X' karşılaştırması ve ilk saatlerin canlı verisi API'de YOK (Studio). Aynı sorgu 10 dk önbellekte (taze: true ile atlanır).",
    inputSchema: { type: "object", properties: {
      tur: { type: "string", enum: ["videolar", "video", "tutma", "trafik", "gunluk", "kitle"] },
      video_id: { type: "string", description: "YouTube video kimliği (11 karakter). video ve tutma için şart; trafik/gunluk/kitle'de verilirse o videoyla sınırlanır." },
      pencere: { type: "string", description: "Son N gün: '7d', '28d' (varsayılan), '90d', '365d'. tutma pencereyi yok sayar (videonun ömrü)." },
      taze: { type: "boolean", description: "Önbelleği atla." },
      ...KANAL }, required: ["tur"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = await komut(h, { tip: "mcpAnaliz", tur: String(a.tur || ""), videoId: a.video_id ? String(a.video_id) : undefined,
        pencere: a.pencere ? String(a.pencere) : undefined, taze: !!a.taze }, 4 * 60 * 1000);
      return cevapOk(c, "analiz").sonuc;
    },
  },
  {
    name: "profil_yenile",
    description: "Diskteki kanal profilini (promptlar/*.txt, ayarlar.json, policies/*.md) uzantıya yeniden yükler; yeni işler bunu kullanır. is_id verilirse o işin sabitlenmiş profili de güncellenir: SONRAKİ adımlar yeni kuralları kullanır, bitmiş adımlar yeniden çalışmaz. İş o an bir adım çalıştırıyorsa reddedilir (bekle, tekrar dene). Shorts işlerinde iş profili güncellenmez.",
    inputSchema: { type: "object", properties: { is_id: { type: "string", description: "İsteğe bağlı: profili güncellenecek iş." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const mesaj = { tip: "mcpProfilYenile" };
      if (a.is_id) mesaj.id = String(a.is_id);
      return cevapOk(await komut(h, mesaj), "profil_yenile");
    },
  },
  {
    name: "kredi",
    description: "GenAIPro'da kalan seslendirme kredisini sorar (doğrudan API; sekme gerekmez). Seslendirme senaryonun karakter sayısı kadar harcar.",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      return { genaipro_kalan: cevapOk(await komut(h, { tip: "kredi" }, 3 * 60 * 1000), "kredi").kalan };
    },
  },
  {
    name: "uretici_kontrol",
    description: "Kod üretici kanalının kurulumunu baştan sona sınar: üretici paketi, ffmpeg, sahne kataloğu, workflow adımları ve paket sınamaları. kare: true ise örnek plandan gerçek bir kare de çizdirir.",
    inputSchema: { type: "object", properties: { ...KANAL, kare: { type: "boolean", description: "Örnek kare de çiz (yavaş, gerçek render sınaması)." } } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const k = (await istek(h, `/uretici/kanal/${encodeURIComponent(kanalKlasoru(h, a))}/kontrol`, { method: "POST", body: JSON.stringify({ kare: !!a.kare }) }, 15 * 60 * 1000)).kontrol;
      return { hazir: !!k.ok, kanal: k.kanal, adimlar: (k.adimlar || []).map((x) => `${x.ok ? "✓" : "✕"} ${x.ad}${x.ayrinti ? ": " + x.ayrinti : ""}`), hatalar: k.hatalar || [], uyarilar: k.uyarilar || [] };
    },
  },
  {
    name: "video_tara",
    description: "Bir videonun kalite taramasını verir. is_id ile render sonrası raporu, video ile diskteki herhangi bir mp4'ün taramasını döndürür. Rapor kritik bulgular, uyarılar, şüpheli anlar ve kontak tabakalarını içerir.",
    inputSchema: { type: "object", properties: {
      is_id: { type: "string", description: "Kod üretici kanalındaki işin kimliği." },
      video: { type: "string", description: "is_id yerine: taranacak video dosyasının tam yolu." },
      yeniden: { type: "boolean", description: "is_id ile: kayıtlı raporu verme, videoyu yeniden tara." },
      cikti: { type: "string", description: "video ile: tabakaların yazılacağı klasör (verilmezse yardımcının çalışma klasörü)." },
      ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      let rapor;
      if (a.video) {
        rapor = (await istek(h, "/uretici/tara", { method: "POST", body: JSON.stringify({ video: String(a.video), cikti: a.cikti || undefined }) }, 40 * 60 * 1000)).rapor;
      } else {
        if (!a.is_id) throw new Error("video_tara: is_id ya da video gerekli");
        const kimlik = ureticiIsKimligi(a.is_id);
        if (a.yeniden) {
          rapor = (await istek(h, `/uretici/is/${kimlik}/tara`, { method: "POST", body: JSON.stringify({ kanal: kanalKlasoru(h, a, true) || undefined }) }, 40 * 60 * 1000)).rapor;
        } else {
          const d = await istek(h, `/uretici/is/${kimlik}/durum`, { method: "GET" }, 20000);
          if (d.asama !== "bitti" || !d.rapor) {
            return { hazir: false, asama: d.asama, ilerleme: d.ilerleme ?? null, hata: d.hata || undefined,
              not: d.asama === "yok" ? "Bu iş için render kaydı yok (yardımcı çalışma klasörünü temizlemiş olabilir); adima_don KOD_RENDER ile yeniden üret." : "Render/tarama henüz bitmedi; bekle ile izle." };
          }
          try { rapor = JSON.parse(fs.readFileSync(d.rapor.raporDosyasi, "utf8")); }
          catch (e) { throw new Error("tarama raporu okunamadı (" + d.rapor.raporDosyasi + "); yeniden: true ile yeniden tara"); }
          rapor.kontrolDir = rapor.kontrolDir || d.rapor.kontrolDir;
        }
      }
      return taramaGorunumu(rapor);
    },
  },
  {
    name: "blender_sahneleri",
    description: "Derlenmiş Blender sahne niyetleri, süre/FPS, çapalar, niyetSha ve yerel dosya yolları. Sahneleri canlı MCP ile kur.",
    inputSchema:{type:"object",properties:{...IS,...KANAL},required:["is_id"]},
    async calistir(a){const h=await secici(a.kanal);return (await istek(h,`/uretici/is/${ureticiIsKimligi(a.is_id)}/blendersahneleri`,{method:"POST",body:JSON.stringify({kanal:kanalKlasoru(h,a)})},120000)).blender;}
  },
  {
    name: "blender_durum",
    description: "Blender MCP uyumluluğu, eksik/eski yerel sahne dosyaları ve prova/onay durumu. mcp alanı: get_addon_info yanıtı + beklenen eklenti sürümü (2.0) ve protokol (16) denetimi; bu KİMLİK DOĞRULAMASI DEĞİLDİR (eklenti yerel her sürece açık). provaHazir iken onayImzasi incelenen prova karelerine bağlı görsel onay belirtecidir.",
    inputSchema:{type:"object",properties:{...IS,...KANAL},required:["is_id"]},
    async calistir(a){const h=await secici(a.kanal);return (await istek(h,`/uretici/is/${ureticiIsKimligi(a.is_id)}/blenderdurum`,{method:"POST",body:JSON.stringify({kanal:kanalKlasoru(h,a)})},120000)).blender;}
  },
  {
    name: "blender_kilitle",
    description: "Önce onay_imzasi olmadan metadata + 2–3 Eevee prova karesi üret. Prova görüntülerini incele; temizse dönen onayImzasi değerini (kaynak imzası 'imza' DEĞİL) onay_imzasi olarak ver. Belirteç o prova JPEG'lerinin SHA-256'sına bağlıdır; provalar yeniden üretilirse eski belirteç geçmez. Ancak o zaman iş KOD_RENDER'a geçer.",
    inputSchema:{type:"object",properties:{...IS,...KANAL,onay_imzasi:{type:"string",description:"Görsel prova incelendikten sonra ilk çağrının döndürdüğü onayImzasi (prova karelerine bağlı)."}},required:["is_id"]},
    async calistir(a){
      const h=await secici(a.kanal);
      const is=cevapOk(await komut(h,{tip:"mcpIs",id:a.is_id}),"is_detay").is;
      if(is?.durum!=="BLENDER_KURULUM")throw Error("iş BLENDER_KURULUM durumunda değil");
      const b=(await istek(h,`/uretici/is/${ureticiIsKimligi(a.is_id)}/blenderkilitle`,{method:"POST",body:JSON.stringify({kanal:kanalKlasoru(h,a),onayImzasi:a.onay_imzasi})},30*60*1000)).blender;
      if(b.hazir&&a.onay_imzasi){cevapOk(await komut(h,{tip:"blenderKilitle",id:a.is_id,imza:b.imza}),"blender_kilitle");return {...b,durum:"KOD_RENDER"};}
      return b;
    }
  },
  {
    name: "plan_gonder",
    description: "Kod üretici kanalında elle düzeltilmiş sahne planını TEK ADIMDA uygular: duzenle (taslak derlenir) → kabul edildi mi → yardımcıda ön kontrol (taslak preflight; önbellekli, yalnız değişen sahneler çizilir) → temizse adima_don SAHNE_PLANI_YAZILIYOR ve render başlar. Bir adım başarısızsa SONRAKİNE GEÇMEZ, sebebi ve hangi adımda durduğunu döndürür. Plan düzeltmesinde duzenle + adima_don'u ayrı ayrı zincirleme; bunu kullan.",
    inputSchema: { type: "object", properties: { ...IS,
      sahne_plani: { type: "object", description: "Tam taslak (is_detay sahne_plani ile aynı biçim)." },
      sahne_degistir: { type: "object", description: "Tek tek sahne: {\"12\": {sahne}, \"13\": null}." },
      not: { type: "string", description: "Akış kaydına düşecek kısa gerekçe." },
      onkontrol: { type: "boolean", description: "Varsayılan true. false: ön kontrolü atla (render adımı yine kendi ön kontrolünü yapar)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      if (!a.sahne_plani && !a.sahne_degistir) throw new Error("plan_gonder: sahne_plani ya da sahne_degistir gerekli");
      const h = await secici(a.kanal);
      const icerik = {};
      if (a.sahne_plani) icerik.sahne_plani = a.sahne_plani;
      if (a.sahne_degistir) icerik.sahne_degistir = a.sahne_degistir;
      if (a.not) icerik.not = String(a.not);
      let d;
      try {
        d = cevapOk(await komut(h, { tip: "mcpDuzenle", id: a.is_id, icerik }), "duzenle");
      } catch (e) {
        return { ok: false, adim: "duzenle", hata: e.message, derleme_hatalari: (e.cevap && e.cevap.derleme_hatalari) || undefined,
          not: "Plan UYGULANMADI, render başlatılmadı. Hataları düzeltip plan_gonder'i yeniden çağır." };
      }
      const sonuc = { ok: true, duzenle: d.ozet, uyarilar: (d.sahne_plani && d.sahne_plani.uyarilar) || [] };
      if(d.sahne_plani?.blenderKurulum){
        cevapOk(await komut(h,{tip:"adimaDon",id:a.is_id,hedef:"SAHNE_PLANI_YAZILIYOR"}),"adima_don");
        return {...sonuc,not:"Blender planı derlendi. bekle → blender_kurulum; henüz render başlamadı."};
      }
      if (a.onkontrol !== false) {
        let pf;
        try {
          pf = (await istek(h, `/uretici/is/${ureticiIsKimligi(a.is_id)}/preflight`, { method: "POST",
            body: JSON.stringify({ kanal: kanalKlasoru(h, a), profil: "taslak" }) }, 20 * 60 * 1000)).preflight;
        } catch (e) {
          return { ...sonuc, ok: false, adim: "onkontrol", hata: e.message,
            not: "Plan kaydedildi ama render BAŞLATILMADI. Sebebi gider ve plan_gonder'i yeniden çağır (ön kontrol çalışmıyorsa onkontrol: false)." };
        }
        sonuc.onkontrol = { ok: !!pf.ok, atlandi: !!pf.atlandi, hatalar: (pf.hatalar || []).slice(0, 12), uyarilar: (pf.uyarilar || []).slice(0, 12) };
        if (!pf.ok) {
          return { ...sonuc, ok: false, adim: "onkontrol",
            not: "Ön kontrol temiz değil; render BAŞLATILMADI. Hangi sahne ve saniye olduğu hatalarda; planı ya da kiti düzeltip plan_gonder'i yeniden çağır." };
        }
      }
      try {
        const c = cevapOk(await komut(h, { tip: "adimaDon", id: a.is_id, hedef: "SAHNE_PLANI_YAZILIYOR" }), "adima_don");
        sonuc.adima_don = `SAHNE_PLANI_YAZILIYOR (maliyet: ${c.maliyet || "?"})`;
      } catch (e) {
        return { ...sonuc, ok: false, adim: "adima_don", hata: e.message,
          not: "Plan kaydedildi ve ön kontrol temiz; yalnız adıma dönülemedi. Akış meşgulse bitince adima_don SAHNE_PLANI_YAZILIYOR." };
      }
      sonuc.not = "Render başladı; bekle(is_id) ile izle (karar: video_tarama).";
      return sonuc;
    },
  },
  {
    name: "inceleme_hazirla",
    description: "İnceleme ajanlarının hazır brifini verir (Agent aracıyla AYNI ANDA başlatılır). tur \"senaryo\": ses ALINMADAN önce, kalite_karari noktasında: eleştirel + sıradan izleyici senaryoyu okur, düzeltmeleri duzenle biçiminde önerir. tur \"video\": İLK taslak render'ında: teknik tabaka ajanları (uzun videoda 4) + eleştirel + sıradan izleyici birlikte bakar; bulgular tek seferde düzeltilir. Senaryo güncel hâliyle iş klasörüne (inceleme/senaryo.txt) yazılır.",
    inputSchema: { type: "object", properties: { ...IS, tur: { type: "string", enum: ["senaryo", "video"] }, ...KANAL }, required: ["is_id", "tur"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "inceleme_hazirla").is;
      if (!is || !is.kanal || !is.is_klasoru) throw new Error("inceleme_hazirla: iş klasörü bilinmiyor");
      const kanalDir = path.join(REPO_KOK, "kanallar", is.kanal);
      const isKlasoru = path.join(kanalDir, "isler", is.is_klasoru);
      const incDir = path.join(isKlasoru, "inceleme");
      fs.mkdirSync(path.join(incDir, "kareler"), { recursive: true });
      const varsa = (p) => (fs.existsSync(p) ? p : null);
      let senaryoDosya = null;
      if (is.senaryo) { senaryoDosya = path.join(incDir, "senaryo.txt"); fs.writeFileSync(senaryoDosya, String(is.senaryo), "utf8"); }
      else senaryoDosya = varsa(path.join(isKlasoru, "02-senaryo.txt"));
      const uPaket = ureticiPaketi(kanalDir);
      const ayar = uPaket.ayar;
      const katalogDosya = uPaket.tanim && uPaket.tanim.katalog ? varsa(path.join(uPaket.proje, uPaket.tanim.katalog)) : null;
      const gd = gorselDenetimi(uPaket);
      const paket = (is.baslik_paketleri || [])[0];
      const g = {
        tur: a.tur, kanal: is.kanal, kanalOzeti: ayar.ad || is.kanal,
        basliklar: (is.baslik_paketleri || []).map((p) => p.baslik),
        kapak: paket && (paket.kapak1 || paket.kapak2) ? `"${paket.kapak1 || ""}" / "${paket.kapak2 || ""}"` : null,
        senaryoDosya, kanitDosya: varsa(path.join(isKlasoru, "02a-evidence-pack.json")), katalogDosya,
        srtDosya: varsa(path.join(isKlasoru, "05-altyazi.srt")) || varsa(path.join(isKlasoru, "yerel-ses.srt")),
        planDosya: varsa(path.join(isKlasoru, "sahne-taslak.json")),
        ciktiKlasoru: path.join(incDir, "kareler"),
        gorsel: gd && is.senaryo ? gd.m.senaryoDenetle(gd.sozluk, is.senaryo) : null,
      };
      if (a.tur === "video") {
        const dr = await istek(h, `/uretici/is/${ureticiIsKimligi(a.is_id)}/durum`, { method: "GET" }, 20000);
        if (dr.asama !== "bitti" || !dr.rapor) return { hazir: false, asama: dr.asama, not: "Render/tarama bitmedi; bekle ile izle, video_tarama kararında yeniden çağır." };
        const rapor = JSON.parse(fs.readFileSync(dr.rapor.raporDosyasi, "utf8"));
        const tabakalar = rapor.tabakalar || [];
        g.video = rapor.video;
        g.sure_sn = rapor.olcum && rapor.olcum.sure;
        g.tabakaKlasoru = rapor.kontrolDir || dr.rapor.kontrolDir || (tabakalar[0] ? path.dirname(tabakalar[0].dosya) : null);
        g.tabakaSayisi = tabakalar.length;
      }
      const sonuc = incelemeIstemleri(g);
      if (g.gorsel) sonuc.gorsel_denetim = { cizilemez: g.gorsel.cizilemez.map((c) => `"${c.kelime}" — ${c.not}`), anlatilan_nesneler: g.gorsel.nesneler.map((n) => `${n.ad} → ${n.gosteren.join(" | ")}`) };
      return sonuc;
    },
  },
  {
    name: "kit_kapsami",
    description: "Kanalın kodla çizebildiği sahne tiplerini, anlatım–görsel sözlüğünü ve eksik kabiliyetleri raporlar. Bu rapor konu veya senaryoyu kite uydurmak için değil, kiti renderdan önce genişletmek içindir.",
    inputSchema: { type: "object", properties: { is_id: { type: "string", description: "İsteğe bağlı: konu önerileri bu işten okunur." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      let kanal = kanalKlasoru(h, a, true);
      let konular = [];
      if (a.is_id) {
        const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "kit_kapsami").is;
        kanal = (is && is.kanal) || kanal;
        konular = (is && is.konu_onerileri) || [];
      }
      if (!kanal) throw new Error("kit_kapsami: kanal belirlenemedi; kanal parametresi ver");
      const paket = ureticiPaketi(path.join(REPO_KOK, "kanallar", kanal));
      if (!paket.tanim) return { kod_uretici: false, not: "Bu kanal kodla üretmiyor; kit kontrolü gerekmez." };
      const tipler = [];
      const katalogYol = paket.tanim.katalog ? path.join(paket.proje, paket.tanim.katalog) : null;
      if (katalogYol && fs.existsSync(katalogYol)) {
        for (const m of fs.readFileSync(katalogYol, "utf8").matchAll(/^\| `([a-zA-Z]+)` \| [\d.]+ \| ([^|]+)\|/gm)) tipler.push(`${m[1]}: ${m[2].replace(/\*\*/g, "").trim().slice(0, 120)}`);
      }
      const gd = gorselDenetimi(paket);
      const sozluk = gd ? gd.sozluk : { nesneler: [], cizilemez: [] };
      return {
        sahne_tipleri: tipler,
        sozluk: (sozluk.nesneler || []).map((n) => `${n.ad} → ${(n.gosteren || []).join(" | ")}`),
        cizilemez: (sozluk.cizilemez || []).map((c) => `${c.ad}: ${c.not}`),
        konular: konular.map((k, i) => {
          const baslik = typeof k === "string" ? k : k.baslik;
          const metin = typeof k === "string" ? k : `${k.baslik || ""} ${k.aciklama || ""}`;
          const t = gd ? gd.m.senaryoDenetle(gd.sozluk, metin) : { nesneler: [], cizilemez: [] };
          return { sira: (k && k.sira) || i + 1, baslik, nesneler: t.nesneler.map((n) => n.ad), cizilemez: t.cizilemez.map((c) => c.ad) };
        }),
        yonerge: "En güçlü adayın anahtar görsellerini sahne_tipleri ve sözlükle eşle. Eksik olanları kit ihtiyacı olarak kaydet; konuyu veya anlatım vaadini zayıflatma. Render başlamadan önce genel sahne/nesne kabiliyetini geliştir, katalog ve testleri güncelle, uretici_kontrol temiz geçince aynı içerikle devam et.",
      };
    },
  },
  {
    name: "video_kare",
    description: "Kod üretici kanalındaki işten tam çözünürlükte tek kare çıkarır (dosya yolu döner; Read ile aç). kaynak: \"video\" (varsayılan; bitmiş videodan, hızlı) ya da \"plan\" (render beklemeden sahne planından çizer — plan düzeltmesini tam render'dan önce sınamak için). Kontak tabakasında şüpheli görünen anı yakından görmek için kullan.",
    inputSchema: { type: "object", properties: { ...IS, saniye: { type: "number", description: "Videodaki an (sn)." },
      kaynak: { type: "string", enum: ["video", "plan"] }, ...KANAL }, required: ["is_id", "saniye"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const r = await istek(h, `/uretici/is/${ureticiIsKimligi(a.is_id)}/kare`, { method: "POST",
        body: JSON.stringify({ saniye: Number(a.saniye), kaynak: a.kaynak === "plan" ? "plan" : "video", kanal: kanalKlasoru(h, a, true) || undefined }) }, 8 * 60 * 1000);
      return { dosya: r.dosya, saniye: r.saniye, not: "Read ile aç." };
    },
  },
  {
    name: "yerel_tts_kontrol",
    description: "Kanalın yerel TTS kurulumunu (bu makinedeki Chatterbox; ayarlar.json → yerelTts) kredi harcamadan denetler: klasör, Python ortamı, seçili ses, kullanılabilir sesler, Whisper hizalaması. dene: true ise kısa bir cümleyi GERÇEKTEN seslendirir (model yükleme dahil 1-2 dk) ve wav yolunu döndürür. Yerel TTS kullanan kanalda ilk videodan önce çalıştır.",
    inputSchema: { type: "object", properties: { ...KANAL, dene: { type: "boolean", description: "Kısa bir cümleyi gerçekten seslendir." },
      metin: { type: "string", description: "dene ile: seslendirilecek cümle (verilmezse hazır deneme cümlesi)." } } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const ad = encodeURIComponent(kanalKlasoru(h, a));
      const k = (await istek(h, `/yerel-tts/kanal/${ad}`, { method: "GET" }, 20000)).kurulum;
      const out = { etkin: !!k.etkin, hazir: !!k.kurulu, klasor: k.klasor, ses: k.ses, sesler: k.sesler, dil: k.dil, hizalama: k.hizalama, eksik: k.eksik,
        not: !k.etkin ? "Bu kanalda yerel TTS kapalı (ayarlar.json → yerelTts.etkin: true ile açılır); seslendirme GenAIPro ile yapılır."
          : k.hizalama === "orantili" ? "Whisper ortamı yok: altyazı zamanları motorun parça zamanlarından orantılı kurulur (kelime zamanı ±0,5 sn)." : undefined };
      if (a.dene) {
        const d = (await istek(h, `/yerel-tts/kanal/${ad}/dene`, { method: "POST", body: JSON.stringify({ metin: a.metin || undefined }) }, 15 * 60 * 1000)).deneme;
        out.deneme = d.ok ? { ok: true, dosya: d.dosya, ses_sn: d.sure, toplam_sn: d.toplamSn, cihaz: d.cihaz } : { ok: false, hata: d.hata };
      }
      return out;
    },
  },
  {
    name: "saglik_kontrol",
    description: "Sağlayıcıları (Claude, ses sağlayıcısı ve yerel yardımcı) kredi harcamadan kontrol eder.",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "saglikKontrol" }, 6 * 60 * 1000), "saglik_kontrol");
      return { tumu_hazir: !!c.tumu, sonuclar: (c.sonuclar || []).map((s) => `${s.ok ? (s.uyari ? "⚠" : "✓") : "✕"} ${s.ad}: ${s.tani || ""}`) };
    },
  },
];

const REHBER = `YT Pipeline 3D: Chrome uzantısının kodla animasyon video akışını yönetir (konu → araştırma → senaryo → kalite → başlık paketi → ses → açıklama → sahne planı → kod render → video tarama). Görüntü kanalın üretici paketiyle (ör. Remotion, Three.js veya Blender) kodla üretilir.

"Yeni video oluştur" gibi bir istekte TAM OTOMATİK çalış, kullanıcıya soru sorma:
1. Gerekirse kanallar ile kanalı belirle (tek kanal açıksa gerekmez). Başlamadan saglik_kontrol; ses GenAIPro ile yapılıyorsa kredi: bir senaryoya (~25-30 bin) yetmiyorsa kullanıcıya baştan söyle. Kanalda ilk videodan önce ve paket değiştikten sonra uretici_kontrol (kredisiz; kare: true gerçek render sınar).
2. yeni_video → is_id al. Sonra döngü: bekle(is_id) → gelen "karar"a göre davran → tekrar bekle. İş listesi için isler sadece_aktif: true. 'karar: null' dönerse yeniden bekle çağır; "duraklatildi" derse ilerlet.
3. Kararlar:
   - konu_sec: is_detay(alanlar: ["konu_onerileri"]) ile önerileri oku. Kanal profiline, kanıta ve geçmiş videolara göre en güçlü vaadi seç; mevcut kitin sınırları konu veya senaryo seçimini daraltmaz. kit_kapsami yalnız erken kapasite raporudur: eksik görselleri "önce kit" ihtiyacı olarak kaydet, anlatıyı zayıflatma veya başka konuya kaçma. Kit değiştiyse üretici paketinin kit turunu çalıştır ve kusurları render öncesinde düzelt.
   - kalite_karari: kalite_karari "duzelt" KULLANMA (senaryoyu baştan yazdırır). (1) is_detay(alanlar: ["kalite_raporu", "senaryo"]) oku; ifade_uyarisi varsa (kalıp tekrar, kalıp açılış, meta cümle, kanal ifade kuralı) onları da düzelt. (2) SES ALINMADAN İZLEYİCİ OKUMASI: inceleme_hazirla(is_id, tur: "senaryo") → dönen 2 ajanı (eleştirel + sıradan izleyici) Agent ile AYNI ANDA başlat; 3-4 dk sürer. Sesten sonra senaryo düzeltmek yeniden seslendirme demek, bu yüzden atlama. (3) Raporu, ifade uyarılarını ve iki ajanın önerilerini birleştir; kanıt paketinde karşılığı olmayan doğruluk önerisini uygulama. Hepsini TEK duzenle çağrısında hedefli "degistir" adımlarıyla uygula ({alan: "senaryo", eski: tam bir kez geçen parça, yeni: düzeltilmiş hali}). Bitince kalite_karari "devam".
     (4) SESTEN ÖNCE DOĞRULUK VE VAAT LİSTESİ: her sayı, tarih sırası, nedensellik ve yaygınlık iddiası kanıt paketine uyuyor mu; anlatımın vaat ettiği görsel mevcut mu? Görsel eksikse cümleyi çıkarma veya değiştirme: kit ihtiyacı olarak kaydet ve kit tamamlanana kadar renderı başlatma.
     (5) Ses alındıktan SONRA senaryoya dokunmak artık ucuz ama bedava değil: adima_don SESLENDIRME yalnız DEĞİŞEN cümlelerin sesini üretir (yerel TTS parça önbelleği; 10 dk'lık anlatımda ~11 dk yerine ~1 dk + hizalama), ardından önceki sahne planı yeni birimlere KENDİLİĞİNDEN taşınır ve model çağrılmaz (akış kaydı: "önceki sahne planı yeni sese taşındı"); planı elle kaydırma. Taşınan plan derlenmezse hataları is_detay(sahne_plani) verir: yalnız o sahneleri düzeltip plan_gonder. Değişmeyen cümlelerin sesi ve kelime zamanları birebir aynı kaldığı için (parçalar 0,2 sn ızgarasında başlar) değişmeyen sahneler render önbelleğinden gelir; yalnız dokunulan cümlelerin sahneleri yeniden çizilir. Yine de düzeltmeleri TEK seferde topla: her tur ses + hizalama + tarama demek.
   - baslik_sec: birbirinden farklı açılar taşıyan en güçlü 3 başlığı seç; 'yasak' uyarılı başlıkları seçme. siralar'ın SIRASI A/B/C'dir. Kendi yazdığın A başlığı için a_basligi ver. A'yı kanalın kalıbıyla seç: görülen bir nesne üzerine tek "Why" sorusu, tercihen bir karşıtlık ("…but Not on the Shed?", "…and So Many British Houses Don't?"); cevabı ilk dakikada verilen evet/hayır sorusunu ("Should you…?") A yapma. Kapak önerisi kanalın policies/thumbnail-style.md kuralına uysun (iki şey yan yana karşıtlık, 320 px'te okunur; tek soluk nesne yakın plan değil).
   - Ses ve açıklamadan sonra akış kendi ilerler: SAHNE_PLANI_YAZILIYOR (model anlatım birimlerini sahne kataloğuna dağıtır; derleyici doğrular, reddederse 3 kez yeniden yazdırır) → KOD_RENDER (önce taslak preflight: plan karelerinde çakışma/çapa/kesişme denetimi; temizse yerel render + ses birleştirme + otomatik tarama; kredi yok, 20 dk'lık video 30-40 dk sürebilir; isler "render: kod:render %42" gösterir) → karar video_tarama.
   - blender_kurulum: blender_sahneleri ile niyetleri oku; Blender MCP kapalıysa kullanıcıya açtır. Canlı kur, kaydet, niyetSha alanını manifest'e ekle; preview.json manifestSha (manifestin SHA256'sı) taşımalı. 2–3 fps viewport kaydı al. blender_kilitle ile metadata ve prova üret, JPEG'leri görsel incele, temizse dönen onayImzasi değerini onay_imzasi olarak vererek tekrar çağır (kaynak imzası değil). Tam Eevee final yalnız taslak video onayından sonra; Blender sahnesini değiştirmek için adima_don BLENDER_KURULUM, değişmeyen dosyalara dokunma.\n   - video_tarama: (1) video_tara(is_id) → kritik bulgu varsa onaylama. (2) İLK TASLAKTA TOPLU İNCELEME: inceleme_hazirla(is_id, tur: "video") → dönen ajanların HEPSİNİ (teknik tabaka ajanları + eleştirel + sıradan izleyici) Agent ile AYNI ANDA başlat. İzleyici ajanlarını finale bırakma: geç bulunan sorun bir tur daha demek. Bulguları tek listede birleştir: KRİTİK/ORTA olanlar ve iki izleyicinin ortak bulguları. Şüpheli anı video_kare ile tam çözünürlükte gör. (3) Sorun plandaysa: is_detay(alanlar: ["sahne_plani"]) taslağı ve anlatım birimlerini verir; bütün plan düzeltmelerini TEK taslakta topla → plan_gonder(is_id, sahne_plani | sahne_degistir, not). plan_gonder sırayla derler, kabul edildi mi bakar, ön kontrol (preflight) koşar, temizse adıma döner; bir adım başarısızsa sonrakine geçmez. duzenle + adima_don'u ayrı ayrı ZİNCİRLEME: reddedilen düzenlemeden sonra eski plan render edilir. Render beklemeden bir anı görmek için video_kare(kaynak: "plan"). (4) Sorun sahne tipinin KENDİSİNDEYSE planla çözülmez: nesneyi sahneden ÇIKARARAK geçiştirme; kiti düzelt (yetki yoksa kullanıcıya hangi sahne tipinde ne gördüğünü bildir), sonra plan_gonder ya da adima_don KOD_RENDER. (5) Düzeltmeden sonra yalnız değişen sahnelere bak (video_kare / ilgili tabakalar); tam ajan turunu yalnız büyük değişiklikte tekrarla. "Senaryo/ses ister" bulgularını kullanıcıya karar olarak sun. (6) Temizse onayla: taslak onayı finali kuyruğa alır; final otomatik taramadan temiz geçerse iş kendiliğinden TAMAM olur. Yalnız Blender içermeyen işlerde taslak taraması temizse final render ARKADA başlamış olabilir (ön ısıtma): inceleme bitene kadar çoğu çizilmiş olur, onayda yalnız ses ve tarama kalır; plan değişirse kendiliğinden durur ve yeni planda yalnız değişen sahneler çizilir.
   - hata KIT_EKSIK_ERKEN / KIT_EKSIK: senaryo DEĞİŞTİRİLMEZ. Erken kapı senaryo biter bitmez, kesin kapı ses zamanlı sahne planında çalışır. is_detay içindeki kit_kontrol veya sahne_plani.kit_ihtiyaclari listesini oku; her ihtiyaç için önce mevcut generic sahne/nesneyi genişlet, gerçekten yeni bir görsel mekanizma gerekiyorsa yeni yetenek ekle. Katalog + şema + çizim + örnek/denetim birlikte güncellenir; uretici_kontrol temiz geçtikten sonra yeniden_dene. İhtiyacı ilgisiz bir sahneyle kapatma, anlatımı kite uydurmak için düzenleme.
   - hata KOD_PLAN_RED: model derlenebilir plan yazamadı. is_detay(alanlar: ["sahne_plani"]) hata listesini, son taslağı ve anlatım birimlerini verir; taslağı kendin düzelt (duzenle sahne_plani / sahne_degistir) ve yeniden_dene. hata PREFLIGHT_RED: plan karelerinde kesişme/çapa/taşma bulundu; akis_kaydi ve iş klasöründeki preflight.json hangi sahne ve saniye olduğunu söyler; planı düzelt ya da kit kusurunu kullanıcıya bildir. hata KOD_RENDER: akis_kaydi sebebi söyler (yardımcı kapalı, Remotion hatası); geçiciyse yeniden_dene.
   - takildi (isler/is_detay/bekle): akış işe dokunmuyor — sebep alanını oku; duraklatılmışsa ilerlet.
   - hata (genel): is_detay + akis_kaydi ile sebebi anla. Geçici hatada (zaman aşımı, oturum, meşgul) yeniden_dene. Komut "almadı — Chrome açık mı?" derse Chrome açılınca aynı çağrıyı bir kez daha yap. Aynı hata 3 kez tekrarlarsa dur ve kullanıcıya bildir. Kredi/bakiye hatasında yeniden deneme; kullanıcıya söyle.
   - Analiz: kanal verisi için önce analiz aracı (yalnız okuma). Studio'ya yalnız API'de olmayanlar için bak.
   - tamam: final_video yolunu ve seçtiğin konu/başlıkları kısaca raporla.
4. Her kararda kullanıcıya tek satırla ne seçtiğini ve neden seçtiğini yaz.
onayla, durum değişene kadar (≤90 sn) bekleyip yeni durumu söyler; hemen ardından bekle çağırırken atla_karar ile az önce geçilen kararı ver.
Kapak bu akışta üretilmez; kullanıcı kapağı kendisi hazırlar.
Uzantı uyuyorsa komutların ulaşması ~1 dk sürebilir; bu normal.
- video_tara(video: "<tam yol>") her mp4'ü tarar.

YEREL TTS (kanalın ayarlar.json'ında yerelTts.etkin; isler/is_detay "ses_saglayici: yerel" gösterir): seslendirme GenAIPro yerine bu makinedeki Chatterbox kurulumuyla yapılır. Kredi harcanmaz: kredi aracına bakma, onayla kredi denetimi yapmaz. İlk videodan önce yerel_tts_kontrol (dene: true gerçek ses üretir). Üretim uzun sürer (20 dk'lık anlatım ~15-20 dk + Whisper hizalaması ~10 dk); isler "ses: yerel:uretim %42" gösterir, bekle ile izle. Bitince akis_kaydi eşleşme yüzdesini yazar: %80'in altındaysa ses senaryodan sapmıştır, adima_don SESLENDIRME ile yeniden üret. İş klasörüne konan harici-ses.* yerel TTS'ten önceliklidir. hata YEREL_TTS_ENGEL: kurulum eksik ya da motor hatası; yerel_tts_kontrol sebebi söyler, kullanıcıya bildir.`;

// Claude Code sunucu talimatını 2048 karakterde KESİYOR (mcp-logs: "instructions truncated");
// kısa talimat yalnız "önce rehberi oku" der; kuralların tamamı rehber aracında.
const TALIMAT = `YT Pipeline 3D: Chrome uzantısının kodla animasyon video akışını (konu → senaryo → kalite → başlık → ses → açıklama → sahne planı → kod render → video tarama) yönetir.
Video işiyle ilgili İLK işlemden önce rehber aracını çağır ve kurallarına uy: karar noktalarında ne yapılacağı (kalite raporunda "duzelt" kullanılmaz; senaryo SES ALINMADAN inceleme_hazirla ile izleyici ajanlarına okutulur; ilk taslakta inceleme_hazirla ile bütün ajanlar AYNI ANDA bakar; plan düzeltmesi plan_gonder ile) orada.
"Yeni video oluştur" isteğinde TAM OTOMATİK çalış, kullanıcıya soru sorma: yeni_video → bekle → karar → bekle döngüsü; her kararda tek satır gerekçe yaz.`;

ARACLAR.unshift({
  name: "rehber",
  description: "Tam otomatik kod-animasyon video üretiminin kuralları: her karar noktasında (konu_sec, kalite_karari, baslik_sec, video_tarama, hata) ne yapılacağı. Video işine başlamadan önce BİR KEZ oku.",
  inputSchema: { type: "object", properties: {} },
  async calistir() { return REHBER; },
});

// --- JSON-RPC (stdio) ------------------------------------------------------------------------

function yaz(mesaj) { process.stdout.write(JSON.stringify(mesaj) + "\n"); }

// Yalnız vekil (eşsiz surrogate) kod birimleri: JSON.stringify bunları "\udc90" diye kaçırıyor ve
// istemci çıktıyı UTF-8 dosyaya yazamıyor (2026-10-18, İbranice içeren promptlarda görüldü).
// Metinde U+FFFD'ye çevrilir; JSON çıktısında kaçış dizisi düzeyinde temizlenir.
function vekilTemizle(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) { out += s[i] + s[i + 1]; i++; } else out += "\ufffd";
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out += "\ufffd";
    } else out += s[i];
  }
  return out;
}
function metin(deger) {
  if (typeof deger === "string") return vekilTemizle(deger);
  return JSON.stringify(deger, null, 1)
    .replace(/\\u(d[89ab][0-9a-f]{2})(?!\\ud[c-f][0-9a-f]{2})/gi, "\\ufffd")
    .replace(/(?<!\\ud[89ab][0-9a-f]{2})\\u(d[c-f][0-9a-f]{2})/gi, "\\ufffd");
}

async function isle(m) {
  const { id, method, params } = m;
  if (method === "initialize") {
    const istenen = params && params.protocolVersion;
    return { protocolVersion: istenen || "2025-06-18", capabilities: { tools: {} },
      serverInfo: { name: "yt-pipeline", version: SURUM }, instructions: TALIMAT };
  }
  if (method === "ping") return {};
  if (method === "tools/list") {
    return { tools: ARACLAR.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
  }
  if (method === "tools/call") {
    const arac = ARACLAR.find((a) => a.name === (params && params.name));
    if (!arac) { const e = new Error("bilinmeyen araç: " + (params && params.name)); e.code = -32602; throw e; }
    try {
      const args = (params && params.arguments) || {};
      // Şema denetimi: zorunlu parametre eksikse ya da ad yanlışsa (ör. is_id yerine id) araç
      // "iş bulunamadı: undefined" gibi yanıltıcı bir hata veriyordu; doğru adı burada söyle.
      const sema = arac.inputSchema || {};
      const eksik = (sema.required || []).filter((k) => args[k] === undefined || args[k] === null || args[k] === "");
      const bilinmeyen = Object.keys(args).filter((k) => sema.properties && !(k in sema.properties));
      if (eksik.length) {
        throw new Error("eksik parametre: " + eksik.join(", ") + (bilinmeyen.length ? " (verilen ama tanınmayan: " + bilinmeyen.join(", ") + ")" : "")
          + " — parametreler: " + Object.keys(sema.properties || {}).join(", "));
      }
      const sonuc = await arac.calistir(bilinmeyen.length ? Object.fromEntries(Object.entries(args).filter(([k]) => !bilinmeyen.includes(k))) : args);
      return { content: [{ type: "text", text: metin(sonuc) + (bilinmeyen.length ? "\n(uyarı: tanınmayan parametre yok sayıldı: " + bilinmeyen.join(", ") + ")" : "") }] };
    } catch (e) {
      return { content: [{ type: "text", text: String((e && e.message) || e) }], isError: true };
    }
  }
  if (id === undefined) return undefined; // bildirim (notifications/initialized vb.)
  const e = new Error("desteklenmeyen yöntem: " + method); e.code = -32601; throw e;
}

// --- Kod değişince yeniden yükleme ------------------------------------------------------------
// Claude Code MCP sürecini oturum boyunca açık tutuyor; repo güncellenince süreç eski kodla
// kalıyordu (araçlar eksik, rehber eski). Her istekte izlenen dosyaların mtime'ı okunur; değiştiyse
// require önbelleği boşaltılıp bu dosya yeniden yüklenir ve istek YENİ koddan işlenir.
// parsers.js ESM olduğu için yeniden yüklenemez: değiştiyse uyarı verilir, oturum yeniden açılmalı.
const IZLENEN = [__filename, path.join(__dirname, "inceleme.js")];
const ESM_IZLENEN = [path.join(REPO_KOK, "yt-extension", "lib", "parsers.js")];
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch (e) { return 0; } };
const kodImzasi = () => IZLENEN.map(mtime).join("|");
const esmImzasi = () => ESM_IZLENEN.map(mtime).join("|");
let yuklenenImza = kodImzasi();
let yuklenenEsmImza = esmImzasi();
let esmUyarildi = false;
let sonYuklemeHatasi = 0;
function guncelIsle() {
  const imza = kodImzasi();
  if (imza !== yuklenenImza) {
    // Dosya düzenlenirken yarım/bozuk kalabilir (2026-10-20: söz dizimi hatalı bir kayıt
    // yeniden yüklemede süreci düşürdü, Claude Code "Connection closed" gördü). Yüklenemezse
    // eski kodla devam, 15 sn soğuma, sonra tekrar denenir.
    if (Date.now() - sonYuklemeHatasi < 15000) return isle;
    try {
      for (const p of IZLENEN) delete require.cache[require.resolve(p)];
      const yeni = require(__filename);
      yuklenenImza = imza;
      log("kod değişti — araçlar ve rehber yeniden yüklendi");
      return yeni.isle;
    } catch (e) {
      sonYuklemeHatasi = Date.now();
      log("UYARI: kod değişti ama yeniden yüklenemedi, eski kodla devam: " + String((e && e.message) || e).split("\n")[0]);
      return isle;
    }
  }
  if (!esmUyarildi && esmImzasi() !== yuklenenEsmImza) {
    esmUyarildi = true;
    log("UYARI: yt-extension/lib/parsers.js değişti; bu süreç onu yeniden yükleyemez — Claude Code oturumunu yeniden aç");
  }
  return isle;
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  const suren = new Set(); // girdi kapanınca yarım kalan cevaplar yazılmadan çıkılmasın
  rl.on("line", (satir) => {
    const p = satirIsle(satir).finally(() => suren.delete(p));
    suren.add(p);
  });
  rl.on("close", async () => { await Promise.allSettled([...suren]); process.exit(0); });
  log("hazır; yardımcı anahtarları: " + ANAHTAR_DIZIN);
}

async function satirIsle(satir) {
  if (!satir.trim()) return;
  let m;
  try { m = JSON.parse(satir); } catch (e) { yaz({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "geçersiz JSON" } }); return; }
  try {
    const sonuc = await guncelIsle()(m);
    if (m.id !== undefined && sonuc !== undefined) yaz({ jsonrpc: "2.0", id: m.id, result: sonuc });
  } catch (e) {
    if (m.id !== undefined) yaz({ jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: String(e.message || e) } });
  }
}

module.exports = { ARACLAR, isle, TALIMAT, REHBER, yardimciSec, komut, araligiCoz, detaySuz, taramaGorunumu, ureticiIsKimligi, kanalKlasoru,
  _seciciKur: (fn) => { secici = fn || yardimciSec; },
  _metin: metin,
  _onayBeklemeAyarla: (aralikMs, tur) => { onayBekleme = { aralikMs: Number(aralikMs) || 5000, tur: Number(tur) || 18 }; },
};
