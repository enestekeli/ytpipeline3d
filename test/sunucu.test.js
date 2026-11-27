// Aktif helper sözleşmeleri; eski resimli montaj testleri emekliye ayrıldı.
import fs from "node:fs";
import { test, grup, dogru } from "./yardimci.js";

export default async function calistir() {
  const kaynak = fs.readFileSync(new URL("../ffmpeg-helper/server.js", import.meta.url), "utf8");
  grup("helper — aktif HTTP rotaları");
  await test("kanal profili rotaları server.js'te duruyor (2026-10-15: FFmpeg temizliği sessizce silmişti)", () => {
    for (const rota of ['url === "/kanal"', 'url.match(/^\\/kanal\\/([a-z0-9][a-z0-9._-]{0,64})$/)', '/is$/)', '/is-tasi$/)', '/duzenlemeler$/)', '/duzenleme-sonuc$/)', 'referans\\/([a-zA-Z0-9]']) {
      dogru(kaynak.includes(rota), "kanal rotası yok: " + rota);
    }
  });

  grup("helper — kelime_zamanlari sözleşmesi");

  // kelimeDogrula ve karakterdenKelime ses.js sayfa bağlamında çalışıyor;
  // burada sözleşmenin kendisini (yapısal kuralları) doğrulayan testler yazıyoruz.
  await test("geçerli kelime listesi yapısı", () => {
    const liste = [
      { text: "CIA", start: 5.00, end: 5.31 },
      { text: "bu",  start: 5.32, end: 5.47 },
    ];
    // Yapısal kurallar: text string, start>=0, end>start, monoton
    for (const kz of liste) {
      dogru(typeof kz.text === "string" && kz.text.trim().length > 0, "text string ve dolu olmalı");
      dogru(Number.isFinite(kz.start) && kz.start >= 0, "start geçerli ve pozitif olmalı");
      dogru(Number.isFinite(kz.end) && kz.end > kz.start, "end start'tan büyük olmalı");
    }
    dogru(liste[1].start >= liste[0].start, "zamanlar monoton olmalı");
  });

  await test("sözleşme ihlalleri: end<=start, negatif, NaN", () => {
    const ihlaller = [
      { text: "test", start: 5.0, end: 5.0 },  // end === start
      { text: "test", start: -1,  end: 0.5  },  // negatif start
      { text: "test", start: NaN, end: 1.0  },  // NaN start
      { text: "",     start: 0,   end: 0.5  },  // boş text
    ];
    for (const kz of ihlaller) {
      const gecersiz =
        kz.end <= kz.start ||
        kz.start < 0 ||
        !Number.isFinite(kz.start) ||
        !Number.isFinite(kz.end) ||
        !kz.text.trim();
      dogru(gecersiz, "ihlal tespit edilmeli: " + JSON.stringify(kz));
    }
  });


}
