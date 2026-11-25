// Saf ayrıştırma fonksiyonları. Hiçbir chrome/DOM API'sine dokunmaz — hem eklenti hem
// testler BURAYI import eder. (Önceden mantık test dosyasına kopyalanmıştı; üretim kodu
// değişince testler yeşil kalabiliyordu.)

// --- Senaryoda bölüm başlığı avı ------------------------------------------
//
// Uzun-formda ölçülen sorun: 3400 kelimelik metinde Claude bölüm başlıklarını METNE yazıyor
// ("Özet ve Kapanış", "Bu Bilgiyi Neden Şimdi Paylaşıyorum") ve seslendirme onları da okuyor.
// İzleyici cümlenin ortasında "Özet ve Kapanış" duyuyor. Kısa metinlerde hiç olmuyor: model
// 3400 kelimeyi takip edebilmek için iskele kuruyor ve iskeleyi metinde bırakıyor.
//
// Ayırt edici işaret: GERÇEK başlık bir cümle bittikten SONRA gelir, kendi içinde noktalama
// taşımaz ve peşinden yeni bir cümle başlar. Özel ad (ör. "Amerikan Diş Hekimleri Birliği")
// cümlenin İÇİNDE geçtiği için yakalanmaz.
//
// Beş gerçek senaryo üzerinde ölçüldü: 30 dakikalık metinde 14 aday, dört kısa metinde SIFIR.
// Birkaç yanlış pozitif olabildiği için bu bir HATA değil UYARI: eşik 3.
const RE_BOLUM_BASLIGI = /[.!?]\s+((?:[A-ZÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ']*\s+){3,10}?)(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])/g;

export function bolumBasliklariBul(metin) {
  return [...String(metin || "").matchAll(RE_BOLUM_BASLIGI)].map((m) => m[1].trim());
}

// --- Altyazı: WebVTT → SRT -------------------------------------------------
// Hiç geçerli cue yoksa BOŞ string döner; çağıran "altyazı var" sanmasın.
export function vttToSrt(vtt) {
  const s = String(vtt || "").replace(/\r/g, "");
  if (srtIcerigiMi(s)) return srtNormalizeEt(s);
  const bloklar = s.split(/\n\n+/).filter((b) => b.includes("-->"));
  const parcalar = [];
  for (const b of bloklar) {
    const satirlar = b.split("\n").filter((l) => l.trim() !== "");
    const zi = satirlar.findIndex((l) => l.includes("-->"));
    if (zi < 0) continue;
    const zamanSatir = satirlar[zi]
      .replace(/\./g, ",")
      .replace(/\s+(align|position|line|size|vertical)[:=].*/i, "")
      .trim();
    const metin = satirlar.slice(zi + 1).join("\n").trim();
    if (!metin) continue;
    parcalar.push(zamanSatir + "\n" + metin);
  }
  if (!parcalar.length) return "";
  return parcalar.map((p, i) => (i + 1) + "\n" + p).join("\n\n") + "\n";
}

function srtIcerigiMi(s) {
  return /^\s*\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(String(s || ""));
}

function srtNormalizeEt(srt) {
  const cueler = srtCuelerAyistir(srt);
  return srtYaz(cueler);
}

function srtZaman(sn) {
  const msToplam = Math.max(0, Math.round(Number(sn || 0) * 1000));
  const ms = String(msToplam % 1000).padStart(3, "0");
  const toplamSn = Math.floor(msToplam / 1000);
  const ss = String(toplamSn % 60).padStart(2, "0");
  const toplamDk = Math.floor(toplamSn / 60);
  const dd = String(toplamDk % 60).padStart(2, "0");
  const hh = String(Math.floor(toplamDk / 60)).padStart(2, "0");
  return `${hh}:${dd}:${ss},${ms}`;
}

function srtYaz(cueler) {
  if (!Array.isArray(cueler) || !cueler.length) return "";
  return cueler.map((c, i) => `${i + 1}\n${srtZaman(c.start)} --> ${srtZaman(c.end)}\n${String(c.metin || "").trim()}`)
    .join("\n\n") + "\n";
}

// GenAIPro active_word modunda 10/1/1 mikro-SRT üretir. Render için tek kelimelik cue'lar
// fazla parçalıdır; bunları phrase cue'larına birleştirirken kelime zamanlarını ayrıca saklarız.
export function mikroSrtToNormalSrt(srt, { maxKarakter = 42, maxSure = 7 } = {}) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length) return "";
  const gruplar = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.metin.trim()) gruplar.push(cur);
    cur = null;
  };
  for (const c of cueler) {
    const metin = String(c.metin || "").trim();
    if (!metin) continue;
    if (!cur) cur = { start: c.start, end: c.end, metin };
    else {
      cur.end = c.end;
      cur.metin += " " + metin;
    }
    const sure = cur.end - cur.start;
    const cumleSonu = /[.!?…]["')\]]?$/.test(metin);
    if ((cumleSonu && sure >= 0.8) || cur.metin.length >= maxKarakter || sure >= maxSure) flush();
  }
  flush();
  return srtYaz(gruplar);
}

export function kelimeZamanlariSrtden(srt) {
  const cueler = srtCuelerAyistir(srt);
  const sonuc = [];
  for (const c of cueler) {
    const kelimeler = String(c.metin || "").trim().split(/\s+/).filter(Boolean);
    if (!kelimeler.length) continue;
    if (kelimeler.length === 1) {
      sonuc.push({ text: kelimeler[0], start: c.start, end: c.end });
      continue;
    }
    const agirliklar = kelimeler.map((k) => Math.max(1, k.replace(/[^\p{L}\p{N}]/gu, "").length || k.length));
    const toplam = agirliklar.reduce((a, b) => a + b, 0);
    let t = c.start;
    for (let i = 0; i < kelimeler.length; i++) {
      const pay = (c.end - c.start) * (agirliklar[i] / toplam);
      const end = i === kelimeler.length - 1 ? c.end : t + pay;
      sonuc.push({ text: kelimeler[i], start: Number(t.toFixed(3)), end: Number(end.toFixed(3)) });
      t = end;
    }
  }
  return kelimeZamanlariDogrula(sonuc) ? sonuc : null;
}

function kelimeZamanlariDogrula(liste) {
  if (!Array.isArray(liste) || !liste.length) return false;
  let onceki = -1;
  for (const k of liste) {
    if (!k || typeof k.text !== "string" || !k.text.trim()) return false;
    if (!Number.isFinite(k.start) || !Number.isFinite(k.end) || k.start < 0 || k.end <= k.start) return false;
    if (k.start < onceki - 0.001) return false;
    onceki = k.start;
  }
  return true;
}

// SRT içindeki cue sayısı — "altyazı gerçekten üretildi mi" kontrolü için.
export function srtCueSayisi(srt) {
  return (String(srt || "").match(/^\d+$/gm) || []).length;
}

// SRT cue'larından bölümlendirme için zaman çizelgesi: "MM:SS — söz".
// Tüm cue'lar gönderilirse istek şişer; ~10 saniyede bir örneklenir — bölüm sınırı
// bulmak için bu çözünürlük yeterli ve model gerçek zaman damgalarını görür.
// (gemini.js'ten taşındı: açıklama adımı artık iki sağlayıcıda da çalışıyor.)
export function zamanCizelgesiKur(srt, azamiSatir = 160) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length) return "";
  const toplam = cueler[cueler.length - 1].end;
  const adim = Math.max(10, toplam / azamiSatir);
  const bicim = (sn) => {
    const t = Math.max(0, Math.round(sn));
    const s = String(t % 60).padStart(2, "0");
    const d = Math.floor(t / 60);
    if (d < 60) return `${String(d).padStart(2, "0")}:${s}`;
    return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")}:${s}`;
  };
  const satirlar = [];
  let sonrakiZaman = 0;
  for (const c of cueler) {
    if (c.start < sonrakiZaman) continue;
    const soz = c.metin.replace(/\s+/g, " ").trim().slice(0, 110);
    if (soz) satirlar.push(`${bicim(c.start)} — ${soz}`);
    sonrakiZaman = c.start + adim;
  }
  return satirlar.join("\n");
}

// BÖLÜM ZAMANLARINI KONUŞMANIN BAŞINA OTURT.
// Model bölüm damgasını zaman çizelgesindeki bir cue'nun başından veriyor; bu çoğu zaman bölümün
// ait olduğu paragrafın İÇİNDE, birkaç saniye ileride. İlk sürüm (2026-10-21 sabah) damgayı her
// zaman İLERİDEKİ paragraf başına çekiyordu: iki videoda 12 bölümün 6'sı bir sonraki paragrafa
// atladı. Ölçüm (aynı iki video, içerik Claude'un elle düzelttiği 12 damga): doğru başlangıç her
// zaman bir paragraf başı ve çoğu bir GEÇİŞ paragrafı ("Now come back to the mountain.", "So what
// does this mean for you right now?", "Ahora vuelve al versículo 7."). Başlık eşleşmesi denendi ve
// bırakıldı: başlık sonraki paragrafın içeriğini anlatıyor, bölüm ise ondan önceki geçişte başlıyor.
// Kural:
//   1. Damgadan en çok 15 sn önce başlayan geçiş paragrafı varsa en sonuncusu.
//   2. Yoksa damganın DÜŞTÜĞÜ paragrafın başı (45 sn'den eski değil).
//   3. O da yoksa damganın düştüğü cümlenin başı (12 sn içinde).
// Kanal çağrısı paragrafı ("send it to someone", "suscríbete") bölüm başı olmaz. İlk bölüm 00:00
// kalır; sıra bozulacaksa modelin damgası kalır. SAF.
const BOLUM_SATIRI = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/;
const GECIS_PARAGRAFI = /^(?:and |but |so |y |pero )?(?:now\b|so what\b|so here\b|turn back\b|come back\b|let us\b|let's\b|go back\b|back to\b|here is where\b|ahora\b|volvamos\b|vuelve\b|vuelvamos\b|regresemos\b|vamos a\b|mira\b|aquí es donde\b|y aquí\b|entonces\b|jetzt\b|kehren wir\b)/i;
const KANAL_CAGRISI_PARAGRAFI = /send it to someone|share it with|subscribe|take a second|env[ií]a(?:sela|lo)|comp[aá]rte(?:lo)?|suscr[ií]bete|t[oó]mate un segundo/i;
function bolumZamaniCoz(m) {
  return m[3] !== undefined ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
}
function bolumZamaniYaz(sn, saatli) {
  const t = Math.max(0, Math.floor(sn));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s2 = t % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s2).padStart(2, "0");
  return h || saatli ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Bölüm başlangıçlarını anlatımdaki cümlelere bağlar. Önce kelime zamanlarını, yoksa SRT
// cue'larını kullanır; arama ileri doğru yürüdüğü için yinelenen cümleler doğru geçişe oturur.
function capaSoylenmeZamanlari(capalar, cueler, kelimeZamanlari = null) {
  const sade = (s) => String(s || "").toLocaleLowerCase("tr")
    .normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const kelimeler = [];
  if (kelimeZamanlariDogrula(kelimeZamanlari)) {
    for (const k of kelimeZamanlari) {
      for (const w of sade(k.text).split(/\s+/).filter(Boolean)) kelimeler.push({ w, t: k.start });
    }
  } else {
    for (const c of Array.isArray(cueler) ? cueler : []) {
      const ws = sade(c.metin).split(/\s+/).filter(Boolean);
      ws.forEach((w, i) => kelimeler.push({ w, t: c.start + (c.end - c.start) * i / Math.max(1, ws.length) }));
    }
  }
  const zamanlar = [];
  let imlec = 0;
  for (const capa of capalar || []) {
    const aranan = sade(capa).split(/\s+/).filter(Boolean);
    let bulundu = -1;
    for (let i = imlec; i <= kelimeler.length - aranan.length; i++) {
      if (aranan.every((w, j) => kelimeler[i + j].w === w)) { bulundu = i; break; }
    }
    zamanlar.push(bulundu < 0 ? null : kelimeler[bulundu].t);
    if (bulundu >= 0) imlec = bulundu + Math.max(1, aranan.length);
  }
  return { zamanlar, kaynak: kelimeZamanlariDogrula(kelimeZamanlari) ? "kelime" : "cue" };
}

export function bolumleriOtur(bolumler, senaryo, cueler, kelimeZamanlari = null, secenekler = {}) {
  const geriPencere = Number(secenekler.geriPencere) || 45;
  const gecisPencere = Number(secenekler.gecisPencere) || 15;
  const cumlePencere = Number(secenekler.cumlePencere) || 12;
  // Damga tam saniye (aşağı yuvarlı): 05:51 damgası 05:51.9'da başlayan paragrafı kapsar.
  const pay = 1;
  const satirlar = String(bolumler || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const bos = { bolumler: satirlar.join("\n"), duzeltme: 0, kaydirmalar: [] };
  if (satirlar.length < 2) return bos;
  const metin = String(senaryo || "").replace(/\r\n/g, "\n").trim();
  if (!metin) return bos;
  const cues = Array.isArray(cueler) ? cueler : [];
  const kz = kelimeZamanlariDogrula(kelimeZamanlari) ? kelimeZamanlari : null;
  if (!cues.length && !kz) return bos;

  // Çapalar: her cümlenin ilk 8 kelimesi. Paragrafın ilk cümlesi paragraf başı.
  const capalar = [], bilgi = [];
  for (const p of metin.split(/\n[ \t]*\n/).map((x) => x.trim()).filter(Boolean)) {
    const cumleler = p.split(/(?<=[.!?…]["”')\]]?)\s+/).map((c) => c.trim()).filter(Boolean);
    const cagri = KANAL_CAGRISI_PARAGRAFI.test(p);
    cumleler.forEach((c, ci) => {
      if (c.split(/\s+/).length < 2) return;
      capalar.push(c.split(/\s+/).slice(0, 8).join(" "));
      bilgi.push({ paragraf: ci === 0, gecis: ci === 0 && GECIS_PARAGRAFI.test(c), cagri });
    });
  }
  if (!capalar.length) return bos;
  const { zamanlar } = capaSoylenmeZamanlari(capalar, cues, kz);
  const noktalar = zamanlar.map((t, i) => ({ t, ...bilgi[i] })).filter((x) => Number.isFinite(x.t));
  if (!noktalar.length) return bos;
  const sonuncu = (f) => noktalar.filter(f).sort((a, b) => b.t - a.t)[0] || null;

  const saatli = satirlar.some((x) => /^\d{1,2}:\d{2}:\d{2}\s/.test(x));
  const kaydirmalar = [];
  let oncekiSn = -Infinity;
  const yeniSatirlar = satirlar.map((satir, i) => {
    const m = satir.match(BOLUM_SATIRI);
    if (!m) return satir;
    const t = bolumZamaniCoz(m);
    if (i === 0 || t === 0) { oncekiSn = t; return satir; }
    const sonrasi = (x) => Math.floor(x.t) > Math.floor(oncekiSn);
    let secilen = sonuncu((x) => x.gecis && !x.cagri && x.t < t + pay && x.t >= t - gecisPencere && sonrasi(x));
    let neden = "geçiş";
    if (!secilen) { secilen = sonuncu((x) => x.paragraf && !x.cagri && x.t < t + pay && x.t >= t - geriPencere && sonrasi(x)); neden = "paragraf"; }
    if (!secilen) { secilen = sonuncu((x) => !x.cagri && x.t < t + pay && x.t >= t - cumlePencere && sonrasi(x)); neden = "cümle"; }
    let yeniSn = secilen ? secilen.t : t;
    if (Math.floor(yeniSn) <= Math.floor(oncekiSn)) yeniSn = t;   // sıra bozulmasın
    oncekiSn = yeniSn;
    if (Math.floor(yeniSn) === Math.floor(t)) return satir;
    kaydirmalar.push({ bolum: m[4], eski: bolumZamaniYaz(t, saatli), yeni: bolumZamaniYaz(yeniSn, saatli), fark: Math.round((yeniSn - t) * 10) / 10, neden });
    return bolumZamaniYaz(yeniSn, saatli) + " " + m[4];
  });
  return { bolumler: yeniSatirlar.join("\n"), duzeltme: kaydirmalar.length, kaydirmalar };
}

// ###ACIKLAMA### / ###KAYNAKCA### / ###BOLUMLER### bloklarını ayırır.
// Döner: { aciklama, kaynakca, bolumler }
export function aciklamaAyristir(metin) {
  const ham = String(metin || "");
  const aciklamaM = ham.match(/###\s*ACIKLAMA\s*###([\s\S]*?)(?=###\s*KAYNAKCA\s*###|###\s*BOLUMLER\s*###|###\s*BITIS\s*###|$)/i);
  const kaynakM = ham.match(/###\s*KAYNAKCA\s*###([\s\S]*?)(?=###\s*BOLUMLER\s*###|###\s*BITIS\s*###|$)/i);
  const bolumM = ham.match(/###\s*BOLUMLER\s*###([\s\S]*?)(?=###\s*BITIS\s*###|$)/i);
  const aciklama = aciklamaM ? aciklamaM[1].trim() : ham.trim().slice(0, 4000);
  // Yalnızca "MM:SS Ad" kalıbına uyan satırlar — model araya açıklama cümlesi karıştırabiliyor.
  const bolumler = bolumM
    ? bolumM[1].split("\n")
        .map((s) => s.trim().replace(/^[-*•\s]+/, ""))
        .filter((s) => /^\d{1,2}:\d{2}(:\d{2})?\s+\S/.test(s))
        .join("\n")
    : "";
  // Kaynak satırı: yıl taşıyan bir çalışma YA DA adıyla anılan bir eser/yazar (Rashi, the Talmud…).
  // Eski kural yıl şart koşuyordu: antik kaynaklarda yıl olmadığı için kaynakça hep boş çıkıyordu.
  // Başlık satırları (":" ile biten), NONE/YOK ve küçük harfle başlayan yorum satırları elenir.
  const kaynakca = kaynakM
    ? kaynakM[1].split(/\r?\n/)
        .map((x) => x.trim().replace(/^[-*•\s]+/, ""))
        .filter((x) => x.length >= 3 && x.length <= 200 && !/:\s*$/.test(x) && !/^(none|yok|n\/a|-)$/i.test(x)
          && (/(19|20)\d{2}/.test(x) || /^[\p{Lu}]/u.test(x)))
        .join("\n")
    : "";
  if (!aciklama) throw new Error("açıklama boş döndü");
  return { aciklama, kaynakca, bolumler };
}

export const BASLIK_HEDEF = 20;

// Model bazen değeri tırnağa sarar ya da madde imi / "1." numarasıyla yazar; yalnız bu SARGI atılır.
// Başlığın kendi tırnağı ("Fe" No Es "Creer", …Cortada": Por Qué) ve baştaki sayı (40 Años, 13 Cartas)
// başlığın parçasıdır. Eski temizlik ikisini de siliyordu: 'Fe" No Es "Creer"' ve 'Años. ¿Por Qué?'.
const BASLIK_SARGILARI = [['"', '"'], ["“", "”"], ["«", "»"], ["'", "'"]];
function baslikTemizle(s) {
  let t = String(s || "").trim().replace(/^(?:[-–—*•]+\s*|\d{1,2}[.)]\s+)/, "").trim();
  for (const [ac, kapa] of BASLIK_SARGILARI) {
    if (t.length < 2 || !t.startsWith(ac) || !t.endsWith(kapa)) continue;
    const ic = t.slice(ac.length, -kapa.length);
    // İçeride aynı tırnak varsa dıştakiler sargı değil, başlığın kendi tırnaklarıdır.
    if (!ic.includes(ac) && !ic.includes(kapa)) t = ic.trim();
    break;
  }
  return t;
}

// ###ONERI_N### bloklarından başlık önerileri çıkarır.
// Döner: [{ baslikDe, baslikEn, kapaklar:[{de,en}], kaynak:"proje"|"ozgun" }]
export function baslikOnerileriAyristir(metin) {
  const ham = String(metin || "");
  const oneriler = [];
  for (let i = 1; i <= BASLIK_HEDEF; i++) {
    const m = ham.match(new RegExp(`###\\s*ONERI_${i}\\s*###([\\s\\S]*?)(?=###\\s*ONERI_${i + 1}\\s*###|###\\s*BITIS\\s*###|$)`, "i"));
    if (!m) continue;
    const blok = m[1];
    // ETİKET TAKMA ADLARI. "_DE" bir DİL değil ALAN ADI: "kanalın dilindeki başlık" demek.
    // Kanal Almanca dışına çıkınca etiket yanıltıcı oluyordu, o yüzden promptlar artık
    // "_KANAL" kullanıyor. Eskisi de kabul ediliyor: operatörün Prompt Merkezi'nde
    // kaydettiği kendi şablonları hâlâ "_DE" yazıyor olabilir ve onları sessizce
    // ayrıştıramamak, başlık önerilerinin boş gelmesi demek.
    const al = (et) => {
      for (const aday of [et, et.replace(/_KANAL$/, "_DE")]) {
        const x = blok.match(new RegExp("^[\\t ]*" + aday + "[\\t ]*:[\\t ]*([^\\r\\n]*)$", "im"));
        if (x) return baslikTemizle(x[1]);
      }
      return "";
    };
    const baslikDe = al("BASLIK_KANAL");
    if (!baslikDe) continue;
    const kapaklar = [
      { de: al("KAPAK1_KANAL"), en: al("KAPAK1_EN") },
      { de: al("KAPAK2_KANAL"), en: al("KAPAK2_EN") }
    ].filter((k) => k.de);
    oneriler.push({
      baslikDe,
      baslikEn: al("BASLIK_EN"),
      kapaklar,
      // Kapak görselinin yazı dışındaki tek odak sahnesi (İngilizce). Kapak görsel şablonuna girer.
      kapakSahne: al("KAPAK_SAHNE_EN"),
      kaynak: /OZGUN|ÖZGÜN|OZGÜN/i.test(al("KAYNAK")) ? "ozgun" : "proje"
    });
  }
  // Biçim tutmadıysa (model blokları atladı) en azından başlık satırlarını kurtar: seçim
  // ekranı boş kalmasın — operatörün ilerlemek için 3 başlığa ihtiyacı var.
  // Kapak yazıları bu yolda gelmez, operatör elle yazabilir.
  //
  // DİKKAT: alan etiketi taşıyan satırlar başlık DEĞİLDİR. Eskiden bu ayrım yoktu ve
  // "KAPAK1_DE: Sadece bir" gibi satırlar seçim ekranına başlık olarak düşüyordu.
  // BASLIK_DE değeri gerçek bir aday; diğer etiketler (KAYNAK, BASLIK_EN, KAPAK*) atılır.
  if (oneriler.length < 3) {
    const ALAN_SATIRI = /^\s*(KAYNAK|BASLIK_(?:DE|KANAL)|BASLIK_EN|KAPAK\d+_(?:DE|KANAL)|KAPAK\d+_EN|KAPAK_SAHNE_EN)\s*:\s*(.*)$/i;
    const adaylar = [];
    for (const satir of ham.split("\n")) {
      if (/^\s*###/.test(satir)) continue;
      const m = satir.match(ALAN_SATIRI);
      if (m) {
        if (/^BASLIK_(?:DE|KANAL)$/i.test(m[1])) adaylar.push(baslikTemizle(m[2]));
        continue;
      }
      adaylar.push(baslikTemizle(satir.replace(/^\d+[.)]\s*/, "")));
    }
    for (const s of adaylar) {
      if (oneriler.length >= BASLIK_HEDEF) break;
      if (s.length <= 15 || s.length >= 140) continue;
      if (!oneriler.some((o) => o.baslikDe === s)) {
        oneriler.push({ baslikDe: s, baslikEn: "", kapaklar: [], kaynak: "proje" });
      }
    }
  }
  return oneriler.slice(0, BASLIK_HEDEF);
}

// SRT cue'larını [{start, end, metin}] olarak ayrıştır.
// Scene Planner pre-check ve prompt oluşturma için kullanılır.
export function srtCuelerAyistir(srt) {
  const cueler = [];
  // CRLF normalize: Windows editöründe kaydedilmiş 05-altyazi.srt tek blok sayılıp 1 cue çıkıyordu.
  const bloklar = String(srt || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  const zamanRe = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})/;
  for (const blok of bloklar) {
    const satirlar = blok.trim().split(/\r?\n/);
    for (let j = 0; j < satirlar.length; j++) {
      const m = satirlar[j].match(zamanRe);
      if (!m) continue;
      const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
      const end   = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      const metin = satirlar.slice(j + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      if (end > start) cueler.push({ start, end, metin });
      break;
    }
  }
  return cueler;
}

// --- Mikro-SRT'de yapışık kelimeler ------------------------------------------------------
// GenAIPro'nun kelime başına cue'larında arada bir iki kelime tek cue'a yapışıyor
// ("Judahhas", "them.And", "elarca"; ölçüldü 2026-10-15, Keçi işi 4521 kelimede 1, ES işinde
// daha fazla). Çapa cümlesi tam o kelimeyle başlarsa eşleşme kaçıyor, altyazıda da
// "them.And" görünüyordu. Senaryo metni elimizde: cue'daki parça senaryoda kelime olarak
// yoksa ama senaryoda ARDIŞIK iki kelimeye bölünebiliyorsa bölünür; süre harf sayısına göre
// paylaştırılır. Senaryoda ardışık geçmeyen bölünmeler yapılmaz: "another" → "a"+"nother"
// gibi uydurma ayrımlar olmasın diye.
const kelimeNormalize = (k) => String(k || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function yapisikKelimeleriAyir(srt, metin) {
  const cueler = srtCuelerAyistir(srt);
  if (!cueler.length || !String(metin || "").trim()) return { srt: String(srt || ""), ayrilan: 0 };
  const sozler = String(metin).split(/\s+/).map(kelimeNormalize).filter(Boolean);
  const sozluk = new Set(sozler);
  const ardisik = new Set();
  for (let i = 0; i + 1 < sozler.length; i++) ardisik.add(sozler[i] + " " + sozler[i + 1]);
  const yeni = [];
  let ayrilan = 0;
  for (const c of cueler) {
    const ham = String(c.metin || "").trim();
    const norm = kelimeNormalize(ham);
    // Tek parçalı, senaryoda geçmeyen, bölünecek kadar uzun cue'lar aday.
    if (!ham || /\s/.test(ham) || norm.length < 3 || sozluk.has(norm)) { yeni.push(c); continue; }
    let bolum = null;
    // Harfler üzerinden tüm bölünme noktaları; ardışık çift şart.
    for (let i = 1; i < norm.length && !bolum; i++) {
      const a = norm.slice(0, i), b = norm.slice(i);
      if (ardisik.has(a + " " + b)) bolum = [a, b];
    }
    if (!bolum) { yeni.push(c); continue; }
    // Ham metinde bölme yeri: ilk parçanın harflerini ham metinde say (noktalama ilk parçada kalır).
    let harf = 0, kes = ham.length;
    for (let i = 0; i < ham.length; i++) {
      if (/[\p{L}\p{N}]/u.test(ham[i])) harf++;
      if (harf === bolum[0].length) {
        kes = i + 1;
        while (kes < ham.length && !/[\p{L}\p{N}]/u.test(ham[kes])) kes++;
        break;
      }
    }
    const sol = ham.slice(0, kes), sag = ham.slice(kes);
    if (!sol || !sag) { yeni.push(c); continue; }
    const orta = c.start + (c.end - c.start) * (bolum[0].length / (bolum[0].length + bolum[1].length));
    yeni.push({ start: c.start, end: Number(orta.toFixed(3)), metin: sol });
    yeni.push({ start: Number(orta.toFixed(3)), end: c.end, metin: sag });
    ayrilan++;
  }
  return { srt: ayrilan ? srtYaz(yeni) : String(srt || ""), ayrilan };
}

// --- Açıklama ↔ senaryo tutarlılığı ----------------------------------------------------
// Açıklama yazarı senaryodaki sayılarla çelişebiliyor (2026-10-15: senaryo "2 words" derken
// açıklama "four words are carried home" yazdı). Açıklamadaki her sayı (rakam ya da sayı
// kelimesi) ve her bölüm:ayet başvurusu senaryoda da geçmeli; geçmeyenler listelenir.
// Bu bir UYARIdır, engel değil: açıklama elle düzeltilebilir, video bekletilmez.
// Liste KANAL DİLİNE göre seçilir: İspanyolca "once" (11) İngilizce açıklamadaki "once" (bir kez)
// ile çakışıyor, Almanca "elf" İngilizce özel ad olabilir. Dil bilinmiyorsa İngilizce.
const SAYI_KELIMELERI_EN = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
};
const SAYI_KELIMELERI_ES = {
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11,
  doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100, mil: 1000,
};
const SAYI_KELIMELERI_DE = {
  eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12,
  zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, hundert: 100, tausend: 1000,
};

function sayiKelimeleri(dil) {
  const d = String(dil || "").toLowerCase();
  if (/^(es|spa|isp|castellano|español)/.test(d)) return SAYI_KELIMELERI_ES;
  if (/^(de|ger|alm|deutsch)/.test(d)) return SAYI_KELIMELERI_DE;
  return SAYI_KELIMELERI_EN;
}

function sayiKumesi(metin, dil) {
  const SAYI_KELIMELERI = sayiKelimeleri(dil);
  const kume = new Set();
  // Bölüm:ayet başvuruları ayrı denetleniyor; rakamları sayı sayılmasın ("1:22" → 1, 22 değil).
  const m = String(metin || "").toLowerCase().replace(/\b\d{1,3}:\d{1,3}(?:-\d{1,3})?\b/g, " ");
  for (const r of m.match(/\d+/g) || []) kume.add(Number(r));
  for (const k of m.match(/[\p{L}]+/gu) || []) if (SAYI_KELIMELERI[k] != null) kume.add(SAYI_KELIMELERI[k]);
  return kume;
}

// Senaryo sayıları seslendirme için yazıyla söyler ("chapter one, verse ten", "twenty-one"):
// ayet aramasından önce rakama çevrilir. Bileşik sayılar tireyle ("twenty-one") ya da yan yana
// ("veinte y uno" değil; İspanyolcada "veintiuno" tek kelime, tabloda yoksa çevrilmez).
const SIRA_SAYILARI_EN = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
function sayilariRakamla(metin, dil) {
  const tablo = { ...sayiKelimeleri(dil), ...(sayiKelimeleri(dil) === SAYI_KELIMELERI_EN ? SIRA_SAYILARI_EN : {}) };
  return String(metin || "").replace(/[\p{L}]+(?:-[\p{L}]+)?/gu, (k) => {
    const parca = k.toLowerCase().split("-");
    if (parca.every((x) => tablo[x] != null)) return String(parca.reduce((t, x) => t + tablo[x], 0));
    return k;
  });
}
// Açıklamadaki çeviri ve telif satırları sayı denetimine girmez ("Reina-Valera 1960", "© … 1988").
const TELIF_SATIRI = /©|copyright|reina[- ]valera|\bRVR\s*\d{0,4}\b|sociedades b[ií]blicas|\bKJV\b|king james|\bNVI\b|\bNIV\b|\bESV\b/i;

export function aciklamaTutarlilik(aciklama, senaryo, dil = "") {
  const a = String(aciklama || "").split(/\r?\n/).filter((l) => !TELIF_SATIRI.test(l)).join("\n");
  const s = String(senaryo || "");
  if (!a.trim() || !s.trim()) return { sayilar: [], ayetler: [] };
  const senaryoSayilar = sayiKumesi(s, dil);
  const sayilar = [...sayiKumesi(a, dil)].filter((n) => !senaryoSayilar.has(n)).sort((x, y) => x - y);
  // Bölüm:ayet başvuruları ("37:26", "1:22", "22:31-32"). Aralıklar başlangıç ayetiyle aranır.
  const ayetAl = (m) => new Set((m.match(/\b\d{1,3}:\d{1,3}\b/g) || []));
  // Senaryo ayetleri SESLENDİRME için yazıyla söyler ("chapter 13, verse 5", "capítulo 13, versículo 5",
  // "Kapitel 13, Vers 5", "13, verse 5"); bunlar da "13:5" sayılır (2026-10-18: her işte yanlış alarm).
  const senaryoAyetler = ayetAl(s);
  const sR = sayilariRakamla(s, dil);
  for (const m of sR.matchAll(/\b(?:chapter|cap[ií]tulo|kapitel|cap\.)?\s*(\d{1,3})\s*,?\s*(?:and\s+)?(?:verses?|vers[ií]culos?|vers|v\.)\s+(\d{1,3})(?:\s*(?:to|-|–|and|a|y|bis|und)\s*(\d{1,3}))?/gi)) {
    senaryoAyetler.add(m[1] + ":" + m[2]);
    // Aralığın tamamı ("verses 5 to 8" → 5, 6, 7, 8), uçları değil.
    if (m[3]) for (let v = Number(m[2]) + 1; v <= Number(m[3]) && v - Number(m[2]) <= 30; v++) senaryoAyetler.add(m[1] + ":" + v);
  }
  // "In the first chapter of Hebrews, at verse 10": bölüm numarası "verse N"in hemen önünde
  // (60 karakter içinde) bir sayıysa o da kabul edilir. Yanlış alarm, kaçırmadan pahalı: açıklama
  // her işte elle kontrol ediliyordu (2026-10-20: 4 işte 4 yanlış alarm).
  for (const m of sR.matchAll(/\b(?:verses?|vers[ií]culos?|vers)\s+(\d{1,3})/gi)) {
    const once = sR.slice(Math.max(0, m.index - 60), m.index);
    for (const c of once.match(/\b\d{1,3}\b/g) || []) senaryoAyetler.add(c + ":" + m[1]);
  }
  // 2026-10-26 ES yanlış alarmı: senaryo "Génesis capítulo 8, versículo 20 dice…" deyip 21. ayeti
  // okumaya devam ediyor, açıklama 8:21 yazıyor. Anılan ayetin bir yanındaki ayet kabul; bölüm ayetsiz
  // anılıyorsa ("capítulo 9 la escuchaba…") o bölümün ayetleri kabul (hangi ayet olduğu senaryodan
  // çıkmıyor, İncil metni elimizde yok). İki ayet öteye kayma ("13:5" dendi, "13:7" yazıldı) yakalanır.
  const yalnizBolum = new Set();
  for (const m of sR.matchAll(/\b(?:chapter|cap[ií]tulo|kapitel)\s+(\d{1,3})\b|\b(\d{1,3})\s+(?:chapter|cap[ií]tulo|kapitel)\b/gi)) {
    const sonra = sR.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (!/\b(?:verses?|vers[ií]culos?|vers)\s+\d|\bv\.\s*\d/i.test(sonra)) yalnizBolum.add(m[1] || m[2]);
  }
  const kabul = (x) => {
    const [b, v] = x.split(":").map(Number);
    return senaryoAyetler.has(x) || yalnizBolum.has(String(b)) || senaryoAyetler.has(`${b}:${v - 1}`) || senaryoAyetler.has(`${b}:${v + 1}`);
  };
  const ayetler = [...ayetAl(a)].filter((x) => !kabul(x));
  return { sayilar, ayetler };
}

// --- Parçalı seslendirme yardımcıları (eleven_v4: istek başına 10.000 karakter) -------------
// Metin paragraf sınırından, sınırı aşan tek paragraf cümle sınırından bölünür. Her parça
// ≤ azami karakter; parçalar birleştirilince metin (boşluk normalizasyonu dışında) aynıdır.
export function metniParcala(metin, azami = 9000) {
  const m = String(metin || "").replace(/\r\n/g, "\n").trim();
  if (!m) return [];
  if (m.length <= azami) return [m];
  const birimler = [];
  for (const p of m.split(/\n[ \t]*\n/).map((x) => x.trim()).filter(Boolean)) {
    if (p.length <= azami) { birimler.push(p); continue; }
    let cur = "";
    for (const c of p.split(/(?<=[.!?…]["”')\]]?)\s+/)) {
      if (cur && cur.length + 1 + c.length > azami) { birimler.push(cur); cur = c; }
      else cur = cur ? cur + " " + c : c;
    }
    if (cur) birimler.push(cur);
  }
  const parcalar = [];
  let cur = "";
  for (const b of birimler) {
    if (cur && cur.length + 2 + b.length > azami) { parcalar.push(cur); cur = b; }
    else cur = cur ? cur + "\n\n" + b : b;
  }
  if (cur) parcalar.push(cur);
  return parcalar;
}

// parcalar: [{ srt, offset }] — her parçanın cue'ları offset (sn) kadar kaydırılıp tek SRT'de
// yeniden numaralanır. Offset VTT sonundan değil, birleştirilen sesin ffprobe süresinden gelir.
export function srtBirlestir(parcalar) {
  const cueler = [];
  for (const p of parcalar || []) {
    const o = Number(p && p.offset) || 0;
    for (const c of srtCuelerAyistir(p && p.srt)) cueler.push({ start: Number((c.start + o).toFixed(3)), end: Number((c.end + o).toFixed(3)), metin: c.metin });
  }
  return srtYaz(cueler);
}

export function kelimeZamanlariKaydir(liste, ofsetSn) {
  const o = Number(ofsetSn) || 0;
  return (liste || []).map((k) => ({ ...k, start: Number((k.start + o).toFixed(3)), end: Number((k.end + o).toFixed(3)) }));
}
