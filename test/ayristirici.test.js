// Ayrıştırıcı testleri — ÜRETİM KODUNU import eder (lib/parsers.js).
// Önceden mantık buraya kopyalanmıştı; üretim kodu değişince testler yeşil kalabiliyordu.

import { test, grup, esit, dogru } from "./yardimci.js";
import {
  vttToSrt,
  srtCueSayisi,
  srtCuelerAyistir,
  kelimeZamanlariSrtden,
  mikroSrtToNormalSrt,
  yapisikKelimeleriAyir,
  aciklamaTutarlilik,
  bolumleriOtur,
  metniParcala,
  srtBirlestir,
  kelimeZamanlariKaydir,
  baslikOnerileriAyristir
} from "../yt-extension/lib/parsers.js";

export default async function calistir() {
  grup("başlık etiketleri — kanal dili bağımsızlığı");

  // "_DE" bir DİL değil ALAN ADI: "kanalın dilindeki başlık". Kanal Almanca dışına
  // çıkınca etiket yanıltıcı oluyordu. Promptlar artık _KANAL kullanıyor ama operatörün
  // Prompt Merkezi'nde kayıtlı ESKİ şablonları hâlâ _DE yazıyor olabilir; ikisi de
  // ayrıştırılmazsa başlık önerileri sessizce boş gelir.
  await test("_KANAL ve _DE etiketlerinin ikisi de ayrıştırılır", () => {
    const blok = (etiket) => `### ONERI_1 ###
KAYNAK: test
BASLIK_${etiket}: Kanal dilindeki başlık
BASLIK_EN: English title
KAPAK1_${etiket}: Kapak bir
KAPAK1_EN: Cover one
### BITIS ###`;
    for (const etiket of ["KANAL", "DE"]) {
      const r = baslikOnerileriAyristir(blok(etiket));
      dogru(r.length === 1, etiket + ": tek öneri çıkmalı, çıkan " + r.length);
      esit(r[0].baslikDe, "Kanal dilindeki başlık", etiket + ": başlık");
      esit(r[0].baslikEn, "English title", etiket + ": İngilizce başlık");
      esit(r[0].kapaklar[0].de, "Kapak bir", etiket + ": kapak");
    }
  });

  grup("vtt → srt dönüşümü");

  await test("nokta ayraçlı zaman virgüle çevrilir", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nMerhaba\n");
    dogru(srt.includes("00:00:01,000 --> 00:00:02,000"), "SRT virgül kullanmalı");
    dogru(srt.startsWith("1\n"), "cue numarası olmalı");
  });

  await test("hizalama ekleri temizlenir", () => {
    dogru(!vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start position:10%\nMetin\n").includes("align"));
  });

  await test("metinsiz cue atlanır, numaralar sıralı kalır", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n\n\n00:00:03.000 --> 00:00:04.000\nVar\n");
    esit(srtCueSayisi(srt), 1, "yalnızca dolu cue sayılmalı");
  });

  await test("boş VTT boş string döner (yanlışlıkla 'geçerli' sayılmasın)", () => {
    esit(vttToSrt("WEBVTT\n\n"), "");
    esit(vttToSrt(""), "");
    esit(srtCueSayisi(""), 0);
  });

  await test("SRT input passthrough normalize edilir", () => {
    const srt = vttToSrt("1\n00:00:00.000 --> 00:00:00.476\nMerhaba\n\n2\n00:00:00.476 --> 00:00:01.115\ndünya.\n\n");
    esit(srtCueSayisi(srt), 2);
    dogru(srt.includes("00:00:00,476"), "noktalı SRT virgüle normalize edilmeli");
  });

  await test("mikro-SRT kelime_zamanlari üretir", () => {
    const srt = "1\n00:00:00,000 --> 00:00:00,476\nMerhaba\n\n2\n00:00:00,476 --> 00:00:01,115\ndünya.\n\n";
    const kz = kelimeZamanlariSrtden(srt);
    esit(kz.length, 2);
    esit(kz[0].text, "Merhaba");
    esit(kz[0].start, 0);
    esit(kz[0].end, 0.476);
    esit(kz[1].text, "dünya.");
  });

  await test("mikro-SRT'de yapışık kelimeler senaryoya göre ayrılır; senaryoda ardışık geçmeyen bölünme yapılmaz", () => {
    // GenAIPro 2026-10-15: "them.And", "Judahhas" tek cue'da geldi; çapa eşleşmesi kaçıyordu.
    const srt = "1\n00:00:00,000 --> 00:00:01,000\nrecognized\n\n2\n00:00:01,000 --> 00:00:02,000\nthem.And\n\n3\n00:00:02,000 --> 00:00:03,000\nJudahhas\n\n4\n00:00:03,000 --> 00:00:04,000\nanother\n\n";
    const r = yapisikKelimeleriAyir(srt, "He recognized them. And then Judah has another goat.");
    esit(r.ayrilan, 2);
    const c = srtCuelerAyistir(r.srt);
    esit(c.map((x) => x.metin), ["recognized", "them.", "And", "Judah", "has", "another"]);
    esit(c[1].end, c[2].start, "bölünen cue zamanı boşluksuz devredilmeli");
    dogru(c[3].end > 2 && c[3].end < 3, "süre harf oranına göre paylaşılmalı: " + c[3].end);
    // "another" senaryoda tek kelime olarak var → dokunulmaz; "a"+"nother" uydurulmaz.
    esit(yapisikKelimeleriAyir(srt, "another thing").ayrilan, 0);
    esit(yapisikKelimeleriAyir(srt, "").srt, srt, "senaryo yoksa SRT olduğu gibi kalır");
  });

  await test("açıklama ↔ senaryo: senaryoda geçmeyen sayı ve ayet yakalanır, ayet rakamları sayı sayılmaz", () => {
    const senaryo = "In Hebrew, know now is just 2 words. Genesis 37:26 and 27. Twenty years of silence.";
    const r = aciklamaTutarlilik("four words are carried home. Genesis 37:26. See 2 Corinthians 1:22 and twenty years.", senaryo);
    esit(r.sayilar, [4], "'four' senaryoda yok; 2, 20 ve 37 var");
    esit(r.ayetler, ["1:22"]);
    esit(aciklamaTutarlilik("Two words. Genesis 37:26.", senaryo), { sayilar: [], ayetler: [] });
    // Senaryo ayeti yazıyla söyler ("chapter 13, verse 5"); açıklama "13:5" yazar → uyarı YOK (2026-10-18 yanlış alarm).
    const sozlu = "Open your Bible to Judges, chapter 13, verse 5. Then verse 24. Genesis chapter 6 verses 5 to 8. Lucas, capítulo 15, versículo 22.";
    esit(aciklamaTutarlilik("See Judges 13:5, Genesis 6:5 and 6:8, Luke 15:22.", sozlu).ayetler, []);
    esit(aciklamaTutarlilik("See Judges 13:7.", sozlu).ayetler, ["13:7"], "söylenmeyen ayet yine yakalanmalı");
    // Sayı kelimeleri kanal diline göre: İngilizce "once" (bir kez) İspanyolca 11 değildir.
    esit(aciklamaTutarlilik("He said it once.", senaryo, "English").sayilar, []);
    esit(aciklamaTutarlilik("Lo dijo once veces.", "Lo dijo dos veces.", "Spanish (neutral Latin American)").sayilar, [11]);
    // 2026-10-22: yazıyla söylenen ayet ("chapter one, verse ten", "the sixth chapter … verse 5") ve
    // açıklamadaki çeviri/telif satırı (Reina-Valera 1960, © 1988) yanlış alarm veriyordu.
    esit(aciklamaTutarlilik("See Hebrews 1:10.", "Hebrews chapter one, verse ten says it.", "English").ayetler, []);
    esit(aciklamaTutarlilik("Genesis 6:5", "In the sixth chapter of Genesis, at verse 5, the text says.", "English").ayetler, []);
    esit(aciklamaTutarlilik("Todas las citas son de la Reina-Valera 1960.\nRenovado © Sociedades Bíblicas Unidas, 1988.", "Jonás oró.", "Spanish").sayilar, []);
    esit(aciklamaTutarlilik("See Judges 13:7.", "Judges chapter 13, verse 5.", "English").ayetler, ["13:7"], "söylenmeyen ayet yine yakalanır");
    // 2026-10-26 ES: senaryo 8:20'yi anıp 21. ayeti okumaya devam ediyor; bölüm ayetsiz de anılıyor;
    // aralığın ortası da senaryoda.
    const es = "Génesis capítulo 8, versículo 20 dice que lo primero que hace Noé es un altar. Génesis capítulo 9 la escuchaba con todo ese peso.";
    esit(aciklamaTutarlilik("Génesis 8:21 y Génesis 9:16.", es, "Spanish").ayetler, [], "komşu ayet ve ayetsiz bölüm");
    esit(aciklamaTutarlilik("Génesis 8:23.", es, "Spanish").ayetler, ["8:23"], "iki ayet öte yine yakalanır");
    esit(aciklamaTutarlilik("Genesis 6:6.", "Genesis chapter 6 verses 5 to 8.", "English").ayetler, [], "aralığın ortası");
  });

  await test("bölüm zamanı damganın düştüğü paragrafın başına GERİ çekilir; geçiş paragrafı öncelikli, kanal çağrısı atlanır, sıra korunur", () => {
    // 2026-10-21 ölçümü: ilk sürüm damgayı ileri, bir sonraki paragrafa atlatıyordu (12 bölümün 6'sı).
    const senaryo = [
      "Mark tells the storm on the lake. Jesus sleeps in the stern of the boat.",   // 0.0 sn
      "If this detail is new to you, send it to someone today.",                     // 7.5 sn (kanal çağrısı)
      "Now come back to Joppa. Jonah ran down to the port.",                         // 13.5 sn (geçiş)
      "He boarded a ship bound for Tarshish and paid the fare.",                     // 19.0 sn
      "The lesson is simple and old.",                                               // 24.5 sn
    ].join("\n\n");
    const kz = senaryo.replace(/\n+/g, " ").split(/\s+/).map((w, i) => ({ text: w, start: i * 0.5, end: i * 0.5 + 0.45 }));
    // Damga 00:21 (Tarshish paragrafının içinde) → 15 sn içindeki geçiş paragrafı 00:13.
    // Damga 00:26: geçiş paragrafını önceki bölüm aldı → kendi paragrafı 00:24.
    const r = bolumleriOtur("00:00 The storm\n00:21 Jonah's ship\n00:26 The lesson", senaryo, [], kz);
    esit(r.bolumler, "00:00 The storm\n00:13 Jonah's ship\n00:24 The lesson");
    esit(r.kaydirmalar.map((k) => k.neden), ["geçiş", "paragraf"]);
    // Doğru damga yerinde kalır (paragraf 13.5'te, damga 00:13).
    esit(bolumleriOtur("00:00 A\n00:13 B", senaryo, [], kz).duzeltme, 0);
    // Kanal çağrısı paragrafı bölüm başı olmaz.
    dogru(!/00:07/.test(bolumleriOtur("00:00 A\n00:09 B", senaryo, [], kz).bolumler), "kanal çağrısı paragrafına oturmamalı");
    // Uzakta aday yoksa ya da veri yoksa dokunulmaz.
    esit(bolumleriOtur("00:00 A\n01:30 B", senaryo, [], kz).bolumler, "00:00 A\n01:30 B");
    esit(bolumleriOtur("00:00 A", senaryo, [], kz).duzeltme, 0);
    esit(bolumleriOtur("00:00 A\n00:21 B", "", [], kz).duzeltme, 0);
    esit(aciklamaTutarlilik("Elf Jünger.", "Zwölf Jünger.", "Almanca").sayilar, [11]);
    esit(aciklamaTutarlilik("", senaryo), { sayilar: [], ayetler: [] });
  });

  await test("metniParcala: paragraf sınırından ≤ azami parçalar; dev paragraf cümleden bölünür; metin kaybolmaz", () => {
    const p = Array.from({ length: 12 }, (_, i) => (`Paragraf ${i + 1}. ` + "Kelime kelime kelime. ".repeat(30)).trim()).join("\n\n");
    const parcalar = metniParcala(p, 2000);
    dogru(parcalar.length >= 4, "parça sayısı: " + parcalar.length);
    dogru(parcalar.every((x) => x.length <= 2000), "hiçbir parça sınırı aşmamalı");
    esit(parcalar.join("\n\n"), p, "birleşince metin aynı olmalı");
    dogru(parcalar.every((x) => /^Paragraf \d+\./.test(x)), "parçalar paragraf başından başlamalı");
    const dev = "Cümle bir. ".repeat(400).trim();
    const d = metniParcala(dev, 1000);
    dogru(d.length > 1 && d.every((x) => x.length <= 1000 && /\.$/.test(x)), "dev paragraf cümle sınırından bölünmeli");
    esit(d.join(" "), dev);
    esit(metniParcala("kısa", 9000), ["kısa"]);
    esit(metniParcala("", 9000), []);
  });

  await test("srtBirlestir ve kelimeZamanlariKaydir: ofsetle kaydırır, yeniden numaralar", () => {
    const a = "1\n00:00:00,000 --> 00:00:01,000\nbir\n\n2\n00:00:01,000 --> 00:00:02,500\niki\n\n";
    const b = "1\n00:00:00,000 --> 00:00:00,800\nüç\n\n";
    const c = srtCuelerAyistir(srtBirlestir([{ srt: a, offset: 0 }, { srt: b, offset: 2.731 }]));
    esit(c.length, 3);
    esit(c[2].metin, "üç");
    esit(c[2].start, 2.731);
    esit(c[2].end, 3.531);
    dogru(srtBirlestir([{ srt: a }, { srt: b, offset: 2.731 }]).startsWith("1\n00:00:00,000"), "numaralar 1'den");
    esit(kelimeZamanlariKaydir([{ text: "x", start: 0.5, end: 0.9 }], 10), [{ text: "x", start: 10.5, end: 10.9 }]);
  });

  await test("mikro-SRT normal phrase SRT'ye birleştirilir", () => {
    const mikro = "1\n00:00:00,000 --> 00:00:00,476\nMerhaba\n\n2\n00:00:00,476 --> 00:00:01,115\ndünya.\n\n";
    const normal = mikroSrtToNormalSrt(mikro);
    esit(srtCueSayisi(normal), 1);
    const cueler = srtCuelerAyistir(normal);
    esit(cueler[0].metin, "Merhaba dünya.");
    esit(cueler[0].start, 0);
    esit(cueler[0].end, 1.115);
  });

  grup("altyazı — srtCuelerAyistir");

  const ornek3Srt =
    "1\n00:00:00,000 --> 00:00:10,000\nBirinci cümle.\n\n" +
    "2\n00:00:10,500 --> 00:00:25,000\nİkinci cümle.\n\n" +
    "3\n00:00:25,500 --> 00:00:45,000\nÜçüncü cümle.\n";

  await test("zaman ve metin doğru ayrıştırılır", () => {
    const cueler = srtCuelerAyistir(ornek3Srt);
    esit(cueler.length, 3, "3 cue olmalı");
    dogru(Math.abs(cueler[0].start - 0) < 0.01, "cue0.start = 0");
    dogru(Math.abs(cueler[0].end - 10) < 0.01, "cue0.end = 10");
    esit(cueler[0].metin, "Birinci cümle.", "metin doğru olmalı");
    dogru(Math.abs(cueler[2].end - 45) < 0.01, "cue2.end = 45");
  });

  await test("boş SRT boş dizi döner", () => {
    esit(srtCuelerAyistir("").length, 0);
    esit(srtCuelerAyistir(null).length, 0);
  });

  await test("HTML etiketleri metinden temizlenir", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\n<i>İtalik</i> metin\n";
    esit(srtCuelerAyistir(srt)[0].metin, "İtalik metin");
  });

  grup("başlık önerileri — baslikOnerileriAyristir");

  const oneriBlok = (n, kaynak) =>
`###ONERI_${n}###
KAYNAK: ${kaynak}
BASLIK_DE: Almanca baslik ${n}
BASLIK_EN: English title ${n}
KAPAK1_DE: Kapak bir ${n}
KAPAK1_EN: Cover one ${n}
KAPAK2_DE: Kapak iki ${n}
KAPAK2_EN: Cover two ${n}`;

  await test("20 öneri tam olarak ayrıştırılır", () => {
    const metin = Array.from({ length: 20 }, (_, i) => oneriBlok(i + 1, i < 10 ? "PROJE" : "OZGUN")).join("\n") + "\n###BITIS###";
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 20, "20 oneri cikmali");
    esit(o[0].baslikDe, "Almanca baslik 1");
    esit(o[0].baslikEn, "English title 1");
    esit(o[0].kapaklar.length, 2, "iki kapak olmali");
    esit(o[0].kapaklar[1].de, "Kapak iki 1");
    esit(o[0].kapaklar[1].en, "Cover two 1");
  });

  await test("KAYNAK alanı proje/ozgun olarak normalize edilir", () => {
    const metin = [oneriBlok(1, "PROJE"), oneriBlok(2, "OZGUN"), oneriBlok(3, "ÖZGÜN")].join("\n") + "\n###BITIS###";
    const o = baslikOnerileriAyristir(metin);
    esit(o[0].kaynak, "proje");
    esit(o[1].kaynak, "ozgun");
    esit(o[2].kaynak, "ozgun", "Turkce karakterli OZGUN de tanınmali");
  });

  await test("tek kapak verilmişse ikincisi düşer, patlamaz", () => {
    const metin = `###ONERI_1###
KAYNAK: PROJE
BASLIK_DE: Tek kapakli baslik
BASLIK_EN: Single cover title
KAPAK1_DE: Sadece bir
KAPAK1_EN: Only one
###BITIS###`;
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 1);
    esit(o[0].kapaklar.length, 1, "bos kapak elenmeli");
  });

  await test("BASLIK_DE yoksa blok atlanır", () => {
    const metin = `###ONERI_1###
KAYNAK: PROJE
BASLIK_EN: only english
###ONERI_2###
KAYNAK: PROJE
BASLIK_DE: Gecerli baslik
###BITIS###`;
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 1, "basliksiz blok atlanmali");
    esit(o[0].baslikDe, "Gecerli baslik");
  });

  await test("başlığın kendi tırnağı ve baştaki sayı korunur, yalnız sargı atılır", () => {
    const tek = (baslik, kapak = "KAPAK") => baslikOnerileriAyristir(`###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ${baslik}
KAPAK1_KANAL: ${kapak}
###BITIS###`)[0];
    esit(tek('"Fe" No Es "Creer" — La Palabra Hebrea que lo Cambia Todo').baslikDe, '"Fe" No Es "Creer" — La Palabra Hebrea que lo Cambia Todo');
    esit(tek('"Tu Esperanza No Será Cortada": Por Qué la Biblia Habla de una Cuerda').baslikDe, '"Tu Esperanza No Será Cortada": Por Qué la Biblia Habla de una Cuerda');
    esit(tek('Lo Que Significa "Los Que Esperan a Jehová"').baslikDe, 'Lo Que Significa "Los Que Esperan a Jehová"');
    esit(tek("40 Años en el Desierto. ¿Por Qué?").baslikDe, "40 Años en el Desierto. ¿Por Qué?");
    esit(tek("Baslik", "13 CARTAS DE PABLO").kapaklar[0].de, "13 CARTAS DE PABLO");
    esit(tek('"Why Did Aaron\'s Rod Grow ALMONDS?"').baslikDe, "Why Did Aaron's Rod Grow ALMONDS?", "saran tırnak atılmalı");
    esit(tek("“Why a ROOSTER?”").baslikDe, "Why a ROOSTER?", "tipografik sargı atılmalı");
    esit(tek("1. Numarali baslik").baslikDe, "Numarali baslik", "liste numarası atılmalı");
    esit(tek("- Madde imli baslik").baslikDe, "Madde imli baslik");
  });

  await test("biçim tutmazsa düz satırlardan kurtarma yapılır", () => {
    const metin = ["1. Bu yeterince uzun bir baslik satiri", "2. Ikinci yeterince uzun baslik satiri", "kisa"].join("\n");
    const o = baslikOnerileriAyristir(metin);
    dogru(o.length >= 2, "yedek yoldan baslik kurtarilmali, bulundu: " + o.length);
    dogru(o.every((x) => !/^\d+\./.test(x.baslikDe)), "numara onekleri temizlenmeli");
    dogru(o.every((x) => x.kapaklar.length === 0), "yedek yolda kapak gelmez");
  });

  await test("tamamen alakasız metin → boş dizi (çağıran hata fırlatır)", () => {
    esit(baslikOnerileriAyristir("kisa").length, 0);
    esit(baslikOnerileriAyristir("").length, 0);
  });
}
