// Nesne kütüphanesi + genel odaKesit sahnesi (pilot-animasyon/src/bina-kit/nesneler, oda-kesit.tsx).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import { derle } from "../pilot-animasyon/araclar/plan-derle.mjs";
import { sozlukOku, sozlukBirlestir, planDenetle } from "../pilot-animasyon/araclar/gorsel-denetim.mjs";
import { katalogGuncelle, KATALOG_YOLU } from "../pilot-animasyon/araclar/nesne-katalog.mjs";
import { odaKur, alanKur, hedefDenetle, yerlestir, odaOlcu } from "../pilot-animasyon/src/bina-kit/nesneler/yerlesim.mjs";

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT = path.join(KOK, "pilot-animasyon", "src", "bina-kit");
const KATALOG = JSON.parse(fs.readFileSync(path.join(KIT, "nesneler", "nesneler.json"), "utf8"));
const N = KATALOG.nesneler;
const ornek = (ad) => JSON.parse(fs.readFileSync(path.join(KOK, "pilot-animasyon", "araclar", "ornek", ad), "utf8"));
const kopya = (x) => JSON.parse(JSON.stringify(x));
const yakin = (a, b, tol = 0.021) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

// Çekme ip videosundaki İngiliz banyosu (BanyoElektrik'in sabit yerleşimi), kütüphaneyle
const UK = () => ({ nesneler: [
  { nesne: "kuvet", duvar: "arka", hiza: "sag" }, { nesne: "lavabo", duvar: "arka", x: -0.95 },
  { nesne: "ayna", duvar: "arka", x: -0.95, bugu: true }, { nesne: "klozet", duvar: "sol", z: 0.97 },
  { nesne: "tavan-lambasi", duvar: "tavan", x: 0, z: 1.12 }, { nesne: "cekme-ip", duvar: "tavan", x: -1.1, z: 1.77 },
] });

export default async function nesneTestleri() {
  grup("nesne kütüphanesi ve odaKesit");

  await test("katalog: her nesnenin yeri, kutusu, çapası ve kelimesi tutarlı; bileşeni kayıtlı", () => {
    const kayit = fs.readFileSync(path.join(KIT, "nesneler", "banyo.tsx"), "utf8") + fs.readFileSync(path.join(KIT, "nesneler", "index.ts"), "utf8");
    for (const [ad, n] of Object.entries(N)) {
      dogru(["zemin", "duvar", "tavan"].includes(n.yer), ad + ".yer");
      dogru(n.kutu.length === 6 && n.kutu[0] < n.kutu[1] && n.kutu[2] < n.kutu[3] && n.kutu[4] < n.kutu[5], ad + ".kutu");
      dogru(Object.keys(n.capalar).length > 0 && n.kelimeler.length > 0 && n.en && n.aciklama, ad + " çapa/kelime/ad");
      for (const k of n.kelimeler) esit(k, k.toLowerCase(), ad + " kelimeleri küçük harf");
      dogru(new RegExp(`['"]?${ad}['"]?:\\s*\\{Bilesen`).test(kayit), ad + " bileşeni kayıtlı (nesneler/*.tsx)");
    }
  });

  await test("KATALOG.md'nin nesne tablosu nesneler.json'dan üretilmiş ve güncel; odaKesit anlatılıyor", () => {
    const md = fs.readFileSync(KATALOG_YOLU, "utf8");
    esit(katalogGuncelle(md, KATALOG) === md, true, "node pilot-animasyon/araclar/nesne-katalog.mjs --yaz");
    dogru(/^\| `odaKesit` \| 5 \|/m.test(md));
    for (const ad of Object.keys(N)) dogru(md.includes("`" + ad + "`"), ad + " katalogda");
  });

  await test("yerleşim: banyo kütüphaneyle kurulunca eski BanyoElektrik ölçüleri çıkar (küvet köşede, bölgeler, kapı)", () => {
    const oda = odaKur(UK(), N);
    esit(oda.hatalar, []);
    const kuvet = oda.nesneler.find((n) => n.id === "kuvet");
    // eski: x -0.3..1.416, z -2.416..-1.67, h 0.55 (musluk 0.75)
    dogru(yakin([kuvet.kutu[0], kuvet.kutu[1], kuvet.kutu[4], kuvet.kutu[5]], [-0.3, 1.416, -2.416, -1.67]), JSON.stringify(kuvet.kutu));
    const b0 = alanKur({ nesne: "kuvet", kip: "ic" }, oda), b1 = alanKur({ nesne: "kuvet", kip: "ust" }, oda), b2 = alanKur({ nesne: "kuvet", kip: "cevre" }, oda);
    dogru(yakin(b0.kutular[0], [-0.22, 1.336, 0.11, 0.54, -2.336, -1.75]), "bölge 0: " + JSON.stringify(b0.kutular[0]));
    dogru(yakin(b1.kutular[0], [-0.3, 1.416, 0.556, 2.25, -2.416, -1.67]), "bölge 1: " + JSON.stringify(b1.kutular[0]));
    esit(b2.kutular.length, 2, "bölge 2: ön ve sol şerit (sağ ve arka duvara dayalı)");
    dogru(yakin(b2.kutular[0], [-0.9, 1.416, 0.006, 2.25, -1.666, -1.07]), "bölge 2 ön: " + JSON.stringify(b2.kutular[0]));
    const k = odaOlcu({}).kapi;
    dogru(yakin([k.u0, k.u1, k.h], [1.32, 2.22, 2.05]), "kapı eski yerinde: " + JSON.stringify(k));
    const ip = yerlestir(N["cekme-ip"], { nesne: "cekme-ip", duvar: "tavan", x: -1.1, z: 1.77 }, odaOlcu({}));
    dogru(yakin([ip.kutu[2], ip.kutu[3]], [1.01, 2.5]), "ip tavandan 1,05 m'ye sarkar: " + JSON.stringify(ip.kutu));
  });

  await test("yerleşim denetimi: üst üste binen, duvardan taşan, kapıya duran nesne ve yanlış duvar reddedilir", () => {
    const hata = (o) => odaKur(o, N).hatalar.join(" | ");
    dogru(/"lavabo" and "klozet" overlap/.test(hata({ nesneler: [{ nesne: "lavabo", duvar: "arka", x: -1.0 }, { nesne: "klozet", duvar: "arka", x: -0.9 }] })));
    dogru(/sticks out through the side wall/.test(hata({ nesneler: [{ nesne: "kuvet", duvar: "arka", x: 1.0 }] })));
    dogru(/door opening on the sol wall/.test(hata({ nesneler: [{ nesne: "duvar-dugmesi", duvar: "sol", z: 1.8 }] })));
    dogru(/hangs from the ceiling/.test(hata({ nesneler: [{ nesne: "tavan-lambasi", duvar: "arka" }] })));
    dogru(/has no field "bugu"/.test(hata({ nesneler: [{ nesne: "kuvet", bugu: true }] })));
    dogru(/two objects named "ayna"/.test(hata({ nesneler: [{ nesne: "ayna", x: -0.5 }, { nesne: "ayna", x: 0.6 }] })));
    esit(hata({ nesneler: [{ nesne: "ayna", x: -0.5 }, { nesne: "ayna", id: "ayna2", x: 0.6 }] }), "");
    const oda = odaKur(UK(), N);
    esit(hedefDenetle("cekme-ip.ip-ucu", oda, {}), null);
    dogru(/no anchor "yok"/.test(hedefDenetle("kuvet.yok", oda, {})));
    dogru(/no object "gfci-priz"/.test(hedefDenetle("gfci-priz", oda, {})));
    dogru(/no alanlar\[1\]/.test(hedefDenetle("alan1", oda, { alanlar: [{}] })));
  });

  await test("derleyici: odaKesit taslağı derlenir; nesne adı katalogdan, hedefler ve olay sırası denetlenir", () => {
    const taslak = ornek("taslak.json"), zaman = ornek("zamanlama.json");
    const t = kopya(taslak);
    t.sahneler[5] = { ...t.sahneler[5], tip: "odaKesit", p: { odalar: [UK()], isik: [{ t: "b12+0.5" }],
      alanlar: [{ t: "b13", nesne: "kuvet", kip: "ic" }],
      etiketler: [{ t: "b12+1", n: "cekme-ip.ip", metin: "Pull cord" }, { t: "b13+0.3", n: "alan0", metin: "Zone 0" }],
      yakin: [{ t: "b12+0.5", n: "cekme-ip.ip-ucu", olcek: 0.4 }, { t: "b14", n: "genel" }] } };
    const r = derle(kopya(t), zaman, {});
    esit(r.ok, true, r.hatalar.join(" | "));
    esit(r.plan.sahneler[5].p.odalar[0].nesneler[2].bugu, true);
    const boz = (fn) => { const x = kopya(t); fn(x.sahneler[5].p); const d = derle(x, zaman, {}); esit(d.ok, false); return d.hatalar.join(" | "); };
    dogru(/nesne: .*not allowed; use one of kuvet \| lavabo/.test(boz((p) => { p.odalar[0].nesneler[0].nesne = "jakuzi"; })));
    dogru(/"cekme-ip\.yok" — "cekme-ip" has no anchor "yok"/.test(boz((p) => { p.etiketler[0].n = "cekme-ip.yok"; })));
    dogru(/label comes before alan0 appears/.test(boz((p) => { p.etiketler[1].t = "b12"; })));
    dogru(/overlap/.test(boz((p) => { p.odalar[0].nesneler.push({ nesne: "klozet", duvar: "arka", x: 0.6 }); })));
    dogru(/ipUcu: 0\.2 is below the minimum 0\.6/.test(boz((p) => { p.odalar[0].nesneler[5].ipUcu = 0.2; })));
    dogru(/kapi: expected false/.test(boz((p) => { p.odalar[0].kapi = "sol"; })));
    dogru(/the window overlaps the door/.test(boz((p) => { p.odalar[0].pencere = { duvar: "sol", z: 1.7 }; })));
  });

  await test("sözlük: nesnelerin kelimeleri elle yazılan sözlükle birleşir; odaKesit nesneyi gösterince uyarı kalkar", () => {
    const s = sozlukOku();
    const toilet = s.nesneler.find((n) => n.ad === "toilet");
    dogru(toilet.gosteren.includes("odaKesit:nesne=klozet") && toilet.gosteren.includes("banyoElektrik"), JSON.stringify(toilet));
    dogru(s.nesneler.find((n) => n.ad === "fogged mirror").gosteren.includes("odaKesit:bugu=true"));
    dogru(s.nesneler.some((n) => n.ad === "shaver socket" && n.gosteren.includes("odaKesit:nesne=tiras-prizi")), "elde olmayan nesne yeni girdi olur");
    const b = [{ metin: "A small bathroom." }, { metin: "The toilet sits by the wall." }];
    const ile = [{ tip: "odaKesit", birim: 0, p: { odalar: [{ nesneler: [{ nesne: "klozet" }] }] } }, { tip: "odaKesit", birim: 1, p: { odalar: [{ nesneler: [{ nesne: "klozet" }] }] } }];
    esit(planDenetle(s, ile, b).filter((u) => /toilet/.test(u)), []);
    const yok = [{ tip: "odaKesit", birim: 0, p: { odalar: [{ nesneler: [] }] } }, { tip: "odaKesit", birim: 1, p: { odalar: [{ nesneler: [{ nesne: "kuvet" }] }] } }];
    dogru(planDenetle(s, yok, b).some((u) => /says "toilet".*add \{"nesne": "klozet"\}/.test(u)), JSON.stringify(planDenetle(s, yok, b)));
    // birleştirme saf: el sözlüğü değişmez
    const el = { nesneler: [{ ad: "sink", kelimeler: ["sink"], gosteren: ["tesisatKesit"] }], cizilemez: [] };
    const bir = sozlukBirlestir(el, { nesneler: { lavabo: { en: "sink", kelimeler: ["basin"] } } });
    esit(el.nesneler[0].gosteren, ["tesisatKesit"]);
    esit(bir.nesneler[0], { ad: "sink", kelimeler: ["sink", "basin"], gosteren: ["tesisatKesit", "odaKesit:nesne=lavabo"] });
  });
}
