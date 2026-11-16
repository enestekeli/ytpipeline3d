// Growth Record analytics guncelleyici.
//
// Bu katman YouTube client'in nasil kuruldugunu bilmez; sadece adapterin client.query
// sozlesmesini kullanir. Boylece OAuth/canli entegrasyon geldiginde Growth Record bicimi
// degismeden kalir.

import {
  OLCUM_PENCERELERI,
  analyticsSnapshotCek,
  retentionSnapshotCek,
  reachVerisiCek,
} from "../adapters/youtube-analytics.js";
import { growthRecordOlustur } from "./growth-record.js";

const PENCERE_MS = Object.freeze({
  "48h": 2 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "28d": 28 * 24 * 60 * 60 * 1000,
});

// VERI GECIKMESI. YouTube analytics ve reach raporlari gun sonunu hemen yansitmiyor (Reporting API
// ilk raporlar icin 48 saate kadar sure veriyor). Pencere tam doldugu an okunursa sayilar eksik
// gelir ve snapshot bir daha cekilmedigi icin eksik KALICI olurdu. Pencere, bitisinden bu kadar
// sonra olgun sayilir.
export const VERI_GECIKMESI_MS = 3 * 24 * 60 * 60 * 1000;

// OTOMATIK TARAMA BEKLEMESI. Tarama her dakikalik tikte calisiyordu: OAuth kurulmamissa gunde
// binlerce uyari, eslesmeyen iste search.list kotasi (gunde 100 cagri) tukeniyordu. Her is en fazla
// 6 saatte bir denenir; ust uste hata aldikca bekleme ikiye katlanir, en fazla 48 saat.
export const ANALYTICS_TARAMA_MS = 6 * 60 * 60 * 1000;
export const ANALYTICS_TARAMA_UST_MS = 48 * 60 * 60 * 1000;

export function analyticsTaramaZamaniGeldiMi(job, simdi = Date.now()) {
  const son = Date.parse(String((job && job.growth_analytics_denendi) || ""));
  if (!Number.isFinite(son)) return true;
  const hata = Math.max(0, Number(job && job.growth_analytics_hata_sayisi) || 0);
  const bekleme = Math.min(ANALYTICS_TARAMA_UST_MS, ANALYTICS_TARAMA_MS * Math.pow(2, hata));
  return simdi - son >= bekleme;
}

// Reach (gosterim/CTR) henuz hazir degilse pencere en erken bu kadar sonra yeniden denenir.
const REACH_TEKRAR_MS = 12 * 60 * 60 * 1000;

function duzNesne(d) {
  return d != null && typeof d === "object" && !Array.isArray(d);
}

function kopyala(d) {
  if (d === undefined) return undefined;
  if (typeof structuredClone === "function") return structuredClone(d);
  return JSON.parse(JSON.stringify(d));
}

function tarih(d) {
  if (d instanceof Date && Number.isFinite(d.getTime())) return d;
  const ms = Date.parse(String(d || ""));
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function videoId(record) {
  const id = record && record.video && record.video.youtubeVideoId;
  return /^[a-zA-Z0-9_-]{11}$/.test(String(id || "")) ? String(id) : null;
}

function hataMetni(e) {
  return String((e && e.message) || e || "bilinmeyen hata").slice(0, 300);
}

export function retentionAnlariniSahnelereEsle(moments, sceneTimeline) {
  const sahneler = Array.isArray(sceneTimeline) ? sceneTimeline : [];
  const sure = sahneler.reduce((n, s) => Math.max(n, Number(s.end) || 0), 0);
  return (Array.isArray(moments) ? moments : []).map((m) => {
    const oran = Number(m.elapsedVideoTimeRatio);
    const atSeconds = Number.isFinite(oran) && sure > 0 ? Math.max(0, Math.min(sure, oran * sure)) : null;
    const s = atSeconds == null ? null : sahneler.find((x, i) => atSeconds >= Number(x.start) && (atSeconds < Number(x.end) || (i === sahneler.length - 1 && atSeconds <= Number(x.end))));
    return {...m, atSeconds, sceneIndex: s?.index ?? null, sceneType: s?.type ?? null, sceneRole: s?.role ?? null,
      sceneTime: s && atSeconds != null ? Math.round((atSeconds - Number(s.start)) * 100) / 100 : null};
  });
}

/** En az 5 olgun videodan sonra sahne tipi başına dip/spike oranı üretir; daha erken karar vermez. */
export function retentionOgrenimi(records, minVideo = 5) {
  const uygun = (Array.isArray(records) ? records : []).filter((r) => Array.isArray(r?.creative?.sceneTimeline) && r.creative.sceneTimeline.length && Array.isArray(r?.retention?.curve?.moments));
  if (uygun.length < minVideo) return {ready: false, sampleVideoCount: uygun.length, requiredVideoCount: minVideo, sceneTypes: [], recommendations: []};
  const gruplar = new Map();
  for (const r of uygun) {
    const timeline = r.creative.sceneTimeline;
    const mapped = retentionAnlariniSahnelereEsle(r.retention.curve.moments, timeline);
    for (const s of timeline) {
      const g = gruplar.get(s.type) || {type: s.type, exposures: 0, dips: 0, spikes: 0};
      g.exposures++;
      gruplar.set(s.type, g);
    }
    for (const m of mapped) {
      const g = gruplar.get(m.sceneType);
      if (!g) continue;
      if (m.type === 'dip') g.dips++;
      if (m.type === 'spike') g.spikes++;
    }
  }
  const sceneTypes = [...gruplar.values()].map((g) => ({...g, dipRate: g.dips / g.exposures, spikeRate: g.spikes / g.exposures})).sort((a, b) => b.exposures - a.exposures || a.type.localeCompare(b.type));
  const recommendations = sceneTypes.filter((g) => g.exposures >= 3 && (g.dips >= 2 || g.spikes >= 2)).map((g) => ({sceneType: g.type,
    action: g.dipRate > g.spikeRate ? 'review_or_shorten' : 'reuse_pattern', evidence: {videos: uygun.length, exposures: g.exposures, dips: g.dips, spikes: g.spikes}}));
  return {ready: true, sampleVideoCount: uygun.length, requiredVideoCount: minVideo, sceneTypes, recommendations};
}

export function olgunAnalyticsPencereleri(record, capturedAt = new Date()) {
  const r = duzNesne(record) ? record : {};
  const published = tarih(r.video && r.video.publishedAt);
  const captured = tarih(capturedAt) || new Date();
  if (!videoId(r) || !published) return [];
  const yasMs = captured.getTime() - published.getTime();
  if (yasMs < 0) return [];
  return OLCUM_PENCERELERI.filter((p) => yasMs >= PENCERE_MS[p] + VERI_GECIKMESI_MS);
}

// Mevcut snapshot'in yalnizca reach kismi eksikse ve reach cekilebiliyorsa yeniden denenir.
function reachYenilenmeli(snapshot, reachHazir, capturedAt) {
  if (!reachHazir || !duzNesne(snapshot)) return false;
  if (snapshot.reach && snapshot.reach.status === "ok") return false;
  const onceki = tarih(snapshot.capturedAt);
  return !onceki || capturedAt.getTime() - onceki.getTime() >= REACH_TEKRAR_MS;
}

export async function growthRecordAnalyticsGuncelle(record, client, secenekler = {}) {
  if (!client || typeof client.query !== "function") throw new Error("youtube analytics client.query gerekli");
  const capturedAt = tarih(secenekler.capturedAt) || new Date();
  const force = !!secenekler.force;
  const retention = secenekler.retention !== false;
  const reachClient = secenekler.reachClient || null;
  const reachJobId = secenekler.reachJobId || null;
  const reachHazir = !!(reachClient && reachJobId);
  const r = kopyala(duzNesne(record) ? record : {});
  r.analytics = duzNesne(r.analytics) ? r.analytics : { "48h": null, "7d": null, "28d": null };
  r.retention = duzNesne(r.retention) ? r.retention : { curve: null, mappedMoments: [] };
  if (!Array.isArray(r.retention.mappedMoments)) r.retention.mappedMoments = [];

  const id = videoId(r);
  const publishedAt = r.video && r.video.publishedAt;
  const olgunlar = olgunAnalyticsPencereleri(r, capturedAt);
  const sonuc = {
    record: r,
    changed: false,
    fetchedAnalytics: [],
    fetchedRetention: false,
    skippedReason: null,
    // Her pencere ve retention AYRI denenir. Eskiden tek bir hata (ornegin gecersiz metrik)
    // butun guncellemeyi firlatiyordu ve retention — tek basina calisabilecek olan — hic
    // cekilmiyordu.
    hatalar: [],
  };

  if (!id) {
    sonuc.skippedReason = "youtubeVideoId eksik";
    return sonuc;
  }
  if (!tarih(publishedAt)) {
    sonuc.skippedReason = "publishedAt eksik";
    return sonuc;
  }

  for (const pencere of olgunlar) {
    const mevcut = r.analytics[pencere];
    if (mevcut && !force && !reachYenilenmeli(mevcut, reachHazir, capturedAt)) continue;
    let reach = null;
    if (reachHazir) {
      try {
        reach = await reachVerisiCek(reachClient, { jobId: reachJobId, videoId: id, publishedAt, pencere, capturedAt });
      } catch (e) {
        reach = { status: "hata", neden: hataMetni(e), gunSayisi: 0 };
        sonuc.hatalar.push({ adim: "reach:" + pencere, hata: hataMetni(e) });
      }
    }
    try {
      r.analytics[pencere] = await analyticsSnapshotCek(client, {
        videoId: id,
        publishedAt,
        pencere,
        capturedAt,
        reach,
      });
      sonuc.changed = true;
      sonuc.fetchedAnalytics.push(pencere);
    } catch (e) {
      sonuc.hatalar.push({ adim: "analytics:" + pencere, hata: hataMetni(e) });
    }
  }

  // RETENTION ERKEN. Eskiden egri yalniz 28 gun dolunca cekiliyordu (gecikme payiyla 31 gun).
  // Acilis yapisi gibi kararlar 3-5 videonun egrisiyle olculuyor; bir ay beklemek ogrenme
  // dongusunu durdurur. Egri 7 gunluk pencere olgunlasinca cekilir, 28 gunde BIR KEZ guncellenir.
  const retentionPenceresi = olgunlar.includes("28d") ? "28d" : (olgunlar.includes("7d") ? "7d" : null);
  const mevcutEgri = r.retention.curve;
  const egriCekilmeli = retentionPenceresi && (force || !mevcutEgri || (retentionPenceresi === "28d" && mevcutEgri.window !== "28d"));
  if (retention && egriCekilmeli) {
    try {
      const curve = await retentionSnapshotCek(client, {
        videoId: id,
        publishedAt,
        pencere: retentionPenceresi,
        capturedAt,
      });
      curve.window = retentionPenceresi;
      r.retention.curve = curve;
      r.retention.mappedMoments = retentionAnlariniSahnelereEsle(curve.moments, r.creative?.sceneTimeline);
      sonuc.changed = true;
      sonuc.fetchedRetention = true;
    } catch (e) {
      sonuc.hatalar.push({ adim: "retention", hata: hataMetni(e) });
    }
  }

  if (!sonuc.changed && !olgunlar.length) sonuc.skippedReason = "olgun analytics penceresi yok";
  return sonuc;
}

export async function growthRecordJobdanAnalyticsGuncelle(job, client, secenekler = {}) {
  const taban = duzNesne(secenekler.record) ? secenekler.record : growthRecordOlustur(job, secenekler.createdAt || new Date());
  return growthRecordAnalyticsGuncelle(taban, client, secenekler);
}
