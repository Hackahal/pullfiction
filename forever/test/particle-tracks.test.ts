import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { correctParticles, withSupplement } from "../tools/spell-supplement.ts";

const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
const clips=0x14c, ranges=clips+2*68, times=ranges+16, keys=times+8, records=keys+16, extension=records+504;
function fixture() {
  const b=Buffer.alloc(extension+248+12);
  b.write("MD20");
  b.write("PFM1",0x144);
  b.write("PFP6",extension+248);
  b.writeUInt32LE(256,4);
  b.writeUInt32LE(1,0x148);
  for (const [at,n,offset] of [[0x1c,2,clips],[0x13c,1,records],[extension+252,extension,1]]) {
    b.writeUInt32LE(n,at);
    b.writeUInt32LE(offset,at+4);
  }
  b.writeUInt32LE(100,clips+8);
  b.writeUInt32LE(101,clips+68+4);
  b.writeUInt32LE(201,clips+68+8);
  b.writeUInt32LE(1,ranges+8);
  b.writeUInt32LE(1,ranges+12);
  b.writeUInt32LE(101,times+4);
  for (const [channel,offset] of [[0,keys],[5,keys+8]]) {
    const at=records+52+28*channel;
    [0xffff0000,2,ranges,2,times,2,offset].forEach((v,j)=>b.writeUInt32LE(v,at+4*j));
  }
  b.writeFloatLE(5,keys);
  b.writeFloatLE(.25,keys+8);
  b.writeFloatLE(1,keys+12);
  const target=Buffer.from(b);
  target.writeFloatLE(5,keys+4);
  target.writeFloatLE(.25,keys+12);
  const tracks:[number,number][]=[[0,0],[0,5]];
  return {b,target,repair:{tracks,before:digest(b),after:digest(target)}};
}

test("verified supplement copies only certified physics into local clip defaults",()=>{
  const {b,target,repair}=fixture();
  assert.deepEqual(correctParticles(Buffer.from(b),repair),target);
  assert.throws(()=>correctParticles(target,repair),/Incompatible particle/);
  assert.throws(()=>correctParticles(Buffer.from(b),{...repair,after:""}),/Incorrect particle/);
  for (const channel of [6,10,-1,1.5])
    assert.throws(()=>correctParticles(b,{...repair,tracks:[[0,channel]]}),/Invalid particle channel/);
});

test("incompatible ranges, timestamps and non-default values fail closed",()=>{
  for (const [at,value] of [[ranges+8,0],[times+4,100],[keys+4,1],[keys+12,0]]) {
    const {b,repair}=fixture();
    b.writeUInt32LE(value,at);
    assert.throws(()=>correctParticles(b,{...repair,before:digest(b)}),/Invalid particle range|Non-default particle/);
  }
});

test("particle corrections follow TXAC without invalidating existing supplements", t=>{
  const dir=mkdtempSync(join(tmpdir(),"particle-tracks-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const key="model:id:8", {b,target,repair}=fixture();
  const original=Buffer.from(b);
  original.writeUInt32LE(3,extension+152);
  const build={product:"wowf" as const,version:"1.60",buildKey:"a".repeat(32)};
  const base={build,revision:"d".repeat(64),read:()=>Buffer.from(original),has:(k:string)=>k===key,release(){}};
  const txac={before:digest(original),after:digest(b),modes:[0]};
  function open(particleRepairs?:unknown) {
    const manifest={schema:1,status:"ready",kind:"spell-supplement",chunks:{},files:{},build,textures:{},
      revision:"b".repeat(64),parentRevision:base.revision,txacOrder:"materials-first",
      txacRepairs:{[key]:txac},particleRepairs};
    writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest));
    return withSupplement(base,dir);
  }
  assert.deepEqual(open().read(key),b);
  assert.deepEqual(open({[key]:repair}).read(key),target);
  assert.equal(digest(base.read()),txac.before);
  assert.throws(()=>open({"model:id:9":repair}),/Invalid model repair key/);
});
