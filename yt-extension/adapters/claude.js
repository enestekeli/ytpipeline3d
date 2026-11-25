// Claude web oturumu üzerinden metin üretimi.
// Saf fetch (Yol A, DOM'suz): sayfa bağlamında istek atılır, cookie'ler otomatik gider.
// Proje bağlamı create_conversation_params.project_uuid ile sağlanır.

import * as state from "../lib/state.js";
import * as promptlar from "../lib/promptlar.js";
import * as parsers from "../lib/parsers.js";
import { formatOku } from "../lib/format.js";
import * as content from "../lib/content-intelligence.js";
import * as evidenceAcquisition from "../lib/evidence-acquisition.js";
import * as kodPlan from "../lib/kod-plan.js";
import { uzunSayfaIstegi, istekAnahtari } from "../lib/sayfa-istek.js";
import { konuKapsami as konuKapsamiOrtak, fikirAyikla as fikirAyiklaOrtak, tamSayiDogrula as tamSayiDogrulaOrtak } from "../lib/konu-kapsami.js";

const HAZIRLIK_TIMEOUT = 12000;

// Kanal formatı lib/format.js'te — iki adapter de AYNI kaynaktan okur. Ayrı kopya
// tutmak, format değişince birinin eskide kalması demekti (v0.32.0 bunu iddia etti
// ama claude.js kendi kopyasını korumuştu).
export { formatOku };

// Konu kapsülü ve ###FIKIR### ayrıştırıcısı iki sağlayıcıda ortak (lib/konu-kapsami.js).
const konuKapsami = (input) => konuKapsamiOrtak(input, "Use Claude Project / channel files as long-term context.");
export const fikirAyikla = fikirAyiklaOrtak;
const tamSayiDogrula = (liste, beklenen, ad) => tamSayiDogrulaOrtak(liste, beklenen, ad, "claude");

// Konu bulma: kanal/proje bağlamını kullanır, ama runtime prompt yalnız iş özelindeki
// hard/soft avoid listelerini ve kısa novelty kapsülünü taşır.
export async function konuOnerileri(topicContext, oturum, ctx = null) {
  const istek = promptlar.doldur(await promptlar.al("konu", ctx), konuKapsami(topicContext));
  const r = await gonder(istek, oturum);
  const oneriler = fikirAyikla(r.metin);
  return { oneriler: tamSayiDogrula(oneriler, 15, "konu"), oturum: r.oturum, ham: r.metin };
}

// TEST işi için tek fikir. Normal konu promptu projeyi baştan sona analiz ettirip 15 fikir
// istiyor ve 400 başlıklık yasak listesi gönderiyor; deneme turunda ikisi de boşa gidiyor.
// Yasak listesi bilerek YOK: aynı konunun ikinci kez çıkması testte zarar değil.
export async function konuOnerisiTest(oturum, ctx = null) {
  const istek = await promptlar.al("konuTest", ctx);
  const r = await gonder(istek, oturum);
  return { oneriler: fikirAyikla(r.metin), oturum: r.oturum, ham: r.metin };
}

// Farklı 15 fikir daha iste (operatör "↻ Farklı fikirler"e bastığında). Aynı sohbette devam
// eder → Claude öncekileri zaten biliyor; ayrıca tekrarı kesin önlemek için önceki başlıkları
// da açıkça yasaklarız. Dönen: { oneriler:[{baslik,aciklama,neden,kategori}], oturum }.
export async function konuYenile(oncekiBasliklar, oturum, ctx = null) {
  const istek = promptlar.doldur(await promptlar.al("konuYenile", ctx), konuKapsami(oncekiBasliklar));
  const r = await gonder(istek, oturum);
  const oneriler = fikirAyikla(r.metin);
  return { oneriler: tamSayiDogrula(oneriler, 15, "yenilenen konu"), oturum: r.oturum, ham: r.metin };
}

// Senaryo — MÜŞTERİNİN BİREBİR PROMPTU (mehmet). secim: operatörün seçtiği fikir
// {baslik, aciklama} ya da düz konu metni. Talimat müşterinin yazdığıyla birebir; sadece
// otomasyon için çıktı işaretleri (###METIN###/###BITIS###) ve TTS güvenliği notu eklendi.
// oturum = { convId, parentId } | null. Aynı sohbette devam için background bunu job'da saklar.
// Canlı web araması ile ADAY kaynak keşfi. Mevcut completion mekanizması aynen kullanılıyor
// (project_uuid + tool_search_mode:"auto"); arama, aranmayı promptun kendisi talep ettiği
// için tetikleniyor — belgelenmemiş tool payload'ı uydurulmuyor.
// Dönen: { adaylar, searchNotes, uncertainties } — hiçbiri güvenilir kaynak DEĞİL.
export async function evidenceAcquire(secim, ctx = null, azamiKaynak = 10) {
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const outputContract = `Return ONLY valid JSON with this shape: {"discoveredSources":[{"tempId":"candidate_1","title":"","url":"","publisher":"","publishedAt":"","sourceType":"","doi":"","pmid":"","studyType":"","population":"","evidenceLevel":"A|B|C|D|unrated","independentGroup":"","supports":[{"statement":"","location":""}]}],"searchNotes":[""],"uncertainties":[""]}. No prose before or after the JSON.`;
  const istek = promptlar.doldur(await promptlar.al("evidenceAcquisition", ctx), {
    konuBasi, outputContract, azamiKaynak: String(azamiKaynak),
  });
  const r = await gonder(istek, null, { webArama: true });
  try {
    return evidenceAcquisition.adaylariAyikla(r.metin, azamiKaynak);
  } catch (e) {
    // Canlı vaka: model ilk turda aramayı kullanmadan "bu oturumda arama yapamıyorum" diye düz
    // metin döndü; aynı istek elle tekrarlanınca arama yapabildi. Düz metinde AYNI sohbette tek
    // bir hatırlatma turu atılır. JSON bozuksa (düz metin değilse) tekrar yok — o başka bir hata.
    if (!/düz metin/.test(String((e && e.message) || e)) || !r.oturum) throw e;
    const r2 = await gonder("Web search is available in this conversation. Run the searches for the topic above now, then return ONLY the JSON described in the output contract — no prose before or after it.", r.oturum, { webArama: true });
    return evidenceAcquisition.adaylariAyikla(r2.metin, azamiKaynak);
  }
}

export async function researchYap(secim, ctx = null, evidencePack = null) {
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const evidencePackJson = JSON.stringify(evidencePack || { sources: [], evidence: [] }, null, 2);
  const outputContract = `Return ONLY valid JSON with this ResearchArtifact V2 shape: {"topic":"","summary":"","keyFindings":[""],"claims":[{"id":"claim_1","claim":"","evidenceIds":["evidence_1"],"sourceIds":["source_1"],"confidence":"medium","status":"supported|partially_supported|unsupported|uncertain","tags":[""],"metadata":{"highImpact":false}}],"sources":[],"evidence":[],"uncertainties":[""],"generatedAt":"ISO-8601","metadata":{}}. Use only source/evidence IDs from EVIDENCE_PACK for supported claims. A policy/reference source explains boundaries but does not prove a factual/scientific claim. Do not invent verified sources.`;
  const istek = promptlar.doldur(await promptlar.al("research", ctx), { konuBasi, evidencePackJson, outputContract });
  const r = await gonder(istek, null);
  // Doğrulama ADIMDA (research-step): sağlayıcıdan bağımsız tek yer. Burada da doğrulamak
  // aynı artifact'ı iki kez süzüyordu.
  return content.jsonAyikla(r.metin, "research");
}

export async function narrativeHazirla(secim, research, ctx = null) {
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const researchJson = JSON.stringify(research || {}, null, 2);
  const outputContract = `Return ONLY valid JSON with this shape: {"promise":"","angle":"","centralMechanism":"","beats":[{"order":1,"beat":"","purpose":"","claimIds":["claim_1"],"evidenceBoundaries":[""]}],"opening":"","payoff":"","exclusions":[""],"metadata":{}}`;
  const istek = promptlar.doldur(await promptlar.al("narrative", ctx), { konuBasi, researchJson, outputContract });
  const r = await gonder(istek, null);
  return content.narrativeDogrula(content.jsonAyikla(r.metin, "narrative"), research);
}

// Kod üretici kanalları: anlatım birimleri → üreticinin kataloğundaki sahneler (taslak JSON).
// Katalog üretici paketinden gelir; burası paketi bilmez. Derleyici taslağı reddettiyse
// hata listesi ve önceki taslak aynı isteğe eklenir (yeni sohbet: önceki tur uzun, bağlam taşmasın).
export async function kodPlanYaz({ katalog, birimler, baslik, oncekiTaslak = null, hatalar = [] } = {}, ctx = null) {
  if (!String(katalog || "").trim()) throw new Error("kodPlan: üretici paketinin sahne kataloğu boş");
  if (!Array.isArray(birimler) || !birimler.length) throw new Error("kodPlan: anlatım birimi yok");
  const sure = birimler[birimler.length - 1].bit - birimler[0].bas;
  const duzeltme = hatalar && hatalar.length && oncekiTaslak
    ? `\nYOUR PREVIOUS DRAFT WAS REJECTED by the compiler. Fix every error below, keep everything that was not criticised, and return the COMPLETE corrected JSON object again.\nErrors:\n- ${hatalar.slice(0, 40).join("\n- ")}\n\nPrevious draft:\n${JSON.stringify(oncekiTaslak)}\n`
    : "";
  const kitKapisi = `
SCRIPT IMMUTABILITY / KIT EVOLUTION GATE:
- The narration units are finished editorial content. Never rewrite, omit, soften, reinterpret or replace a narrated fact merely because the current kit cannot draw it.
- First test every concrete claim and mechanism against the catalog. If the catalog has no honest way to draw one, keep planning the supported parts and add a top-level "kitIhtiyaclari" array to the returned JSON.
- Each item must be: {"birim": <unit number>, "iddia": "the exact narrated claim", "eksik": "what the kit cannot honestly show", "onerilen": "extend an existing scene/asset when possible; otherwise name a proposed generic capability", "kabul": ["observable acceptance criterion"]}.
- Do not report a gap when an existing catalog option can show it; select and configure that option instead.
- Never use a vaguely related picture as a substitute. A non-empty kitIhtiyaclari array intentionally stops rendering so the code kit can be extended and the same immutable narration can be planned again.
`;
  const istek = promptlar.doldur(await promptlar.al("kodPlan", ctx), {
    katalog: String(katalog) + kitKapisi, birimler: kodPlan.birimMetni(birimler), baslik: String(baslik || ""),
    birimSayisi: String(birimler.length), sureDk: (sure / 60).toFixed(1), duzeltme,
  });
  // Sahne planı proje bağlamı istemez; bayat projectUuid HTTP 404 verip adımı düşürüyordu.
  const r = await gonder(istek, null, { projectContext: false });
  const taslak = content.jsonAyikla(r.metin, "kodPlan");
  if (!taslak || typeof taslak !== "object" || !Array.isArray(taslak.sahneler) || !taslak.sahneler.length) {
    throw new Error("kodPlan: model sahne listesi döndürmedi");
  }
  return taslak;
}

// Ses zamanlarına gerek duymayan erken uygunluk taraması. Burada sahne planlanmaz;
// yalnız senaryodaki somut görsel gereksinimler katalogla karşılaştırılır.
export async function kitUygunlukKontrol({ katalog, senaryo, baslik } = {}, ctx = null) {
  if (!String(katalog || "").trim()) throw new Error("kitKontrol: üretici paketinin sahne kataloğu boş");
  if (!String(senaryo || "").trim()) throw new Error("kitKontrol: senaryo boş");
  const istek = `You are the EARLY CAPABILITY GATE for a code-generated video kit.

TITLE: ${String(baslik || "")}

Compare the finished narration below against the kit catalog. Do NOT create a storyboard.
The narration is immutable: never recommend rewriting, omitting, softening or replacing it to fit the kit.
Check concrete mechanisms, objects, spaces, transformations and comparisons that must be shown honestly.
An existing generic scene/object with suitable parameters counts as supported. Do not demand a new scene merely for cosmetic variety.
Never accept a vaguely related visual as a substitute for the narrated claim.

Return ONLY valid JSON:
{"kitIhtiyaclari":[{"birim":null,"iddia":"exact narrated claim","eksik":"capability the current kit lacks","onerilen":"prefer extending an existing generic scene/object; otherwise propose a reusable capability","kabul":["observable acceptance criterion"]}]}

If every requirement can be represented honestly, return exactly {"kitIhtiyaclari":[]}.

KIT CATALOG:
${String(katalog)}

FINISHED NARRATION:
${String(senaryo)}`;
  const r = await gonder(istek, null, { projectContext: false });
  const sonuc = content.jsonAyikla(r.metin, "kitKontrol");
  if (!sonuc || typeof sonuc !== "object" || !Array.isArray(sonuc.kitIhtiyaclari)) {
    throw new Error("kitKontrol: model kitIhtiyaclari listesi döndürmedi");
  }
  return sonuc;
}

export async function senaryoYaz(secim, oturum, ctx = null, upstream = null) {
  const f = await formatOku(ctx);
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const istek = content.scriptGirdiBloku(upstream) + promptlar.doldur(await promptlar.al("senaryo", ctx), { konuBasi, dil: f.dil, kelimeMin: f.kelimeMin });
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return { metin: temizle(m ? m[1] : r.metin), oturum: r.oturum };
}

// Senaryo çok kısa geldiğinde AYNI sohbette devam mesajı gönderir.
// Önceki metnin sonuna ekleme yapar; ###METIN### işareti olmadan düz devam da kabul edilir.
export async function senaryoDevamEt(mevcutMetin, kelime, hedefKelime, oturum) {
  const eksik = Math.max(0, hedefKelime - kelime);
  const istek =
`The script you just wrote is ${kelime} words, but the minimum is ${hedefKelime} words. It is approximately ${eksik} words short. Please continue from exactly where you left off and write the remaining content — do not repeat what you already wrote. Output ONLY the continuation (no intro, no "here is the rest"), wrapped between the markers below.

###METIN###
(continuation text only — will be appended to what you already wrote)
###BITIS###`;
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  const devam = temizle(m ? m[1] : r.metin);
  return { metin: mevcutMetin.trimEnd() + "\n\n" + devam, oturum: r.oturum };
}

// Editör raporundaki hataları düzelttirir.
//
// guncelSenaryo: sohbette metin YOKSA (senaryoyu Gemini yazdıysa ya da operatör
// düzenlediyse) metin açıkça gönderilir. Bu parametre olmadan fonksiyon yalnızca raporu
// yolluyordu ve "aynı sohbette devam eder" varsayımına dayanıyordu — Faz 1'de senaryo
// başka sağlayıcıya verilebildiği için o varsayım artık geçerli değil. Claude "yukarıdaki
// senaryoyu düzelt" diyeceği bir metin bulamadan düzeltme yazmaya çalışıyordu.
export async function senaryoDuzelt(geminiNotu, oturum, guncelSenaryo, ctx = null, upstream = null) {
  const f = await formatOku(ctx);
  const personaTalimat = f.personaAktif && String(f.persona || "").trim()
    ? ` Metinde anlatıcı kendini tanıtıyorsa isim YALNIZCA "${f.persona}" olmalı — başka bir isim geçiyorsa onu "${f.persona}" ile değiştir.`
    : "";
  const metinBloku = guncelSenaryo
    ? `Düzeltilecek metin AŞAĞIDADIR (bu sohbetteki başka bir sürüm varsa GEÇERSİZDİR):

###GUNCEL_METIN###
${String(guncelSenaryo).trim()}
###BITIS###

`
    : "";
  const istek = metinBloku + content.scriptGirdiBloku(upstream) +
`Editörümüz senaryoda bazı sorunlar tespit etti. Lütfen AŞAĞIDAKİ RAPORU dikkate alarak senaryoyu düzelt ve tam metni yeniden yaz. Düzeltmeler dışında metni değiştirme, kelime sayısını koru (minimum ${f.kelimeMin} kelime). Seslendirme karakterleri (tire, yıldız, köşeli parantez vb.) kullanma.${personaTalimat}

Kalite Raporu:
${geminiNotu}

(Düzeltilmiş metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma.)
###METIN###
(düzeltilmiş tam metin)
###BITIS###`;
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return { metin: temizle(m ? m[1] : r.metin), oturum: r.oturum };
}

// (ESKİ mühendislik promptu buradaydı — 88 satırlık, TEK BİR KANALA gömülü senaryo
// talimatı: kanal adı, kimlik metni, en çok izlenen video listesi ve 19 maddelik anlatım
// iskeleti. Hiçbir yerden çağrılmıyordu; müşteri birebir kendi promptunu istedi ve kanal
// formülü bilgisi Claude PROJESİNDE duruyor. Başka bir kanala geçerken "ölü ama yanıltıcı"
// olduğu için silindi. Gerekirse git geçmişinde:
//   git show 1cd8d10:yt-extension/adapters/claude.js)

// Sohbetteki metin bayatladığında araya sokulan güncelleme bloğu.
//
// Neden gerekli: başlık ve görsel promptları "yukarıdaki video metni" diyerek sohbete
// güveniyor. Operatör senaryoyu dashboard'dan düzenlerse sohbetteki sürüm ESKİ kalır —
// seslendirme düzenlenmiş metni okurken görseller eski metne göre planlanıyordu.
function guncelMetinBloku(guncelSenaryo) {
  if (!guncelSenaryo || !String(guncelSenaryo).trim()) return "";
  return `ÖNEMLİ: Metni yayına hazırlarken elden geçirdim. Bu sohbetteki ÖNCEKİ metin sürümü ARTIK GEÇERSİZ. Bundan sonraki bütün adımlarda aşağıdaki GÜNCEL metni esas al.

###GUNCEL_METIN###
${String(guncelSenaryo).trim()}
###BITIS###

`;
}

// Başlık üretimi — Claude seçildiyse aynı sohbette çalışabilir.
//
// guncelSenaryo: sohbetteki metin bayatladıysa veya metni başka sağlayıcı yazdıysa güncel
// metin; senkronsa null. Çağıran karşılaştırmayı yapar.
// Dönen: { oneriler: [{baslikDe, baslikEn, kapaklar:[{de,en}], kaynak}], oturum }
export async function baslikUret(geminiNotu, oturum, guncelSenaryo, ctx = null) {
  const istek = guncelMetinBloku(guncelSenaryo) + promptlar.doldur(await promptlar.al("baslik", ctx), {
    geminiNotu: geminiNotu ? `\n\nEditör notu (dikkate al): ${geminiNotu}` : ""
  });
  const r = await gonder(istek, oturum);
  return { oneriler: parsers.baslikOnerileriAyristir(r.metin), oturum: r.oturum, ham: r.metin };
}

// guncelSenaryo: bkz. baslikUret — senkronsa null geçilir, prompt sohbetteki metne dayanır.
// --- Kalite kontrolü, açıklama ve görsel promptları --------------------------------
// Aynı prompt şablonları (lib/promptlar.js).
// İkisi de senaryoyu AÇIKÇA gönderir: bu adımlar akışın ilerisinde çalışıyor ve
// sohbetteki metin operatör tarafından düzenlenmiş olabilir.

export async function kaliteKontrol(senaryo, ctx = null, kanitBloku = "") {
  const soru = promptlar.doldur(await promptlar.al("geminiKontrol", ctx), { senaryo, kanitBloku });
  const r = await gonder(soru, null);
  const rapor = r.metin;
  // Fail-closed kural: işaretsiz metin rapor DEĞİLDİR.
  // İşaretsiz cevabı "DEVAM" saymak kalite kapısını fiilen kapatıyordu.
  if (!/###\s*KARAR|\[KRİTİK\]|\[UYARI\]|\[OK\]/i.test(rapor || "")) {
    throw new Error(`claude: kalite raporu beklenen biçimde değil (KARAR/[KRİTİK]/[UYARI]/[OK] işareti yok, ${String(rapor || "").length} karakter) — rapor okunamadı sayılıyor`);
  }
  return rapor;
}

export async function aciklamaUret(senaryo, geminiNotu, baslik, srt, ctx = null) {
  const zamanCizelgesi = parsers.zamanCizelgesiKur(srt);
  const istek = promptlar.doldur(await promptlar.al("aciklama", ctx), {
    senaryo: String(senaryo || "").slice(0, 10000),
    geminiNotu: geminiNotu ? `\n\nEditör notu: ${geminiNotu}` : "",
    baslik: String(baslik || ""),
    zamanCizelgesi: zamanCizelgesi || "(altyazı alınamadı — bölüm üretme, sadece açıklama yaz)"
  });
  const r = await gonder(istek, null);
  let sonuc = parsers.aciklamaAyristir(r.metin);
  // Çizelge varken bölüm gelmediyse (ölçüldü: "0 bölüm") BİR kez daha, açık hatırlatmayla.
  const bolumSayisi = (m) => String(m || "").split("\n").filter(Boolean).length;
  if (zamanCizelgesi && bolumSayisi(sonuc.bolumler) < 3) {
    const r2 = await gonder(istek + "\n\nÖNCEKİ CEVAPTA ###BOLUMLER### bölümü eksik ya da 3 satırdan azdı. Yukarıdaki ZAMAN ÇİZELGESİ'nden en az 5 bölüm çıkar (\"MM:SS Bölüm adı\", ilki 00:00) ve tam biçimle yeniden yaz.", r.oturum || null);
    const tekrar = parsers.aciklamaAyristir(r2.metin);
    if (bolumSayisi(tekrar.bolumler) > bolumSayisi(sonuc.bolumler)) sonuc = { ...sonuc, bolumler: tekrar.bolumler, kaynakca: sonuc.kaynakca || tekrar.kaynakca };
  }
  return sonuc;
}

// TTS'e gidecek metni temizle: işaretler, madde imleri, süs karakterleri.
function temizle(s) {
  return String(s || "")
    .replace(/^\s*[\*\-–—•#]+\s*/gm, "")
    .replace(/[*_#`]/g, "")
    .replace(/[–—]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Config: ayarlardan claude seçimlerini oku.
// claude.projectUuid → belirli bir projede üret (opsiyonel)
// claude.model       → model kimliği (varsayılan claude-sonnet-5)
async function secim() {
  const a = await state.ayarlar();
  return (a.claude) || {};
}

async function gonder(mesaj, oturum, opts = {}) {
  const cfg = await secim();
  const tabId = await claudeTabHazirla();
  const projectUuid = opts.projectContext === false ? null : (cfg.projectUuid || null);
  const girdiler = [mesaj, projectUuid, cfg.model || "claude-sonnet-5",
    (oturum && oturum.convId) || null, (oturum && oturum.parentId) || null,
    opts.thinkingMode || "auto", opts.effort || "medium", !!opts.webArama];
  // Cevap kısa yoklamalarla alınır (bkz. lib/sayfa-istek.js): uzun cevapta tek çağrı 5 dk'yı
  // geçip işçiyi öldürüyor, adım baştan başlayıp isteği ikinci kez gönderiyordu.
  const r = await uzunSayfaIstegi({
    tabId, world: "MAIN", func: sayfadaClaudeGonder,
    args: [...girdiler, Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 0],
    anahtar: istekAnahtari(["claude", ...girdiler]),
  });
  if (!r) throw new Error("claude: enjeksiyon sonucu boş");
  if (!r.ok) {
    const ipucu = r.ham ? ` | ham(ilk 300): ${r.ham.slice(0, 300)}` : "";
    throw new Error(`claude: ${r.hata}${ipucu}`);
  }
  return { metin: r.metin, oturum: { convId: r.convId, parentId: r.parentId } };
}

// Canary: KREDİ HARCAMAZ, mesaj göndermez. Yalnızca bağımlı olduğumuz sözleşmeyi doğrular:
// oturum canlı mı, `lastActiveOrg` çerezi hâlâ o adla duruyor mu, organizations ucu hâlâ
// beklediğimiz şekli döndürüyor mu. Bunlardan biri değişirse senaryo adımı ilk çağrıda
// patlıyor — üstelik akışın ortasında. Canary bunu ÖNCEDEN söyler.
export async function saglik() {
  try {
    const tabId = await claudeTabHazirla();
    const [enj] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaClaudeSaglik });
    return enj?.result || { ok: false, tani: "enjeksiyon sonucu boş" };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

export function sayfadaClaudeSaglik() {
  return (async () => {
    try {
      const cookieOku = (ad) => {
        const m = document.cookie.match(new RegExp("(^|;\\s*)" + ad + "=([^;]*)"));
        return m ? decodeURIComponent(m[2]) : null;
      };
      const org = cookieOku("lastActiveOrg");
      if (!org) return { ok: false, tani: "lastActiveOrg çerezi yok — giriş düşmüş ya da çerez adı değişmiş" };
      const r = await fetch("/api/organizations", { credentials: "include" });
      if (r.status === 401 || r.status === 403) return { ok: false, tani: "oturum: claude.ai girişi düşmüş (HTTP " + r.status + ")" };
      if (!r.ok) return { ok: false, tani: "organizations ucu HTTP " + r.status };
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) return { ok: false, tani: "organizations beklenen dizi şeklinde değil" };
      // Eşleşmezse BAŞARISIZ. Üretim isteği org'u doğrudan URL'ye koyuyor
      // (/api/organizations/${org}/chat_conversations/...), yani bayat bir org canary'yi
      // yeşil gösterip senaryo adımında patlıyordu. Canary'nin bütün amacı bunu önceden
      // yakalamak; "listede yok" deyip yeşil kalmak kendi amacını çürütüyordu.
      if (!j.some((o) => o && o.uuid === org)) {
        return { ok: false, tani: `aktif org organizations listesinde yok — lastActiveOrg çerezi bayat (${j.length} organizasyon görüldü)` };
      }
      return { ok: true, tani: `${j.length} organizasyon · aktif org eşleşti` };
    } catch (e) {
      return { ok: false, tani: String((e && e.message) || e) };
    }
  })();
}

async function tabYuklenmesiniBekle(tabId) {
  const ilk = await chrome.tabs.get(tabId);
  if (ilk && ilk.status === "complete" && !ilk.discarded) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return;
  }
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(dinle);
      reject(new Error("claude sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"));
    }, HAZIRLIK_TIMEOUT);
    function dinle(id, info) {
      if (id === tabId && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(dinle);
        setTimeout(resolve, 600);
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
  });
}

async function claudeTabHazirla() {
  const mevcut = await chrome.tabs.query({ url: "https://claude.ai/*" });
  if (mevcut.length) {
    const tab = mevcut.find((t) => !t.discarded) || mevcut[0];
    // Brave bellek koruyucusu arka plandaki Claude sekmesini discard edebiliyor. Uzantı
    // yeniden yüklenince ilk executeScript bu askıdaki belgeye gidip yanıltıcı biçimde
    // "manifest must request permission" diyordu. Sekmeyi uyandır ve belge tamamlanana dek bekle.
    if (tab.discarded) await chrome.tabs.reload(tab.id);
    await tabYuklenmesiniBekle(tab.id);
    return tab.id;
  }
  const yeni = await chrome.tabs.create({ url: "https://claude.ai/new", active: false });
  await tabYuklenmesiniBekle(yeni.id);
  return yeni.id;
}

// --- Sayfa bağlamında çalışır (MAIN world). ---
// convIdIn/parentIdIn verilirse AYNI sohbette devam eder; yoksa yeni sohbet açar.
// timeoutMs > 0: istek o sürede iptal edilir (AbortController). Sahne planı gibi süre
// bütçeli çağrılar için; 0 = sınırsız (senaryo yazımı dakikalar sürebilir).
// kayitAnahtari verilirse istek sayfa belleğine kaydedilir ve hemen { basladi: true } döner;
// sonuç lib/sayfa-istek.js sayfadaIstekDurumu ile yoklanır. Aynı anahtarla süren/okunmamış
// bir kayıt varsa YENİ İSTEK ATILMAZ (işçi ölüp adım yeniden başladığında ikinci istek gitmesin).
export function sayfadaClaudeGonder(mesaj, projectUuid, model, convIdIn, parentIdIn, thinkingMode, effort, webArama, timeoutMs, kayitAnahtari) {
  const kayitlar = kayitAnahtari ? (window.__ytpIstekler = window.__ytpIstekler || {}) : null;
  if (kayitlar) {
    // Kimsenin okumadığı eski kayıtlar (işçi bir daha dönmedi) bellekte birikmesin.
    for (const [k, v] of Object.entries(kayitlar)) if (v.durum === "bitti" && Date.now() - v.bitti > 30 * 60 * 1000) delete kayitlar[k];
    if (kayitlar[kayitAnahtari]) return { basladi: true, mevcut: true };
  }
  const is = (async () => {
    const sinir = Number(timeoutMs) > 0 ? Number(timeoutMs) : 0;
    const denetleyici = sinir && typeof AbortController === "function" ? new AbortController() : null;
    const zamanlayici = denetleyici ? setTimeout(() => denetleyici.abort(), sinir) : null;
    try {
      const ck = document.cookie;
      const cookieOku = (ad) => {
        const m = ck.match(new RegExp("(?:^|; )" + ad + "=([^;]+)"));
        return m ? decodeURIComponent(m[1]) : "";
      };
      const org = cookieOku("lastActiveOrg");
      const dev = cookieOku("anthropic-device-id");
      if (!org) return { ok: false, hata: "oturum: Claude girişi bulunamadı (org yok)" };

      const uuid = () => crypto.randomUUID();
      const convId = convIdIn || uuid();
      const asstId = uuid();

      const body = {
        prompt: mesaj,
        timezone: "Europe/Istanbul",
        locale: "en-US",
        model: model,
        effort: effort || "medium",
        thinking_mode: thinkingMode || "auto",
        // Web araması claude.ai'de bu araç girdisiyle açılıyor (2026-09-15, claude.ai web
        // istemcisinin gerçek completion isteğinden ölçüldü). Liste boş gidince hesapta arama
        // açık olsa bile modelin araç listesinde web_search olmuyor. Yalnız isteyen çağrıya eklenir.
        tools: webArama ? [{ type: "web_search_v0", name: "web_search" }] : [],
        turn_message_uuids: { human_message_uuid: uuid(), assistant_message_uuid: asstId },
        attachments: [],
        files: [],
        sync_sources: [],
        rendering_mode: "messages"
      };
      if (convIdIn) {
        // Var olan sohbete devam
        body.parent_message_uuid = parentIdIn;
      } else {
        // Yeni sohbet (proje bağlamıyla)
        const ccp = {
          name: "", model: model, include_conversation_preferences: true,
          paprika_mode: null, compass_mode: null, tool_search_mode: "auto", is_temporary: false
        };
        if (projectUuid) ccp.project_uuid = projectUuid;
        body.create_conversation_params = ccp;
      }

      const url = `https://claude.ai/api/organizations/${org}/chat_conversations/${convId}/completion`;
      const headers = {
        "content-type": "application/json",
        "accept": "text/event-stream",
        "anthropic-client-platform": "web_claude_ai"
      };
      if (dev) headers["anthropic-device-id"] = dev;

      let res, ham;
      try {
        res = await fetch(url, { method: "POST", credentials: "include", headers, body: JSON.stringify(body), ...(denetleyici ? { signal: denetleyici.signal } : {}) });
        ham = await res.text();
      } catch (e) {
        if (denetleyici && denetleyici.signal.aborted) {
          return { ok: false, hata: `istek ${Math.round(sinir / 1000)} saniyede tamamlanmadı — iptal edildi (zaman aşımı)` };
        }
        throw e;
      }
      if (res.status === 401 || res.status === 403) return { ok: false, hata: "oturum: Claude yetki hatası (" + res.status + ")" };
      if (!res.ok) return { ok: false, hata: `HTTP ${res.status}`, ham };

      const akis = sseMetin(ham);
      // SSE hataları HTTP 200'den SONRA gelir; yukarıdaki res.ok kontrolü onları göremez.
      // Kırpılmış bir cevabı tam cevaptan ayırt etmeden kabul etmek, yarım senaryonun
      // seslendirmeye kadar ilerleyip kredi harcamasına yol açıyordu.
      if (akis.hataTipi) {
        if (akis.hataKodu === "wiggle_container_in_use" || /Another response is already running/i.test(akis.hataMesaji || "")) {
          return { ok: false, hata: "oturum: Claude aynı sohbette hâlâ yanıt üretiyor; mevcut yanıt bitince tekrar dene", ham };
        }
        const kod = akis.hataKodu ? `/${akis.hataKodu}` : "";
        return { ok: false, hata: `claude akış hatası (${akis.hataTipi}${kod}): ${akis.hataMesaji || "ayrıntı yok"}`, ham };
      }
      if (!akis.metin) return { ok: false, hata: "metin çıkarılamadı (SSE formatı beklenenden farklı)", ham };
      if (akis.kirpildi) {
        return { ok: false, hata: `claude cevabı kırpıldı (stop_reason: ${akis.kirpildi}) — ${akis.metin.length} karakter alındı, metin yarım`, ham };
      }
      return { ok: true, metin: akis.metin, convId, parentId: asstId };

      // SSE stream'inden metni topla. Olası şekilleri savunmacı biçimde dener.
      // Metnin yanında AKIŞIN SAĞLIĞINI da döndürür: hata event'i ve stop_reason.
      function sseMetin(raw) {
        let out = "";
        let hataTipi = null, hataMesaji = null, hataKodu = null, kirpildi = null;
        for (const line of raw.split("\n")) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const js = t.slice(5).trim();
          if (!js || js === "[DONE]") continue;
          let o;
          try { o = JSON.parse(js); } catch { continue; }
          if (o.type === "error" || o.error) {
            const e = o.error || o;
            hataTipi = hataTipi || String(e.type || "error");
            hataMesaji = hataMesaji || String(e.message || "");
            hataKodu = hataKodu || String((e.details && e.details.error_code) || e.error_code || "");
            continue;
          }
          // message_delta.stop_reason: "end_turn" normal bitiş; "max_tokens" kırpılma.
          const sr = (o.delta && o.delta.stop_reason) || o.stop_reason;
          if (typeof sr === "string" && sr && sr !== "end_turn" && sr !== "stop_sequence") kirpildi = sr;
          if (typeof o.completion === "string") out += o.completion;
          else if (o.delta && typeof o.delta.text === "string") out += o.delta.text;
          else if (o.type === "content_block_delta" && o.delta && typeof o.delta.text === "string") out += o.delta.text;
          else if (Array.isArray(o.content)) {
            for (const c of o.content) if (c && typeof c.text === "string") out += c.text;
          }
        }
        return { metin: out.trim(), hataTipi, hataMesaji, hataKodu, kirpildi };
      }
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    } finally {
      if (zamanlayici) clearTimeout(zamanlayici);
    }
  })();
  if (!kayitlar) return is;
  const kayit = { durum: "suruyor", basladi: Date.now(), bitti: 0, sonuc: null };
  kayitlar[kayitAnahtari] = kayit;
  const bitir = (s) => { kayit.durum = "bitti"; kayit.bitti = Date.now(); kayit.sonuc = s; };
  is.then(bitir, (e) => bitir({ ok: false, hata: String((e && e.message) || e) }));
  return { basladi: true };
}
