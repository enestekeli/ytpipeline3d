// Nesne kütüphanesi + genel odaKesit sahnesi (pilot-animasyon/src/bina-kit/nesneler, oda-kesit.tsx).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import { derle } from "../pilot-animasyon/araclar/plan-derle.mjs";
import { sozlukOku, sozlukBirlestir, planDenetle } from "../pilot-animasyon/araclar/gorsel-denetim.mjs";
import { katalogGuncelle, KATALOG_YOLU } from "../pilot-animasyon/araclar/nesne-katalog.mjs";
import { odaKur, alanKur, hedefDenetle, yerlestir, odaOlcu } from "../pilot-animasyon/src/bina-kit/nesneler/yerlesim.mjs";
import { eksenCevir, modelKutusu, modelYerlesim } from "../pilot-animasyon/src/bina-kit/nesneler/gltf-olcu.mjs";
import { modelOku, parcalariCikar, glbYaz } from "../pilot-animasyon/araclar/model-hazirla.mjs";
import { tipSurumleri } from "../pilot-animasyon/araclar/kaynak-surum.mjs";
import { turPlani } from "../pilot-animasyon/araclar/kit-tur.mjs";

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
  grup("kit turu (video öncesi kit denetimi)");

  await test("tur her sahne tipini kapsar, kış/kulübe/yatak odası seçenekleri içinde; kurgu kuralları olmadan derlenir", () => {
    const tur = JSON.parse(fs.readFileSync(path.join(KOK, "pilot-animasyon", "araclar", "kit-tur.json"), "utf8")).sahneler;
    const sema = JSON.parse(fs.readFileSync(path.join(KIT, "katalog.sema.json"), "utf8"));
    const turTipleri = new Set(tur.map((s) => s.tip));
    esit(Object.keys(sema.tipler).filter((t) => !turTipleri.has(t)), [], "şemadaki her tipin turda en az bir sahnesi var (yeni tip eklenince kit-tur.json'a örnek ekle)");
    esit(new Set(tur.map((s) => s.ad)).size, tur.length, "sahne adları tekil");
    const metin = JSON.stringify(tur);
    for (const iz of ['"kar":true', '"buz":true', '"ev":"kulube"', '"oda":"yatak"', '"hazir":true']) dogru(metin.includes(iz), "turda yok: " + iz);
    const d = turPlani(tur);
    esit(d.ok, true, (d.hatalar || []).slice(0, 5).join(" | "));
    esit(d.plan.sahneler.length, tur.length);
    dogru(d.plan.sahneler.every((s) => (s.altyazi || []).length > 0), "her tur sahnesinde altyazı var (altyazı bandı denetlensin)");
    // kurgu kuralları yalnız turda atlanır: aynı taslak normal derlemede reddedilir
    const taslak = { baslik: "x", kalip: "olcek", sahneler: tur.slice(0, 6).map(({ ad, ...s }, i) => ({ ...s, birim: i })) };
    const zaman = { sure: 48, birimler: taslak.sahneler.map((_, i) => ({ bas: i * 8 + 0.1, bit: i * 8 + 7.6, metin: "Line " + i + "." })) };
    const normal = derle(kopya(taslak), zaman, {});
    dogru(!normal.ok && normal.hatalar.some((h) => /^(structure|variety):/.test(h)), "normal derleme iskelet/çeşitlilik kurallarını uygular");
    // şema hatası turda da hatadır
    const bozuk = kopya(tur); bozuk[0] = { ...bozuk[0], p: { ...bozuk[0].p, olmayanAlan: 1 } };
    dogru(!turPlani(bozuk).ok, "bilinmeyen alan turda da reddedilir");
  });

  grup("nesne kütüphanesi ve odaKesit");

  await test("katalog: her nesnenin yeri, kutusu, çapası ve kelimesi tutarlı; bileşeni kayıtlı", () => {
    const kayit = fs.readFileSync(path.join(KIT, "nesneler", "banyo.tsx"), "utf8") + fs.readFileSync(path.join(KIT, "nesneler", "index.ts"), "utf8");
    for (const [ad, n] of Object.entries(N)) {
      dogru(["zemin", "duvar", "tavan"].includes(n.yer), ad + ".yer");
      dogru(n.kutu.length === 6 && n.kutu[0] < n.kutu[1] && n.kutu[2] < n.kutu[3] && n.kutu[4] < n.kutu[5], ad + ".kutu");
      dogru(Object.keys(n.capalar).length > 0 && n.kelimeler.length > 0 && n.en && n.aciklama, ad + " çapa/kelime/ad");
      for (const k of n.kelimeler) esit(k, k.toLowerCase(), ad + " kelimeleri küçük harf");
      // GLTF nesnesi bileşensizdir: genel GltfNesne çizer (nesneler/gltf.tsx), çapa konumları katalogda
      if (n.kaynak) esit(Object.keys(n.capaKonum ?? {}).sort(), Object.keys(n.capalar).sort(), ad + " capaKonum = capalar");
      else dogru(new RegExp(`['"]?${ad}['"]?:\\s*\\{Bilesen`).test(kayit), ad + " bileşeni kayıtlı (nesneler/*.tsx)");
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

  // ---------------------------------------------------------------- 2. aşama: CC0 GLTF nesneleri
  const GLTF = Object.entries(N).filter(([, n]) => n.kaynak);
  const PILOT = path.join(KOK, "pilot-animasyon");

  await test("GLTF nesneleri: CC0 kaynak izi, sade GLB (doku/animasyon yok), üçgen bütçesi, model kutuyu dolduruyor", () => {
    dogru(GLTF.length >= 2, "en az iki CC0 model");
    for (const [ad, n] of GLTF) {
      const k = n.kaynak;
      esit(k.lisans, "CC0", ad);
      dogru(/^https:\/\//.test(k.url) && k.yazar && /^public\/modeller\/[a-z0-9-]+\.glb$/.test(k.gltf), ad + " kaynak alanları");
      dogru(!k.eksen || ["y", "z"].includes(k.eksen), ad + ".eksen");
      const dosya = path.join(PILOT, k.gltf);
      dogru(fs.existsSync(dosya), dosya);
      const { json } = modelOku(dosya);
      for (const alan of ["images", "textures", "samplers", "animations", "skins", "cameras", "extensionsUsed"]) esit(json[alan], undefined, `${ad}: ${alan} olmamalı`);
      const parcalar = parcalariCikar(modelOku(dosya));
      const ucgen = parcalar.reduce((s, p) => s + p.indeks.length / 3, 0);
      dogru(ucgen > 0 && ucgen <= 20000, `${ad}: ${ucgen} üçgen (bütçe 20k)`);
      // çizilen model = katalog kutusu: derleyicinin çakışma denetimi ile render aynı kutuyu görür
      const y = modelYerlesim(modelKutusu(parcalar.map((p) => p.konum), k), n.kutu, n.yer);
      dogru(y.dolu.every((d) => d >= 0.97 && d <= 1.0001), `${ad}: model kutuyu doldurmuyor ${JSON.stringify(y.dolu)} — kutuyu model-hazirla önerisine göre düzelt`);
      for (let i = 0; i < 6; i += 2) dogru(y.kutu[i] >= n.kutu[i] - 1e-6 && y.kutu[i + 1] <= n.kutu[i + 1] + 1e-6, `${ad}: model kutudan taşıyor ${JSON.stringify(y.kutu)}`);
      dogru(Math.abs(y.olcek - 1) < 0.05, `${ad}: ölçek ${y.olcek} — model gerçek ölçüde değil mi?`);
      for (const [c, v] of Object.entries(n.capaKonum)) dogru(v.every((q, i) => q >= n.kutu[2 * i] - 0.03 && q <= n.kutu[2 * i + 1] + 0.03), `${ad}.${c} kutunun yanında değil`);
    }
  });

  await test("GLTF yerleşimi: zemin tabanı y0'da, arkası duvardan 4 mm; tavan nesnesi tavanın altında; Z-yukarı çevrilir", () => {
    const bb = [-1, 1, -0.5, 0.5, -2, 2]; // 2 × 1 × 4 kutu, ortası başlangıçta
    const z = modelYerlesim(bb, [-0.5, 0.5, 0, 0.5, 0, 2.004], "zemin");
    dogru(yakin(z.kutu, [-0.5, 0.5, 0, 0.5, 0.004, 2.004], 1e-9), JSON.stringify(z.kutu));
    esit(z.dolu.map((d) => Math.round(d * 1000) / 1000), [1, 1, 1]);
    const t = modelYerlesim(bb, [-0.5, 0.5, -0.5, 0, -1, 1], "tavan");
    dogru(yakin(t.kutu.slice(2, 4), [-0.5, -0.004], 1e-9), "tavan: " + JSON.stringify(t.kutu));
    // orantısız kutu: tekdüze ölçek, boşluk 'dolu' ile görünür
    dogru(modelYerlesim(bb, [-1, 1, 0, 0.5, 0, 2.004], "zemin").dolu[0] < 0.6);
    dogru(yakin(eksenCevir(0, 0, 1, "z"), [0, 1, 0], 1e-12));
    dogru(yakin(eksenCevir(1, 0, 0, "y", 90), [0, 0, -1], 1e-12));
    dogru(yakin(modelKutusu([[0, 0, 0, 1, 2, 3]], { eksen: "z" }), [0, 1, 0, 3, -2, 0], 1e-12));
  });

  await test("model-hazirla: düğüm dönüşümü köşelere işlenir, sade GLB geri okunur; güvensiz yan dosya ve zorunlu eklenti reddedilir", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-gltf-"));
    try {
      // tek üçgen; düğüm 2 m yukarıda, 2 kat ölçekli
      const konum = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
      const indeks = new Uint16Array([0, 1, 2, 0]);
      const bin = Buffer.concat([Buffer.from(konum.buffer), Buffer.from(indeks.buffer)]);
      fs.writeFileSync(path.join(d, "m.bin"), bin);
      const gltf = (ek = {}) => ({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }],
        nodes: [{ name: "kok", translation: [0, 2, 0], scale: [2, 2, 2], mesh: 0 }],
        meshes: [{ name: "ucgen", primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
        materials: [{ name: "glass", pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        textures: [{ source: 0 }], images: [{ uri: "textures/x.jpg" }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }, { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }],
        buffers: [{ byteLength: bin.length, uri: "m.bin" }], ...ek });
      fs.writeFileSync(path.join(d, "a.gltf"), JSON.stringify(gltf()));
      const p = parcalariCikar(modelOku(path.join(d, "a.gltf")));
      esit(p.length, 1);
      esit(Array.from(p[0].konum), [0, 2, 0, 2, 2, 0, 0, 4, 0]);
      esit(p[0].malzeme, "glass");
      fs.writeFileSync(path.join(d, "b.glb"), glbYaz(p));
      const geri = modelOku(path.join(d, "b.glb"));
      esit(geri.json.images, undefined);
      esit(geri.json.materials, [{ name: "glass" }]);
      esit(Array.from(parcalariCikar(geri)[0].konum), [0, 2, 0, 2, 2, 0, 0, 4, 0]);
      const hata = (ek) => { fs.writeFileSync(path.join(d, "c.gltf"), JSON.stringify(gltf(ek))); try { modelOku(path.join(d, "c.gltf")); return ""; } catch (e) { return e.message; } };
      dogru(/güvenli bir yan dosya adı değil/.test(hata({ buffers: [{ byteLength: 42, uri: "../m.bin" }] })));
      dogru(/güvenli bir yan dosya adı değil/.test(hata({ buffers: [{ byteLength: 42, uri: "https://x.test/m.bin" }] })));
      dogru(/zorunlu eklenti/.test(hata({ extensionsRequired: ["KHR_draco_mesh_compression"] })));
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  await test("önbellek anahtarı: GLTF nesnesi kullanabilen tip .glb dosyalarını da özetler, diğerleri özetlemez", () => {
    const s = tipSurumleri(PILOT);
    for (const [, n] of GLTF) dogru(s.dosyalar.odaKesit.includes(n.kaynak.gltf), "odaKesit kapanışında " + n.kaynak.gltf);
    dogru(s.dosyalar.odaKesit.includes("src/bina-kit/nesneler/gltf.tsx"));
    dogru(!s.dosyalar.banyoElektrik.some((d) => d.endsWith(".glb")), "banyoElektrik model kullanmaz");
  });

  await test("kış: kar/buz yalnız beşik çatı ve kulübede; kulübe abKiyas'ta; kesit çatı çapaları çatı levhasının altında", () => {
    const taslak = ornek("taslak.json"), zaman = ornek("zamanlama.json");
    const sahne = (p) => { const t = kopya(taslak); t.sahneler[5] = { ...t.sahneler[5], tip: "abKiyas", p }; return derle(t, zaman, {}); };
    const iyi = sahne({ sol: { ev: "besik", baslik: "House", t: 0.3, kar: true, buz: true }, sag: { ev: "kulube", baslik: "Shed", t: "b13+0.5", kar: true }, tDeger: "b15" });
    esit(iyi.ok, true, iyi.hatalar.join(" | "));
    const kotu = sahne({ sol: { ev: "kirma", baslik: "House", t: 0.3, kar: true }, sag: { ev: "kulube", baslik: "Shed", t: "b13+0.5" }, tDeger: "b15" });
    dogru(!kotu.ok && kotu.hatalar.some((h) => /snow and ice.*only on "besik".*"kirma" has none/.test(h)), kotu.hatalar.join(" | "));
    const sema = JSON.parse(fs.readFileSync(path.join(KIT, "katalog.sema.json"), "utf8"));
    // çatı çizgisi y = 6.2 + (3.6 - |x|) * 0.4; çapa çatı tahtasının altında (levhanın içinde değil) ve kesit yüzüne yakın
    for (const ad of ["cati-sol", "cati-sag", "mahya", "sacak-ucu-sol", "sacak-ucu-sag"]) {
      const [x, y, z] = sema.capalar.kesit[ad];
      dogru(y < 6.2 + (3.6 - Math.abs(x)) * 0.4 - 0.05 && z > -1, ad + " çatı tahtasının altında, önde: " + JSON.stringify([x, y, z]));
    }
  });
}
