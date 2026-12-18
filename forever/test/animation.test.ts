import assert from "node:assert/strict";
import test from "node:test";
import { Quaternion, Vector3 } from "three";
import { emitterPose, readAnimation } from "../src/animation.ts";
import {replayBody,sparseBody} from "../tools/replay-body.ts";
import {actorPoses,selectBodies,expandBody} from "../src/replay-bodies.ts";
import type {Scene} from "../src/scene.ts";

// Two clips, one independent global clock, a child listed before its parent.
const child = 0x14c + 4 + 2*68, parent = child + 108;
function model() {
  const b = Buffer.alloc(1031).subarray(7);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let cursor = 0x14c;
  function table(p: number, stride: number, count: number) {
    b.writeUInt32LE(count, p);
    b.writeUInt32LE(cursor, p+4);
    cursor += stride*count;
    return cursor - stride*count;
  }
  b.writeUInt32LE(500, table(0x14, 4, 1));
  const clips = table(0x1c, 68, 2);
  b.writeUInt32LE(1000, clips + 8);
  b.writeFloatLE(2.5, clips + 12);
  b.writeUInt16LE(16, clips + 68);
  b.writeUInt16LE(1, clips + 70);
  b.writeUInt32LE(1001, clips + 72);
  b.writeUInt32LE(2001, clips + 76);
  table(0x34, 108, 2);
  b.writeInt16LE(1, child+8);
  b.writeInt16LE(-1, parent+8);
  b.writeFloatLE(1, child+96);
  function track(p: number, global: number, ranges: number[], times: number[], keys: number[]) {
    b.writeUInt16LE(1, p);
    b.writeInt16LE(global, p+2);
    const r = table(p+4, 8, ranges.length/2);
    const t = table(p+12, 4, times.length);
    const k = table(p+20, 4 * keys.length / times.length, times.length);
    ranges.forEach((v, i) => b.writeUInt32LE(v, r+4*i));
    times.forEach((v, i) => b.writeUInt32LE(v, t+4*i));
    keys.forEach((v, i) => b.writeFloatLE(v, k+4*i));
  }
  track(parent+12, -1, [0,1, 2,3], [0,1000, 1001,1501], [0,0,0, 10,0,0, 20,0,0, 30,0,0]);
  track(child+40, -1, [0,1, 2,2], [0,1000, 1001], [0,0,0,1, 0,0,1,0, 0,0,0,1]);
  track(child+68, 0, [0,1], [0,500], [1,1,1, 3,3,3]);
  return b.subarray(0, cursor);
}

test("GPU tracks preserve parent order, pivots, independent clocks and rewinds",()=>{
  const rig=readAnimation(model());
  const clip=rig.gpuClip(0,1500,625)!;
  assert.equal(clip.count,2);
  assert.equal(clip.ms,500);
  const a=clip.keys;
  assert.deepEqual([a[0],a[1],a[8],a[9]],[1,-1,0,1]);
  assert.deepEqual([...a.slice(a[14],a[14]+3)],[1,0,0]);
  assert.equal(a[a[3]+2],-1);
  assert.equal(a[a[13]+2],500);
  assert.equal(a[a[12]+3],5);
  assert.equal(rig.gpuClip(99,0,0),undefined);
  assert.equal(rig.gpuClip(0,10,75)!.keys,a);
});

test("skin matrices combine parent movement, pivot rotation and independent global scaling", () => {
  const a = readAnimation(model());
  assert.equal(a.boneCount, 2);
  assert.deepEqual(a.sequences, [
    { id: 0, variation: 0, duration: 1000, speed: 2.5 },
    { id: 16, variation: 1, duration: 1000, speed: 0 },
  ]);
  const result = a.pose(0, 500, 125)!;
  const point = new Vector3(2, 0, 0).applyMatrix4(result[0]);
  assert.ok(point.distanceTo(new Vector3(6, 1.5, 0)) < 1e-8);
  const snapshot = result[0].clone();
  a.pose(16, 10, 0, 1);
  assert.equal(result, a.pose(0, 1500, 625));
  assert.ok(result[0].equals(snapshot));
});

test("emitter sockets share a pose only for matching local and global clocks", () => {
  const bytes = model(), reference = readAnimation(bytes), socket = emitterPose(bytes, [0]);
  for (const [ms, now] of [[500,125], [500,250], [750,250], [0,0], [500,125]]) {
    const all = reference.pose(0,ms,now)!;
    for (const i of [0,1,0]) assert.deepEqual(socket(i,0,ms,now)?.elements, all[i].elements);
  }
  assert.equal(socket(0,404,500,125), undefined);
  assert.equal(socket(1,404,500,125), undefined);
  assert.deepEqual(socket(0,0,500,125)?.elements, reference.pose(0,500,125)![0].elements);
});

test("precomputed rotation arcs match Three across hemisphere changes, small angles and rewinds",()=>{
  for(const angle of [0,.001,.1,1.3,3.8,Math.PI*2]){
    const bytes=model(),start=bytes.readUInt32LE(child+64)+16;
    const z=Math.fround(Math.sin(angle/2)),w=Math.fround(Math.cos(angle/2));
    bytes.writeFloatLE(z,start+8);bytes.writeFloatLE(w,start+12);
    const animation=readAnimation(bytes);
    const q=new Quaternion(0,0,z,w).normalize();
    const held=animation.pose(0,200,0)!.map(m=>m.clone());
    const snapshot=held[0].clone();
    for(const t of [900,100,10,998,512,200]){
      const current=animation.pose(0,t,0)!;
      const expected=new Vector3(1,0,0).applyQuaternion(new Quaternion().slerp(q,t/1000));
      const actual=new Vector3(2,0,0).applyMatrix4(current[0]);
      expected.x+=1+t/100;
      assert.ok(actual.distanceTo(expected)<1e-10);
    }
    const result=animation.pose(0,200,0,0,undefined,held);
    assert.equal(result,held);
    assert.deepEqual(result[0],snapshot);
  }
});

test("step tracks stay inside the selected variation and hold the final key", () => {
  const b = model();
  b.writeUInt16LE(0, parent+12);
  const a = readAnimation(b);
  assert.equal(a.pose(16, 0), undefined);
  assert.equal(a.pose(5, 0), undefined);
  for (const [ms, x] of [[499,20], [500,30], [999,30], [1000,20]]) {
    const matrix = a.pose(16, ms, 0, 1)![0];
    assert.deepEqual(new Vector3().applyMatrix4(matrix).toArray(), [x, 0, 0]);
  }
});

test("cached keys obey duplicate timestamps and static joints follow their moving parents after seeks", () => {
  const b = model();
  // Use all four translation keys in the first clip. Two share a timestamp.
  b.writeUInt32LE(3, b.readUInt32LE(parent+20) + 4);
  const times = b.readUInt32LE(parent+28);
  [0, 100, 100, 300].forEach((value,i) => b.writeUInt32LE(value, times+i*4));
  // The child's local pose is now constant.
  b.writeUInt32LE(0, b.readUInt32LE(child+48) + 4);
  b.writeUInt32LE(0, b.readUInt32LE(child+76) + 4);
  const a = readAnimation(b);
  for (const [ms,x] of [[100,20],[200,25],[50,5],[900,30],[99,9.9],[1100,20],[-800,25]]) {
    const matrix = a.pose(0,ms)![0];
    assert.equal(matrix.elements[12],x);
    // Skinning may modify the returned palette between samples.
    matrix.makeTranslation(-1,-1,-1);
  }
});

test("socket samplers keep their own parent chains through clip changes and seeks", () => {
  const bytes=model(), full=readAnimation(bytes), required=[0];
  const childOnly=readAnimation(bytes,required);
  required[0]=1;
  const parentOnly=readAnimation(bytes,required);
  assert.deepEqual(childOnly.active,[1,0]);
  assert.deepEqual(parentOnly.active,[1]);
  const calls=[[0,100,0],[16,450,1],[0,900,0],[16,320,1],[0,0,0]];
  const expected=calls.map(([id,t,v])=>full.pose(id,t,t+83,v)!.map(m=>m.clone()));
  for (const i of [3,0,4,2,1,1,4,0]) {
    const [id,t,v]=calls[i];
    assert.deepEqual(parentOnly.pose(id,t,t+83,v)![1],expected[i][1]);
    const pose=childOnly.pose(id,t,t+83,v)!;
    assert.deepEqual(pose,expected[i]);
    for (const m of pose) m.makeScale(2,2,2);
  }
  assert.throws(()=>readAnimation(bytes,[2]),/probe bone/);
});

test("locked billboard joints keep the authored axis, pivot and scale on camera changes and seeks",()=>{
  const viewer=new Vector3(3,4,5).normalize();
  const camera=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),viewer);
  const axes=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)];
  for (const [i,axis] of axes.entries()) {
    const b=model();
    b.writeUInt32LE(0x10<<i,child+4);
    const rig=readAnimation(b);
    const sample=(eye:Quaternion)=>rig.pose(16,0,250,1,eye)![0].clone();
    const m=sample(camera);
    assert.ok(axis.clone().transformDirection(m).distanceTo(axis)<1e-8);
    assert.ok(new Vector3(1,0,0).applyMatrix4(m).distanceTo(new Vector3(21,0,0))<1e-7);
    assert.ok(Math.abs(m.determinant()-8)<1e-6);
    const facing=axes[(i+1)%3].clone().transformDirection(m);
    assert.ok(facing.distanceTo(viewer.clone().projectOnPlane(axis).normalize())<1e-7);
    for (const sign of [-1,1]) {
      const pole=sample(new Quaternion().setFromUnitVectors(axes[2],axis.clone().multiplyScalar(sign)));
      assert.ok(Math.abs(pole.determinant()-8)<1e-6);
    }
    assert.ok(sample(camera).equals(m));
  }
});

test("spherical billboard preserves its pivot and faces the camera in model space", () => {
  const b = model();
  b.writeUInt32LE(0x208, child+4);
  const m = readAnimation(b).pose(16, 0, 0, 1, new Quaternion())![0];
  assert.deepEqual(new Vector3(1, 0, 0).applyMatrix4(m).toArray(), [21, 0, 0]);
  assert.deepEqual(new Vector3(2, 0, 0).applyMatrix4(m).toArray(), [21, 0, 1]);
});

test("rejects foreign models, cycles, malformed tracks and truncated tables", () => {
  for (const p of [0, 4, 0x144, 0x148]) {
    const b = model();
    b.writeUInt32LE(0, p);
    assert.throws(() => readAnimation(b), /header/);
  }
  const cycle = model();
  cycle.writeInt16LE(0, parent+8);
  assert.throws(() => readAnimation(cycle), /parent/);
  const invalid = model();
  invalid.writeUInt32LE(4, invalid.readUInt32LE(parent+20) + 4);
  assert.throws(() => readAnimation(invalid), /key range/);
  assert.throws(() => readAnimation(model().subarray(0, -1)), /table/);
});

test("replay bodies preserve exact CPU and GPU samples including global tracks",()=>{
  const original=model(),copy=Buffer.from(original);
  const variants=replayBody(original,new Set([0]));
  assert.deepEqual(Buffer.from(expandBody(sparseBody(variants))),variants);
  assert.equal(expandBody(original),original);
  assert.deepEqual(original,copy);
  assert.notDeepEqual(variants,original);
  const full=readAnimation(original),packed=readAnimation(variants);
  assert.deepEqual(packed.sequences,full.sequences);
  for(const ms of [0,5,500.125,999.99,1240,14]){
    assert.deepEqual(packed.pose(0,ms,ms+37),full.pose(0,ms,ms+37));
    assert.deepEqual(packed.gpuClip(0,ms,ms+37),full.gpuClip(0,ms,ms+37));
  }
});

test("shared bodies fall back to complete models for effects and rare casts in any form",()=>{
  const keys=[1,2,3,4].map(id=>"model:id:"+id);
  const scene={
    resources:[...keys],particleModels:[],ribbonModels:[],effectMeshes:[4],
    appearances:[
      {id:1,base:{fileDataID:1},forms:[]},
      {id:2,base:{fileDataID:2},forms:[{display:{fileDataID:1}}]},
      {id:3,base:{fileDataID:5,classicFileDataID:3},forms:[{display:{fileDataID:4}}]}
    ],cues:[{id:2,animations:[0],initial:[777]}]
  } as unknown as Scene;
  selectBodies(scene,{keys,clips:actorPoses,version:"test"});
  assert.deepEqual(scene.resources,[keys[0],keys[1],"actor:test:"+keys[2],keys[3]]);
  assert.deepEqual(scene.bodyKeys,{[keys[2]]:"actor:test:"+keys[2]});
});
