"use strict";

// A package-owned policy cannot be relaxed by channel or per-job options.
// Packages without an explicit policy retain their existing behavior.
function secenekleriBirlestir(tanim, ...katmanlar) {
  return Object.assign({}, ...katmanlar, tanim?.sahnePolitikasi?.zorunluSecenekler || {});
}
function planHatalari(tanim, plan) {
  const p = tanim?.sahnePolitikasi;
  if (!p) return [];
  if (!Array.isArray(p.izinliTipler) || !p.izinliTipler.length ||
      p.izinliTipler.some(t => typeof t !== "string") ||
      typeof p.zorunluTip !== "string" || !p.izinliTipler.includes(p.zorunluTip)) {
    return ["Sahne politikası geçersiz; üretici paketini düzelt"];
  }
  if (!Array.isArray(plan?.sahneler) || !plan.sahneler.length) return ["Güncel sahne planı yok; yeniden derle"];
  const allowed = new Set(p.izinliTipler);
  const errors = plan.sahneler.flatMap((s, i) => allowed.has(s?.tip) ? [] :
    ["sahneler[" + i + "].tip: " + String(s?.tip) + " yasak; fiziksel sahneyi Blender olarak yeniden planla"]);
  if (!plan.sahneler.some(s => s?.tip === p.zorunluTip)) errors.push("Plan en az bir " + p.zorunluTip + " sahnesi içermeli");
  return errors;
}
function katalogTalimat(tanim) {
  const p = tanim?.sahnePolitikasi;
  if (!p) return "";
  return "## PRODUCTION ENGINE — MANDATORY (overrides all legacy examples)\n" +
    "All physical 3D scenes MUST use tip=blender. Never use legacy Three.js types or substitute stock images for missing geometry. " +
    "Allowed types: " + p.izinliTipler.join(", ") + ". At least one " + p.zorunluTip + " scene is required. " +
    "Other allowed types are genuine 2D editorial graphics only. Preserve narration and timing. " +
    "Report missing Blender capabilities as kitIhtiyaclari; Claude Code builds reusable parts, then recompiles. " +
    "Claude owns composition, materials, lights, camera and animation; approval and render integrity gates still apply.\n";
}
module.exports = { secenekleriBirlestir, planHatalari, katalogTalimat };
