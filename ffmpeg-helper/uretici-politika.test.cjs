"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {secenekleriBirlestir,planHatalari,katalogTalimat} = require("./uretici-politika.cjs");
const tanim = require("../pilot-animasyon/uretici.json");
const plan = (...types) => ({sahneler:types.map(tip=>({tip}))});
test("production policy cannot be disabled by channel or job",()=>{
  assert.equal(secenekleriBirlestir(tanim,{blender3D:false},{blender3D:false}).blender3D,true);
  assert.equal(secenekleriBirlestir(tanim,{foo:1},{foo:2}).foo,2);
});
test("legacy-only, mixed legacy, malformed and editorial-only plans fail closed",()=>{
  for(const x of [plan("sokak"),plan("blender","kesit"),plan("kapak","asBuilt"),null,{sahneler:[null]},plan("unknown")])
    assert.ok(planHatalari(tanim,x).length);
  assert.deepEqual(planHatalari(tanim,plan("blender","kapak","asBuilt","grafikLevha")),[]);
  assert.ok(planHatalari({sahnePolitikasi:{}},plan("blender")).length);
});
test("policy does not change unrelated packages",()=>{
  assert.deepEqual(planHatalari({},plan("legacy")),[]);
  assert.equal(secenekleriBirlestir({}, {blender3D:false}).blender3D,false);
  assert.equal(katalogTalimat({}),"");
});
test("compiler and production whitelist are identical",async()=>{
  const {BLENDER_2D_TIPLER}=await import("../pilot-animasyon/araclar/blender-plan.mjs");
  assert.deepEqual([...BLENDER_2D_TIPLER].sort(),[...tanim.sahnePolitikasi.izinliTipler].sort());
  assert.match(katalogTalimat(tanim),/MANDATORY/);
});
