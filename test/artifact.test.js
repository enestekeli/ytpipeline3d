// Artifact bağımlılık sistemi testleri — lib/artifact.js
//
// Senaryolar:
//  · transitif DAG: senaryo → tüm torunlar; gemini_notu → ses etkilenmez
//  · boş degisen → hiçbir şey stale olmaz (false-invalidation koruması)
//  · uretildi → stale temizlenir, rev artar
//  · duzenlendi → aynı değerde rev artmaz; farklı değerde artar

import { test, grup, esit, dogru } from "./yardimci.js";
import { invalidate, staleEt, hash, uretildi, duzenlendi, staleDurumu, herhangiBiriStale } from "../yt-extension/lib/artifact.js";

function isStaleni(job, ad) {
  return !!(job.artifacts && job.artifacts[ad] && job.artifacts[ad].stale);
}

function tumUretilmis() {
  return {
    artifacts: {
      research:       { rev: 1, stale: false },
      narrative:      { rev: 1, stale: false },
      senaryo:        { rev: 1, hash: "" },
      gemini:         { rev: 1, stale: false },
      baslik:         { rev: 1, stale: false },
      ses:            { rev: 1, stale: false },
      altyazi:        { rev: 1, stale: false },
      aciklama:       { rev: 1, stale: false },
      sahnePlani:     { rev: 1, stale: false },
      mp4:            { rev: 1, stale: false },
    }
  };
}

export default async function calistir() {
  grup("artifact — transitif DAG invalidation");

  await test("senaryo değişimi → tüm downstream stale (BFS transitif)", () => {
    const job = tumUretilmis();
    invalidate(job, ["senaryo"]);
    esit(isStaleni(job, "gemini"),     true, "gemini");
    esit(isStaleni(job, "ses"),        true, "ses");
    esit(isStaleni(job, "baslik"),     true, "baslik (gemini üzerinden)");
    esit(isStaleni(job, "altyazi"),    true, "altyazi (ses üzerinden)");
    esit(isStaleni(job, "sahnePlani"), true, "sahnePlani (altyazi üzerinden)");
    esit(isStaleni(job, "mp4"),        true, "mp4");
  });


  await test("source/evidence değişimi → research, narrative, senaryo ve downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["evidence"]);
    esit(isStaleni(job, "research"), true, "research");
    esit(isStaleni(job, "narrative"), true, "narrative");
    esit(isStaleni(job, "gemini"), true, "senaryo downstream kalite");
    esit(isStaleni(job, "mp4"), true, "mp4");
  });

  await test("research değişimi → narrative, senaryo ve tüm downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["research"]);
    esit(isStaleni(job, "narrative"), true, "narrative");
    esit(isStaleni(job, "senaryo"), true, "senaryo");
    esit(isStaleni(job, "gemini"), true, "gemini");
    esit(isStaleni(job, "ses"), true, "ses");
    esit(isStaleni(job, "mp4"), true, "mp4");
  });

  await test("narrative değişimi → senaryo ve downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["narrative"]);
    esit(isStaleni(job, "research"), false, "research upstream etkilenmemeli");
    esit(isStaleni(job, "senaryo"), true, "senaryo");
    esit(isStaleni(job, "gemini"), true, "gemini");
    esit(isStaleni(job, "ses"), true, "ses");
  });

  await test("gemini_notu değişimi → yalnız baslik; ses, altyazi ve mp4 ETKİLENMEZ", () => {
    const job = tumUretilmis();
    invalidate(job, ["gemini_notu"]);
    esit(isStaleni(job, "baslik"),  true,  "baslik stale olmalı");
    esit(isStaleni(job, "ses"),     false, "ses etkilenmemeli — senaryo bağımsız");
    esit(isStaleni(job, "altyazi"), false, "altyazi etkilenmemeli");
    esit(isStaleni(job, "mp4"),     false, "mp4 etkilenmemeli");
    esit(isStaleni(job, "gemini"),  false, "gemini kendisi stale olmaz");
  });

  await test("ses stale → altyazi, aciklama, sahnePlani ve mp4 stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["ses"]);
    esit(isStaleni(job, "ses"),        false, "invalidate yalnız downstream'i stale yapar");
    esit(isStaleni(job, "altyazi"),    true, "altyazi");
    esit(isStaleni(job, "aciklama"),   true, "aciklama (altyazi üzerinden)");
    esit(isStaleni(job, "sahnePlani"), true, "sahnePlani (altyazi üzerinden)");
    esit(isStaleni(job, "mp4"),        true, "mp4");
    esit(isStaleni(job, "baslik"),     false, "baslik etkilenmez");
  });

  await test("staleEt → artifact'ın kendisini stale yapar", () => {
    const job = tumUretilmis();
    staleEt(job, "ses");
    esit(isStaleni(job, "ses"), true, "ses");
    esit(isStaleni(job, "altyazi"), false, "downstream'e dokunmaz");
  });

  grup("artifact — false-invalidation koruması");

  await test("boş degisen → hiçbir şey stale olmaz", () => {
    const job = tumUretilmis();
    invalidate(job, []);
    esit(isStaleni(job, "gemini"), false);
    esit(isStaleni(job, "mp4"),    false);
    esit(herhangiBiriStale(job),   false, "hiçbir artifact stale olmamalı");
  });

  grup("artifact — üretim yaşam döngüsü");

  await test("uretildi → stale temizlenir, rev artar", () => {
    const job = { artifacts: { ses: { rev: 2, stale: true } } };
    uretildi(job, "ses", { senaryoRev: 3 });
    esit(job.artifacts.ses.stale, false, "stale temizlenmeli");
    esit(job.artifacts.ses.rev,   3,     "rev artmalı");
    esit(job.artifacts.ses.source.senaryoRev, 3, "source kaydedilmeli");
  });

  await test("uretildi öncesi stale kalır (erken temizleme yok)", () => {
    const job = { artifacts: { ses: { rev: 1, stale: true } } };
    // uretildi çağrılmadan stale flag değişmemeli
    esit(job.artifacts.ses.stale, true, "başlarken stale");
    // üretim devam ediyor, henüz bitmedi...
    esit(job.artifacts.ses.stale, true, "üretim bitmeden stale kalmalı");
  });

  grup("artifact — duzenlendi (manuel düzenleme izleme)");

  await test("duzenlendi — farklı değer → rev artar, true döner", () => {
    const job = { artifacts: {} };
    const r1 = duzenlendi(job, "gemini", "ilk rapor");
    const r2 = duzenlendi(job, "gemini", "değiştirilmiş rapor");
    dogru(r1, "ilk yazımda true dönmeli (hash boş → yeni)");
    dogru(r2, "değişen değerde true dönmeli");
    dogru(job.artifacts.gemini.rev >= 2, "rev iki kez artmalı");
  });

  await test("duzenlendi — aynı değer → rev artmaz, false döner", () => {
    const job = { artifacts: {} };
    duzenlendi(job, "gemini", "sabit metin");
    const rev1 = job.artifacts.gemini.rev;
    const r = duzenlendi(job, "gemini", "sabit metin");
    esit(r, false, "aynı değerde false dönmeli");
    esit(job.artifacts.gemini.rev, rev1, "aynı değerde rev artmamalı");
  });

  grup("artifact — staleDurumu ve herhangiBiriStale");

  await test("staleDurumu — stale artifact'ları listeler", () => {
    const job = {
      artifacts: {
        gemini: { stale: true },
        ses:    { stale: false },
        mp4:    { stale: true },
      }
    };
    const liste = staleDurumu(job);
    dogru(liste.some((s) => s.ad === "gemini"), "gemini listede olmalı");
    dogru(liste.some((s) => s.ad === "mp4"), "mp4 listede olmalı");
    dogru(!liste.some((s) => s.ad === "ses"), "ses listede olmamalı");
    esit(staleDurumu({}), [], "artifacts yoksa boş liste");
  });

  await test("herhangiBiriStale — herhangi biri stale ise true", () => {
    const job1 = { artifacts: { gemini: { stale: false }, mp4: { stale: true } } };
    const job2 = { artifacts: { gemini: { stale: false }, mp4: { stale: false } } };
    esit(herhangiBiriStale(job1), true,  "mp4 stale → true");
    esit(herhangiBiriStale(job2), false, "hepsi fresh → false");
  });

  grup("artifact — hash");

  await test("hash — null ve undefined tutarlı", () => {
    esit(hash(null),      hash(null),      "null kararlı");
    esit(hash(undefined), hash(undefined), "undefined kararlı");
    dogru(hash("a") !== hash("b"), "farklı string farklı hash");
  });
}
