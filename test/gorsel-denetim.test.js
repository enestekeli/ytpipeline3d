// Anlatım–görsel sözlüğü (pilot-animasyon/araclar/gorsel-denetim.mjs + gorsel-sozluk.json).
import { test, grup, esit, dogru } from "./yardimci.js";
import { sozlukOku, planDenetle, senaryoDenetle, sahneGosterir, gecenKelime } from "../pilot-animasyon/araclar/gorsel-denetim.mjs";

const SOZLUK = {
  nesneler: [
    { ad: "terrace", kelimeler: ["terrace", "row houses"], gosteren: ["abKiyas:ev=teras"] },
    { ad: "floor plan", kelimeler: ["the plan"], gosteren: ["banyoElektrik:plan", "parselPlan"] },
    { ad: "toilet", kelimeler: ["toilet"], gosteren: ["banyoElektrik"] },
  ],
  cizilemez: [{ ad: "steam", kelimeler: ["steam"], not: "buhar yok" }],
};
const birimler = (metinler) => metinler.map((metin) => ({ metin }));

export default async function gorselDenetimTestleri() {
  grup("anlatım–görsel sözlüğü");

  await test("kelime sınırı: 'tub' 'bathtub' içinde, 'cord' 'record' içinde eşleşmez; çok kelimeli ifade eşleşir", () => {
    esit(gecenKelime("a record of the bathtub", ["tub", "cord"]), null);
    esit(gecenKelime("Look at the plan here", ["the plan"]), "the plan");
    dogru(sahneGosterir({ tip: "abKiyas", p: { sol: { ev: "teras" } } }, "abKiyas:ev=teras"), "derindeki ev=teras bulunmalı");
    dogru(!sahneGosterir({ tip: "abKiyas", p: { sol: { ev: "besik" } } }, "abKiyas:ev=teras"));
    dogru(sahneGosterir({ tip: "banyoElektrik", p: { plan: { t: 0 } } }, "banyoElektrik:plan"));
    dogru(!sahneGosterir({ tip: "banyoElektrik", p: {} }, "banyoElektrik:plan"));
  });

  await test("plan: hiçbir sahnenin çizmediği nesne, seçeneği kapalı sahne ve çizilemeyen şey uyarılır; doğru plan temiz", () => {
    const b = birimler(["You step out of the steam.", "On the left a British terrace.", "Look at the plan.", "The toilet sits by the wall."]);
    const kotu = [
      { tip: "banyoElektrik", birim: 0, p: {} },
      { tip: "abKiyas", birim: 1, p: { sol: { ev: "besik" } } },
      { tip: "banyoElektrik", birim: 2, p: {} },
    ];
    const u = planDenetle(SOZLUK, kotu, b);
    dogru(u.some((x) => /sahneler\[1\] \(abKiyas, b1\) says "terrace".*set ev: teras/.test(x)), JSON.stringify(u));
    // hiçbir sahnenin çizmediği ve yerel öneri de çıkmayan nesne: genel uyarı
    const g = planDenetle(SOZLUK, [{ tip: "vurguSira", birim: 0, p: {} }, { tip: "belge", birim: 1, p: {} }], birimler(["Intro.", "A row of terrace houses."]));
    dogru(g.some((x) => /no scene draws terrace/.test(x)), JSON.stringify(g));
    dogru(u.some((x) => /sahneler\[2\] \(banyoElektrik, b2\) says "the plan".*set plan/.test(x)), JSON.stringify(u));
    dogru(u.some((x) => /"steam".*cannot draw steam/.test(x)), JSON.stringify(u));
    dogru(!u.some((x) => /toilet/.test(x)), "klozeti çizen sahne var: uyarı olmamalı");
    const iyi = [
      { tip: "banyoElektrik", birim: 0, p: {} },
      { tip: "abKiyas", birim: 1, p: { sol: { ev: "teras" } } },
      { tip: "banyoElektrik", birim: 2, p: { plan: { t: 0.2 } } },
    ];
    esit(planDenetle(SOZLUK, iyi, birimler(["A quiet bathroom.", "On the left a British terrace.", "Look at the plan.", "The toilet sits by the wall."])), []);
  });

  await test("senaryo: anlatılan nesneler ve çizilemeyenler listelenir; kanalın gerçek sözlüğü yüklenir", () => {
    const r = senaryoDenetle(SOZLUK, "Steam fills the room. The toilet and the plan.");
    esit(r.nesneler.map((n) => n.ad), ["floor plan", "toilet"]);
    esit(r.cizilemez.map((c) => c.kelime), ["steam"]);
    const gercek = sozlukOku();
    dogru(gercek.nesneler.length >= 10 && gercek.cizilemez.length >= 2, "pilot-animasyon/araclar/gorsel-sozluk.json okunmalı");
    for (const n of gercek.nesneler) dogru(n.ad && n.kelimeler.length && n.gosteren.length, "her girdinin adı, kelimesi ve çizeni olmalı: " + JSON.stringify(n));
  });
}
