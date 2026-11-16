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
  if (k && typeof k === "object") {
    d.sahne_plani = {
      uretici: k.uretici || null,
      sahne: Array.isArray(k.taslak && k.taslak.sahneler) ? k.taslak.sahneler.length : 0,
      sure: k.ozet && k.ozet.sure || null,
      tip_sayisi: k.ozet && k.ozet.tipSayisi || null,
      uyarilar: k.uyarilar || [],
      hatalar: k.hatalar || [],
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
