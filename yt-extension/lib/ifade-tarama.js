// Senaryodaki kanal ifadesi kurallarının deterministik taraması (2026-10-21).
//
// Kurallar kanalın KENDİ senaryo promptundan okunur; ayrı bir liste tutulmaz, prompt değişince
// tarama da değişir:
//   · NO BRIDGE SENTENCE satırı: "Banned anywhere in the first 3 minutes: "…", "…"" → bu ifadeler
//     ilk ~450 kelimede (3. dakika) geçemez. "…" ile biten ifade önek sayılır ("Let us start with...").
//   · Recurring channel phrases satırı: "allowed once each per video: "…", "…"" → videoda en çok
//     bir kez; ardından gelen '"X." only after minute 3' → X ilk ~450 kelimede geçemez.
// Model kuralı her zaman tutmuyor (2026-10-21: ES işinde kanal imzası seslendirmeye kadar kaldı);
// tarama kalite adımında ve seslendirmeden hemen önce çalışır, uyarı verir, işi durdurmaz.
// SAF: metin girer, liste çıkar.

const tirnaklar = (metin) => [...String(metin || "").matchAll(/["“]([^"”]{2,120})["”]/g)].map((m) => m[1].trim());
const sade = (s) => String(s || "").toLowerCase().replace(/[“”"]/g, "").replace(/[.!?…]+$/, "").replace(/\s+/g, " ").trim();

export function kurallariAyikla(senaryoPromptu) {
  const metin = String(senaryoPromptu || "");
  const kelimeSiniri = Number((metin.match(/about word (\d{2,4})/i) || [])[1]) || 450;
  const kopru = [];
  const kopruSatiri = metin.split("\n").find((l) => /NO BRIDGE SENTENCE/.test(l));
  if (kopruSatiri) {
    const i = kopruSatiri.search(/Banned anywhere in the first 3 minutes:/i);
    if (i >= 0) {
      // Liste "Measured on this channel …" cümlesine kadar.
      const parca = kopruSatiri.slice(i).split(/\bMeasured\b/)[0];
      for (const t of tirnaklar(parca)) kopru.push({ ifade: t.replace(/(\.\.\.|…)$/, "").trim(), onek: /(\.\.\.|…)$/.test(t) });
    }
  }
  const imza = [];
  const imzaSatiri = metin.split("\n").find((l) => /Recurring channel phrases are allowed once each per video/i.test(l));
  if (imzaSatiri) {
    const sonra3 = new Set([...imzaSatiri.matchAll(/["“]([^"”]{2,120})["”]\s+only after minute 3/gi)].map((m) => sade(m[1])));
    const liste = imzaSatiri.slice(imzaSatiri.indexOf(":") + 1);
    const gorulen = new Set();
    for (const t of tirnaklar(liste)) {
      const k = sade(t);
      if (gorulen.has(k)) continue;
      gorulen.add(k);
      imza.push({ ifade: t.replace(/[.!?…]+$/, "").trim(), sadeceSonra3: sonra3.has(k) });
    }
  }
  return { kopru, imza, kelimeSiniri };
}

// Metindeki her geçişin kelime konumu (0 tabanlı). Büyük/küçük harf duyarsız; önekse kelime sınırı
// yalnız başta aranır.
function konumlar(senaryo, ifade) {
  const metin = String(senaryo || "");
  const kacis = ifade.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(^|[^\\p{L}])" + kacis, "giu");
  const out = [];
  for (const m of metin.matchAll(re)) {
    const bas = m.index + m[1].length;
    out.push(metin.slice(0, bas).split(/\s+/).filter(Boolean).length);
  }
  return out;
}

// Kanaldan bağımsız iki denetim (2026-11-16, çekme ip videosu): "Here is the short answer." aynı
// videoda 5 kez geçti, "The sources behind this video don't show…" diye bir meta paragraf vardı.
// İkisini de izleyici ajanları ancak final videoda yakaladı; ses alınmıştı, düzeltilemedi.
// Kalıp tekrar YPP'nin "tekrar eden içerik" değerlendirmesine de yazılır.
//   · kalip_tekrar: 3–9 kelimelik aynı cümle iki ya da daha çok kez
//   · kalip_acilis: aynı 4 kelimeyle başlayan (en az 6 kelimelik) cümle üç ya da daha çok kez
//   · meta: videonun kendi kaynaklarından/araştırmasından söz eden cümle
const META_KALIPLAR = [
  /\bsources? behind this video\b/i,
  /\bone honest limit\b/i,
  /\b(this|the) video'?s? (own )?(sources|evidence|research)\b/i,
  /\bour (sources|research|evidence) (do(es)?n't|do(es)? not|can't|cannot)\b/i,
  /\bthe (sources|evidence) (here |we have )?(do(es)?n't|do(es)? not) (show|say)\b/i,
  /\bwe (couldn't|could not|can't|cannot) (find|confirm) (a |any )?(source|evidence)\b/i,
];

export function kalipTara(senaryo) {
  const metin = String(senaryo || "");
  const cumleler = [];
  let kelime = 0;
  for (const m of metin.matchAll(/[^.!?…\n]+[.!?…]*/g)) {
    const ham = m[0].trim();
    if (!ham) continue;
    const kel = ham.split(/\s+/).filter(Boolean);
    cumleler.push({ ham, kelime, n: kel.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "")).filter(Boolean) });
    kelime += kel.length;
  }
  const grupla = (anahtarFn) => {
    const m = new Map();
    for (const c of cumleler) {
      const k = anahtarFn(c);
      if (!k) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(c.kelime);
    }
    return m;
  };
  const bulgular = [];
  const ayniCumle = grupla((c) => (c.n.length >= 3 && c.n.length <= 9 ? c.n.join(" ") : null));
  for (const [k, yer] of ayniCumle) {
    if (yer.length >= 2) bulgular.push({ tur: "kalip_tekrar", ifade: k, kelime: yer[1], mesaj: `"${k}" ${yer.length} kez aynı cümle (kelime ${yer.join(", ")}) — kalıp tekrar; her geçişi farklı söyle ya da çıkar` });
  }
  const acilis = grupla((c) => (c.n.length >= 6 ? c.n.slice(0, 4).join(" ") : null));
  for (const [k, yer] of acilis) {
    if (yer.length >= 3) bulgular.push({ tur: "kalip_acilis", ifade: k, kelime: yer[2], mesaj: `"${k}…" ile başlayan ${yer.length} cümle (kelime ${yer.join(", ")}) — kalıp açılış; çeşitlendir` });
  }
  for (const c of cumleler) {
    if (META_KALIPLAR.some((re) => re.test(c.ham))) bulgular.push({ tur: "meta", ifade: c.ham.slice(0, 80), kelime: c.kelime, mesaj: `"${c.ham.slice(0, 80)}" — videonun kendi kaynaklarından söz eden meta cümle (${c.kelime}. kelime); otorite düşürür, çıkar` });
  }
  return bulgular;
}

export function senaryoTara(senaryo, kurallar) {
  const k = kurallar || {};
  const sinir = Number(k.kelimeSiniri) || 450;
  const bulgular = [];
  const kopruYerleri = new Set();
  // Uzun ifadeler önce: "Empecemos por el principio" bulunduysa aynı yerdeki "Empecemos por…" öneki sayılmaz.
  for (const { ifade } of [...(k.kopru || [])].sort((a, b) => b.ifade.length - a.ifade.length)) {
    for (const kelime of konumlar(senaryo, ifade)) {
      if (kelime >= sinir || kopruYerleri.has(kelime)) continue;
      kopruYerleri.add(kelime);
      bulgular.push({ tur: "kopru", ifade, kelime, mesaj: `"${ifade}" — ilk 3 dakikada yasak köprü cümlesi (${kelime}. kelime)` });
    }
  }
  for (const { ifade, sadeceSonra3 } of k.imza || []) {
    const yerler = konumlar(senaryo, ifade);
    if (yerler.length > 1) bulgular.push({ tur: "imza_tekrar", ifade, kelime: yerler[1], mesaj: `"${ifade}" ${yerler.length} kez (kanal imzası, videoda en çok 1; kelime ${yerler.join(", ")})` });
    if (sadeceSonra3 && yerler.length && yerler[0] < sinir) bulgular.push({ tur: "imza_erken", ifade, kelime: yerler[0], mesaj: `"${ifade}" ${yerler[0]}. kelimede (yalnız 3. dakikadan, ~${sinir}. kelimeden sonra)` });
  }
  // kanal imzası zaten imza_tekrar olarak raporlanıyor; aynı cümleyi kalıp tekrar diye ikinci kez sayma
  const yalin = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, "").replace(/\s+/g, " ").trim();
  const imzalar = new Set((k.imza || []).map((x) => yalin(x.ifade)));
  bulgular.push(...kalipTara(senaryo).filter((x) => !(x.tur === "kalip_tekrar" && imzalar.has(yalin(x.ifade)))));
  return bulgular.sort((a, b) => a.kelime - b.kelime);
}

// Adımlardan çağrılır: bulguları işe yazar (is_detay: ifade_uyarisi), değiştiyse akış kaydına
// uyarı düşer. Senaryo promptu yoksa ya da tarama patlarsa sessizce geçer (uyarı isteğe bağlı).
export async function ifadeUyarisiYaz(job, ctx, asama, log) {
  try {
    const kurallar = kurallariAyikla(ctx && ctx.promptlar && ctx.promptlar.senaryo);
    const bulgular = senaryoTara(job.anlatim || job.senaryo, kurallar).map((b) => b.mesaj);
    const once = JSON.stringify(job.ifade_uyarisi || []);
    if (bulgular.length) job.ifade_uyarisi = bulgular; else delete job.ifade_uyarisi;
    if (bulgular.length && JSON.stringify(bulgular) !== once && log) {
      await log.uyari(asama, `ifade kuralı ${bulgular.length} yerde çiğneniyor (kanal kuralı, kalıp tekrar ya da meta cümle) — seslendirmeden önce duzenle ile senaryoyu düzelt: ` + bulgular.slice(0, 3).join(" | "), { jobId: job.id });
    }
    return bulgular;
  } catch (e) {
    return [];
  }
}
