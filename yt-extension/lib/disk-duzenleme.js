// İş klasöründeki duzenle.json biçimini fail-closed çözer.
import { JOB_PATCH_ALANLARI } from "./sozlesme.js";

const duz = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const kopya = (v) => JSON.parse(JSON.stringify(v));
const metinAlanlari = JOB_PATCH_ALANLARI.filter((a) => a !== "baslik_paketleri");

export function duzenlemeyiCoz(icerik, job) {
  if (!duz(icerik)) return { ok: false, hata: "duzenle.json bir nesne olmalı" };
  const bilinen = new Set(["not", "degistir", "sahne_plani", "sahne_degistir", ...JOB_PATCH_ALANLARI]);
  const bilinmeyen = Object.keys(icerik).filter((k) => !bilinen.has(k));
  if (bilinmeyen.length) return { ok: false, hata: `tanınmayan alan: ${bilinmeyen.join(", ")} — izinli: ${[...bilinen].join(", ")}` };

  const degisiklikler = {}, ozet = [];
  for (const alan of metinAlanlari) {
    if (!(alan in icerik)) continue;
    if (typeof icerik[alan] !== "string") return { ok: false, hata: `${alan}: metin olmalı` };
    degisiklikler[alan] = icerik[alan]; ozet.push(alan);
  }
  if ("baslik_paketleri" in icerik) {
    if (!Array.isArray(icerik.baslik_paketleri)) return { ok: false, hata: "baslik_paketleri: dizi olmalı" };
    degisiklikler.baslik_paketleri = icerik.baslik_paketleri; ozet.push("baslik_paketleri");
  }
  if ("degistir" in icerik) {
    if (!Array.isArray(icerik.degistir)) return { ok: false, hata: "degistir: dizi olmalı" };
    for (const [i, d] of icerik.degistir.entries()) {
      if (!duz(d) || typeof d.eski !== "string" || typeof d.yeni !== "string" || !d.eski)
        return { ok: false, hata: `degistir[${i}]: {"alan", "eski", "yeni"} gerekli` };
      const alan = String(d.alan || "senaryo");
      if (!metinAlanlari.includes(alan)) return { ok: false, hata: `degistir[${i}]: ${alan} metin alanı değil` };
      const mevcut = alan in degisiklikler ? degisiklikler[alan] : String(job[alan] ?? "");
      const ilk = mevcut.indexOf(d.eski);
      if (ilk < 0) return { ok: false, hata: `degistir[${i}]: aranan parça ${alan} içinde bulunamadı` };
      if (mevcut.indexOf(d.eski, ilk + 1) >= 0) return { ok: false, hata: `degistir[${i}]: aranan parça birden fazla geçiyor` };
      degisiklikler[alan] = mevcut.slice(0, ilk) + d.yeni + mevcut.slice(ilk + d.eski.length);
    }
    ozet.push(`${icerik.degistir.length} parça değişikliği`);
  }

  let sahnePlani = null;
  if ("sahne_plani" in icerik) {
    const t = icerik.sahne_plani;
    if (!duz(t) || !Array.isArray(t.sahneler) || !t.sahneler.length || !t.sahneler.every(duz))
      return { ok: false, hata: 'sahne_plani: {"sahneler": [...]} nesnesi olmalı' };
    sahnePlani = kopya(t); ozet.push(`sahne planı: tüm taslak (${t.sahneler.length} sahne)`);
  }
  if ("sahne_degistir" in icerik) {
    const deger = icerik.sahne_degistir;
    if (!duz(deger) || !Object.keys(deger).length) return { ok: false, hata: 'sahne_degistir: {"numara": sahne | null} nesnesi olmalı' };
    const taban = sahnePlani || (duz(job.kod_plan?.taslak) ? kopya(job.kod_plan.taslak) : null);
    if (!taban?.sahneler) return { ok: false, hata: "sahne_degistir: işte henüz sahne planı yok" };
    const sil = [], noList = [];
    for (const [anahtar, sahne] of Object.entries(deger)) {
      const no = Number(anahtar);
      if (!Number.isInteger(no) || no < 1 || no > taban.sahneler.length) return { ok: false, hata: `sahne_degistir: ${anahtar} geçersiz numara (1-${taban.sahneler.length})` };
      if (sahne === null) sil.push(no - 1);
      else if (duz(sahne)) taban.sahneler[no - 1] = kopya(sahne);
      else return { ok: false, hata: `sahne_degistir: ${no} için sahne nesnesi ya da null gerekli` };
      noList.push(no);
    }
    for (const i of sil.sort((a,b)=>b-a)) taban.sahneler.splice(i,1);
    sahnePlani = taban; ozet.push(`sahne ${noList.sort((a,b)=>a-b).join(", ")}`);
  }
  if (!Object.keys(degisiklikler).length && !sahnePlani) return { ok: false, hata: "düzenlenecek bir şey yok" };
  return { ok: true, degisiklikler, ozet, not: typeof icerik.not === "string" ? icerik.not.trim().slice(0,300) : "", sahnePlani };
}
