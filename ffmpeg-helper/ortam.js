// Yardımcı süreç ortamı: yükleme, çıktı ve Blender cache kökleri.
// Üretim varsayılanları değişmez. YT_TEST_KOK verilirse (test helper'ı) bütün yazılabilir kökler
// varsayılan olarak bu klasörün altına iner; iş paketinde cacheKok unutulsa bile üretim cache'ine
// ve kullanıcının İndirilenler klasörüne yazılmaz. Test profili üretim portlarında açılamaz.
const path = require("path");

const URETIM_PORTLARI = new Set([8766, 8768]);

function ortamAyari(env, { homedir, platform, tmpdir, dirname, varMi }) {
  const port = parseInt(env.PORT || "8765", 10);
  const testKok = env.YT_TEST_KOK ? path.resolve(env.YT_TEST_KOK) : null;
  if (testKok && URETIM_PORTLARI.has(port)) throw new Error(`YT_TEST_KOK üretim portunda (${port}) kullanılamaz`);
  const indir = path.join(homedir, "Downloads");
  const uretimCikti = varMi(indir) ? path.join(indir, "yt-pipeline") : path.join(dirname, "cikti");
  const uretimYukleme = platform === "win32" ? "C:\\ytp" : path.join(tmpdir, "yt-pipeline");
  const ciktiDir = env.CIKTI_DIR ? path.resolve(env.CIKTI_DIR) : testKok ? path.join(testKok, "cikti") : uretimCikti;
  const yuklemeDir = env.YUKLEME_DIR || (testKok ? testKok : uretimYukleme);
  // Alt süreçler (plan-render, preflight) ve bu süreçte yüklenen blender-render.mjs bu değişkeni okur.
  const blenderCache = env.YT_BLENDER_CACHE ? path.resolve(env.YT_BLENDER_CACHE) : testKok ? path.join(testKok, "blender-cache") : null;
  return { port, test: !!testKok, testKok, ciktiDir, yuklemeDir, blenderCache };
}

module.exports = { ortamAyari, URETIM_PORTLARI };
