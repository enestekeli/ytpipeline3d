// Senaryo ifade kuralları taraması (lib/ifade-tarama.js).
import { test, grup, esit, dogru } from "./yardimci.js";
import { kurallariAyikla, senaryoTara } from "../yt-extension/lib/ifade-tarama.js";

const PROMPT = [
  "Some intro line.",
  "NO BRIDGE SENTENCE. Do not announce a deeper layer. Banned anywhere in the first 3 minutes: \"That is the first layer\", \"There is a deeper one\", \"Let us start at the beginning\", \"Let us start with...\". Measured on this channel 2026-10-14: retention fell.",
  "THE FIRST 3 MINUTES ARE SCENE AND PEOPLE. Dictionary work waits until after minute 3 (about word 450): \"Hold on to that word\".",
  "- Recurring channel phrases are allowed once each per video: \"Sit with that.\", \"Hold on to that word.\", \"And maybe the part that stays with me most is this.\" \"Hold on to that word.\" only after minute 3.",
].join("\n");

// dolgu kelimeleri n ile başlar: farklı uzunluktaki dolgular aynı açılışla başlamasın (kalıp açılış denetimi)
const kelimeler = (n) => Array.from({ length: n }, (_, i) => "w" + (n + i)).join(" ");

export default async function ifadeTaramaTestleri() {
  grup("senaryo ifade kuralları — kanal promptundan okunur");

  await test("kurallar kanalın senaryo promptundan ayıklanır: köprü listesi (önekli), imzalar, 3. dakika sınırı", () => {
    const k = kurallariAyikla(PROMPT);
    esit(k.kelimeSiniri, 450);
    esit(k.kopru.map((x) => x.ifade), ["That is the first layer", "There is a deeper one", "Let us start at the beginning", "Let us start with"]);
    esit(k.kopru[3].onek, true);
    esit(k.imza.map((x) => x.ifade), ["Sit with that", "Hold on to that word", "And maybe the part that stays with me most is this"]);
    esit(k.imza.map((x) => x.sadeceSonra3), [false, true, false]);
    esit(kurallariAyikla("").kopru.length, 0, "kural yoksa boş");
  });

  await test("ilk 3 dakikada köprü cümlesi, iki kez imza, erken 'Hold on to that word' yakalanır; aynı yerde önek tekrar sayılmaz; kurala uygun metin temiz", () => {
    const k = kurallariAyikla(PROMPT);
    const kotu = "Let us start at the beginning. " + kelimeler(100) + " Hold on to that word. " + kelimeler(500)
      + " Sit with that. " + kelimeler(50) + " sit with that.";
    const b = senaryoTara(kotu, k);
    esit(b.map((x) => x.tur), ["kopru", "imza_erken", "imza_tekrar"], JSON.stringify(b.map((x) => x.mesaj)));
    dogru(/Let us start at the beginning/.test(b[0].mesaj) && !b.some((x) => x.ifade === "Let us start with"), "önek aynı yerde ikinci kez sayılmamalı");
    const iyi = "An old shepherd stands barefoot. " + kelimeler(600) + " Hold on to that word. " + kelimeler(100) + " Sit with that. Let us start with the law.";
    esit(senaryoTara(iyi, k), [], "3. dakikadan sonra köprü öneki ve tek imza serbest");
  });

  await test("kanal kuralı olmadan da: aynı kısa cümle tekrarı, kalıp açılış ve meta cümle yakalanır; çeşitli metin temiz", () => {
    const kotu = "The cord hangs from the ceiling. Here is the short answer. " + kelimeler(80)
      + ". Here is the short answer! " + kelimeler(40)
      + ". In a modern British house the switch sits outside. In a modern British house the wiring is new. In a modern British house the light is bright."
      + " One honest limit belongs here. The sources behind this video don't show a rule.";
    const b = senaryoTara(kotu, {});
    const turler = b.map((x) => x.tur);
    dogru(turler.includes("kalip_tekrar") && b.find((x) => x.tur === "kalip_tekrar").ifade === "here is the short answer", JSON.stringify(b.map((x) => x.mesaj)));
    dogru(turler.includes("kalip_acilis"), "kalıp açılış yakalanmalı");
    esit(turler.filter((t) => t === "meta").length, 2, "iki meta cümle");
    const iyi = "The cord hangs from the ceiling. Britain measured from the bather. America drew a line around the tub. "
      + "In short, the two codes started from different places. The answer arrives in two steps.";
    esit(senaryoTara(iyi, {}), [], "tekrar ve meta yoksa temiz");
  });

  await test("Studio dersleri: pafta duyurusu ve 'most people would say' her kanalda meta sayılır", () => {
    const b = senaryoTara("You pull the plug. Most people would say it saves pipe. Let's open the drawings. Five sheets, and one seam. The second sheet is a plan.", {});
    esit(b.filter((x) => x.tur === "meta").length, 4, JSON.stringify(b.map((x) => x.mesaj)));
  });

  await test("anlatım kuralları yalnız kanal açınca: madde no, çok rakam, erken rakam, kurum açılışı, kapanış köprüsü", () => {
    const ak = { rakam: true, madde: true, kurumAcilis: true, kapanisKopru: true, dakikaKelime: 178 };
    const kotu = "Out of 34,800 households, 9,400 lacked a toilet. That is 27 percent and 67.8 percent. "
      + "In 1940, a National Bureau of Standards report set the rule. " + kelimeler(200)
      + ". The rule sits in Article 404 of the code. " + kelimeler(200) + ". Next time, the next set of drawings goes upstairs.";
    const b = senaryoTara(kotu, { anlatim: ak });
    const t = b.map((x) => x.tur);
    for (const tur of ["cok_rakam", "erken_rakam", "kurum_acilis", "madde_no", "kapanis_kopru"]) dogru(t.includes(tur), tur + " yakalanmalı: " + JSON.stringify(b.map((x) => x.mesaj)));
    esit(senaryoTara(kotu, {}).filter((x) => ["cok_rakam", "erken_rakam", "kurum_acilis", "madde_no", "kapanis_kopru"].includes(x.tur)), [], "kural kapalıyken sessiz");
    const olcu = "In England in 1920, a room of 8 feet was enough. By 1952, ceilings fell to 7 feet 6 inches. The stud is 92 and 5 eighths inches. Old rooms ran 10 to 12 feet.";
    esit(senaryoTara(olcu, { anlatim: { rakam: true } }).filter((x) => x.tur === "cok_rakam"), [], "yıl + tek ölçü, karma ölçü ve aralık tek rakam");
    const iyi = "In 1951, far more homes lacked a bath than a toilet. The census counted 23,600 of them. "
      + "Builders put the bath upstairs, a government report advised in 1918. " + kelimeler(300) + ". Does yours have a basin?";
    esit(senaryoTara(iyi, { anlatim: ak }), [], "yıl rakam sayılmaz; iddia önce, kaynak sonda temiz: " + JSON.stringify(senaryoTara(iyi, { anlatim: ak }).map((x) => x.mesaj)));
  });
}
