// Tüm testleri koşar: `node test/calistir.js`
// Harici bağımlılık yok; Node 18+ yeterli.

import { ozet } from "./yardimci.js";
import stateTestleri from "./state.test.js";
import sunucuTestleri from "./sunucu.test.js";
import ayristiriciTestleri from "./ayristirici.test.js";
import ayarlarTestleri from "./ayarlar.test.js";
import sesTestleri from "./ses.test.js";
import claudeTestleri from "./claude.test.js";
import sozlesmeTestleri from "./sozlesme.test.js";
import guvenlikTestleri from "./guvenlik.test.js";
import orkestraTestleri from "./orkestra.test.js";
import artifactTestleri from "./artifact.test.js";
import rewindTestleri from "./rewind.test.js";
import timingTestleri from "./timing.test.js";
import saglayiciTestleri from "./saglayici.test.js";
import kanalTestleri from "./kanal.test.js";
import workflowTestleri from "./workflow.test.js";
import contentIntelligenceTestleri from "./content-intelligence.test.js";
import evidenceAcquisitionTestleri from "./evidence-acquisition.test.js";
import youtubeOauthToolTestleri from "./youtube-oauth-tool.test.js";
import youtubeAnalyticsTestleri from "./youtube-analytics.test.js";
import growthAnalyticsTestleri from "./growth-analytics.test.js";
import growthRecordTestleri from "./growth-record.test.js";
import baslikKontrolTestleri from "./baslik-kontrol.test.js";
import kapakTestleri from "./kapak.test.js";
import nativeHostTestleri from "./native-host.test.js";
import kayitListesiTestleri from "./kayit-listesi.test.js";
import sayfaIstekTestleri from "./sayfa-istek.test.js";
import diskDuzenlemeTestleri from "./disk-duzenleme.test.js";
import mcpKopruTestleri from "./mcp-kopru.test.js";
import essesliTestleri from "./essesli.test.js";
import telaffuzTestleri from "./telaffuz.test.js";
import gecmisTestleri from "./gecmis.test.js";
import ifadeTaramaTestleri from "./ifade-tarama.test.js";
import gorselDenetimTestleri from "./gorsel-denetim.test.js";
import nesneTestleri from "./nesneler.test.js";
import detayPaftaTestleri from "./detay-pafta.test.js";
import aciklikSistemiTestleri from "./aciklik-sistemi.test.js";
import anahtarTestleri from "./anahtarlar.test.js";
import analizTestleri from "./analiz.test.js";
import ureticiTestleri from "./uretici.test.js";
import yerelTtsTestleri from "./yerel-tts.test.js";
import yayinTestleri from "./yayin.test.js";
import renderStabilityTestleri from "./render-stability.test.js";
// Yaşam döngüsü testleri gerçek background.js'i çalıştırır; global chrome/fetch stub'larını
// kendi kurduğu için EN SONA konur (diğer testlerin stub'larıyla sıra çakışmasın).
import yasamTestleri from "./yasam.test.js";
import { regresyonlar, gozlemciTestleri } from "./state.test.js";

const hepsi = [sozlesmeTestleri, orkestraTestleri, artifactTestleri, rewindTestleri, stateTestleri, regresyonlar, gozlemciTestleri, ayarlarTestleri, sesTestleri, claudeTestleri, sunucuTestleri, guvenlikTestleri, ayristiriciTestleri, timingTestleri, saglayiciTestleri, kanalTestleri, workflowTestleri, contentIntelligenceTestleri, evidenceAcquisitionTestleri, youtubeOauthToolTestleri, youtubeAnalyticsTestleri, growthAnalyticsTestleri, growthRecordTestleri, baslikKontrolTestleri, kapakTestleri, nativeHostTestleri, kayitListesiTestleri, sayfaIstekTestleri, diskDuzenlemeTestleri, mcpKopruTestleri, essesliTestleri, telaffuzTestleri, gecmisTestleri, ifadeTaramaTestleri, gorselDenetimTestleri, nesneTestleri, detayPaftaTestleri, aciklikSistemiTestleri, anahtarTestleri, analizTestleri, ureticiTestleri, yerelTtsTestleri, yasamTestleri];

hepsi.splice(hepsi.indexOf(claudeTestleri) + 1, 0);
hepsi.splice(hepsi.indexOf(yasamTestleri), 0, yayinTestleri, renderStabilityTestleri);
for (const calistir of hepsi) await calistir();

process.exit(ozet() ? 0 : 1);
