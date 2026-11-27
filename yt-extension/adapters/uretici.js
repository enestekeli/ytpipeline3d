// Kod üretici istemcisi: yardımcıdaki /uretici/* uçları (bkz. ffmpeg-helper/uretici.js).
//
// Uzantı üretici paketinin içini bilmez: kanal adını verir, katalog metnini alır, taslağı
// derletir, sesi yükler, render'ı başlatır ve durumu yoklar. Remotion mı Blender mı olduğu
// yardımcının ve paketin işi.
import { cfg, api, blobYukle } from "./helper-istemci.js";
import * as sesDb from "../lib/ses-db.js";
import * as kanalIstemci from "../lib/kanal-istemci.js";

const ETIKET = "üretici";

// Yardımcıdaki çalışma klasörünün adı: iş kimliğinden, dosya adına uygun.
export function isKimligi(job) {
  const ham = String((job && job.id) || "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[^A-Za-z0-9]+/, "");
  if (ham.length < 3) throw new Error("üretici: iş kimliği geçersiz");
  return ham.slice(0, 80);
}

const kanalYolu = (kanal) => "/uretici/kanal/" + encodeURIComponent(String(kanal || ""));
const isYolu = (job, islem) => `/uretici/is/${isKimligi(job)}/${islem}`;
const json = (govde) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(govde || {}) });

// { var, ad, motor, video, derlemeVar, katalog, secenekler } — var:false ise hata alanı sebebi söyler.
export async function bilgi(kanal) {
  return api(await cfg(), kanalYolu(kanal), { method: "GET", cache: "no-store" }, 20000, ETIKET);
}

export async function kontrol(kanal, kare = false) {
  return (await api(await cfg(), kanalYolu(kanal) + "/kontrol", json({ kare }), 10 * 60 * 1000, ETIKET)).kontrol;
}

function sesUzantisi(mime) {
  const m = String(mime || "").toLowerCase();
  if (m.includes("wav")) return "wav";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("ogg")) return "ogg";
  return "mp3";
}

// İşin seslendirmesini (IndexedDB) yardımcıya taşır. Dönen sure = ffprobe ile ölçülen gerçek süre.
export async function sesYukle(job) {
  const ses = await sesDb.sesOku(job.id);
  if (!ses) throw new Error("üretici: ses dosyası depoda yok — seslendirme adımı yeniden çalışmalı (adima_don SESLENDIRME)");
  const r = await blobYukle(await cfg(), isYolu(job, "ses") + "?uzanti=" + sesUzantisi(ses.mime || ses.blob.type), ses.blob, 5 * 60 * 1000, ETIKET);
  return { sure: Number(r.sure) || 0, boyut: r.boyut };
}

// { ok, hatalar, uyarilar, ozet } — ok:false taslağın REDDİDİR (istisna değil); hatalar modele geri verilir.
export async function derle(job, kanal, taslak, zamanlama) {
  return (await api(await cfg(), isYolu(job, "derle"), json({ kanal, taslak, zamanlama, ...(taslak?.sahneler?.some(s=>s.tip==="blender")?{isKlasor:kanalIstemci.isKlasorAdi(job)}:{}) }), 3 * 60 * 1000, ETIKET)).derleme;
}

// Tam video renderinden önce plandan düşük çözünürlüklü sahne kareleri + geometrik denetim.
export async function preflight(job, kanal, profil = "taslak") {
  return (await api(await cfg(), isYolu(job, "preflight"), json({ kanal, profil, blenderImza:job.blender_kilit?.imza }), 10 * 60 * 1000, ETIKET)).preflight;
}

// { basladi } | { basladi:false, planYok } | { basladi:false, mesgul } | { zatenCalisiyor }
export async function baslat(job, kanal) {
  const dosyaAdi = kanalIstemci.isKlasorAdi(job);
  return api(await cfg(), isYolu(job, "baslat"), json({ kanal, dosyaAdi, isKlasor: dosyaAdi,
    revizyon: job.kod_render?.revizyon, girdiImzasi: job.kod_render?.girdiImzasi,
    profil: job.kod_render?.profil || "final",
    derlemeId: job.kod_render?.derlemeId,
    taslak: job.kod_plan?.taslak, blenderImza:job.blender_kilit?.imza }), 30000, ETIKET);
}

// { asama: yok | render | ses | tarama | bitti | hata | iptal | kesildi, ilerleme, video, rapor, hata }
export async function durum(job) {
  return api(await cfg(), isYolu(job, "durum"), { method: "GET", cache: "no-store" }, 20000, ETIKET);
}

export async function iptal(job) {
  const sonuc = await api(await cfg(), isYolu(job, "iptal"), json({}), 25000, ETIKET);
  if (sonuc.durdu !== true) throw new Error("URETICI_ENGEL: render durduğu doğrulanamadı; yeniden dene");
  return sonuc;
}

export async function blenderDurum(job,kanal){
  return (await api(await cfg(),isYolu(job,"blenderdurum"),json({kanal}),60000,ETIKET)).blender;
}

export async function blenderTaslakOnayla(job,kanal,girdiImzasi,revizyon){
  return api(await cfg(),isYolu(job,"blendertaslakonay"),json({kanal,imza:job.blender_kilit?.imza,girdiImzasi,revizyon}),120000,ETIKET);
}
