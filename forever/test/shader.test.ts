import assert from "node:assert/strict";
import test from "node:test";
import { modelOperation } from "../src/skin.ts";

test("PFM1 packed two-layer shaders keep UV flags independent of the pixel operation", () => {
  // Benilla classic_stage1_combine. The packed low three bits select
  // the second operation. 0x10 switches the first from Opaque to Mod.
  for (const [shader,preset] of [[6,16],[7,14],[14,16],[15,14],[16,10],[17,10],
    [19,11],[20,8],[22,9],[23,12],[27,11],[28,8]]) {
    assert.equal(modelOperation(shader,2),preset);
    assert.equal(modelOperation(shader | 0x4000,2),preset);
  }
});

test("edge fade and weighted glow shaders require the authored sample count", () => {
  assert.equal(modelOperation(0x8013,1),28);
  assert.equal(modelOperation(0x8015,2),26);
  assert.equal(modelOperation(0x8021,2),8);
  assert.equal(modelOperation(0x8021,1),undefined);
  assert.equal(modelOperation(0x8022,1),0);
  assert.equal(modelOperation(0x8022,2),undefined);
  assert.equal(modelOperation(0x8003,3),27);
  assert.equal(modelOperation(0x8003,2),undefined);
  assert.equal(modelOperation(0x8015,1),undefined);
  assert.equal(modelOperation(0x8013,2),undefined);
  assert.equal(modelOperation(0xffff,2),undefined);
});
