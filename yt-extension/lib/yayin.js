// Render girdileri ve yayın dosyaları aynı revizyondan türetilir. Saf işlevler.
import { hash } from "./artifact.js";
export function kodKanali(job) {
  return !!job.kod_plan || job.render_motoru === "kod" || job.artifacts?.mp4?.source?.motor === "kod"
    || !!job.channelSnapshot?.workflow?.adimlar?.includes("coderender");
}

export function renderImzasi(job) {
  return hash({ taslak: job.kod_plan?.taslak, planRev: job.artifacts?.sahnePlani?.rev || 0,
    sesRev: job.artifacts?.ses?.rev || 0, senaryo: job.senaryo || "", anlatim: job.anlatim || "",
    altyazi: job.altyazi_srt || "", kelimeler: job.kelime_zamanlari || [],
    uretici: job.channelSnapshot?.uretici || null, ...(job.blender_kilit?.imza?{blenderImza:job.blender_kilit.imza}:{}) });
}

export function videoOnayEngeli(job) {
  const r = job.kod_render, t = job.video_tarama, a = job.artifacts?.mp4;
  if (!job.final_video || !t?.video || job.final_video !== "kod. Çıktı: " + t.video) return "video dosyası kaydı eksik veya raporla uyuşmuyor";
  if (!r || r.asama !== "bitti" || !r.revizyon || r.revizyon !== t.revizyon) return "render ve tarama revizyonu uyuşmuyor; yeniden render gerekli";
  if (!r.profil || r.profil !== t.profil || a?.source?.profil !== r.profil) return "render, tarama ve video profili uyuşmuyor; yeniden render gerekli";
  if (t.tamamlandi !== true || !(t.tabaka_sayisi > 0) || !(t.sure > 0)) return "video taraması eksik; yeniden tarama/render gerekli";
  if (!a || a.stale || job.artifacts?.sahnePlani?.stale || job.artifacts?.ses?.stale || job.artifacts?.altyazi?.stale) return "video girdileri güncel değil; yeniden üretim gerekli";
  if (r.girdiImzasi !== renderImzasi(job) || a.source?.revizyon !== r.revizyon) return "video eski girdilerden üretilmiş; yeniden render gerekli";
  return null;
}

function sn(m) { return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000; }
function srtSaat(t) {
  const ms = Math.round(t * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}
export function yayinZamani(job, t, bitis = false) {
  const z = job.kod_render?.zamanlama;
  if (!z) return t;
  return t + (Number(z.sesGecikme) || 0) + (z.sesBosluklari || []).reduce((s, b) =>
    s + ((bitis ? b.t < t - 0.001 : b.t <= t + 0.001) ? Number(b.sure) || 0 : 0), 0);
}

export function yayinDosyalari(job) {
  const hatalar = [];
  const sure = Number(job.video_tarama?.sure) || null;
  const denetle = (t, ad) => { if (!Number.isFinite(t) || t < 0 || (sure && t > sure + 0.05)) hatalar.push(`${ad}: zaman video süresinin dışında (${t})`); };
  let cueSayisi = 0;
  const altyazi = String(job.altyazi_srt || "").replace(/(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})/g, (...m) => {
    cueSayisi++;
    const a = yayinZamani(job, sn(m.slice(0, 5))), b = yayinZamani(job, sn([null, ...m.slice(5, 9)]), true);
    denetle(a, "altyazı başlangıcı"); denetle(b, "altyazı bitişi");
    if (b <= a) hatalar.push("altyazı süresi pozitif olmalı");
    return `${srtSaat(a)} --> ${srtSaat(b)}`;
  });
  if (kodKanali(job) && !cueSayisi) hatalar.push("yayın altyazısı yok veya geçersiz");
  const bolumEsle = (satir) => satir.replace(/^(\s*)(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(\s+.+)$/, (_, bos, h, m, s, ad) => {
    const eski = Number(h || 0) * 3600 + Number(m) * 60 + Number(s);
    const t = eski === 0 ? 0 : Math.floor(yayinZamani(job, eski));
    denetle(t, "bölüm");
    return `${bos}${t >= 3600 ? String(Math.floor(t / 3600)).padStart(2, "0") + ":" : ""}${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}${ad}`;
  });
  const bolumler = String(job.bolumler || "").split(/\r?\n/).map(bolumEsle).join("\n");
  let bolumYazildi = false;
  const aciklama = String(job.aciklama || "").split(/\r?\n/).map((satir) => {
    if (bolumler && /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s+.+$/.test(satir)) {
      if (bolumYazildi) return null;
      bolumYazildi = true;
      return bolumler;
    }
    return bolumEsle(satir);
  }).filter(x => x !== null).join("\n");
  return { altyazi, bolumler, aciklama, hatalar };
}

export function yayinManifesti(job, dosyalar = yayinDosyalari(job)) {
  const girdi = { render: renderImzasi(job), video: job.final_video || null, baslik: job.baslik || "",
    paketler: job.baslik_paketleri || [], altyazi: dosyalar.altyazi, bolumler: dosyalar.bolumler,
    aciklama: dosyalar.aciklama, kaynakca: job.kaynakca || "" };
  const engel = kodKanali(job) ? videoOnayEngeli(job) : (job.artifacts?.mp4?.stale ? "MP4 güncel değil" : null);
  return { schemaVersion: 1, jobId: job.id, revizyon: hash(girdi), renderRevizyon: job.kod_render?.revizyon || null,
    video: girdi.video, sure: job.video_tarama?.sure || null,
    hazir: job.durum === "TAMAM" && !!girdi.video && !engel && !dosyalar.hatalar.length,
    hatalar: [...(engel ? [engel] : []), ...dosyalar.hatalar],
    dosyalar: { "09-yayin-altyazi.srt": hash(dosyalar.altyazi), "09-yayin-bolumler.txt": hash(dosyalar.bolumler),
      "09-yayin-aciklama.txt": hash(dosyalar.aciklama), "03-secilen-basliklar.json": hash(girdi.paketler),
      "02-senaryo.txt": hash(job.senaryo || "") } };
}
