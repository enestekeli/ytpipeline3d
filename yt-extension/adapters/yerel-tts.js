// Yerel TTS istemcisi: yardımcıdaki /yerel-tts/* uçları (bkz. ffmpeg-helper/yerel-tts.js).
//
// Seslendirme bu makinedeki Chatterbox kurulumuyla üretilir; kredi harcamaz. Uzantı yalnız metni
// verir, durumu yoklar ve bitince sesi + kelime düzeyi SRT'yi alır. Ses, dil ve motor ayarları
// kanal profilindedir (ayarlar.json → yerelTts) ve yardımcı tarafından diskten okunur.
import { cfg, api } from "./helper-istemci.js";
import { isKimligi } from "./uretici.js";
import * as kanalIstemci from "../lib/kanal-istemci.js";

const ETIKET = "yerel TTS";
const isYolu = (job, islem) => `/yerel-tts/is/${isKimligi(job)}/${islem}`;

// { etkin, kurulu, klasor, sesler, ses, sesVar, whisper, hizalama, eksik[] }
export async function kurulum(kanal) {
  return (await api(await cfg(), "/yerel-tts/kanal/" + encodeURIComponent(String(kanal || "")), { method: "GET", cache: "no-store" }, 20000, ETIKET)).kurulum;
}

// { basladi } | { basladi:false, mesgul } | { basladi:false, kuruluDegil, eksik } | { zatenCalisiyor }
// metin: TTS'e giden (telaffuz sözlüğü uygulanmış) metin; asilMetin: altyazının hizalanacağı senaryo.
export async function baslat(job, kanal, { metin, asilMetin, dil, zorla = false }) {
  return api(await cfg(), isYolu(job, "baslat"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kanal, is: kanalIstemci.isKlasorAdi(job), metin, asilMetin, dil, zorla }),
  }, 30000, ETIKET);
}

// { asama: yok | uretim | donusum | hizalama | bitti | hata | iptal | kesildi, ilerleme, parca, hata }
export async function durum(job) {
  return api(await cfg(), isYolu(job, "durum"), { method: "GET", cache: "no-store" }, 20000, ETIKET);
}

export async function iptal(job) {
  return api(await cfg(), isYolu(job, "iptal"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, 20000, ETIKET);
}

// Biten seslendirme: { blob (mp3), srt (kelime başına bir cue), sure, kelime, eslesme, hizalama, ses, cihaz }
export async function sonuc(job) {
  const j = await api(await cfg(), isYolu(job, "sonuc"), { method: "GET", cache: "no-store" }, 5 * 60 * 1000, ETIKET);
  const ikili = atob(String(j.sesB64 || ""));
  const bayt = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) bayt[i] = ikili.charCodeAt(i);
  const blob = new Blob([bayt], { type: "audio/mpeg" });
  if (!blob.size || !j.srt) throw new Error("yerel TTS: yardımcı boş döndü");
  return { blob, srt: j.srt, sure: j.sure, kelime: j.kelime, eslesme: j.eslesme, hizalama: j.hizalama, uyari: j.uyari || null,
    ses: j.ses || null, dil: j.dil || null, cihaz: j.cihaz || null, toplamSn: j.toplamSn || null, onbellek: !!j.onbellek };
}
