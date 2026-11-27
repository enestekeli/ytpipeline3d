// Seslendirme adımının YEREL TTS yolu (kanal profili: ayarlar.json → yerelTts.etkin).
//
// GenAIPro yerine bu makinedeki Chatterbox kurulumu seslendirir: kredi yok, onay kapısı yok.
// Üretim yardımcıda arka planda sürer (20 dakikalık anlatım ~15-20 dk + hizalama); adım başlatır
// ve yoklar. Sonuç dışarıdan alınan sesle aynı biçimdedir (mp3 + kelime başına bir cue), bu yüzden
// altyazı, açıklama, sahne çapaları ve kod üretici sahne planı değişmeden çalışır.
import * as log from "../lib/log.js";
import * as sesDb from "../lib/ses-db.js";
import * as parsers from "../lib/parsers.js";
import * as artifact from "../lib/artifact.js";
import * as telaffuz from "../lib/telaffuz.js";
import * as yerelTts from "../adapters/yerel-tts.js";

// Yalnız 127.0.0.1'deki yardımcı sorgulanır; dış sağlayıcı kotası yoktur.
// 15/30 sn aralık, biten üretimin sıradaki aşamaya geçişini gereksiz geciktiriyordu.
const YOKLAMA_MS = 2000;
const MESGUL_BEKLEME_MS = 2000;
const AZAMI_YENIDEN_BASLATMA = 2;
const CALISAN = ["uretim", "donusum", "hizalama"];
const ASAMA_METNI = { uretim: "ses üretiliyor", donusum: "mp3'e çevriliyor", hizalama: "altyazı zamanları hizalanıyor (Whisper)" };

// Kanal bu işte yerel TTS kullanıyor mu? Süren GenAIPro görevi olan iş yolunu değiştirmez.
export function etkinMi(job, ctx) {
  const a = ctx && ctx.ayarlar && ctx.ayarlar.yerelTts;
  if (!a || a.etkin !== true || !ctx.channelId) return false;
  return !job.ses_task_id && !(Array.isArray(job.ses_parcalar) && job.ses_parcalar.length);
}

export function dilKodu(dilAdi) {
  // "İspanyolca".toLowerCase() "i" + birleşen nokta verir; nokta atılmazsa "ispanyol" ile başlamaz.
  const d = String(dilAdi || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  if (d.startsWith("ispanyol") || d.startsWith("span") || d.startsWith("es")) return "es";
  if (d.startsWith("turk")) return "tr";
  if (d.startsWith("alm") || d.startsWith("ger") || d.startsWith("deu")) return "de";
  return "en";
}

export async function yerelSeslendir(job, ctx, { state, sonrakiDurum }) {
  const kanalAd = ctx.channelId;
  const y = job.yerel_tts && typeof job.yerel_tts === "object" ? job.yerel_tts : {};

  // --- başlat
  if (!y.baslatildi) {
    // Telaffuz sözlüğü yalnız TTS'e giden metne uygulanır; altyazı asıl senaryoya hizalanır.
    const tel = telaffuz.telaffuzUygula(job.anlatim, telaffuz.sozlukHazirla(ctx.telaffuz));
    job.telaffuz_uygulanan = tel.uygulanan;
    const b = await yerelTts.baslat(job, kanalAd, { metin: tel.metin, asilMetin: job.anlatim, dil: dilKodu(ctx.format && ctx.format.dil), zorla: !!job.yerel_tts_zorla });
    if (b.kuruluDegil) throw new Error("YEREL_TTS_ENGEL: yerel TTS kurulu değil — " + (b.eksik || []).join("; "));
    if (b.mesgul) {
      if (!y.mesgulBildirildi) await log.bilgi("SESLENDIRME", "yerel TTS başka bir işi seslendiriyor — sıra bekleniyor", { jobId: job.id });
      job.yerel_tts = { ...y, mesgulBildirildi: true };
      job.sonrakiKontrol = Date.now() + MESGUL_BEKLEME_MS;
      await state.kaydet(job);
      return;
    }
    if (!b.basladi && !b.zatenCalisiyor) throw new Error("yerel TTS başlatılamadı");
    delete job.yerel_tts_zorla;
    job.yerel_tts = { baslatildi: Date.now(), asama: "uretim", ilerleme: 0, yenidenBaslatma: Number(y.yenidenBaslatma) || 0 };
    job.ses_model = "yerel:chatterbox" + (b.ses ? ":" + b.ses : "");
    job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
    await state.kaydet(job);
    if (tel.uygulanan.length) await log.bilgi("SESLENDIRME", "telaffuz sözlüğü: " + tel.uygulanan.map((u) => `${u.asil} → ${u.tts} (${u.adet})`).join(", "), { jobId: job.id });
    await log.bilgi("SESLENDIRME", `yerel TTS başladı (${b.ses || "varsayılan ses"}, ${String(job.anlatim || "").length} karakter) — GenAIPro kredisi harcanmaz`, { jobId: job.id });
    return;
  }

  // --- yokla
  const d = await yerelTts.durum(job);
  if (CALISAN.includes(d.asama)) {
    if (d.asama !== y.asama) await log.bilgi("SESLENDIRME", "yerel TTS: " + (ASAMA_METNI[d.asama] || d.asama), { jobId: job.id });
    job.yerel_tts = { ...y, asama: d.asama, ilerleme: Number(d.ilerleme) || 0, parca: d.parca || null };
    job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
    await state.kaydet(job);
    return;
  }
  if (d.asama === "bitti") {
    const s = await yerelTts.sonuc(job);
    await sesDb.sesEkle(job.id, s.blob);
    delete job.ses_url;
    // Yardımcı cue'ları her iki hizalama yolunda da ASIL senaryonun kelimeleriyle yazar (telaffuz
    // sözlüğü yalnız sese uygulanır), bu yüzden geri çevirme gerekmez.
    delete job.telaffuz_uygulanan;
    const mikro = parsers.yapisikKelimeleriAyir(s.srt, job.anlatim).srt;
    const kelimeZ = parsers.kelimeZamanlariSrtden(mikro);
    if (kelimeZ && kelimeZ.length) job.kelime_zamanlari = kelimeZ; else delete job.kelime_zamanlari;
    job.altyazi_srt = parsers.mikroSrtToNormalSrt(mikro);
    job.altyazi_kaynak_mod = "active_word";
    if (!parsers.srtCueSayisi(job.altyazi_srt)) throw new Error("SES_ALTYAZI_YOK: yerel TTS hizalaması geçerli SRT üretmedi");
    job.yerel_ses = { ses: s.ses, dil: s.dil, sure: s.sure, kelime: s.kelime, eslesme: s.eslesme, hizalama: s.hizalama, cihaz: s.cihaz, onbellek: s.onbellek };
    const sure = y.baslatildi ? Date.now() - y.baslatildi : 0;
    delete job.yerel_tts;
    await log.basari("SESLENDIRME", `YEREL TTS (${s.ses || "varsayılan ses"}${s.onbellek ? ", hazır kayıt" : ""}): ${Math.round(s.sure)} sn, ${s.kelime} kelime, `
      + (s.hizalama === "whisper" ? `Whisper eşleşmesi %${Math.round((s.eslesme || 0) * 100)}` : s.hizalama === "onbellek" ? "zamanlar önbellekten" : "orantılı zamanlama") + " — kredi harcanmadı", { jobId: job.id, sure });
    if (s.uyari) await log.uyari("SESLENDIRME", s.uyari, { jobId: job.id });
    // Eşik %70: Whisper sayıları rakamla yazdığı için ("nineteen seventy three" → "1973") sayı ağırlıklı
    // metinde eksiksiz ses de %80-85 eşleşir.
    if (s.hizalama === "whisper" && (s.eslesme || 0) < 0.7) await log.uyari("SESLENDIRME", "yerel TTS eşleşmesi %70'in altında — ses senaryodan sapmış olabilir (atlanan/tekrarlanan cümle); sesi dinle ya da adima_don SESLENDIRME ile yeniden üret", { jobId: job.id });
    artifact.uretildi(job, "ses", { senaryoRev: job.artifacts?.senaryo?.rev || 0, motor: "yerel-tts", ses: s.ses || null });
    artifact.uretildi(job, "altyazi", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
    job.onayIstendi = false;
    job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
    return;
  }
  if (d.asama === "hata") {
    delete job.yerel_tts;
    await state.kaydet(job);
    throw new Error("YEREL_TTS_ENGEL: " + (d.hata || "seslendirme başarısız"));
  }
  // yok | kesildi | iptal: yardımcı yeniden başlamış ya da iş durdurulmuş → sınırlı sayıda yeniden başlat
  const kac = (Number(y.yenidenBaslatma) || 0) + 1;
  if (kac > AZAMI_YENIDEN_BASLATMA) {
    delete job.yerel_tts;
    await state.kaydet(job);
    throw new Error(`YEREL_TTS_ENGEL: seslendirme ${AZAMI_YENIDEN_BASLATMA} kez yarıda kaldı (${d.asama}${d.hata ? ": " + d.hata : ""}) — yardımcı açık mı?`);
  }
  job.yerel_tts = { yenidenBaslatma: kac };
  job.sonrakiKontrol = Date.now() + YOKLAMA_MS;
  await state.kaydet(job);
  await log.uyari("SESLENDIRME", `yerel TTS yarıda kalmış (${d.asama}) — yeniden başlatılıyor (${kac}/${AZAMI_YENIDEN_BASLATMA})`, { jobId: job.id });
}
