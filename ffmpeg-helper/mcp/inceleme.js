// İnceleme ajanı istemleri (2026-11-16). Çekme ip videosunda inceleme 6–7 tur sürdü: her taslakta
// yalnız 4 teknik tabaka ajanı bakıyordu, izleyici gözüyle (eleştirel + sıradan) okuma finalden
// SONRA yapıldı. Senaryo sorunları (kalıp cümle, meta paragraf, geç gelen ters köşe) ses alındıktan
// sonra bulununca düzeltilemedi. Bu modül iki ana bağlam için hazır brif üretir:
//   · tur "senaryo": ses ALINMADAN, kalite kararında — 2 izleyici ajanı senaryoyu okur, bulgularını
//     doğrudan duzenle {degistir:[{alan:"senaryo", eski, yeni}]} biçiminde önerir.
//   · tur "video": İLK taslakta — 4 teknik tabaka ajanı + 2 izleyici ajanı AYNI ANDA bakar; bulgular
//     tek seferde düzeltilir.
// SAF: girdi alır, metin üretir; dosya okumaz/yazmaz (sunucu.js yolları ve sayıları verir).

const dkSn = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

const DOKUNMA = "Hiçbir dosyayı değiştirme, yalnız oku. Raporu Türkçe, kısa ve somut yaz.";

function paketSatiri(g) {
  const b = (g.basliklar || []).filter(Boolean);
  const satirlar = [];
  if (b.length) satirlar.push("Başlık adayları: " + b.map((x, i) => `(${"ABC"[i] || i + 1}) ${x}`).join(" "));
  if (g.kapak) satirlar.push("Kapak: " + g.kapak);
  return satirlar.join("\n");
}

function kanalSatiri(g) {
  return g.kanalOzeti ? `Kanal: ${g.kanalOzeti}.` : g.kanal ? `Kanal: ${g.kanal}.` : "";
}

// Sözlük taraması (sunucu.js → gorsel-denetim.mjs senaryoDenetle) senaryoda kitin çizemediği bir şey bulduysa
// ajanlara somut liste olarak verilir; genel "görüntü vaadi" maddesinden daha isabetli.
function gorselSatiri(g) {
  const c = (g.gorsel && g.gorsel.cizilemez) || [];
  if (!c.length) return "";
  return `\nSözlük taraması — kit bunları ÇİZEMEZ ama senaryoda geçiyor; her biri için cümleyi çizilebilir bir nesneye bağlayan düzeltme öner:\n${c.map((x) => `- "${x.kelime}": ${x.not}`).join("\n")}\n`;
}

// ---------------------------------------------------------------- senaryo (ses öncesi)

const SENARYO_CIKTI = `Çıktı biçimi:
1. Puan (10 üzerinden) ve tek cümle gerekçe.
2. İlk 30 sn: kalır mısın, neden? Kanca vaadi net mi?
3. "Burada çıkarım" dediğin yerler: senaryodaki cümleyi alıntıla, neden.
4. DÜZELTMELER — en fazla 8, öncelik sırasıyla. Her biri duzenle aracına doğrudan girecek biçimde:
   {"eski": "<senaryoda TAM BİR KEZ geçen parça, birebir>", "yeni": "<yerine gelecek metin>", "neden": "<kısa>"}
   Eski parça birebir kopya olmalı (noktalama dahil); emin değilsen biraz daha uzun parça al ki tek geçsin.
   Silmek için "yeni": "". Seslendirme dostu yaz: tire, köşeli parantez, kısaltma, iki nokta üst üste yok.`;

const SENARYO_ORTAK_KONTROL = `Mutlaka bak:
- KALIP CÜMLE: aynı ya da neredeyse aynı cümlenin tekrarı ("Here is the short answer", "The short version", "In one line" gibi özet kalıpları), aynı kalıpla açılan cümleler. YouTube bunu "tekrar eden içerik" sayabilir; her birini farklı söyle ya da çıkar.
- META CÜMLE: videonun kendi kaynaklarından, araştırmasından, sınırlarından söz eden cümleler ("The sources behind this video…", "One honest limit…"). Çıkar ya da içeriğe çevir.
- TERS KÖŞE / SÜRPRİZ: videonun en şaşırtıcı bilgisi ne ve kaçıncı dakikada geliyor? İlk dakikada bir tohum cümlesiyle ima ediliyor mu, kapanışta tekrar ediliyor mu? Değilse öner.
- KURU BLOK: art arda yönetmelik/kurum/tarih künyesi (kısaltma çorbası). Tek cümleye indir. Kurum adı cümleyi AÇMASIN: önce iddia, sonra kısa kaynak ("…, say Minnesota's extension researchers"); kurum ekranda kaşe olarak zaten görünür. (Kanal verisi: izleyici düşüşleri art arda kurum/yönetmelik künyesine denk geliyor.)
- DUYURU CÜMLESİ: "The second sheet is…", "Let's look at sheet three", "drawn at 1 to 100" gibi pafta/ölçek duyuruları. Pafta değişimi ekranda antet şeridinde görünür; anlatımda duyurulmaz. Çıkar. (Kanal verisi: en sert düşüş bir pafta duyurusu + kurum künyesinde.)
- CEVAPTAN SONRA: başlıktaki soru ilk dakikada cevaplanıyorsa hemen ardından izleyiciyi tutan ikinci bir soru geliyor mu? Gelmiyorsa öner.
- GÖRÜNTÜ VAADİ: anlatım ekranda olacağını varsaydığı ama kodla çizilmesi zor şeyleri söylüyor mu (buhar, insan, el, kalabalık sokak)? Söylüyorsa ya çıkar ya da çizilebilir bir nesneye bağla.`;

function senaryoElestirel(g) {
  return `Sen bu konuyu bilen, kolay etkilenmeyen, ELEŞTİREL bir YouTube izleyicisisin. Bir videonun senaryosunu SESLENDİRİLMEDEN ÖNCE okuyup dürüst görüş vereceksin. ${DOKUNMA}
${kanalSatiri(g)}
${paketSatiri(g)}

Okunacaklar:
- Senaryo: ${g.senaryoDosya}${g.kanitDosya ? `\n- Kanıt paketi (iddiaların kaynağı): ${g.kanitDosya}` : ""}${g.katalogDosya ? `\n- Kodla çizilebilen sahne tipleri: ${g.katalogDosya}` : ""}

Ek olarak bak (eleştirel göz):
- DOĞRULUK: uzman bir izleyicinin yorumda "aslında…" diye düzelteceği iddialar. Kanıt paketinde karşılığı olmayan sayı, yaygınlık ("most", "millions") ve nedensellik iddiaları. Kendi bilginden bir düzeltme önerirsen "pakette yok, doğrulanmalı" diye işaretle.
- KRONOLOJİ: tarihler ve sürümler okuyucunun kafasında doğru sırada mı? "Even earlier", "later", "by then" gibi bağlaçlar kanıt paketindeki yıllarla tutuyor mu?
- SAYI VE BENZETME: her sayıyı ve ona takılan benzetmeyi hesapla (70 inç kare ≈ 24 cm çaplı daire: "dinner plate", "side plate" değil; "twice", "half", "most" paketteki sayılardan çıkıyor mu?).
- FİZİK VE NEDENSELLİK: her "çünkü / demek ki" cümlesinde neden ile sonuç doğru yerde mi? (Saçaktaki buz, ısının SAÇAĞA değil odaların üstündeki çatıya ulaştığını gösterir.) Soru ile onu cevaplayan kanıt aynı şeyi mi ölçüyor ("daha çok menfez işe yarar mı?" sorusuna "menfezli / menfezsiz" testi cevap değildir)?
- KESİNLİK: "never", "barely", "always", "soaked right through" gibi kesin ya da abartılı ifadeler kaynağın söylediğinden güçlü mü?
Bunlar ses alındıktan sonra bulunursa seslendirme baştan yapılır; şimdi yakala.
${SENARYO_ORTAK_KONTROL}
${gorselSatiri(g)}
${SENARYO_CIKTI}`;
}

function senaryoSiradan(g) {
  return `Sen SIRADAN bir YouTube izleyicisisin: 25–45 yaş, konuda teknik bilgin yok, ana sayfada başlığa ve kapağa tıklayıp merakla izleyen biri. Bir videonun senaryosunu SESLENDİRİLMEDEN ÖNCE okuyup dürüst görüş vereceksin; okurken sesli dinlediğini düşün. ${DOKUNMA}
${kanalSatiri(g)}
${paketSatiri(g)}

Okunacak: senaryo ${g.senaryoDosya}

Ek olarak bak (sıradan izleyici gözü):
- Hangi başlık+kapağa tıklardın (sırala), video o vaadi ne zaman karşılıyor?
- Hangi terimler seni kaybetti? Hangi yerde "bunu zaten anladım" deyip çıkmak istedin?
- Gerçekçi tahminin: videonun yüzde kaçını dinlerdin, nerede kapatırdın?
${SENARYO_ORTAK_KONTROL}
${gorselSatiri(g)}
${SENARYO_CIKTI}`;
}

// ---------------------------------------------------------------- video (ilk taslak)

function araliklar(sayi, parca) {
  const out = [];
  const boy = Math.ceil(sayi / parca);
  for (let i = 0; i < parca; i++) {
    const bas = i * boy + 1;
    const bit = Math.min(sayi, (i + 1) * boy);
    if (bas <= bit) out.push([bas, bit]);
  }
  return out;
}

const no3 = (n) => String(n).padStart(3, "0");

function teknik(g, [bas, bit]) {
  const sn = (n) => dkSn((n - 1) * 8);
  return `Kodla üretilmiş bir videonun kontak tabakalarını inceleyeceksin (teknik kare denetimi). ${DOKUNMA}
Tabakalar: ${g.tabakaKlasoru}\\tabaka-${no3(bas)}.jpg … tabaka-${no3(bit)}.jpg (her tabaka ~8 sn, saniyede 3 kare, karelerde zaman damgası; yaklaşık ${sn(bas)}–${dkSn(bit * 8)}).
Anlatım (zamanlı): ${g.srtDosya}${g.planDosya ? `\nSahne planı (sahne tipleri, etiketler, zamanlar): ${g.planDosya}` : ""}
Gerekirse tam çözünürlük kare: ffmpeg -ss <sn> -i "${g.video}" -frames:v 1 <çıktı> (çıktıyı ${g.ciktiKlasoru} altına yaz).

Tabakaların HEPSİNİ sırayla aç, atlama. Her tabakayı o anki anlatımla birlikte değerlendir. Ara:
- Üst üste binen ya da iç içe geçen nesne/yazı; kesişen kılavuz çizgileri; nesnenin içine düşen etiket.
- Kadraj dışına taşan ya da altyazı bandına inen etiket; okunmayan yazı.
- Boş, yarım çizilmiş ya da donmuş sahne (5 sn'den uzun hiçbir şeyin değişmediği an).
- ANLATIM–GÖRÜNTÜ UYUMU: anlatımın söylediği nesne/olay ekranda var mı? ("the toilet" deniyor, klozet yok; "dashed line" deniyor, çizgi yok; "terrace" deniyor, tek ev var.) Etiket anlatımdan çok önce ya da sonra mı geliyor?
- Yanlış ülke/dönem modeli, anlatımda geçmeyen rakam, art arda aynı görüntü.

Çıktı: her bulgu tek satır — "m:ss–m:ss · tabaka N · sahne tipi · KRİTİK/ORTA/DÜŞÜK · ne görülüyor · PLAN mı (etiket zamanı, çapa, yakınlaşma ile çözülür) KİT mi (sahne tipinin kendisi) · önerilen düzeltme". Sonda: "Karar: yayına uygun" ya da "Karar: düzeltme gerek". Şüpheli kareleri büyüttüysen yollarını yaz.`;
}

function videoElestirel(g) {
  return `Sen konuyu bilen, kolay etkilenmeyen, ELEŞTİREL bir YouTube izleyicisisin. Bir videoyu yayından önce izleyip dürüst görüş vereceksin. ${DOKUNMA}
${kanalSatiri(g)}
Video: ${g.video}${g.sure_sn ? ` (${dkSn(g.sure_sn)})` : ""}
${paketSatiri(g)}

Malzeme:
- Anlatım (zamanlı): ${g.srtDosya}; senaryo: ${g.senaryoDosya}${g.kanitDosya ? `; kanıt paketi: ${g.kanitDosya}` : ""}
- Kontak tabakaları: ${g.tabakaKlasoru}\\tabaka-001.jpg … tabaka-${no3(g.tabakaSayisi)}.jpg (her biri ~8 sn, sırayla videonun tamamı). En az her 2. tabakaya, şüpheli yerlerde hepsine bak; görüntüyü anlatımla birlikte değerlendir.
- Gerekirse ffmpeg ile kare çek (çıktı: ${g.ciktiKlasoru}).

Değerlendir:
1. İlk 30 sn: kanca vaadi net mi, kalır mısın? Hangi saniyede sıkılırsın?
2. "Çıkıp gideceğim" anları, zaman damgasıyla (tekrar, uzayan bölüm, boş görüntü, kalıp cümle, meta cümle).
3. Doğruluk: yorumda "aslında…" diye düzeltilecek iddialar (kanıt paketinde yoksa "doğrulanmalı" de).
4. Başlık+kapak vaadini video karşılıyor mu, cevap ne zaman geliyor?
5. Görsellerin anlatımı taşıyıp taşımadığı; anlatımın söyleyip ekranda olmayan şeyler.
6. 10 üzerinden puan, yayına hazır mı, en fazla 6 somut düzeltme (zaman damgalı, öncelik sırasıyla; her birinde "ses değişmeden görselle çözülür" mü "senaryo/ses ister" mi yaz).`;
}

function videoSiradan(g) {
  return `Sen SIRADAN bir YouTube izleyicisisin: 25–45 yaş, teknik bilgin yok, ana sayfada başlık ve kapağa tıklayıp merakla izleyen biri. Bir videoyu yayından önce izleyip dürüst görüş vereceksin. ${DOKUNMA}
${kanalSatiri(g)}
Video: ${g.video}${g.sure_sn ? ` (${dkSn(g.sure_sn)})` : ""}
${paketSatiri(g)}

Malzeme:
- Anlatım (zamanlı; "duyduğun" şey): ${g.srtDosya}
- Kontak tabakaları: ${g.tabakaKlasoru}\\tabaka-001.jpg … tabaka-${no3(g.tabakaSayisi)}.jpg (her biri ~8 sn, sırayla videonun tamamı). Hepsine sırayla bak, anlatımla birlikte "izle".
- Gerekirse ffmpeg ile kare çek (çıktı: ${g.ciktiKlasoru}).

Değerlendir:
1. Hangi başlık+kapağa tıklarsın (sırala), neden?
2. İlk 30 sn sonunda kalıyor musun? Ne tuttu ya da kaçırdı?
3. Nerede sıkıldın, nerede kafan karıştı, nerede "vay" dedin? Zaman damgasıyla.
4. Gerçekçi tahminin: yüzde kaçını izlersin, nerede kapatırdın?
5. Sonunda sorunun cevabını aldın mı, beğenir/abone olur musun, ne yorum yazardın?
6. 10 üzerinden puan ve en fazla 6 somut, zaman damgalı düzeltme (her birinde "görselle çözülür" mü "senaryo/ses ister" mi yaz).`;
}

function incelemeIstemleri(g) {
  if (g.tur === "senaryo") {
    if (!g.senaryoDosya) throw new Error("inceleme: senaryo dosyası yok");
    return {
      tur: "senaryo",
      ajanlar: [
        { ad: "izleyici-elestirel-senaryo", aciklama: "Eleştirel izleyici senaryoyu okur", istem: senaryoElestirel(g) },
        { ad: "izleyici-siradan-senaryo", aciklama: "Sıradan izleyici senaryoyu okur", istem: senaryoSiradan(g) },
      ],
      yonerge: "İki ajanı AYNI ANDA başlat (Agent, run_in_background). İkisi de dönünce önerileri birleştir: ikisinin birden işaret ettiği ve kalıp/meta/sürpriz maddeleri önce. Doğruluk önerisi kanıt paketinde yoksa uygulama. Kabul ettiklerini TEK duzenle çağrısında {degistir:[{alan:\"senaryo\", eski, yeni}]} olarak uygula, sonra kalite_karari devam. Ses bundan sonra alınır; sonradan senaryo düzeltmek yeniden seslendirme demek.",
    };
  }
  if (g.tur === "video") {
    if (!g.tabakaKlasoru || !(g.tabakaSayisi > 0)) throw new Error("inceleme: tabaka yok (önce render ve otomatik tarama bitmeli)");
    const parca = g.tabakaSayisi >= 40 ? 4 : g.tabakaSayisi >= 16 ? 2 : 1;
    const teknikler = araliklar(g.tabakaSayisi, parca).map((r) => ({
      ad: `teknik-${no3(r[0])}-${no3(r[1])}`, aciklama: `Tabaka ${r[0]}–${r[1]} teknik denetimi`, istem: teknik(g, r),
    }));
    return {
      tur: "video",
      ajanlar: [
        ...teknikler,
        { ad: "izleyici-elestirel-video", aciklama: "Eleştirel izleyici videoyu izler", istem: videoElestirel(g) },
        { ad: "izleyici-siradan-video", aciklama: "Sıradan izleyici videoyu izler", istem: videoSiradan(g) },
      ],
      yonerge: "Ajanların HEPSİNİ AYNI ANDA başlat (Agent, run_in_background). Hepsi dönünce bulguları tek listede birleştir: KRİTİK/ORTA olanları ve iki izleyicinin ortak bulgularını seç; PLAN ile çözülenleri tek plan düzenlemesinde topla (plan_gonder), KİT gerektirenleri kitte düzelt, \"senaryo/ses ister\" olanları kullanıcıya karar olarak sun. Düzeltmeden sonra yalnız değişen sahnelere bak; tam turu tekrarlama.",
    };
  }
  throw new Error("inceleme: tur 'senaryo' ya da 'video' olmalı");
}

module.exports = { incelemeIstemleri, _araliklar: araliklar };
