// Genel 2B detay paftası (pilot-animasyon/src/bina-kit/detay-pafta.tsx, detay/geometri.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import { derle } from "../pilot-animasyon/araclar/plan-derle.mjs";
import { sozlukOku, planDenetle } from "../pilot-animasyon/araclar/gorsel-denetim.mjs";
import { detayDenetle, ALANLAR, TURLER, capalar, hedefCoz, yolNoktasi, ALTYAZI_UST, BIRIM } from "../pilot-animasyon/src/bina-kit/detay/geometri.mjs";

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT = path.join(KOK, "pilot-animasyon", "src", "bina-kit");
const SEMA = JSON.parse(fs.readFileSync(path.join(KIT, "katalog.sema.json"), "utf8"));
const kopya = (x) => JSON.parse(JSON.stringify(x));

// Çekme ip videosunun GFCI sahnesi (kacakDetay) yalnız ilkellerle
const KACAK = () => ({
  baslik: "The guard inside the outlet",
  ogeler: [
    { tur: "kutu", id: "cihaz", x: 8.85, y: 16.15, g: 30.73, h: 23.44, kesikli: true, renk: "grafitAcik", kalinlik: 2.4 },
    { tur: "yazi", x: 24.22, y: 14.58, metin: "GFCI", stil: "mono", boy: 34 },
    { tur: "kablo", id: "faz-giris", yol: [[4.69, 22.4], [13.54, 22.4]], renk: "faz" },
    { tur: "kontak", id: "k-faz", a: [13.54, 22.4], b: [17.71, 22.4], renk: "faz", ac: 11.75 },
    { tur: "kablo", id: "faz", yol: [[17.71, 22.4], [77.08, 22.4]], renk: "faz" },
    { tur: "kablo", id: "notr-giris", yol: [[4.69, 33.33], [13.54, 33.33]], renk: "notr" },
    { tur: "kontak", id: "k-notr", a: [13.54, 33.33], b: [17.71, 33.33], renk: "notr", ac: 11.75 },
    { tur: "kablo", id: "notr", yol: [[17.71, 33.33], [77.08, 33.33]], renk: "notr" },
    { tur: "halka", id: "halka", x: 29.17, y: 27.87, rx: 2.4, ry: 8.59, kalinlik: 13, vurgu: { t: 10.15, bitis: 11.92 } },
    { tur: "kutu", id: "yuk", x: 77.08, y: 19.27, g: 12.5, h: 17.19, kose: 0.94, dolgu: "kagitKoyu", metin: "Appliance" },
    { tur: "akis", kablo: "faz", renk: "faz", adet: 7, kontak: "k-faz" },
    { tur: "akis", kablo: "notr", renk: "notr", adet: 7, geri: true, kontak: "k-notr", seyrel: { t: 9.75, adet: 4 } },
    { tur: "kablo", id: "kacak", t: 9.75, yol: [[83.33, 36.46], [83.33, 46.35]], renk: "hata", kalinlik: 6, kesikli: true },
    { tur: "kutu", id: "boru", t: 9.75, x: 76.04, y: 38.28, g: 14.58, h: 2.6, kose: 1.3, renk: "su", kalinlik: 5 },
    { tur: "toprak", id: "toprak", t: 9.75, x: 83.33, y: 46.35 },
    { tur: "akis", t: 9.75, kablo: "kacak", renk: "hata", adet: 2, hiz: 6.25, kontak: "k-faz" },
    { tur: "yazi", t: 9.75, bitis: 11.75, x: 29.17, y: 41.2, metin: "Leak through a wet hand", stil: "vurgu" },
    { tur: "yazi", t: 11.75, x: 29.17, y: 41.2, metin: "Power cut", stil: "vurgu" },
  ],
  etiketler: [
    { t: 4.6, n: "k-faz", metin: "TEST / RESET", bitis: 18, yon: "ust" },
    { t: 8.2, n: "halka.ust", metin: "Sensing ring", yon: "ust" },
  ],
});

export default async function detayPaftaTestleri() {
  grup("detayPafta (genel 2B detay paftası)");

  await test("şemanın öğe alanları geometri modülündeki ilkellerin birleşimi; tipler aynı", () => {
    const alanlar = SEMA.tipler.detayPafta.p.ogeler.oge.alanlar;
    esit(Object.keys(alanlar).sort(), [...ALANLAR].sort());
    esit(alanlar.tur.secenek.sort(), Object.keys(TURLER).sort());
  });

  await test("kaçak akım şeması ilkellerle temiz: binme yok, yazı altyazı bandının üstünde", () => {
    const r = detayDenetle(KACAK());
    esit(r.hatalar, []);
    esit(r.uyarilar, []);
  });

  await test("üst üste binen gövde, çerçeveye binen yazı, çizgi üstündeki yazı reddedilir; iç içe ve sırayla gelen serbest", () => {
    const p = KACAK();
    p.ogeler.push({ tur: "kutu", id: "fazla", x: 35, y: 30, g: 10, h: 5 }); // cihaz kutusunun kenarını keser
    dogru(detayDenetle(p).hatalar.some((h) => /cihaz.*fazla.*overlap/.test(h)), "kısmi binme");
    const p2 = KACAK();
    p2.ogeler.push({ tur: "vida", id: "v", x: 12, y: 19 }); // tamamen cihazın içinde
    esit(detayDenetle(p2).hatalar, []);
    const p3 = KACAK();
    p3.ogeler.push({ tur: "yazi", x: 50, y: 22.4, metin: "on the wire" });
    dogru(detayDenetle(p3).hatalar.some((h) => /sits on the line/.test(h)), "yazı kabloyu kesiyor");
    const p4 = KACAK();
    p4.ogeler[17].t = 11.5; // "Power cut", önceki yazı bitmeden aynı yerde
    dogru(detayDenetle(p4).hatalar.some((h) => /texts .* overlap/.test(h)), "aynı anda aynı yerde iki yazı");
  });

  await test("yazı altyazı bandına ve antet köşesine inmez; kutu yazısı sığmazsa hata", () => {
    const p = KACAK();
    p.ogeler[16].y = 42.5;
    dogru(detayDenetle(p).hatalar.some((h) => /subtitle band/.test(h)));
    esit(Math.round(ALTYAZI_UST * BIRIM), 822);
    const p2 = KACAK();
    p2.ogeler.push({ tur: "yazi", x: 2, y: 3, metin: "Corner", hiza: "sol" });
    dogru(detayDenetle(p2).hatalar.some((h) => /section strip/.test(h)));
    const p3 = KACAK();
    p3.ogeler[9].metin = "A very long appliance name";
    dogru(detayDenetle(p3).hatalar.some((h) => /does not fit inside the box/.test(h)));
  });

  await test("başvurular ve alanlar: bilinmeyen hedef, yanlış tür, ilkelde olmayan alan, zorunlu alan", () => {
    const p = KACAK();
    p.etiketler.push({ t: 1, n: "yok", metin: "x" }, { t: 1, n: "halka.uc", metin: "y" }, { t: 1, n: "kacak", metin: "erken" });
    p.ogeler.push({ tur: "akis", kablo: "k-faz" }, { tur: "kablo", yol: [[1, 1], [2, 2]], rx: 3 }, { tur: "halka", x: 60, y: 10 });
    const h = detayDenetle(p).hatalar.join("\n");
    dogru(/no item has id "yok"/.test(h) && /no anchor "uc"/.test(h) && /before "kacak" appears/.test(h), h);
    dogru(/"k-faz" is not the id of a kablo/.test(h) && /\.rx: does not apply to kablo/.test(h) && /\.rx: required for halka/.test(h), h);
  });

  await test("çapalar ve yol: kontak merkezi, halka üstü, kablonun ortası", () => {
    const o = KACAK().ogeler;
    esit(hedefCoz("k-faz", o).nokta, [15.625, 22.4]);
    esit(hedefCoz("halka.ust", o).nokta, [29.17, 27.87 - 8.59]);
    esit(capalar(o[4]).orta.map((v) => Math.round(v * 1000) / 1000), [47.395, 22.4]);
    esit(yolNoktasi([[0, 0], [10, 0], [10, 10]], 15), [10, 5]);
  });

  await test("derleyici: zaman çözülür, denetim hata verir, eski tipler değişmeden derlenir", () => {
    const zaman = { sure: 34, birimler: [
      { bas: 0.5, bit: 6, metin: "Inside the outlet." }, { bas: 6, bit: 12, metin: "The contacts open." },
      { bas: 12, bit: 20, metin: "The power stops." }, { bas: 20, bit: 27, metin: "In Britain it sits in the consumer unit." },
      { bas: 27, bit: 33, metin: "Done." }] };
    const p = KACAK();
    p.ogeler[3].ac = "b1+5.75";
    const taslak = { baslik: "T", kalip: "zaman", sahneler: [
      { birim: 0, tip: "detayPafta", p },
      { birim: 3, tip: "kacakDetay", p: { cihaz: "rcd", yuk: "Bathroom", acma: { t: "b3+2" } } },
      { birim: 4, tip: "asBuilt", p: {} },
    ] };
    const r = derle(kopya(taslak), zaman, {});
    esit(r.hatalar.filter((h) => /^sahneler\[[01]\]/.test(h)), []);
    const bozuk = kopya(taslak);
    bozuk.sahneler[0].p.ogeler.push({ tur: "kutu", x: 35, y: 30, g: 10, h: 5 });
    const h = derle(bozuk, zaman, {}).hatalar;
    dogru(h.some((x) => /^sahneler\[0\]\.p\.ogeler\[0\] \(kutu "cihaz"\) and ogeler\[18\]/.test(x)), h.join(" | "));
    if (r.ok) {
      const ac = r.plan.sahneler[0].p.ogeler[3].ac;
      dogru(Math.abs(ac - 11.75) < 0.6, "b1+5.75 sahne içi saniyeye çözülür: " + ac);
    }
  });

  await test("sözlük: kontak, vida, halka, toprak, kesikli hat detayPafta ile gösterilir", () => {
    const s = sozlukOku();
    const sahne = { tip: "detayPafta", birim: 0, p: KACAK() };
    const u = planDenetle(s, [sahne], [{ metin: "The sensing ring sees the leak to earth on the dashed line; the contacts open." }]);
    esit(u, []);
    const bos = planDenetle(s, [{ tip: "detayPafta", birim: 0, p: { ogeler: [{ tur: "kutu", x: 1, y: 1, g: 2, h: 2 }] } }], [{ metin: "The sensing ring and the terminal screw." }]);
    dogru(bos.some((x) => /sensing ring/.test(x)) && bos.some((x) => /terminal screw/.test(x)), bos.join("\n"));
  });
}
