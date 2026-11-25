// Modelden gelen kit açığı kayıtlarının tek normalleştirme noktası.
// Erken uygunluk kontrolü ve kesin sahne planı aynı sözleşmeyi kullanır.

export function temizle(taslak) {
  if (!taslak || !Array.isArray(taslak.kitIhtiyaclari)) return [];
  return taslak.kitIhtiyaclari.map((x) => ({
    birim: x && x.birim !== null && typeof x.birim !== "undefined" && String(x.birim).trim() !== ""
      && Number.isInteger(Number(x.birim)) ? Number(x.birim) : null,
    iddia: String((x && x.iddia) || "").trim().slice(0, 500),
    eksik: String((x && x.eksik) || "").trim().slice(0, 500),
    onerilen: String((x && x.onerilen) || "").trim().slice(0, 500),
    kabul: Array.isArray(x && x.kabul)
      ? x.kabul.map((v) => String(v).trim().slice(0, 300)).filter(Boolean).slice(0, 8)
      : [],
  })).filter((x) => x.iddia && x.eksik);
}

export function hataOzeti(ihtiyaclar, azami = 4) {
  return ihtiyaclar.slice(0, azami)
    .map((x) => `${x.birim == null ? "metin" : `b${x.birim}`}: ${x.eksik}`)
    .join(" · ");
}
