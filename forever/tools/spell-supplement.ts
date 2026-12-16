// Pair with spell-supplement.py. New files can only supply absent models
// and their BLPs. Older packs can receive verified material corrections.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openPack } from "./pack.ts";
import { chunks } from "../src/stage.ts";
import { predominantLayer } from "../src/clutter.ts";

type Pack = ReturnType<typeof openPack>;
type Repair = { before:string; after:string; modes:number[] };
type TintRepair = { before:string; after:string; rows:number[] };
const sha256=(data:Buffer)=>createHash("sha256").update(data).digest("hex");

type MaskRepair = [number,number,string];
type PredominantRepair = [number,string];

// Extend only the indicated MCNK payloads. The extension has no header
// pointer, so appending it preserves all existing relative field offsets.
export function correctPredominant(bytes:Buffer, rows:PredominantRepair[]) {
  const cells=[...chunks(bytes)].filter(c=>c.tag==="MCNK");
  const parts:Buffer[]=[];
  let cursor=0;
  for (const [index,hex] of rows) {
    if (!Number.isInteger(index) || !cells[index] || typeof hex!=="string" || !/^[0-9a-f]{32}$/.test(hex))
      throw Error("Invalid MPTX repair");
    const body=cells[index].body, offset=body.byteOffset-bytes.byteOffset;
    const fields=new Map([...chunks(body,128)].map(c=>[c.tag,c.body]));
    const count=(fields.get("MCLY")?.length ?? 0)/16;
    if (offset-8<cursor || fields.has("MPTX") || !Number.isInteger(count) || count<=4)
      throw Error("Unexpected MPTX repair target");
    const mask=Buffer.from(hex,"hex");
    for (let k=0;k<64;k++) if (predominantLayer(body,mask,k)>=count) throw Error("Invalid MPTX layer");
    const size=Buffer.alloc(4), header=Buffer.alloc(8);
    size.writeUInt32LE(body.length+header.length+mask.length);
    header.write("XTPM");
    header.writeUInt32LE(mask.length,4);
    parts.push(bytes.subarray(cursor,offset-4),size,bytes.subarray(offset,offset+body.length),header,mask);
    cursor=offset+body.length;
  }
  parts.push(bytes.subarray(cursor));
  return Buffer.concat(parts);
}

// Only rewrite literal MCAL runs after proving the old bytes are the
// nibble expansion of this exact mask. Never accept arbitrary file offsets.
export function correctAlpha(bytes:Buffer, rows:MaskRepair[]) {
  const cells=[...chunks(bytes)].filter(c=>c.tag==="MCNK");
  for (const [index,layer,encoded] of rows) {
    const raw=Buffer.from(encoded,"base64");
    if (!Number.isInteger(index) || !cells[index] || !Number.isInteger(layer) || layer<1 || raw.length!==4096)
      throw Error("Invalid terrain repair");
    const fields=new Map([...chunks(cells[index].body,128)].map(c=>[c.tag,c.body]));
    const table=fields.get("MCLY"), maps=fields.get("MCAL");
    if (!table || !maps || (layer+1)*16>table.length) throw Error("Missing terrain repair layer");
    const view=new DataView(table.buffer,table.byteOffset,table.byteLength);
    let p=view.getUint32(layer*16+8,true);
    const end=(layer+1)*16<table.length ? view.getUint32(layer*16+24,true) : maps.length;
    if ((view.getUint32(layer*16+4,true)&768)!==768 || end-p!==4129 || end>maps.length)
      throw Error("Unexpected terrain repair range");
    for (let i=0;i<4096;i++) {
      if (i%127===0 && maps[p++]!==Math.min(127,4096-i)) throw Error("Expected literal terrain runs");
      if (maps[p]!==((raw[i>>1]>>((i&1)*4))&15)*17) throw Error("Mismatched terrain mask");
      maps[p++]=raw[i];
    }
  }
  return bytes;
}

// Copy an existing key into white defaults only if the installed MD21
// independently confirmed a single constant RGB track. The supplement
// specifies neither a replacement colour nor a byte address.
export function correctTints(bytes:Buffer,repair:TintRepair) {
  const {before,after,rows}=repair;
  if (sha256(bytes)!==before || bytes.toString("latin1",0x144,0x148)!=="PFM1")
    throw Error("Incompatible tint base model");
  const slots=bytes.readUInt32LE(0x1c), count=bytes.readUInt32LE(0x54), offset=bytes.readUInt32LE(0x58);
  if (!Array.isArray(rows) || !rows.length || slots<2 || offset<0x14c || offset+56*count>bytes.length)
    throw Error("Invalid tint table");
  for (const i of rows) {
    if (!Number.isInteger(i) || i<0 || i>=count) throw Error("Invalid tint row");
    const p=offset+56*i, first=bytes.readUInt32LE(p+24);
    if (bytes.readUInt32LE(p)!==0xffff0000 || bytes.readUInt32LE(p+20)!==slots ||
        first<0x14c || first+slots*12>bytes.length) throw Error("Invalid tint track");
    for (let j=1;j<slots;j++) {
      const target=first+j*12;
      for (let k=0;k<12;k+=4)
        if (bytes.readFloatLE(target+k)!==1) throw Error("Non-default tint key");
      bytes.copy(bytes,target,first,first+12);
    }
  }
  if (sha256(bytes)!==after) throw Error("Incorrect tint repair");
  return bytes;
}

function corrected(bytes:Buffer,repair:Repair) {
  const {before,after,modes}=repair;
  if(sha256(bytes)!==before || bytes.subarray(-12,-8).toString()!=="PFP6")
    throw Error("Incompatible TXAC base model");
  const start=bytes.readUInt32LE(bytes.length-8), count=bytes.readUInt32LE(bytes.length-4);
  if(!Array.isArray(modes) || !count || modes.length!==count || start<0x14c || start+248*count+12!==bytes.length)
    throw Error("Invalid TXAC table");
  // openPack.read returns an independent copy. Only selectors are writable,
  // at offsets derived from this verified model rather than from the overlay.
  for(const [i,mode] of modes.entries()) {
    if(!Number.isInteger(mode) || mode<0 || mode>0xffff) throw Error("Invalid TXAC mode");
    bytes.writeUInt32LE(mode,start+248*i+152);
  }
  if(sha256(bytes)!==after) throw Error("Incorrect TXAC repair");
  return bytes;
}

export function withSupplement(base:Pack, directory?:string,lazyTextures=false):Pack {
  if (!directory) return base;
  const extra = openPack(directory);
  const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
  if (manifest.kind!=="spell-supplement" || manifest.parentRevision!==base.revision ||
      extra.build.buildKey!==base.build.buildKey || extra.build.version!==base.build.version)
    throw Error("Spell supplement belongs to a different Forever pack");
  for (const key of Object.keys(manifest.files)) {
    if (["catalog:clutter","catalog:terrain-alpha","catalog:terrain-predominant"].includes(key) && !base.has(key)) continue;
    if (!/^(model|read):id:[1-9]\d*$/.test(key) || base.has(key) ||
        key.startsWith("read:") && !Object.hasOwn(manifest.textures,key))
      throw Error("Invalid additive resource " + key);
  }
  if(manifest.txacOrder!=="materials-first") throw Error("Rebuild supplement with corrected TXAC layout");
  const repairs=new Map(Object.entries<Repair>(manifest.txacRepairs ?? {}));
  const masks=new Map(Object.entries<MaskRepair[]>(extra.has("catalog:terrain-alpha")
    ? JSON.parse(extra.read("catalog:terrain-alpha").toString()) : {}));
  const high=new Map(Object.entries<PredominantRepair[]>(extra.has("catalog:terrain-predominant")
    ? JSON.parse(extra.read("catalog:terrain-predominant").toString()) : {}));
  for (const key of [...masks.keys(),...high.keys()]) {
    if (!key.startsWith("world:") || !key.endsWith(".adt") || !base.has(key)) throw Error("Invalid terrain repair key");
  }
  const tints=new Map(Object.entries<TintRepair>(manifest.tintRepairs ?? {}));
  for(const key of [...repairs.keys(),...tints.keys()]) {
    if(!/^model:id:[1-9]\d*$/.test(key) || !base.has(key)) throw Error("Invalid TXAC repair key");
  }
  const decode = (key:string) => {
    if(extra.has(key)) return extra.read(key);
    const bytes=base.read(key), repair=repairs.get(key);
    const layers=masks.get(key);
    if (layers) correctAlpha(bytes,layers);
    const extension=high.get(key);
    if (extension) return correctPredominant(bytes,extension);
    const tint=tints.get(key);
    if (tint) correctTints(bytes,tint);
    return repair ? corrected(bytes,repair) : bytes;
  };
  // The host verifies the entire supplement on startup. Short-lived import
  // workers verify the same hashes on use instead of unpacking unused files.
  const read = (key:string) => {
    const bytes=decode(key);
    if(lazyTextures&&Object.hasOwn(manifest.textures,key)&&sha256(bytes)!==manifest.textures[key])
      throw Error("Missing or incorrect supplement texture " + key);
    return bytes;
  };
  for (const [key, hash] of Object.entries(manifest.textures)) {
    if (!/^read:id:[1-9]\d*$/.test(key) || !lazyTextures&&sha256(read(key))!==hash)
      throw Error("Missing or incorrect supplement texture " + key);
  }
  return {
    build:base.build, revision:extra.revision, read,
    has:(key:string) => base.has(key) || extra.has(key),
    release() { base.release(); extra.release(); },
  };
}
