// Kod üretici kanalları (Remotion / three.js / Blender paketleri) için saf yardımcılar:
// altyazıdan ANLATIM BİRİMLERİ (cümleler) ve sahne planı isteminin parçaları.
//
// Birim = sahne planının zaman birimi. Model "bu sahne b12'de başlar" der; saniyeyi yardımcıdaki
// derleyici hesaplar. Böylece model süre uydurmaz ve görüntü sesle kare kare aynı kalır.
import * as parsers from "./parsers.js";

const CUMLE_SONU = /[.!?…]["'”’)\]]*$/;
const ARA_DURAK = /[,;:—–]["'”’)\]]*$/;
// Nokta ile biten ama cümle bitirmeyen kısaltmalar (EN/ES/DE ortak olanlar).
const KISALTMA = /^(?:mr|mrs|ms|dr|st|vs|etc|no|ft|in|sq|approx|fig|jr|sr|inc|co|ca|u\.s|u\.k|e\.g|i\.e|a\.m|p\.m|sra|sr|bzw|z\.b)\.$/i;

const yuvarla = (x) => Math.round(x * 1000) / 1000;

function cumleBitirirMi(metin) {
  const m = String(metin || "").trim();
  if (!CUMLE_SONU.test(m)) return false;
  const cekirdek = m.replace(/^["'“‘(\[]+/, "").replace(/["'”’)\]]+$/, "");
  if (KISALTMA.test(cekirdek)) return false;
  if (/^[A-Za-z]\.$/.test(cekirdek)) return false; // "J." gibi baş harf
  return true;
}

function parcalar(srt, kelimeZamanlari) {
  const kelimeler = Array.isArray(kelimeZamanlari) ? kelimeZamanlari.filter((k) => k && typeof k.text === "string" && k.text.trim()
    && Number.isFinite(k.start) && Number.isFinite(k.end)) : [];
  if (kelimeler.length) return kelimeler.map((k) => ({ metin: k.text.trim(), bas: k.start, bit: k.end }));
  return parsers.srtCuelerAyistir(String(srt || "")).map((c) => ({ metin: c.metin, bas: c.start, bit: c.end }));
}

// Altyazı (ve varsa kelime zamanları) → [{bas, bit, metin}] cümle birimleri.
//   · enAzSn'den kısa kırıntı bir sonrakine eklenir. Eşik bilerek küçük: kısa cümle ("Sheet one.")
//     kendi birimidir, yoksa hızlı okuyan seste komşu cümleye yapışıp sahne sınırını kaydırır
//     (ölçüldü 2026-11-11: "Let's open the drawings. Sheet one." / "The block. Every lot…")
//   · enCokSn'den uzun birim ortaya en yakın virgülden bölünür
export function birimleriKur(srt, kelimeZamanlari, secenekler = {}) {
  return birimGruplari(srt, kelimeZamanlari, secenekler).map(grupBirimi);
}

const grupBirimi = (g) => ({ bas: yuvarla(g[0].bas), bit: yuvarla(g[g.length - 1].bit), metin: g.map((x) => x.metin).join(" ").replace(/\s+/g, " ").trim() });

// Birimlerin ham hâli: her birim, zamanlı parçalarının (kelime ya da altyazı satırı) dizisi.
function birimGruplari(srt, kelimeZamanlari, { enAzSn = 0.35, enCokSn = 14 } = {}) {
  const p = parcalar(srt, kelimeZamanlari);
  if (!p.length) return [];
  let birimler = [];
  let acik = [];
  const kapat = () => { if (acik.length) { birimler.push(acik); acik = []; } };
  for (const x of p) { acik.push(x); if (cumleBitirirMi(x.metin)) kapat(); }
  kapat();

  // uzunları böl
  const bolunmus = [];
  for (const b of birimler) {
    const sure = b[b.length - 1].bit - b[0].bas;
    if (sure <= enCokSn || b.length < 6) { bolunmus.push(b); continue; }
    const orta = b[0].bas + sure / 2;
    let enIyi = -1, enIyiFark = Infinity;
    for (let i = 2; i < b.length - 2; i++) {
      if (!ARA_DURAK.test(b[i].metin)) continue;
      const fark = Math.abs(b[i].bit - orta);
      if (fark < enIyiFark) { enIyiFark = fark; enIyi = i; }
    }
    if (enIyi < 0) { bolunmus.push(b); continue; }
    bolunmus.push(b.slice(0, enIyi + 1), b.slice(enIyi + 1));
  }

  // kısaları sonrakine ekle (sonuncu kısaysa öncekine)
  const sonuc = [];
  let bekleyen = null;
  for (const b of bolunmus) {
    const grup = bekleyen ? bekleyen.concat(b) : b;
    bekleyen = null;
    if (grup[grup.length - 1].bit - grup[0].bas < enAzSn) { bekleyen = grup; continue; }
    sonuc.push(grup);
  }
  if (bekleyen) { if (sonuc.length) sonuc[sonuc.length - 1] = sonuc[sonuc.length - 1].concat(bekleyen); else sonuc.push(bekleyen); }

  return sonuc;
}

// Bir birimin altyazı satırları. Satır CÜMLE SINIRINI AŞMAZ: sahneler birim sınırında değiştiği için
// sınırı aşan satır bir sahnede erken görünür, sonrakinde eksik kalırdı (ölçüldü 2026-11-11: hattın
// genel altyazı satırı "The lot. Lots did not grow…" kartın üstünde çıkıyordu). Uzun cümle eşit
// uzunlukta satırlara bölünür; satır zamanı parçaların (kelimelerin) gerçek zamanıdır.
function altyaziSatirlari(grup, enFazla = 84) {
  const uzunluk = grup.reduce((n, x) => n + x.metin.length + 1, -1);
  const adet = Math.max(1, Math.ceil(uzunluk / enFazla));
  if (adet === 1) return [grupBirimi(grup)];
  const hedef = uzunluk / adet;
  const satirlar = [];
  let acik = [], boy = 0;
  for (let i = 0; i < grup.length; i++) {
    const x = grup[i];
    const yeniBoy = boy + (acik.length ? 1 : 0) + x.metin.length;
    // Hedefe varıldıysa kapat; noktalama hedefin biraz öncesinde geldiyse orada kapat (daha doğal kırılma).
    const kalan = grup.length - i - 1;
    if (acik.length && satirlar.length < adet - 1 && (yeniBoy > hedef + 6 || (boy >= hedef - 14 && ARA_DURAK.test(acik[acik.length - 1].metin)))) {
      satirlar.push(acik);
      acik = [x]; boy = x.metin.length;
    } else { acik.push(x); boy = yeniBoy; }
    if (!kalan) satirlar.push(acik);
  }
  return satirlar.filter((s) => s.length).map(grupBirimi);
}

// Derleyiciye giden zamanlama: birimler + ekrana basılacak altyazı satırları + ses süresi.
export function zamanlamaKur(srt, kelimeZamanlari, sesSure) {
  const gruplar = birimGruplari(srt, kelimeZamanlari);
  const birimler = gruplar.map(grupBirimi);
  const altyazi = gruplar.flatMap((g) => altyaziSatirlari(g));
  const son = birimler.length ? birimler[birimler.length - 1].bit : 0;
  const sure = Number(sesSure) > 0 ? Number(sesSure) : son + 0.3;
  return { sure: yuvarla(Math.max(sure, son)), birimler, altyazi };
}

// Modele verilen liste: "b12 [4.2s] Lots did not grow over the decades."
export function birimMetni(birimler) {
  return (birimler || []).map((b, i) => `b${i} [${(b.bit - b.bas).toFixed(1)}s] ${b.metin}`).join("\n");
}

// MCP iş detayı için: plan, derleme özeti ve (karar gerekiyorsa) birim listesi.
export function detay(job, { birimlerDahil = false } = {}) {
  const k = job && job.kod_plan;
  const d = {};
  if (job && job.kit_kontrol) {
    d.kit_kontrol = {
      durum: job.kit_kontrol.durum || null,
      uretici: job.kit_kontrol.uretici || null,
      kit_ihtiyaclari: job.kit_kontrol.kitIhtiyaclari || [],
      tarih: job.kit_kontrol.tarih || null,
    };
  }
  if (k && typeof k === "object") {
    d.sahne_plani = {
      uretici: k.uretici || null,
      sahne: Array.isArray(k.taslak && k.taslak.sahneler) ? k.taslak.sahneler.length : 0,
      sure: k.ozet && k.ozet.sure || null,
      tip_sayisi: k.ozet && k.ozet.tipSayisi || null,
      uyarilar: k.uyarilar || [],
      hatalar: k.hatalar || [],
      kit_ihtiyaclari: k.kitIhtiyaclari || [],
      elle: !!k.elle,
      taslak: k.taslak || null,
    };
  }
  if (job && job.kod_render) d.kod_render = { asama: job.kod_render.asama || null, ilerleme: job.kod_render.ilerleme ?? null };
  if (job && job.storyboard_preflight) d.storyboard_preflight = job.storyboard_preflight;
  if (job && job.video_tarama) d.video_tarama = job.video_tarama;
  if (birimlerDahil && job && job.altyazi_srt) {
    d.anlatim_birimleri = birimMetni(birimleriKur(job.altyazi_srt, job.kelime_zamanlari));
  }
  return d;
}

// ---- Taslağı yeni sese taşıma --------------------------------------------------------------
// Sahne taslağı birim numaralarına ("birim": 12, "b12+0.5") bağlıdır. Ses yeniden alınınca birimler
// kayar: cümle eklenir/silinir, kısa bir cümle komşusuna yapışır ya da ondan ayrılır ("Right?" ayrı
// birim oldu, 148 → 149; ölçüldü 2026-11-18). Eskiden plan silinip modele baştan yazdırılıyor, elle
// düzeltilmiş plan da elle kaydırılıyordu. Burada eski ve yeni birim METİNLERİ kelime kelime
// hizalanır (en uzun ortak altdizi); her eski birim, kelimelerinin çoğunun düştüğü yeni birime taşınır.
const kelimeNorm = (k) => String(k).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function birimKelimeleri(metinler) {
  const k = [], b = [];
  (metinler || []).forEach((m, i) => { for (const w of String(m || "").split(/\s+/)) { const n = kelimeNorm(w); if (n) { k.push(n); b.push(i); } } });
  return { k, b };
}

// Dönen: { ok, harita[eskiBirim] = yeniBirim, oran (ortak kelime payı), silinen: [eski birimler] }
export function birimEslestir(eskiMetinler, yeniMetinler) {
  const E = birimKelimeleri(eskiMetinler), Y = birimKelimeleri(yeniMetinler);
  const n = E.k.length, m = Y.k.length;
  if (!n || !m) return { ok: false, sebep: "birim listesi boş" };
  if (n * m > 30e6) return { ok: false, sebep: "anlatım hizalanamayacak kadar uzun" };
  const W = m + 1;
  const T = new Uint16Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) T[i * W + j] = E.k[i] === Y.k[j] ? T[(i + 1) * W + j + 1] + 1 : Math.max(T[(i + 1) * W + j], T[i * W + j + 1]);
  }
  const dusen = eskiMetinler.map(() => new Map()); // eski birim → (yeni birim → ortak kelime sayısı)
  let i = 0, j = 0, ortak = 0;
  while (i < n && j < m) {
    if (E.k[i] === Y.k[j]) { const d = dusen[E.b[i]]; d.set(Y.b[j], (d.get(Y.b[j]) || 0) + 1); ortak++; i++; j++; }
    else if (T[(i + 1) * W + j] >= T[i * W + j + 1]) i++;
    else j++;
  }
  const say = eskiMetinler.map(() => 0);
  for (const u of E.b) say[u]++;
  const harita = new Array(eskiMetinler.length).fill(null);
  for (let u = 0; u < harita.length; u++) {
    let en = -1, enS = 0, toplam = 0;
    for (const [v, c] of dusen[u]) { toplam += c; if (c > enS || (c === enS && v < en)) { en = v; enS = c; } }
    if (en >= 0 && toplam >= Math.max(1, Math.ceil(say[u] * 0.34))) harita[u] = en;
  }
  // Karşılığı kalmayan (silinen ya da baştan yazılan) eski birimler: iki çapa arasında, hiçbir eski
  // birimin düşmediği yeni birimlerle sırayla eşlenir (aynı yere yeni cümle yazılmıştır); yeni birim
  // kalmadıysa sonraki çapaya taşınır (cümle silinmiştir; sahne bir sonraki cümlede başlar).
  const hedef = new Set(harita.filter((v) => v !== null));
  const silinen = [];
  for (let u = 0; u < harita.length; u++) {
    if (harita[u] !== null) continue;
    let son = u;
    while (son + 1 < harita.length && harita[son + 1] === null) son++;
    const once = u > 0 ? harita[u - 1] : -1;
    const sonra = son + 1 < harita.length ? harita[son + 1] : yeniMetinler.length;
    const bos = [];
    for (let v = once + 1; v < sonra; v++) if (!hedef.has(v)) bos.push(v);
    for (let k = u; k <= son; k++) {
      const v = bos[k - u];
      if (v !== undefined) harita[k] = v;
      else { harita[k] = Math.min(sonra, yeniMetinler.length - 1); silinen.push(k); }
    }
    u = son;
  }
  for (let u = 1; u < harita.length; u++) if (harita[u] < harita[u - 1]) harita[u] = harita[u - 1]; // sıra geri gitmez
  return { ok: true, harita, oran: ortak / Math.max(n, m), silinen };
}

// Taslağı eski birimlerden yeni birimlere taşır. Yalnız birim atıfları değişir ("birim" ve tam olarak
// "bN" / "bN+1.5" biçimindeki zamanlar); sahne içi saniyeler olduğu gibi kalır. Bütün cümleleri silinen
// sahne düşer. Dönen taslak DERLENMELİDİR: derleyici reddederse çağıran modele (ya da kullanıcıya) döner.
export function taslakTasi(taslak, eskiMetinler, yeniMetinler) {
  if (!taslak || !Array.isArray(taslak.sahneler) || !taslak.sahneler.length) return { ok: false, sebep: "taslak boş" };
  const e = birimEslestir(eskiMetinler, yeniMetinler);
  if (!e.ok) return e;
  if (e.oran < 0.6) return { ok: false, sebep: `anlatımın yalnız %${Math.round(e.oran * 100)}'i aynı kaldı`, oran: e.oran };
  const h = (n) => e.harita[Math.min(Math.max(0, Math.round(Number(n) || 0)), e.harita.length - 1)];
  const gez = (v) => typeof v === "string" ? v.replace(/^b(\d+)((?:[+-]\d+(?:\.\d+)?)?)$/, (_, n, ek) => "b" + h(n) + ek)
    : Array.isArray(v) ? v.map(gez)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, gez(x)])) : v;
  let sahneler = taslak.sahneler.map((s) => ({ ...gez(s), birim: h(s.birim) }));
  const once = sahneler.length;
  // Aynı birime düşen ardışık sahnelerden ÖNCEKİ düşer: cümleleri silinmiş, ekranda kalacak süresi yok.
  sahneler = sahneler.filter((s, i) => i === sahneler.length - 1 || sahneler[i + 1].birim > s.birim);
  const degisti = e.harita.some((v, i) => v !== i) || eskiMetinler.length !== yeniMetinler.length;
  return { ok: true, taslak: { ...taslak, sahneler }, oran: e.oran, silinenBirim: e.silinen.length, dusenSahne: once - sahneler.length, degisti };
}
