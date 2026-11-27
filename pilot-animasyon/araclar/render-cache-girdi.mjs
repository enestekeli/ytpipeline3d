// Sahne ve kare cache'lerinin ortak global görsel bağlamı.
export function globalGorselGirdi(plan) {
  const {sahneler, _render, ...global} = plan;
  // PaftaListesi bütün videonun bölüm başlıklarını kullanır (kapanış kartı dahil).
  const bolumler = (sahneler || []).flatMap(s => s.tip === 'pafta'
    ? [{tip: s.tip, p: s.p}] : s.bolum !== undefined ? [{bolum: s.bolum}] : []);
  return {global, bolumler};
}
