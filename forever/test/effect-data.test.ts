import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { readEffectData, BEAM_ORIGIN, CSL } from "../src/effect-data.ts";

function fixture() {
  const b = Buffer.alloc(1221).subarray(3);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, stride: number, n = 1) {
    b.writeUInt32LE(n, p);
    b.writeUInt32LE(end, p+4);
    end += n*stride;
    return end - n*stride;
  }
  function track(p: number, width: number, global = false) {
    b.writeUInt16LE(1, p);
    b.writeInt16LE(global ? 0 : -1, p+2);
    b.writeUInt32LE(1, table(p+4, 8)+4);
    const times = table(p+12, 4, 2);
    b.writeUInt32LE(global ? 0 : 100, times);
    b.writeUInt32LE(global ? 400 : 600, times+4);
    return table(p+20, width, 2);
  }
  const clip = table(0x1c, 68);
  b.writeUInt32LE(100, clip+4);
  b.writeUInt32LE(1100, clip+8);
  b.writeUInt32LE(400, table(0x14, 4));
  table(0x34, 108, 2);
  const socket = table(0x104, 48), slots = table(0x10c, 2, 21);
  b.fill(255, slots, slots+40);
  b.writeUInt32LE(20, socket);
  b.writeUInt32LE(1, socket+4);
  b.writeFloatLE(2, socket+8);
  b[track(socket+20, 1)] = 1;
  const tint = table(0x54, 56);
  const rgb = track(tint, 12);
  b.writeFloatLE(1, rgb);
  b.writeFloatLE(1, rgb+16);
  const opacity = track(tint+28, 2);
  b.writeInt16LE(32767, opacity);
  const alpha = table(0x64, 28, 2);
  const weight = track(alpha+28, 2, true);
  b.writeInt16LE(32767, weight+2);
  b.writeUInt16LE(1, table(0xa4, 2));
  const batch = table(table(0x4c, 44)+32, 24, 2);
  b.writeUInt16LE(2, batch+14);
  b.writeInt16LE(-1, batch+24+8);
  b.writeInt16LE(-1, batch+24+20);
  return { bytes: b.subarray(0, end), socket, batch };
}

test("skin batching checks authored color, weight and UV animation bindings",()=>{
  const {bytes,batch}=fixture();
  bytes.copy(bytes,batch+24,batch,batch+24);
  const same=()=>readEffectData(bytes).sameTracks(0,1);
  assert.equal(same(),true);
  for(const field of [8,20,22]){
    bytes.writeUInt16LE(0xffff,batch+24+field);
    assert.equal(same(),false);
    bytes.writeUInt16LE(0,batch+24+field);
  }
});

test("beam and missile origins share the first authored casting marker",()=>{
  const header=fixture().bytes;
  const bytes=Buffer.concat([header,Buffer.alloc(88)]);
  bytes.writeFloatLE(-1,0xbc);
  bytes.writeFloatLE(3,0xc8);
  const pose=[new Matrix4(),new Matrix4().makeTranslation(3,4,5)], out=new Matrix4();
  const fallback=readEffectData(bytes).sample(0,0)!;
  assert.equal(fallback.attachment(CSL,pose,out),undefined);
  fallback.attachment(BEAM_ORIGIN,pose,out);
  assert.deepEqual(out.elements.slice(12,15),[0,0,3]);
  bytes.writeUInt32LE(2,0x114);
  bytes.writeUInt32LE(header.length,0x118);
  for(const p of [header.length,header.length+44]) {
    bytes.write("$CSL",p);
    bytes.writeUInt32LE(1,p+8);
    bytes.writeFloatLE(p===header.length?2:10,p+12);
    bytes.writeFloatLE(-1,p+16);
    bytes.writeFloatLE(1,p+20);
  }
  const frame=readEffectData(bytes).sample(0,0)!;
  for(const slot of [CSL,BEAM_ORIGIN]) {
    frame.attachment(slot,pose,out);
    assert.deepEqual(out.elements.slice(12,15),[5,3,6]);
  }
});

test("attachment uses the animated bone basis and respects discrete visibility", () => {
  const data = readEffectData(fixture().bytes);
  const pose = [new Matrix4(), new Matrix4().makeRotationZ(Math.PI/2).setPosition(5, 6, 7)];
  const out = new Matrix4();
  const frame = data.sample(0, 499)!;
  assert.equal(frame.attachment(19, pose, out), undefined);
  assert.equal(frame.attachment(20, pose, out), out);
  assert.ok(new Vector3(1, 0, 0).applyMatrix4(out).distanceTo(new Vector3(5, 9, 7)) < 1e-8);
  assert.equal(data.sample(0, 500)!.attachment(20, pose, out), undefined);
});

test("probe attachment gates match full frames without writing material tracks", () => {
  const {bytes}=fixture(), slots=new Set([20]);
  const full=readEffectData(bytes), probe=readEffectData(bytes,slots);
  slots.clear();
  const pose=[new Matrix4(),new Matrix4().makeTranslation(3,4,5)];
  for(const time of [650,0,499,500,700,25]) {
    const f=full.sample(0,time)!, p=probe.sample(0,time)!;
    assert.deepEqual(p.attachment(20,pose,new Matrix4()),f.attachment(20,pose,new Matrix4()));
    assert.equal(p.batches[0].opacity,1);
  }
  assert.equal(probe.sample(16,0),undefined);
  assert.deepEqual(probe.socketBones,[1]);
  assert.equal(readEffectData(bytes,slots).sample(0,0)!.attachment(20,pose,new Matrix4()),undefined);
});

test("batch colors and alpha multiply the selected global texture weight at independent times", () => {
  const data = readEffectData(fixture().bytes);
  assert.equal(data.sample(16, 0), undefined);
  const { batches: [animated, plain] } = data.sample(0, 250, 500)!;
  assert.deepEqual(animated.color.toArray(), [0.5, 0.5, 0]);
  assert.deepEqual(animated.weights, [0.25]);
  assert.equal(animated.opacity, 0.125);
  assert.deepEqual(plain.color.toArray(), [1, 1, 1]);
  assert.equal(plain.opacity, 1);
  data.sample(0, 0, 200);
  assert.equal(animated.opacity, 0.5);
});

test("broken attachment and material references are rejected", () => {
  const { bytes, socket, batch } = fixture();
  bytes.writeUInt32LE(2, socket+4);
  assert.throws(() => readEffectData(bytes), /attachment/);
  bytes.writeUInt32LE(1, socket+4);
  bytes.writeInt16LE(1, batch+8);
  assert.throws(() => readEffectData(bytes), /batch color/);
  bytes.writeInt16LE(0, batch+8);
  bytes.writeUInt16LE(2, bytes.readUInt32LE(0xa8));
  assert.throws(() => readEffectData(bytes), /weight index/);
});
