// lib/ayarlar.js testleri. Bu birleştirme, Ayarlar sekmesindeki "Kaydet"in Prompt Merkezi'nde
// düzenlenmiş şablonları silmesini engelleyen tek savunma — geri dönüşü olmayan bir veri kaybıydı.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";
import { birlestir, kanalUygula } from "../yt-extension/lib/ayarlar.js";
import * as promptlar from "../yt-extension/lib/promptlar.js";
// Varsayılan dili testte SABİT yazmak, kanal değiştiğinde testi kırar ve "tek kaynak"
// ilkesinin kendisini deler. Test, format.js neyse onu doğrular.
import { VARSAYILAN as FORMAT_VARSAYILAN } from "../yt-extension/lib/format.js";
import * as format from "../yt-extension/lib/format.js";

export default async function calistir() {
  grup("promptlar — kanal düzeyi yer tutucular");

  // TAŞINABİLİRLİK: başka bir kanala/dile geçerken 13 ayrı prompt'u elle düzenlemek
  // hataya açıktı. Dil kanalın kimliği; merkezden dolduruluyor.
  await test("dil ayarı promptlara MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: { dil: "İspanyolca" } } });
    const p = await promptlar.al("aciklama");
    dogru(!p.includes("Almanca"), "sabit dil kalmamalı");
    dogru(p.includes("İspanyolca"), "ayardaki dil geçmeli");
  });

  await test("dil ayarı yoksa varsayılan format.js'ten gelir", async () => {
    chromeKur({ ayarlar: {} });
    const p = await promptlar.al("aciklama");
    dogru(p.includes(FORMAT_VARSAYILAN.dil), "varsayılan dil uygulanmalı");
    dogru(!p.includes("{dil}"), "yer tutucu doldurulmamış kalmamalı");
  });

  // PERSONA SIZINTISI: senaryo promptu anlatıcıya kendini tanıtmasını istemiyordu, ama
  // Claude proje bağlamındaki referans kanalların örnek isimlerinden birini ödünç alıp
  // "doctor Aries Smith" diye tanıttı kendini — gerçek, model alınan bir kanalın kendi
  // kimliğiydi bu, taklit riski taşıyordu. Persona merkezden zorunlu kılınıyor.
  //
  // Persona artık AÇILIP KAPANABİLİR (personaAktif). Bazı nişlerde adlandırılmış bir
  // anlatıcı güven değil mesafe yaratıyor. Kapalıyken prompta HİÇBİR isim girmemeli:
  // yarım bırakılan bir talimat ("kendini şu adla tanıt" cümlesi kalıp adın silinmesi)
  // sızıntının ta kendisini geri getirirdi.
  await test("persona AÇIKKEN ayardaki isim senaryo promptuna MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: true, persona: "Dr. Test Kişi" } } });
    const p = await promptlar.al("senaryo");
    dogru(p.includes("Dr. Test Kişi"), "ayardaki persona geçmeli");
    dogru(!p.includes("{personaBloku}"), "yer tutucu doldurulmamış kalmamalı");
  });

  await test("persona AÇIK ama isim yoksa prompta kimlik girmez", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: true } } });
    const p = await promptlar.al("senaryo");
    dogru(!p.includes("ANLATICI KİMLİĞİ"), "boş persona talimat üretmemeli");
  });

  await test("persona KAPALIYKEN prompta hiçbir anlatıcı kimliği girmez", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: false, persona: "Dr. Test Kişi" } } });
    const p = await promptlar.al("senaryo");
    dogru(!p.includes("Dr. Test Kişi"), "kapalıyken isim geçmemeli");
    dogru(!p.includes("ANLATICI KİMLİĞİ"), "kapalıyken talimat bloğu da geçmemeli");
    dogru(!p.includes("{personaBloku}"), "yer tutucu doldurulmamış kalmamalı");
  });

  // KANAL KİMLİĞİ AYARLARDAN: niş, görsel stil, sahne tipleri ve kapak formülü prompt
  // şablonlarının İÇİNDE sabit yazılıydı. Kanal değiştirmek, aynı promptta duran ölçülmüş
  // mekanikleri (çapa, sıralama, dağıtım) da elden geçirmek demekti ve o kazanımlar
  // sessizce kayboluyordu. Ayrım artık şu: şablon MEKANİĞİ tutar, ayarlar KİMLİĞİ.
  const KIMLIK = {
    kanalStil: "NIS_IMZASI",
    senaryoRegister: "REGISTER_IMZASI",
    gorselStil: "GORSEL_IMZASI",
    sahneTipleriAktif: true,
    sahneTipleri: "SAHNE_IMZASI",
    kapakFormulu: "KAPAK_IMZASI"
  };

  await test("kanal kimliği alanları ilgili promptlara MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: KIMLIK } });
    const gorsel = await promptlar.al("gorsel");
    dogru(gorsel.includes("NIS_IMZASI"), "niş görsel promptuna geçmeli");
    dogru(gorsel.includes("GORSEL_IMZASI"), "görsel stil görsel promptuna geçmeli");
    dogru(gorsel.includes("SAHNE_IMZASI"), "sahne tipleri görsel promptuna geçmeli");
    dogru((await promptlar.al("baslik")).includes("KAPAK_IMZASI"), "kapak formülü başlık promptuna geçmeli");
    dogru((await promptlar.al("senaryo")).includes("NIS_IMZASI"), "niş senaryo promptuna geçmeli");
    dogru((await promptlar.al("senaryo")).includes("REGISTER_IMZASI"), "senaryo register'ı senaryo promptuna geçmeli");
    dogru(!gorsel.includes("REGISTER_IMZASI"), "senaryo register'ı görsel promptuna sızmamalı");
  });

  await test("prompt ve format job context snapshot'ından okunur", async () => {
    chromeKur({ ayarlar: {
      aktifKanal: "kanal-b",
      format: { dil: "Canlı Dil" },
      promptlar: { senaryo: "Canlı {dil}" },
      kanalOnbellek: { format: { dil: "Canlı Kanal" }, promptlar: { senaryo: "Canlı kanal {dil}" } }
    } });
    const ctx = {
      ayarlar: {
        format: { dil: "Snapshot Dil", kelimeMin: 1111 },
        promptlar: { senaryo: "Snapshot {dil} {kelimeMin}" }
      },
      format: { dil: "Snapshot Dil", kelimeMin: 1111 },
      promptlar: { senaryo: "Snapshot {dil} {kelimeMin}" }
    };
    const f = await format.formatOku(ctx);
    esit(f.dil, "Snapshot Dil", "format canlı aktif kanaldan değil snapshot'tan gelmeli");
    esit(f.kelimeMin, 1111, "snapshot format değeri korunmalı");
    esit(await promptlar.al("senaryo", ctx), "Snapshot Snapshot Dil 1111", "prompt snapshot formatıyla doldurulmalı");
  });

  await test("gerçek job context aktif kanalın effective değerlerini sızdırmaz", async () => {
    chromeKur({ ayarlar: {
      aktifKanal: "kanal-b",
      format: { dil: "Makine Dil", personaAktif: false },
      kanalOnbellek: {
        format: { dil: "Kanal B", personaAktif: true, persona: "B Persona", gorselStil: "B_STYLE" },
        promptlar: { senaryo: "B prompt {dil} {personaBloku} {gorselStilBloku}" },
        policies: { persona: { content: "B policy persona" } }
      }
    } });
    const jobContext = await import("../yt-extension/lib/job-context.js?leak1");
    const ctx = await jobContext.olustur({
      id: "job-a",
      channelId: "kanal-a",
      channelSnapshot: {
        format: { dil: "Kanal A", kelimeMin: 2222 },
        promptlar: { senaryo: "A prompt {dil} {kelimeMin} {personaBloku} {gorselStilBloku}" },
        policies: { persona: { content: "A policy persona" } }
      }
    });
    const f = await format.formatOku(ctx);
    esit(f.dil, "Kanal A", "snapshot formatı kullanılmalı");
    esit(f.personaAktif, false, "aktif kanal B persona ayarı sızmamalı");
    dogru(!String(f.persona || "").includes("B Persona"), "aktif kanal B persona değeri sızmamalı");
    const p = await promptlar.al("senaryo", ctx);
    dogru(p.includes("A prompt Kanal A 2222"), "A snapshot promptu kullanılmalı");
    dogru(!p.includes("B Persona"), "B persona prompta girmemeli");
    dogru(!p.includes("B_STYLE"), "B görsel stili prompta girmemeli");
    esit(ctx.policies.persona.content, "A policy persona", "policy context job snapshot'ından gelmeli");
    esit(ctx.ayarlar.policies.persona.content, "A policy persona", "effective ayarlarda pinli policy kullanılmalı");
    dogru(!JSON.stringify(ctx.policies).includes("B policy persona"), "aktif kanal B policy metni sızmamalı");
  });

  await test("policy dosyaları ilgili promptlara pinli context'ten eklenir", async () => {
    chromeKur({ ayarlar: {
      aktifKanal: "kanal-b",
      kanalOnbellek: {
        policies: {
          persona: { content: "B persona policy" },
          "script-style": { content: "B script style" },
          "visual-style": { content: "B visual style" }
        }
      }
    } });
    const jobContext = await import("../yt-extension/lib/job-context.js?policy-consume");
    const ctx = await jobContext.olustur({
      id: "job-a",
      channelId: "kanal-a",
      channelSnapshot: {
        format: { dil: "Türkçe", kelimeMin: 1000 },
        policies: {
          persona: { content: "A persona policy" },
          "evidence-standard": { content: "A evidence standard" },
          "script-style": { content: "A script style" },
          "script-qc": { content: "A script qc" },
          "visual-style": { content: "A visual style" },
          "content-tracker": { content: "A content tracker" }
        }
      }
    });

    const research = await promptlar.al("research", ctx);
    dogru(research.includes("A evidence standard"), "research evidence-standard policy'sini görmeli");
    dogru(!research.includes("A script style"), "research script-style policy'sini almamalı");

    const narrative = await promptlar.al("narrative", ctx);
    dogru(narrative.includes("A script style"), "narrative script-style policy'sini görmeli");
    dogru(narrative.includes("A content tracker"), "narrative content-tracker policy'sini görmeli");

    const topic = await promptlar.al("konu", ctx);
    dogru(!topic.includes("A content tracker"), "topic full content-tracker policy'sini tekrar basmamalı");
    dogru(topic.includes("{topicCapsule}"), "topic runtime kapsülü adapter tarafında doldurulmalı");
    dogru(!topic.includes("CHANNEL TOPIC FRAME") && !topic.includes("{topicFramePolicyBloku}"), "topic-frame yoksa konu promptunda iz kalmaz");
    const ctxCerceve = { ...ctx, policies: { ...ctx.policies, "topic-frame": { content: "A topic frame: only disappeared house parts" } } };
    for (const anahtar of ["konu", "konuYenile"]) {
      const t = await promptlar.al(anahtar, ctxCerceve);
      dogru(t.includes("CHANNEL TOPIC FRAME:") && t.includes("A topic frame: only disappeared house parts"), anahtar + ": kanal konu çerçevesi promptta");
      dogru(/overrides the generic EVERYDAY DECISION/.test(t), anahtar + ": çerçeve günlük karar hedefini ezer");
      dogru(t.indexOf("CHANNEL TOPIC FRAME") < t.indexOf("HARD AVOID"), anahtar + ": çerçeve kapsülün altında, yasak listesinden önce");
    }

    const senaryo = await promptlar.al("senaryo", ctx);
    dogru(senaryo.includes("A persona policy"), "script persona policy'sini görmeli");
    dogru(senaryo.includes("A script style"), "script script-style policy'sini görmeli");

    const kalite = await promptlar.al("geminiKontrol", ctx);
    dogru(kalite.includes("A script qc"), "quality script-qc policy'sini görmeli");
    dogru(kalite.includes("A evidence standard"), "quality evidence-standard policy'sini görmeli");
    dogru(kalite.includes("A persona policy"), "quality persona policy'sini görmeli");

    const baslik = await promptlar.al("baslik", ctx);
    const gorsel = await promptlar.al("gorsel", ctx);
    dogru(baslik.includes("A visual style"), "package visual-style policy'sini görmeli");
    dogru(gorsel.includes("A visual style"), "visual prompt visual-style policy'sini görmeli");

    const hepsi = [research, narrative, topic, senaryo, kalite, baslik, gorsel].join("\n");
    dogru(!hepsi.includes("B persona policy"), "aktif kanal B persona policy'si promptlara sızmamalı");
    dogru(!hepsi.includes("B script style"), "aktif kanal B script-style policy'si promptlara sızmamalı");
    dogru(!hepsi.includes("B visual style"), "aktif kanal B visual-style policy'si promptlara sızmamalı");
  });

  // ÖNCEKİ TEST YALNIZCA VARSAYILAN ŞABLONU KANITLIYOR.
  // promptlar.al() override varsa varsayılanı HİÇ okumuyor. Dr. Ernest'te research ve
  // narrative için diskte override var; policy yer tutucuları oraya da yazılmazsa gerçek
  // işte policy metni prompta hiç girmez — testler yeşil kalır, üretim policy'siz çalışır.
  // Bu yüzden test sentetik bir override kurmuyor, GERÇEK dosyaları okuyor: biri yer
  // tutucuyu silerse burası kırılır.
  await test("kanal override promptları da policy bloklarını tüketir (gerçek dosyalar)", async () => {
    const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const oku = (ad) => fs.readFileSync(
      path.join(kok, "test", "fixtures", "ornek-kanal", "promptlar", ad + ".txt"), "utf8");
    const overrideler = { research: oku("research"), narrative: oku("narrative") };

    chromeKur({ ayarlar: { aktifKanal: "baska-kanal", kanalOnbellek: {
      policies: { "evidence-standard": { content: "SIZAN evidence" } }
    } } });
    const jobContext = await import("../yt-extension/lib/job-context.js?override-policy");
    const ctx = await jobContext.olustur({
      id: "job-dr-ernest",
      channelId: "dr-ernest-clyde",
      channelSnapshot: {
        format: { dil: "English", kelimeMin: 3400 },
        promptlar: overrideler,
        policies: {
          "evidence-standard": { content: "PINNED evidence standard" },
          "script-style": { content: "PINNED script style" },
          "content-tracker": { content: "PINNED content tracker" }
        }
      }
    });

    const research = await promptlar.al("research", ctx);
    dogru(research.includes("ResearchArtifact"), "override metni kullanılmalı (varsayılana düşmemeli)");
    dogru(research.includes("PINNED evidence standard"), "override research evidence-standard policy'sini görmeli");
    dogru(!research.includes("SIZAN evidence"), "aktif kanalın policy'si pinli işe sızmamalı");

    const narrative = await promptlar.al("narrative", ctx);
    dogru(narrative.includes("NarrativeArtifact"), "override metni kullanılmalı (varsayılana düşmemeli)");
    dogru(narrative.includes("PINNED script style"), "override narrative script-style policy'sini görmeli");
    dogru(narrative.includes("PINNED content tracker"), "override narrative content-tracker policy'sini görmeli");

    // Çözülmemiş yer tutucu kalırsa modele ham "{...}" gider; bunu sessizce yollamak
    // policy'yi hiç göndermemekten daha kötü çünkü prompt bozuk görünür.
    for (const [ad, metin] of [["research", research], ["narrative", narrative]]) {
      dogru(!/\{[a-zA-Z]+PolicyBloku\}/.test(metin), `${ad} promptunda çözülmemiş policy yer tutucusu kalmamalı`);
    }
  });

  // SIZINTI: thumbnail ve video içi kare kuralları tek policy dosyasındaydı (visual-style) ve o
  // dosya hem başlık hem görsel promptuna giriyordu. 2026-09-14 thumbnail kararı (parlak renkli
  // düz çizim, kırmızı kutu, Anton) video karelerini üreten prompta da girdi — model kara tahta
  // yerine thumbnail stilinde kare üretebilirdi. İki dosya, iki prompt.
  await test("thumbnail policy yalnız başlık promptuna, visual-style yalnız görsel promptuna gider", async () => {
    chromeKur({ ayarlar: {} });
    const jobContext = await import("../yt-extension/lib/job-context.js?thumb-ayrim");
    const ikisi = await jobContext.olustur({ id: "j", channelId: "k", channelSnapshot: { format: {}, policies: {
      "visual-style": { content: "KARE KURALI kara tahta" },
      "thumbnail-style": { content: "KAPAK KURALI kirmizi kutu" },
    } } });
    const baslik = await promptlar.al("baslik", ikisi);
    const gorsel = await promptlar.al("gorsel", ikisi);
    dogru(baslik.includes("KAPAK KURALI"), "başlık thumbnail policy'sini görmeli");
    dogru(!baslik.includes("KARE KURALI"), "başlık video karesi policy'sini almamalı (thumbnail varken)");
    dogru(gorsel.includes("KARE KURALI"), "görsel visual-style policy'sini görmeli");
    dogru(!gorsel.includes("KAPAK KURALI"), "görsel promptuna thumbnail kuralı SIZMAMALI");

    // Başka kanallar: thumbnail-style yoksa başlık eskisi gibi visual-style alır.
    const eski = await jobContext.olustur({ id: "j2", channelId: "k2", channelSnapshot: { format: {}, policies: {
      "visual-style": { content: "ESKI KANAL STILI" },
    } } });
    dogru((await promptlar.al("baslik", eski)).includes("ESKI KANAL STILI"), "thumbnail dosyası yoksa geri düşme");
  });

  await test("gerçek kanal dosyaları: görsel promptunda thumbnail kararı yok, başlıkta var", async () => {
    const dizin = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "ornek-kanal");
    const oku = (ad) => ({ content: fs.readFileSync(path.join(dizin, "policies", ad + ".md"), "utf8") });
    const profil = JSON.parse(fs.readFileSync(path.join(dizin, "ayarlar.json"), "utf8"));
    chromeKur({ ayarlar: {} });
    const jobContext = await import("../yt-extension/lib/job-context.js?thumb-gercek");
    const ctx = await jobContext.olustur({ id: "j", channelId: "dr-ernest-clyde", channelSnapshot: {
      format: profil.format,
      policies: { "visual-style": oku("visual-style"), "thumbnail-style": oku("thumbnail-style") },
    } });
    const gorsel = await promptlar.al("gorsel", ctx);
    const baslik = await promptlar.al("baslik", ctx);
    for (const ifade of ["KARAR C", "Anton", "kırmızı kutu", "parlak, renkli, düz çizim", "Doktor figürü yok"]) {
      dogru(!gorsel.includes(ifade), "görsel promptuna thumbnail ifadesi sızmamalı: " + ifade);
    }
    dogru(gorsel.includes("KAPSAM: YALNIZ VIDEO İÇİ KARELER"), "görsel kapsam satırı");
    dogru(gorsel.includes("MEDICAL CHALKBOARD EXPLAINER"), "video kareleri kara tahta kalmalı");
    dogru(baslik.includes("KARAR C") && baslik.includes("KAPSAM: YALNIZ THUMBNAIL"), "başlık thumbnail kararını görmeli");
    dogru(!baslik.includes("Görsel sıklığı"), "başlığa video karesi sıklığı girmemeli");
    dogru(!baslik.includes("2–5 kelime` bütçesinde"), "eski 2–5 kelime çelişkisi kalmamalı");
  });

  // Başlık adımı seçilen fikri görmüyordu: konu "günlük karar" çerçevesiyle seçilse bile
  // başlık üretimi yalnız metne bakıp kararı kaybedebiliyordu. Karar iş bağlamından gelir;
  // yoksa blok boş kalır ve yer tutucu asla ham kalmaz (iki sağlayıcı da aynı al() yolunu kullanır).
  await test("başlık promptu seçilen fikrin günlük kararını iş bağlamından alır", async () => {
    chromeKur({ ayarlar: {} });
    const jobContext = await import("../yt-extension/lib/job-context.js?gunluk-karar");
    const kur = (secilen_konu) => jobContext.olustur({ id: "j", channelId: "k", channelSnapshot: { format: { dil: "English" } }, secilen_konu });

    const karar = "Aksam suyu ne zaman birakmali";
    const ctx = await kur({ baslik: "T", heroMechanism: "M", gunlukKarar: karar });
    esit(ctx.secilenKonu.gunlukKarar, karar, "is baglami secilen fikri tasimali");
    const p = await promptlar.al("baslik", ctx);
    dogru(p.includes("GÜNLÜK KARAR — BU VİDEONUN ÇERÇEVESİ:"), "karar bloku gelmeli");
    dogru(p.includes(`"${karar}"`), "kararin kendisi prompta girmeli");
    dogru(p.indexOf("GÜNLÜK KARAR — BU VİDEONUN") < p.indexOf("BAŞLIĞIN TAŞIMASI GEREKENLER"), "blok kurallardan once gelmeli");
    dogru(p.includes("Önce metne bak"), "metin karari desteklemiyorsa zorlanmamali");

    for (const [ad, secim] of [["YOK", { gunlukKarar: "YOK" }], ["YOK aciklamali", { gunlukKarar: "YOK — anlama konusu" }], ["tire", { gunlukKarar: "-" }],
                               ["bos", { gunlukKarar: "" }], ["secim yok", undefined]]) {
      const c = await kur(secim);
      const q = await promptlar.al("baslik", c);
      dogru(!q.includes("BU VİDEONUN ÇERÇEVESİ"), ad + ": karar yoksa blok eklenmemeli");
      dogru(!/\{\w+Bloku\}/.test(q), ad + ": yer tutucu ham kalmamali");
    }

    dogru(p.includes("- GÜNLÜK KARAR: video izleyicinin sıradan bir günde"), "genel kural maddesi de olmali");

    // Kopya: prompt katmani job'u degistiremez.
    const job = { id: "j2", channelId: "k", secilen_konu: { gunlukKarar: "x" } };
    const c2 = await jobContext.olustur(job);
    c2.secilenKonu.gunlukKarar = "degisti";
    esit(job.secilen_konu.gunlukKarar, "x", "is baglami secimi kopyalamali");
  });

  // Boş alan = "bu kanalda böyle bir tarif yok". Yarım kalan bir başlık ("GÖRSEL STİL:"
  // altında hiçbir şey) modele boş bölüm doldurtuyordu; şablonun geri kalanı da artık
  // var olmayan bir bölüme atıf yapmamalı.
  await test("kanal kimliği alanları BOŞKEN prompt bozulmaz", async () => {
    chromeKur({ ayarlar: { format: { kanalStil: "", senaryoRegister: "", gorselStil: "", sahneTipleri: "", kapakFormulu: "" } } });
    for (const ad of ["gorsel", "baslik", "senaryo", "konu"]) {
      const p = await promptlar.al(ad);
      dogru(!/\{\w+Bloku\}/.test(p), ad + ": doldurulmamış yer tutucu kalmamalı");
      dogru(!/^(GÖRSEL STİL|SAHNE TİPLERİ|KANAL NİŞİ|KAPAK YAZISI)[^\n]*:\s*$/m.test(p),
        ad + ": içeriksiz başlık kalmamalı");
    }
    // Ölçülmüş mekanikler kanal kimliğinden bağımsız: boş ayarda da durmalı.
    const g = await promptlar.al("gorsel");
    dogru(g.includes("‖"), "çapa mekaniği kanal ayarından bağımsız durmalı");
    dogru(g.includes("SON ÇEYREK TABANI") || g.includes("LAST-QUARTER FLOOR"), "dağıtım kuralı kanal ayarından bağımsız durmalı");
  });

  await test("sahne harf sistemi kapalıyken prompta tip bloğu girmez", async () => {
    chromeKur({ ayarlar: { format: { sahneTipleriAktif: false, sahneTipleri: "A: HOOK_IMZASI" } } });
    const g = await promptlar.al("gorsel");
    dogru(!g.includes("HOOK_IMZASI"), "kapalıyken sahne tipleri prompta geçmemeli");
    dogru(!g.includes("(TİP) tek harf"), "kapalıyken tip harfi zorunluluğu olmamalı");
    dogru(g.includes("Sahne harfi yazma"), "kapalı durum modele açık anlatılmalı");
  });

  await test("sahne harf sistemi açıkken prompta tip bloğu girer", async () => {
    chromeKur({ ayarlar: { format: { sahneTipleriAktif: true, sahneTipleri: "A: HOOK_IMZASI" } } });
    const g = await promptlar.al("gorsel");
    dogru(g.includes("HOOK_IMZASI"), "açıkken sahne tipleri prompta geçmeli");
    dogru(g.includes("(TİP) tek harf"), "açıkken tip harfi kuralı olmalı");
  });

  await test("repo varsayilanlari kanal kimligi tasimaz", async () => {
    esit(FORMAT_VARSAYILAN.persona, "", "varsayilan persona bos olmali");
    esit(FORMAT_VARSAYILAN.kanalStil, "", "varsayilan kanal stili bos olmali");
    esit(FORMAT_VARSAYILAN.senaryoRegister, "", "varsayilan senaryo register'i bos olmali");
    esit(FORMAT_VARSAYILAN.gorselStil, "", "varsayilan gorsel stili bos olmali");
    esit(FORMAT_VARSAYILAN.sahneTipleriAktif, false, "varsayilan sahne harf sistemi kapali olmali");
    esit(FORMAT_VARSAYILAN.sahneTipleri, "", "varsayilan sahne tipleri bos olmali");
    esit(FORMAT_VARSAYILAN.kapakFormulu, "", "varsayilan kapak formulu bos olmali");
    esit(FORMAT_VARSAYILAN.sorumlulukReddi, "", "varsayilan sorumluluk metni bos olmali");
  });

  await test("kanal varliklari repoya degil yerel klasore aittir", async () => {
    const gitignore = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".gitignore"), "utf8");
    for (const satir of ["Video metinleri/", "referans foto/", "referans flow/", "Banner.png", "Logo.png", "Logovideo.png", "yt-extension/referans/stil-referansi.png"]) {
      dogru(gitignore.includes(satir), satir + " .gitignore icinde olmali");
    }
  });

  // TAŞINABİLİRLİK SAPMASI: kanal kimliği koddan çıkarıldı (v0.51.x) ama ekran ayar
  // boşken hâlâ eski kanalın adresine düşüyordu. Zararı SESSİZ: yeni kanalda eski kanalın
  // videoları taranır, konu önerileri yanlış geçmişe göre üretilir ve hiçbir yerde hata
  // görünmez. adapters/youtube.js boş ayarda açık hata veriyor; buradaki fallback tam o
  // korumayı deliyordu. Aynı kolaylık bir daha eklenmesin.
  await test("hiçbir ekran kanal URL'si için kodda gömülü varsayılana düşmez", async () => {
    const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
    for (const dosya of [["dashboard", "dashboard.js"]]) {
      const kaynak = fs.readFileSync(path.join(kok, ...dosya), "utf8");
      // Yorumlar hariç: gömülü kanal adresi yalnızca kod satırında zararlı.
      const kod = kaynak.split("\n").filter((s) => !/^\s*(\/\/|\*)/.test(s)).join("\n");
      dogru(!/youtube\.com\/@[A-Za-z0-9]/.test(kod),
        dosya.join("/") + " içinde gömülü kanal adresi var — ayar boşken eski kanala düşer");
    }
  });

  // YouTube çerez duvarı: Avrupa'da kanal sayfası consent.youtube.com'a yönleniyor; izin yoksa
  // tarama "Cannot access contents of url" ile düşer (ölçüldü 2026-10-14).
  await test("YouTube çerez duvarı için host izni manifest'te, youtube.js duvarı tanır", async () => {
    const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
    const manifest = JSON.parse(fs.readFileSync(path.join(kok, "manifest.json"), "utf8"));
    const izinler = manifest.host_permissions || [];
    dogru(izinler.includes("https://consent.youtube.com/*"), "manifest consent.youtube.com iznini içermeli");
    dogru(fs.readFileSync(path.join(kok, "adapters", "youtube.js"), "utf8").includes("consent\\.youtube\\.com"), "youtube.js çerez duvarını tanımalı");
  });

  await test("operatörün kendi şablonu da doldurulur", async () => {
    // Override'da {dil} kullanan operatör aynı davranışı görmeli; sabit dil yazarsa o kalır.
    chromeKur({ ayarlar: { format: { dil: "Fransızca" }, promptlar: { aciklama: "Yaz: {dil} olsun" } } });
    esit(await promptlar.al("aciklama"), "Yaz: Fransızca olsun");
    chromeKur({ ayarlar: { format: { dil: "Fransızca" }, promptlar: { aciklama: "Sabit: Almanca" } } });
    esit(await promptlar.al("aciklama"), "Sabit: Almanca", "operatör sabit yazdıysa ona dokunulmaz");
  });

  await test("senaryo varsayilani alan register'i tasimaz", async () => {
    chromeKur({ ayarlar: { format: {} } });
    const p = await promptlar.al("senaryo");
    for (const kelime of ["doctor", "patient", "urologist", "bladder", "cardiovascular", "nutrition", "symptom"]) {
      dogru(!p.toLowerCase().includes(kelime), "senaryo varsayilaninda alan kelimesi kalmamali: " + kelime);
    }
  });

  await test("editör HAM şablonu gösterir — yer tutucu görünür kalmalı", async () => {
    // hepsi() doldurmuyor: operatör {dil}'i görmeli ki isterse sabitlesin.
    chromeKur({ ayarlar: { format: { dil: "İspanyolca" } } });
    const h = await promptlar.hepsi();
    dogru(String(h.aciklama.varsayilan).includes("{dil}"), "varsayılan şablonda yer tutucu durmalı");
  });

  grup("ayarlar — birleştirme");

  await test("ekranın tanımadığı üst seviye anahtarlar korunur (prompt kaybı regresyonu)", () => {
    const eski = {
      promptlar: { senaryo: "operatörün özenle yazdığı şablon" },
      ffmpeg: { port: 8765 },
      montajYolu: "ffmpeg"
    };
    const sonuc = birlestir(eski, { montajYolu: "ffmpeg", altyaziBoyut: 24 });
    esit(sonuc.promptlar, { senaryo: "operatörün özenle yazdığı şablon" }, "promptlar silinmemeliydi");
    esit(sonuc.ffmpeg, { port: 8765 }, "ffmpeg ayarı silinmemeliydi");
    esit(sonuc.altyaziBoyut, 24, "yeni alan yazılmalı");
  });

  await test("iç içe nesnelerde dokunulmayan alanlar korunur", () => {
    // gemListesi'ni Gemini keşfi yazıyor; Ayarlar sekmesi onu bilmiyor ve göndermiyor.
    const eski = { gemini: { gemListesi: ["a", "b"], gemUrl: "eski-url" } };
    const sonuc = birlestir(eski, { gemini: { gemUrl: "yeni-url", modelHeader: "" } });
    esit(sonuc.gemini.gemListesi, ["a", "b"], "keşif sonucu korunmalı");
    esit(sonuc.gemini.gemUrl, "yeni-url", "gönderilen alan güncellenmeli");
    esit(sonuc.gemini.modelHeader, "", "boş string geçerli bir değerdir, atlanmamalı");
  });

  await test("diziler birleştirilmez, değiştirilir", () => {
    const sonuc = birlestir({ liste: [1, 2, 3] }, { liste: [9] });
    esit(sonuc.liste, [9], "yarı güncellenmiş dizi anlamsız olurdu");
  });

  await test("undefined 'dokunma' demektir", () => {
    const sonuc = birlestir({ a: 1, b: 2 }, { a: undefined, b: 5 });
    esit(sonuc.a, 1, "undefined mevcut değeri silmemeli");
    esit(sonuc.b, 5);
  });

  await test("null ve 0 gibi değerler yazılabilir", () => {
    const sonuc = birlestir({ a: 1, b: 1, c: 1 }, { a: null, b: 0, c: "" });
    esit(sonuc.a, null); esit(sonuc.b, 0); esit(sonuc.c, "");
  });

  await test("kaynak nesneler değiştirilmez (yan etkisiz)", () => {
    const eski = { gemini: { gemUrl: "x" } };
    const sonuc = birlestir(eski, { gemini: { gemUrl: "y" } });
    esit(eski.gemini.gemUrl, "x", "girdi mutasyona uğramamalı");
    esit(sonuc.gemini.gemUrl, "y");
    dogru(sonuc.gemini !== eski.gemini, "iç nesne kopyalanmalı");
  });

  await test("eski ayar yoksa yeni değerler aynen kurulur", () => {
    esit(birlestir(undefined, { a: 1 }), { a: 1 });
    esit(birlestir({}, {}), {});
  });

  grup("ayarlar — state.ayarPatch (kilitli yazma)");

  await test("eşzamanlı iki yama birbirini ezmez", async () => {
    // Ayarları beş ayrı yer yazıyor (ekranlar, prompt merkezi, Flow referans önbelleği,
    // YouTube başlık önbelleği). Hepsi kilitsiz oku-değiştir-yaz yaptığı sürece son yazan
    // diğerinin alanlarını siliyordu.
    chromeKur({ ayarlar: { promptlar: { senaryo: "özel şablon" } } });
    const state = await import("../yt-extension/lib/state.js?a1");
    await Promise.all([
      state.ayarPatch({ flow: { referansCache: { p1: "media-1" } } }),
      state.ayarPatch({ youtube: { basliklarV3: ["a", "b"] } }),
      state.ayarPatch({ genaipro: { voiceId: "v1" } })
    ]);
    const son = await state.ayarlar();
    esit(son.flow.referansCache, { p1: "media-1" }, "Flow önbelleği korunmalı");
    esit(son.youtube.basliklarV3, ["a", "b"], "YouTube önbelleği korunmalı");
    esit(son.genaipro.voiceId, "v1", "ekran ayarı korunmalı");
    esit(son.promptlar, { senaryo: "özel şablon" }, "dokunulmayan promptlar korunmalı");
  });

  await test("null yazmak prompt override'ını varsayılana döndürür", async () => {
    chromeKur({ ayarlar: { promptlar: { senaryo: "özel", baslik: "diğer" } } });
    const state = await import("../yt-extension/lib/state.js?a2");
    await state.ayarPatch({ promptlar: { senaryo: null } });
    const son = await state.ayarlar();
    esit(son.promptlar.senaryo, null, "override düşürülmeli");
    esit(son.promptlar.baslik, "diğer", "diğer şablonlar korunmalı");
  });

  await test("ayarDegistir bir alanı TEK yazımda değiştirir; diskten silinen alt alan önbellekte kalmaz", async () => {
    // profilYenile eskiden "önce kanalOnbellek: undefined, sonra kanalOnbellek: profil" diye
    // iki yama atıyordu; arada okuyan taraf kanal profilini boş görüyordu.
    chromeKur({ ayarlar: { aktifKanal: "eski", ffmpeg: { port: 8766 }, kanalOnbellek: { format: { dil: "Almanca" }, promptlar: { senaryo: "eski override" } } } });
    const state = await import("../yt-extension/lib/state.js?a3");
    const yazimlar = [];
    const eskiSet = chrome.storage.local.set;
    chrome.storage.local.set = async (o) => { yazimlar.push(JSON.parse(JSON.stringify(o.ayarlar))); return eskiSet(o); };
    await Promise.all([
      state.ayarDegistir((a) => ({ ...a, aktifKanal: "yeni", kanalOnbellek: { format: { dil: "İngilizce" } } })),
      state.ayarPatch({ genaipro: { voiceId: "v1" } }),
    ]);
    chrome.storage.local.set = eskiSet;
    const son = await state.hamAyarlar();
    esit(son.kanalOnbellek, { format: { dil: "İngilizce" } }, "önbellek OLDUĞU GİBİ değişmeli (eski prompt override'ı birleşmemeli)");
    esit(son.aktifKanal, "yeni");
    esit(son.ffmpeg.port, 8766, "dokunulmayan makine ayarı korunmalı");
    esit(son.genaipro.voiceId, "v1", "eşzamanlı yama kaybolmamalı");
    // İki işlem → tam iki yazım; değiştirme yazımı yeni önbelleği ve aktif kanalı birlikte taşır.
    // (Eski iki adımlı yama üç yazım üretirdi; ilk yazımda ESKİ önbellek dururdu.)
    esit(yazimlar.length, 2, "her işlem tek yazım olmalı");
    const degistirme = yazimlar.find((y) => y.aktifKanal === "yeni");
    esit(degistirme && degistirme.kanalOnbellek, { format: { dil: "İngilizce" } }, "değiştirme yazımı yeni önbelleği taşımalı");
  });
  grup("kanal profili — disk önbelleğinin ayarlara uygulanması");

  test("profil yoksa yerel ayarlar aynen döner", () => {
    // Helper hiç çalışmamış / kanal seçilmemiş kurulum. Ekranlar yine de açılabilmeli.
    const yerel = { ffmpeg: { port: 8765 }, format: { dil: "Almanca" } };
    esit(JSON.stringify(kanalUygula(yerel)), JSON.stringify(yerel));
  });

  test("disk profili format alanını EZER", () => {
    const sonuc = kanalUygula({
      format: { dil: "İngilizce", kelimeMin: 3400 },
      kanalOnbellek: { format: { dil: "Almanca" } }
    });
    esit(sonuc.format.dil, "Almanca", "disk kazanmalı");
    esit(sonuc.format.kelimeMin, 3400, "diskte olmayan alan yerelde korunmalı");
  });

  test("aktif kanal seçimi yerelde kalır; yardımcı portu kanal profilinden gelir", () => {
    // 2026-10-22 karar değişikliği: port KANALIN (her kanalın yardımcısı kendi portunda, başlatıcısı
    // diskte: bible-study 8766, bajo-el-versiculo 8768); format sonrası "Yükle" onu da doldurmalı.
    // Döngü yok: port önbellekteki profilden okunur, ağa çıkmaz. Profilde port yoksa yerel kalır.
    const sonuc = kanalUygula({
      ffmpeg: { port: 9999 },
      aktifKanal: "kanal-a",
      kanalOnbellek: { ffmpeg: { port: 1234 }, aktifKanal: "baska" }
    });
    esit(sonuc.ffmpeg.port, 1234, "port kanal profilinden");
    esit(sonuc.aktifKanal, "kanal-a", "aktif kanal seçimi yerelde kalmalı");
    esit(kanalUygula({ ffmpeg: { port: 9999 }, kanalOnbellek: { format: {} } }).ffmpeg.port, 9999, "profilde port yoksa yerel");
  });

  test("prompt override'ları diskten gelir", () => {
    const sonuc = kanalUygula({ kanalOnbellek: { promptlar: { konu: "diskteki prompt" } } });
    esit(sonuc.promptlar.konu, "diskteki prompt");
  });

  test("videoQuality policy disk profilinden gelir", () => {
    const sonuc = kanalUygula({ kanalOnbellek: { videoQuality: { timing: { required: "semantic_scene_plan", fallbackPolicy: "review" } } } });
    esit(sonuc.videoQuality.timing.required, "semantic_scene_plan");
    esit(sonuc.videoQuality.timing.fallbackPolicy, "review");
  });

  test("generic policies disk profilinden gelir", () => {
    const sonuc = kanalUygula({
      policies: { persona: { content: "yerel" }, eski: { content: "korunur" } },
      kanalOnbellek: { policies: { persona: { content: "disk" } } }
    });
    esit(sonuc.policies.persona.content, "disk", "diskteki policy kazanmalı");
    esit(sonuc.policies.eski.content, "korunur", "diskte olmayan policy yerelde korunmalı");
  });

  test("kanalUygula girdiyi DEĞİŞTİRMEZ", () => {
    // ayarlar() her çağrıda bunu koşuyor; girdiyi kirletirse depodan okunan nesne
    // çağrılar arasında birikerek bozulurdu.
    const yerel = { format: { dil: "İngilizce" }, kanalOnbellek: { format: { dil: "Almanca" } } };
    kanalUygula(yerel);
    esit(yerel.format.dil, "İngilizce", "girdi bozulmamalı");
  });

  test("bozuk/eksik girdi patlamaz", () => {
    esit(JSON.stringify(kanalUygula(null)), "{}");
    esit(JSON.stringify(kanalUygula(undefined)), "{}");
    esit(kanalUygula({ kanalOnbellek: "bozuk" }).kanalOnbellek, "bozuk");
  });
}
