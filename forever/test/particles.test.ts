import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readParticles, type ParticleHistory } from "../src/particles.ts";
import {particleMode,type ParticleMode} from "../src/particle-sprites.ts";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { modelFields } from "../tools/model-fields.ts";

// One geometry-free PFM1 model with a PFP6 sprite emitter, stored unaligned.
function fixture(hold = false, first = 0) {
  const b = Buffer.alloc(4096).subarray(3);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, count: number, stride: number) {
    b.writeUInt32LE(count, p);
    b.writeUInt32LE(end, p + 4);
    end += count * stride;
    return end - count * stride;
  }
  table(0x4c, 1, 44);
  const clip = table(0x1c, hold ? 2 : 1, 68);
  b.writeUInt32LE(1000, clip + 8);
  if (hold) {
    b.writeUInt16LE(158, clip + 68);
    b.writeUInt32LE(1001, clip + 72);
    b.writeUInt32LE(2001, clip + 76);
  }
  b.writeInt16LE(-1, table(0x34, 1, 108) + 8);
  const tex = table(0x5c, 3, 16);
  for (let i = 0; i < 3; i++) {
    const path = "__classic/" + (10 + i) + ".blp\0";
    b.write(path, table(tex + 16 * i + 8, path.length, 1));
  }
  const p = table(0x13c, first + 1, 504) + first * 504;
  b.writeUInt32LE(0x8401, p + 4);
  b.writeUInt16LE(4, p + 40);
  b.writeUInt16LE(1, p + 42);
  b[p + 44] = 2;
  b.writeUInt16LE(2, p + 48);
  b.writeUInt16LE(2, p + 50);
  b.writeFloatLE(0.1, p + 380);
  b.writeFloatLE(1, p + 388);
  function track(offset: number, values: number[], gate = false) {
    const at = p + offset;
    b.writeInt16LE(-1, at + 2);
    const ranges = table(at + 4, hold ? 2 : 1, 8);
    b.writeUInt32LE(hold && gate ? 0 : values.length - 1, ranges + 4);
    if (hold) {
      b.writeUInt32LE(gate ? 1 : 0, ranges + 8);
      b.writeUInt32LE(values.length - 1, ranges + 12);
    }
    const times = table(at + 12, values.length, 4),
      keys = table(at + 20, values.length, gate ? 1 : 4);
    values.forEach((v, i) => {
      b.writeUInt32LE(hold && gate && i ? 1001 + (i - 1) * 250 : i * 250, times + i * 4);
      if (gate) b[keys + i] = v;
      else b.writeFloatLE(v, keys + i * 4);
    });
  }
  track(52, [4]);
  track(164, [2]);
  track(192, [1]);
  track(220, [2]);
  track(476, hold ? [1, 0, 1] : [1, 1, 0, 1], true);
  const extra = Buffer.alloc(248);
  extra.writeUInt32LE(0x70000000, 76);
  [0, 1, 2].forEach((value, i) => extra.writeUInt32LE(value, 80 + 4 * i));
  for (const at of [92, 96, 132, 136]) extra.writeFloatLE(1, at);
  for (const [at, values] of [
    [8, [0, 0, 1, 4]],
    [16, [0, 2, 1, 2]],
    [24, [0, 1, 0, 0, 1, 0, 1, 0]],
    [32, [0, 1, 1, 0]],
    [40, [0, 0.5, 1, 1, 1.5, 2]],
    [140, [0, 0, 1, 0.5]],
  ] as const) {
    extra.writeUInt32LE(2, at);
    extra.writeUInt32LE(end, at + 4);
    for (const n of values) {
      b.writeFloatLE(n, end);
      end += 4;
    }
  }
  const footer = end + 248 * (first + 1);
  extra.copy(b, end + 248 * first);
  b.write("PFP6", footer);
  b.writeUInt32LE(end, footer + 4);
  b.writeUInt32LE(first + 1, footer + 8);
  return { bytes: b.subarray(0, footer + 12), p, end, footer };
}

test("decoder audit separates skipped emitters, byte settings, curves and legacy copies", () => {
  const { bytes, footer } = fixture(false, 1);
  const { fields, error } = modelFields(123, bytes);
  assert.equal(error, undefined);
  function counts(path: string) {
    const row = fields.find(f => f.path === path)!;
    return [row.read, row.present];
  }
  assert.deepEqual(counts("PFM1.particles[].flags"), [2, 2]);
  assert.deepEqual(counts("PFM1.particles[].head"), [1, 2]);
  assert.deepEqual(counts("PFM1.particles[].legacyHeadCells"), [0, 2]);
  assert.deepEqual(counts("PFP6.extensions[].headCell"), [1, 2]);
  assert.deepEqual(counts("PFP6.extensions[].color"), [1, 2]);
  assert.deepEqual(counts("PFP6.extensions[].gravity.x"), [0, 2]);
  bytes.write("XXXX", footer);
  assert.match(modelFields(123, bytes).error!, /PFP6/);
});

function setup(bytes: Uint8Array) {
  const def = readParticles(bytes),
    calls: string[] = [];
  const fx = def.spawn((key, flags) => {
    calls.push(key);
    assert.equal(flags, 3);
    return new T.Texture();
  });
  const draw = fx.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  function snapshot() {
    const a = draw.geometry.getAttribute("center") as T.InterleavedBufferAttribute;
    return Array.from(a.data.array.slice(0, draw.geometry.instanceCount * a.data.stride));
  }
  return { def, calls, draw, snapshot, ...fx };
}

test("comparison sprites carry the original WebGL sample and complete GPU inputs across seeks",()=>{
  const frames=(mode:ParticleMode)=>{
    particleMode(mode);
    const fx=setup(fixture().bytes);
    return [250,800,400,250].map(t=>{
      fx.sample(t,t+1000,42);
      return fx.snapshot();
    });
  };
  try{
    const cpu=frames("cpu"),gpu=frames("compute"),both=frames("compare");
    for(const [i,raw] of both.entries()){
      assert.ok(raw.length>0);
      assert.equal(raw.length/39,cpu[i].length/19);
      assert.equal(raw.length/39,gpu[i].length/25);
      for(let j=0;j<raw.length/39;j++){
        const pair=raw.slice(j*39,j*39+39);
        assert.deepEqual(pair.slice(0,19),cpu[i].slice(j*19,j*19+19));
        assert.deepEqual(gpu[i].slice(j*25,j*25+25),[
          ...pair.slice(pair[22]<0?0:25,pair[22]<0?6:31),...pair.slice(31),
          ...pair.slice(14,18),0,...pair.slice(19,25)]);
      }
    }
    assert.deepEqual(both[0],both.at(-1));
  }finally{particleMode("cpu");}
});

test("adjacent sprite batches preserve draw order, emitter evidence and seeds across rewinds", () => {
  const { bytes, p, end } = fixture(false, 1);
  bytes.copy(bytes, p - 504, p, p + 504);
  bytes.copy(bytes, end, end + 248, end + 496);
  const grouped = setup(Buffer.from(bytes));
  // Change just the shader's UV zoom to force two otherwise identical passes.
  bytes.writeFloatLE(2, end + 92);
  const separate = setup(bytes);
  assert.equal(grouped.mesh.children.length, 1);
  assert.equal(separate.mesh.children.length, 2);
  function frame(fx: typeof grouped, t: number) {
    const sources: number[] = [];
    fx.sample(t,t+1000,42,Infinity,0,undefined,undefined,i => sources.push(i));
    const rows = fx.mesh.children.flatMap(child => {
      const {geometry} = child as typeof fx.draw;
      const a = geometry.getAttribute("center") as T.InterleavedBufferAttribute;
      return Array.from(a.data.array.slice(0,geometry.instanceCount * a.data.stride));
    });
    return {sources, rows};
  }
  for (const t of [250,800,1950,4800,250,1950]) {
    const actual = frame(grouped,t);
    assert.deepEqual(actual.sources,[0,1]);
    assert.deepEqual(actual,frame(separate,t));
  }
});

test("direct emitters animate heads, velocity tails, flipbooks and independent color curves", () => {
  const { def, calls, draw, snapshot, sample } = setup(fixture().bytes);
  assert.equal(def.count, 1);
  assert.equal(def.skipped, 0);
  assert.deepEqual(calls, ["read:id:10", "read:id:11", "read:id:12"]);
  assert.deepEqual(def.keys, calls);
  assert.equal(draw.material.defines.MULTI, true);
  assert.equal(draw.material.defines.THREE_COLORS, true);
  assert.equal(draw.material.defines.ALPHA_SCALE, "4.0");
  assert.ok(sample(250, 1250));
  assert.equal(draw.geometry.instanceCount, 4);
  const frame = snapshot();
  assert.deepEqual(frame.slice(0, 3), [0, 0, 0.9375]);
  assert.deepEqual(frame.slice(6, 14), [0.75, 1.25, 0, 0.125, 0.75, 0.25, 0, 0.75]);
  assert.equal(frame[18], 1);
  assert.ok(Math.abs(frame[19 + 5] + 0.35) < 1e-6);
  assert.equal(frame[19 + 18], 2);
});

test("reverse attachment time controls birth gates while particle age and release use wall time",()=>{
  const {def}=setup(fixture().bytes);
  const fx=def.spawn(()=>new T.Texture(),.25,{kit:90,startMs:600,clip:0,speed:-1,flags:0});
  const draw=fx.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
  assert.equal(draw.material.uniforms.effectAlpha.value,.25);
  // The fixture disables emission in [500,750). Reversing from 600
  // first enables it just after 100 ms. Existing particles still age forward.
  const frame=(ms:number)=>{
    fx.sample(ms,ms+4000,42,300);
    return [draw.geometry.instanceCount,draw.geometry.getAttribute("center").getZ(0)];
  };
  assert.equal(frame(90)[0],0);
  const first=frame(200);
  assert.equal(first[0],4);
  assert.ok(first[1]>0 && first[1]<.4);
  assert.ok(frame(400)[1]>first[1]);
  assert.equal(frame(1150)[0],0);
  assert.deepEqual(frame(200),first);
});

test("burst gates re-arm, then emission stops while the final particles finish", () => {
  const { def, draw, sample } = setup(fixture().bytes);
  assert.equal(def.tailMs, 1000);
  assert.ok(sample(800, 800, 7, 850));
  assert.equal(draw.geometry.instanceCount, 8);
  assert.ok(sample(1050, 1050, 7, 850));
  assert.equal(draw.geometry.instanceCount, 4);
  assert.equal(sample(1750, 1750, 7, 850), false);
  assert.equal(sample(2200, 2200, 7, 850), false);
});

function movingEffect(kind: "world" | "local" | "missile" | "planted", motion?:number) {
  const { bytes, p } = fixture();
  if (kind === "local") bytes.writeUInt32LE(0x8411, p + 4);
  const stage = new T.Scene(), camera = new T.Camera(), host = new T.Group();
  stage.add(host);
  host.scale.setScalar(2);
  const v: Visual = {
    id: 1, instance: 1, kit: 3, spell: 4, fileDataID: 5, attachment: -1,
    start: 1000, end: 1850, scale: 1.5, loop: false,
  };
  if (kind==="planted") {
    v.plantedAt=1000;
    v.offset=[1,-1,0];
    v.rotation=[Math.PI/2,0,0];
  }
  if (kind === "missile") v.missile = { id: 2, instance: 1, attachment: -1, speed: 20, motion };
  const data = { visuals: [v], ribbonModels: [], particleModels: [5], effectMeshes: [] } as unknown as Scene;
  const calls: number[] = [];
  const x = (t: number) => (t - 1000) * .02;
  const angle = (t: number) => t === 1000 ? Math.PI / 2 : 0;
  const effects = spells(stage, data, () => bytes, () => new T.Texture(),
    () => { throw Error("No mesh"); }, (_, slot, at, out) => {
      calls.push(at);
      assert.equal(slot, -1);
      if (kind === "missile") out.makeTranslation(x(at), 0, 0);
      else out.makeRotationY(angle(at)).scale(host.scale).setPosition(x(at), 0, 0);
      return true;
    });
  const rig = { mesh: host } as unknown as Parameters<typeof effects.show>[1];
  return (t: number) => {
    effects.begin();
    host.position.x = x(t);
    host.rotation.y = angle(t);
    effects.show("1:1", rig, t, camera.quaternion, true);
    effects.finish(t, camera);
    stage.updateMatrixWorld(true);
    const points: T.Vector3[] = [];
    stage.traverseVisible(node => {
      if (!(node instanceof T.Mesh)) return;
      const positions = node.geometry.getAttribute("center");
      for (let i=0; i<node.geometry.instanceCount; i++)
        points.push(new T.Vector3().fromBufferAttribute(positions,i).applyMatrix4(node.matrixWorld));
    });
    return { points, calls };
  };
}

test("Breath of Decay emits forward from a raised mouth at every host yaw, including on seek",()=>{
  const {bytes}=fixture(),stage=new T.Scene(),camera=new T.Camera(),host=new T.Group();
  stage.add(host);
  const v:Visual={id:1,instance:1,kit:279241,spell:1315237,fileDataID:1360444,attachment:17,
    rotation:[0,Math.PI/3,0],start:1000,end:2000,scale:1,loop:false};
  const data={visuals:[v],ribbonModels:[],particleModels:[v.fileDataID],effectMeshes:[]} as unknown as Scene;
  const mouth=(slot:number,out:T.Matrix4)=>{
    assert.equal(slot,17);
    out.makeRotationY(-Math.PI/3);
    return true;
  };
  const fx=spells(stage,data,()=>bytes,()=>new T.Texture(),()=>{throw Error("No mesh");},
    (_,slot,_time,out)=>{
      mouth(slot,out);
      out.premultiply(host.matrix);
      return true;
    });
  const rig={mesh:host,attachment:mouth} as unknown as Parameters<typeof fx.show>[1];
  for(const yaw of [0,Math.PI/2,-2.8]){
    host.rotation.z=yaw;
    for(const time of [1400,1250]){
      fx.begin();
      fx.show("1:1",rig,time,camera.quaternion,true);
      fx.finish(time,camera);
      stage.updateMatrixWorld(true);
      const forward=new T.Vector3(1,0,0).transformDirection(host.children[0].matrixWorld);
      assert.ok(forward.distanceTo(new T.Vector3(Math.cos(yaw),Math.sin(yaw),0))<1e-6);
    }
  }
});

test("world sprites retain birth scale, direction and position as the host moves, local sprites follow", () => {
  const sample = movingEffect("world");
  const {points,calls} = sample(1250);
  assert.deepEqual(calls,[1000]);
  // Birth direction is world +X, scaled by the actor and spell. Gravity remains world -Z.
  assert.ok(points[0].distanceTo(new T.Vector3(3,0,-.0625))<1e-5);
  assert.ok(sample(1400).points[0].distanceTo(new T.Vector3(4.8,0,-.16))<1e-5);
  assert.deepEqual(calls,[1000]);
  assert.deepEqual(sample(1250).points,points);
  assert.deepEqual(movingEffect("world")(1250).points,points);
  const local = movingEffect("local")(1250);
  assert.deepEqual(local.calls,[]);
  assert.ok(local.points[0].distanceTo(new T.Vector3(5,0,2.8125))<1e-5);
});

test("planted ground effects compose authored local offsets, retain yaw and stay at their cast position",()=>{
  const sample=movingEffect("planted");
  const point=sample(1250);
  assert.deepEqual(point.calls,[1000]);
  assert.ok(point.points[0].distanceTo(new T.Vector3(3,-2,-2.0625))<1e-5);
  assert.ok(sample(1400).points[0].distanceTo(new T.Vector3(4.8,-2,-2.16))<1e-5);
  assert.deepEqual(sample(1250).points,point.points);
  assert.deepEqual(point.calls,[1000]);
});

test("missile particles start on the flight path and remain behind after the head reaches its target", () => {
  const sample = movingEffect("missile");
  const first = sample(1250);
  assert.deepEqual(first.calls,[1000,1850]);
  assert.ok(first.points[0].distanceTo(new T.Vector3(0,0,1.4375))<1e-5);
  const tail = sample(1875);
  assert.deepEqual(tail.calls,[1000,1850]);
  assert.ok(tail.points[4].distanceTo(new T.Vector3(15,0,.734375))<1e-5);
  assert.deepEqual(sample(1250).points,first.points);
  assert.deepEqual(movingEffect("missile")(1875).points,tail.points);
});

test("accelerated missile births use the historical path even after a backward seek", () => {
  const warm = movingEffect("missile", 4659);
  warm(1008.73);
  warm(1329.37);
  const tail = warm(1875).points;
  const p = 750 / 850;
  assert.ok(Math.abs(tail[4].x - 17 * p * (.2 + p) / 1.2) < 1e-5);
  assert.deepEqual(tail, movingEffect("missile", 4659)(1875).points);
  warm(1417.25);
  assert.deepEqual(warm(1875).points, tail);
});

test("a cold seek skips expired world births without losing them on a backward seek", () => {
  const sample = movingEffect("world");
  assert.deepEqual(sample(2050).calls,[1750]);
  const back = sample(1250);
  assert.deepEqual(back.calls,[1750,1000]);
  assert.deepEqual(back.points,movingEffect("world")(1250).points);
});

test("a half-second missile particle born on tick 51 expires identically on cold and reverse seeks", () => {
  const { bytes, p } = fixture();
  bytes.writeUInt32LE(1, p + 4);
  bytes.writeFloatLE(60, bytes.readUInt32LE(p + 220 + 24));
  bytes.writeFloatLE(.5, bytes.readUInt32LE(p + 192 + 24));
  const space={current:new T.Matrix4(),inverse:new T.Matrix4(),at:()=>new T.Matrix4()};
  function run(times:number[]) {
    const {sample,snapshot}=setup(bytes);
    const history:ParticleHistory=[];
    for (const t of times) assert.ok(sample(t,243760+t,17,967,0,history,space));
    return snapshot();
  }
  const tail=run([1350]);
  assert.deepEqual(run([1352,1351,1350]),tail);
  assert.deepEqual(run([950,1350]),tail);
});

test("phase switches read their own enable keys and do not inherit particles from the preceding clip", () => {
  const { def, sample, draw } = setup(fixture(true).bytes);
  assert.ok(def.supports(0));
  assert.ok(def.supports(158));
  assert.equal(def.supports(159), false);
  assert.ok(sample(75, 1075, 3, 1000, 0));
  assert.equal(sample(75, 1075, 3, 1000, 158), false);
  assert.equal(draw.geometry.instanceCount, 0);
  assert.ok(sample(350, 1350, 3, 1000, 158));
  assert.equal(sample(75, 1075, 3, 1000, 159), false);
  assert.ok(sample(75, 1075, 3, 1000, 0));
});

test("particle diagnostics keep the source index and report one contribution for both heads and tails", () => {
  const { def, sample, snapshot } = setup(fixture(true, 1).bytes);
  assert.equal(def.skipped, 1);
  assert.deepEqual(def.indices(0), [1]);
  assert.deepEqual(def.indices(158), [1]);
  assert.deepEqual(def.indices(159), []);
  def.indices(158).pop();
  assert.deepEqual(def.indices(158), [1]);
  const drawn: number[] = [];
  const at = (t: number) => sample(t, t + 1000, 3, 1000, 158, undefined, undefined, (i) => drawn.push(i));
  assert.ok(at(350));
  const first = snapshot();
  assert.deepEqual(drawn, [1]);
  assert.equal(at(75), false);
  assert.equal(at(1000 + def.tailMs), false);
  assert.deepEqual(drawn, [1]);
  assert.ok(at(350));
  assert.deepEqual(snapshot(), first);
  assert.deepEqual(drawn, [1, 1]);
});

test("continuous births stay deterministic on arbitrary seeks, replay and socket reuse", () => {
  const { bytes, p } = fixture();
  bytes.writeUInt32LE(1, p + 4);
  bytes.writeFloatLE(120, bytes.readUInt32LE(p + 220 + 24));
  const { sample, snapshot } = setup(bytes);
  assert.ok(sample(1350, 2350, 13));
  const first = snapshot();
  assert.ok(first.length && first.every(Number.isFinite));
  assert.ok(sample(345678, 346678, 13));
  const far = snapshot();
  sample(1350, 2350, 13);
  assert.deepEqual(snapshot(), first);
  sample(1350, 2350, 14);
  assert.notDeepEqual(snapshot(), first);
  const cold = setup(bytes);
  cold.sample(345678, 346678, 13);
  assert.deepEqual(cold.snapshot(), far);
});

test("emission history follows its event across reused draw slots", () => {
  const { bytes, p } = fixture();
  bytes.writeUInt32LE(1, p + 4);
  bytes.writeFloatLE(120, bytes.readUInt32LE(p + 220 + 24));
  const def = readParticles(bytes);
  const first = def.spawn(() => new T.Texture()),
    second = def.spawn(() => new T.Texture());
  const history: ParticleHistory = [];
  assert.ok(first.sample(450, 1450, 7, 1000, 0, history));
  const block = history[0].blocks.get(0);
  assert.ok(block);
  first.sample(900, 900, 13);
  assert.ok(second.sample(550, 1550, 7, 1000, 0, history));
  assert.equal(history[0].blocks.get(0), block);
  const cold = setup(bytes);
  cold.sample(550, 1550, 7, 1000);
  const draw = second.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
  const buffer = (draw.geometry.getAttribute("center") as T.InterleavedBufferAttribute).data;
  assert.deepEqual(Array.from(buffer.array.slice(0, draw.geometry.instanceCount * buffer.stride)), cold.snapshot());
});

test("never substitute sprites for child models or trust corrupt extension offsets", () => {
  const { bytes, p, footer } = fixture();
  bytes.writeUInt32LE(14, p + 24);
  const def = readParticles(bytes);
  assert.equal(def.count, 0);
  assert.equal(def.skipped, 1);
  assert.deepEqual(def.keys, []);
  bytes.writeUInt32LE(1, footer + 4);
  assert.throws(() => readParticles(bytes), /directory/);
});

test("TXAC selects each layer independently, including polar and plain scrolling modes", () => {
  const { bytes, end } = fixture();
  for (const selector of [0, 1, 0x100, 0x301, 0x303]) {
    bytes.writeUInt32LE(selector, end + 152);
    const { draw, sample } = setup(bytes);
    assert.ok(sample(125, 1125, 1, 500));
    const { TXAC, SECOND_MODE, THIRD_MODE } = draw.material.defines;
    assert.equal(TXAC, !!selector);
    assert.equal(SECOND_MODE, selector & 255);
    assert.equal(THIRD_MODE, selector >>> 8);
  }
  for (const selector of [2, 0x401, 0x10000]) {
    bytes.writeUInt32LE(selector, end + 152);
    assert.equal(readParticles(bytes).count, 0);
  }
  bytes.writeUInt32LE(1, end + 152);
  bytes.writeUInt32LE(0, end + 76);
  assert.equal(readParticles(bytes).count, 0);
});
