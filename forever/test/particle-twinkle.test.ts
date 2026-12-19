import assert from "node:assert/strict";
import test from "node:test";
import {Texture, type InstancedBufferGeometry, type InterleavedBufferAttribute, type Mesh} from "three";
import {particleMode, type ParticleMode} from "../src/particle-sprites.ts";
import {readParticles} from "../src/particles.ts";
import {worldModel} from "./world-model.ts";

// Add one burst to the test model. The two axes grow independently of
// the twinkle range so a dropped or double-applied scale is observable.
function emitter(lo:number, hi=lo, frequency=10, chance=1) {
  const model=worldModel(), p=model.length, rate=p+220;
  const keys=p+504, size=keys+16, extra=size+24, footer=extra+248;
  const b=Buffer.concat([model,Buffer.alloc(footer+12-p)]);
  function table(field:number, offset:number, count=1) {
    b.writeUInt32LE(count,field);
    b.writeUInt32LE(offset,field+4);
  }
  table(0x13c,p);
  b.writeUInt32LE(0x8000,p+4);
  b.writeUInt16LE(1,p+42);
  b.writeInt16LE(-1,rate+2);
  table(rate+4,keys);
  table(rate+12,keys+8);
  table(rate+20,keys+12);
  b.writeFloatLE(1,keys+12);
  [frequency,chance,lo,hi].forEach((v,i)=>b.writeFloatLE(v,p+384+4*i));
  table(extra+40,size,2);
  [0,1/64,1/32,1,1/32,1/16].forEach((v,i)=>b.writeFloatLE(v,size+4*i));
  for (const offset of [92,96,132,136]) b.writeFloatLE(1,extra+offset);
  b.write("PFP6",footer);
  b.writeUInt32LE(extra,footer+4);
  b.writeUInt32LE(1,footer+8);
  return b;
}

function sampler(bytes:Buffer, mode:ParticleMode) {
  const previous=particleMode();
  try {
    particleMode(mode);
    const fx=readParticles(bytes).spawn(()=>new Texture());
    const draw=fx.mesh.children[0] as Mesh<InstancedBufferGeometry>;
    const data=(draw.geometry.getAttribute("dimensions") as InterleavedBufferAttribute).data.array;
    return (ms:number)=>{
      if (!fx.sample(ms,ms+1000,42)) return [];
      assert.equal(draw.geometry.instanceCount,1);
      const pair=(i:number)=>[data[i],data[i+1]];
      return mode==="compare" ? [...pair(6),...pair(31)] : pair(6);
    };
  } finally { particleMode(previous); }
}

test("fixed twinkle multiplies the CPU lifetime curve and both compute inputs exactly once",()=>{
  for (const factor of [15,60,0.3]) {
    const bytes=emitter(factor), cpu=sampler(bytes,"cpu"), gpu=sampler(bytes,"compute"), both=sampler(bytes,"compare");
    for (const ms of [0,500,750,0]) {
      const multiplier=Math.fround(factor), x=multiplier*(1+ms/1000)/64;
      const dimensions=[Math.fround(x),Math.fround(2*x)], scales=[multiplier,multiplier];
      assert.deepEqual(cpu(ms),dimensions);
      assert.deepEqual(gpu(ms),scales);
      assert.deepEqual(both(ms),[...dimensions,...scales]);
    }
  }
});

test("unit, unset and zero-frequency constants keep their original size",()=>{
  for (const bytes of [emitter(1),emitter(0),emitter(0,0,0),emitter(60,60,0),emitter(-1)])
    assert.deepEqual(sampler(bytes,"compare")(500),[1.5/64,1.5/32,1,1]);
});

test("twinkle still samples varying ranges and gates equal ranges on the seeded clock",()=>{
  const varying=sampler(emitter(0.5,1.5),"compute"), gated=sampler(emitter(15,15,10,0.5),"compute");
  const frames=[0,50,100,200,300,400,500,600,700,800,900,0].map(ms=>{
    const [x,y]=varying(ms);
    assert.ok(x>=0.5 && x<=1.5);
    assert.equal(x,y);
    assert.deepEqual(gated(ms),x<=1 ? [15,15] : []);
    return x;
  });
  assert.equal(frames[0],frames[1]);
  assert.equal(frames[0],frames.at(-1));
  assert.ok(frames.some(x=>x<1) && frames.some(x=>x>1));
  assert.deepEqual(sampler(emitter(60,60,10,0),"cpu")(0),[]);
});
