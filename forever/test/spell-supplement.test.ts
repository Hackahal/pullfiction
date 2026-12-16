import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { correctTints, withSupplement } from "../tools/spell-supplement.ts";

test("constant RGB applies only to verified white defaults on subsequent clips",()=>{
  const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
  const p=0x14c, first=p+56, bytes=Buffer.alloc(first+24);
  bytes.write("PFM1",0x144);
  for (const [offset,n] of [[0x1c,2],[0x54,1],[0x58,p],[p,0xffff0000],[p+20,2],[p+24,first]])
    bytes.writeUInt32LE(n,offset);
  bytes.writeFloatLE(.75,first);
  for(let i=12;i<24;i+=4) bytes.writeFloatLE(1,first+i);
  const target=Buffer.from(bytes);
  bytes.copy(target,first+12,first,first+12);
  const repair={before:sha(bytes),after:sha(target),rows:[0]};
  assert.deepEqual(correctTints(Buffer.from(bytes),repair),target);
  assert.throws(()=>correctTints(Buffer.from(bytes),{...repair,after:""}),/Incorrect tint/);
  assert.throws(()=>correctTints(target,repair),/Incompatible tint/);
  assert.throws(()=>correctTints(target,{...repair,before:sha(target)}),/Non-default tint/);
});

test("TXAC correction changes verified PFP6 emitter words only, leaving the base intact", t=>{
  const dir=mkdtempSync(join(tmpdir(),"forever-overlay-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const key="model:id:8", offset=0x14c;
  const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
  const source=Buffer.alloc(offset+248*2+12);
  source.write("PFP6",source.length-12);
  source.writeUInt32LE(offset,source.length-8);
  source.writeUInt32LE(2,source.length-4);
  source.writeUInt32LE(0x303,offset+248+152);
  const target=Buffer.from(source);
  target.writeUInt32LE(0x303,offset+152);
  target.writeUInt32LE(0x101,offset+248+152);
  const build={product:"wowf" as const,version:"1.60",buildKey:"a".repeat(32)};
  const base={build,revision:"d".repeat(64),read:()=>Buffer.from(source),has:(k:string)=>k===key,release(){}};
  const repair={before:sha(source),after:sha(target),modes:[0x303,0x101]};
  const manifest={schema:1,status:"ready",kind:"spell-supplement",chunks:{},files:{},build,textures:{},
    revision:"b".repeat(64),parentRevision:base.revision,txacOrder:"materials-first",txacRepairs:{[key]:repair}};
  const read=()=>{
    writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest));
    return withSupplement(base,dir).read(key);
  };
  assert.deepEqual(read(),target);
  assert.deepEqual(base.read(),source);
  repair.modes[0]=0;
  assert.throws(read,/Incorrect TXAC repair/);
  repair.modes.pop();
  assert.throws(read,/Invalid TXAC table/);
  repair.before=sha(target);
  assert.throws(read,/Incompatible TXAC base/);
  manifest.txacOrder="old";
  assert.throws(read,/Rebuild supplement/);
});
