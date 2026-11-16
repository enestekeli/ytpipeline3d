// Seslendirme blobunu IndexedDB'de tutar. chrome.storage büyük binary veriler için uygun değil.
// Eski kurulumlarla uyum için mevcut veritabanı ve store adları korunur.

const DB = "yt_gorseller";
const STORE = "gorseller";
const sesId = (jobId) => `ses:${jobId}`;

function ac() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        s.createIndex("jobId", "jobId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function sesEkle(jobId, blob) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: sesId(jobId), jobId, idx: -1, tur: "ses", blob, mime: blob.type || "audio/mpeg", boyut: blob.size });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function sesOku(jobId) {
  const db = await ac();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(sesId(jobId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

export async function sesMevcutMu(jobId) {
  const kayit = await sesOku(jobId);
  return !!(kayit && kayit.blob && kayit.blob.size);
}
