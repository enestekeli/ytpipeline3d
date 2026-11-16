// Artifact bağımlılık takibi — v0.23.
// Çıktılar silinmez; stale işaretlenir. invalid ≠ deleted.
// Her artifact, hangi girdi revizyonundan üretildiğini source{} ile taşır.

import { INVALIDASYON_DAG } from "./sozlesme.js";

// Basit senkron hash — değişim tespiti için (güvenlik değil).
export function hash(deger) {
  const s = deger == null ? "" : typeof deger === "string" ? deger : JSON.stringify(deger);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

function art(job) {
  if (!job.artifacts || typeof job.artifacts !== "object" || Array.isArray(job.artifacts))
    job.artifacts = {};
  return job.artifacts;
}

// BFS traversal: degisen (alan/artifact adları) → tüm torunlar stale.
// degisen_prompt_indeksler: yalnızca belirli prompt index'leri değiştiyse (images index-level).
export function invalidate(job, degisen) {
  const a = art(job);

  // BFS: INVALIDASYON_DAG'daki doğrudan kenarları izleyerek tüm torunları bul.
  const toStale = new Set();
  const kuyruk = [...degisen];
  while (kuyruk.length) {
    const kaynak = kuyruk.shift();
    for (const hedef of (INVALIDASYON_DAG[kaynak] || [])) {
      if (!toStale.has(hedef)) {
        toStale.add(hedef);
        kuyruk.push(hedef); // torunların torunlarına devam
      }
    }
  }

  for (const hedef of toStale) {
    if (!a[hedef]) a[hedef] = {};
    a[hedef].stale = true;
  }
}

export function staleEt(job, ad) {
  const a = art(job);
  if (!a[ad]) a[ad] = {};
  a[ad].stale = true;
}

// Senaryo yazıldığında çağrılır — rev+hash izlenir.
export function senaryoRevGuncelle(job) {
  const a = art(job);
  const h = hash(job.senaryo);
  if (!a.senaryo) a.senaryo = { rev: 0, hash: "" };
  if (a.senaryo.hash !== h) {
    a.senaryo.rev = (a.senaryo.rev || 0) + 1;
    a.senaryo.hash = h;
  }
}

// Manuel düzenleme izleme: değer hash'i değişmişse rev artar.
// "Kaydet" butonuna aynı metinle basılırsa rev artmaz → false invalidation önlenir.
// Geri dönüş değeri: gerçekten değişti mi (boolean).
export function duzenlendi(job, ad, deger) {
  const a = art(job);
  const h = hash(deger);
  if (!a[ad]) a[ad] = { rev: 0, hash: "" };
  if (a[ad].hash !== h) {
    a[ad].rev = (a[ad].rev || 0) + 1;
    a[ad].hash = h;
    return true;
  }
  return false;
}

// Bir adım başarıyla tamamlandığında çağrılır. rev++, stale = false.
// stale YALNIZCA buradan temizlenir — yenileme başladığında değil, bittiğinde.
export function uretildi(job, ad, source = {}) {
  const a = art(job);
  const onceki = a[ad] || {};
  a[ad] = { rev: (onceki.rev || 0) + 1, stale: false, source, uretildiAt: Date.now() };
}

export function staleDurumu(job) {
  const a = job.artifacts;
  if (!a) return [];
  return Object.entries(a)
    .filter(([, val]) => val && val.stale)
    .map(([ad]) => ({ ad }));
}

export function herhangiBiriStale(job) {
  return staleDurumu(job).length > 0;
}
