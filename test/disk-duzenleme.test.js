// Claude Code → uzantı düzenleme kanalı: duzenle.json biçim çözücüsü + helper dosya işlemleri.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
import { duzenlemeyiCoz } from "../yt-extension/lib/disk-duzenleme.js";

const require = createRequire(import.meta.url);
const kanal = require("../ffmpeg-helper/kanal.js");

const JOB = {
  senaryo: "Birinci cümle burada. İkinci cümle burada. Son cümle.",
  gorsel_promptlar: ["p1", "p2", "p3"],
  gorsel_capalar: ["c1", "c2", "c3"],
};

export default async function calistir() {
  grup("disk-düzenleme — duzenle.json çözücü");

  await test("gorsel_ice_aktar: aralık ve ad biçimi çözülür, geçersiz numara ve yol reddedilir", () => {
    const r = duzenlemeyiCoz({ gorsel_ice_aktar: "1-2" }, JOB);
    dogru(r.ok, r.hata);
    esit(r.iceAktar, [{ idx: 0 }, { idx: 1 }]);
    esit(Object.keys(r.degisiklikler).length, 0, "yalnız içe aktarma metin alanına dokunmaz");
    const r2 = duzenlemeyiCoz({ gorsel_ice_aktar: { "3": "kare3.png" } }, JOB);
    esit(r2.iceAktar, [{ idx: 2, ad: "kare3.png" }]);
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: "1-4" }, JOB).ok, "aralık dışı numara");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: "1,1" }, JOB).ok, "çift numara");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: { "1": "../x.jpg" } }, JOB).ok, "klasör dışına çıkan ad");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: { "1": "x.gif" } }, JOB).ok, "görsel olmayan uzantı");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: "1" }, { senaryo: "x" }).ok, "promptsuz işte içe aktarma reddedilir");
  });

  await test("ice-aktar: kare numarasıyla dosya bulunur, klasör dışı ve belirsiz ad reddedilir", () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-ice-"));
    const d = path.join(kok, "kanallar", "deneme", "isler", "2026-11-06_is", "ice-aktar");
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "001.jpg"), Buffer.from([1, 2, 3]));
    fs.writeFileSync(path.join(d, "2 - sahne.png"), Buffer.from([4]));
    fs.writeFileSync(path.join(d, "3.jpg"), Buffer.from([5]));
    fs.writeFileSync(path.join(d, "03.png"), Buffer.from([6]));
    const a = kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 1 });
    esit(a.ad, "001.jpg"); esit(a.mime, "image/jpeg"); esit(Buffer.from(a.base64, "base64").length, 3);
    esit(kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 2 }).mime, "image/png");
    let hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 3 }); } catch (e) { hata = e.message; }
    dogru(/birden fazla/.test(hata), "aynı numaralı iki dosya belirsiz sayılmalı: " + hata);
    hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { ad: "../../x.jpg" }); } catch (e) { hata = e.message; }
    dogru(/geçersiz/.test(hata), "klasör dışı ad reddedilmeli");
    hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 9 }); } catch (e) { hata = e.message; }
    dogru(/dosya yok/.test(hata), "olmayan kare");
    fs.rmSync(kok, { recursive: true, force: true });
  });

  await test("parça değiştirme tam bir kez geçen metinde çalışır; bulunamaz ya da tekrar ederse reddedilir", () => {
    const r = duzenlemeyiCoz({ degistir: [{ alan: "senaryo", eski: "İkinci cümle", yeni: "Düzeltilmiş cümle" }] }, JOB);
    dogru(r.ok, r.hata);
    esit(r.degisiklikler.senaryo, "Birinci cümle burada. Düzeltilmiş cümle burada. Son cümle.");
    const yok = duzenlemeyiCoz({ degistir: [{ eski: "olmayan", yeni: "x" }] }, JOB);
    dogru(!yok.ok && /bulunamadı/.test(yok.hata), yok.hata);
    const coklu = duzenlemeyiCoz({ degistir: [{ eski: "burada", yeni: "x" }] }, JOB);
    dogru(!coklu.ok && /birden fazla/.test(coklu.hata), coklu.hata);
  });

  await test("ardışık parça değişiklikleri birbirinin üstüne uygulanır", () => {
    const r = duzenlemeyiCoz({ degistir: [
      { eski: "Birinci", yeni: "İlk" },
      { eski: "İlk cümle", yeni: "Açılış cümlesi" },
    ] }, JOB);
    dogru(r.ok, r.hata);
    dogru(r.degisiklikler.senaryo.startsWith("Açılış cümlesi burada."), r.degisiklikler.senaryo);
  });

  await test("fail-closed: tanınmayan alan (görsel prompt alanları dahil), yanlış tür, boş düzenleme reddedilir", () => {
    dogru(!duzenlemeyiCoz({ durum: "TAMAM" }, JOB).ok, "durum gibi sistem alanı yazılamamalı");
    for (const alan of ["gorsel_promptlar", "gorsel_capalar"]) {
      const r = duzenlemeyiCoz({ [alan]: ["a", "b", "c"] }, JOB);
      dogru(!r.ok && /tanınmayan alan/.test(r.hata), alan + " artık düzenlenemez: " + r.hata);
    }
    dogru(!duzenlemeyiCoz({ promptlari_hazir: true }, JOB).ok, "promptlari_hazir tam liste olmadan reddedilir");
    dogru(!duzenlemeyiCoz({ senaryo: 42 }, JOB).ok);
    dogru(!duzenlemeyiCoz([], JOB).ok);
    dogru(/düzenlenecek bir şey yok/.test(duzenlemeyiCoz({ not: "yalnız not" }, JOB).hata));
  });

  await test("bayat_isaretleme: false kabul edilir ve çözüme taşınır; varsayılan bayat işaretler", () => {
    const r = duzenlemeyiCoz({ baslik: "Yeni", bayat_isaretleme: false }, JOB);
    dogru(r.ok, r.hata);
    esit(r.bayatIsaretleme, false);
    esit(duzenlemeyiCoz({ baslik: "Yeni" }, JOB).bayatIsaretleme, true);
    dogru(!duzenlemeyiCoz({ bayat_isaretleme: false }, JOB).ok, "tek başına bayat_isaretleme düzenleme değildir");
  });

  await test("tam alan değerleri ve baslik_paketleri dizisi kabul edilir", () => {
    const r = duzenlemeyiCoz({ baslik: "Yeni Başlık", baslik_paketleri: [{ baslik: "A" }] }, JOB);
    dogru(r.ok, r.hata);
    esit(r.degisiklikler.baslik, "Yeni Başlık");
    esit(r.degisiklikler.baslik_paketleri, [{ baslik: "A" }]);
    dogru(!duzenlemeyiCoz({ baslik_paketleri: "x" }, JOB).ok, "baslik_paketleri dizi olmalı");
  });

  grup("disk-düzenleme — helper dosya işlemleri");

  const kokKur = () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-duz-"));
    fs.mkdirSync(path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is"), { recursive: true });
    fs.mkdirSync(path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bos-is"), { recursive: true });
    return kok;
  };

  await test("yalnız duzenle.json bulunan iş klasörleri listelenir; bozuk JSON hata olarak döner", () => {
    const kok = kokKur();
    const klasor = path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "﻿" + JSON.stringify({ baslik: "x" }), "utf8");
    let l = kanal.duzenlemeleriListele(kok, "kanal-a");
    esit(l.length, 1);
    esit([l[0].is, l[0].icerik], ["2026-10-03_bir-is", { baslik: "x" }], "BOM'lu dosya da okunmalı");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "{ bozuk", "utf8");
    l = kanal.duzenlemeleriListele(kok, "kanal-a");
    dogru(/geçerli JSON değil/.test(l[0].hata), l[0].hata);
    esit(kanal.duzenlemeleriListele(kok, "yok-kanal"), []);
  });

  await test("sonuç bildirimi dosyayı damgalı adla saklar; arada değişmiş dosyaya dokunmaz", () => {
    const kok = kokKur();
    const klasor = path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "{}", "utf8");
    const [d] = kanal.duzenlemeleriListele(kok, "kanal-a");
    esit(kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "ok", d.mtimeMs - 5000), null,
      "okunduktan sonra yeniden yazılmış dosya arşivlenmemeli");
    const ad = kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "görsel 2", d.mtimeMs);
    dogru(/^duzenle\.uygulandi-\d{8}-\d{6}\.json$/.test(ad), ad);
    dogru(!fs.existsSync(path.join(klasor, "duzenle.json")), "işlenen dosya yerinde kalmamalı");
    esit(fs.readFileSync(path.join(klasor, ad.replace(/\.json$/, ".sonuc.txt")), "utf8").trim(), "görsel 2");
    esit(kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "x", null), null, "dosya yoksa null");
    let hata = null;
    try { kanal.duzenlemeSonucuYaz(kok, "kanal-a", "../kacis", "uygulandi", "x", null); } catch (e) { hata = e; }
    dogru(hata, "yol kaçışı reddedilmeli");
  });
}
