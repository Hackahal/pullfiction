import { readSkin } from "../src/skin.ts";
import { readParticles } from "../src/particles.ts";
import { readRibbons } from "../src/ribbons.ts";
import { withModelView } from "../src/field-view.ts";
import { mergeFields } from "./field-audit.ts";
import type { FieldRow } from "./log-fields.ts";
import { particleFields, extensionFields } from "./particle-fields.ts";
import { visualFields } from "./visual-fields.ts";

// PFM1 tables emitted by scripts/classic_compat.py. Measure actual scalar
// accesses by the production decoders. Do not equate reading a directory
// count with consuming any record in that section.
const tables:[number,string,number][]=[
  [0x14,"globalSequences",4],[0x1c,"sequences",68],[0x24,"sequenceLookup",2],[0x2c,"playableLookup",4],
  [0x34,"bones",108],[0x3c,"keyBones",2],[0x44,"vertices",48],[0x4c,"profiles",44],
  [0x54,"colors",56],[0x5c,"textures",16],[0x64,"alpha",28],[0x74,"uvAnimations",84],
  [0x7c,"textureReplacements",2],[0x84,"materials",4],[0x8c,"boneLookup",2],
  [0x94,"textureLookup",2],[0x9c,"uvLookup",2],[0xa4,"transparencyLookup",2],[0xac,"uvAnimationLookup",2],
  [0xec,"collisionIndices",2],[0xf4,"collisionVertices",12],[0xfc,"collisionNormals",12],
  [0x104,"attachments",48],[0x10c,"attachmentLookup",2],[0x114,"events",44],
  [0x11c,"lights",212],[0x124,"cameras",124],[0x12c,"cameraLookup",2],
  [0x134,"ribbons",220],[0x13c,"particles",504],
];
const profileTables:[number,string,number][]=[
  [0,"lookup",2],[8,"triangles",2],[16,"properties",4],[24,"sections",32],[32,"draws",24],
];
const segments:Record<string,[string,number,number][]> = {
  ...visualFields,particles:particleFields,extensions:extensionFields,
  vertices:[["position",0,12],["weights",12,16],["boneIndices",16,20],["normal",20,32],["uv0",32,40],["uv1",40,48]],
  profiles:[["lookup",0,8],["triangles",8,16],["properties",16,24],["sections",24,32],["draws",32,40],["boneCount",40,44]],
  sections:[["id",0,2],["indexHigh",2,4],["vertexStart",4,6],["vertexCount",6,8],["indexStart",8,10],
    ["indexCount",10,12],["boneCount",12,14],["boneStart",14,16],["influences",16,18],["centerBone",18,20],["center",20,32]],
  draws:[["flags",0,1],["priority",1,2],["shader",2,4],["section",4,6],["geoset",6,8],["color",8,10],
    ["material",10,12],["layer",12,14],["layerCount",14,16],["textures",16,18],["uv",18,20],["alpha",20,22],["uvAnimation",22,24]],
  sequences:[["id",0,2],["variation",2,4],["start",4,8],["end",8,12],["moveSpeed",12,16],
    ["flags",16,20],["frequency",20,22],["unknown22",22,24],["replay",24,32],["blend",32,36],["bounds",36,64],["variationLinks",64,68]],
  bones:[["keyBone",0,4],["flags",4,8],["parent",8,10],["submesh",10,12],["translation",12,40],["rotation",40,68],
    ["scale",68,96],["pivot",96,108]],
  events:[["identifier",0,4],["data",4,8],["bone",8,12],["position",12,24],["timing",24,44]],
  attachments:[["identifier",0,4],["bone",4,8],["position",8,20],["enabled",20,48]],
};
const BaseView:new (buffer:ArrayBufferLike,offset:number,length:number)=>DataView=DataView;
class Meter extends BaseView {
  seen:Uint8Array;
  constructor(bytes:Uint8Array) {
    super(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    this.seen=new Uint8Array(bytes.length);
  }
  override getUint8(i:number) {this.seen[i]=1;return super.getUint8(i);}
  override getUint32(i:number,le?:boolean) {this.seen[i]=1;return super.getUint32(i,le);}
  override getUint16(i:number,le?:boolean) {this.seen[i]=1;return super.getUint16(i,le);}
  override getInt16(i:number,le?:boolean) {this.seen[i]=1;return super.getInt16(i,le);}
  override getFloat32(i:number,le?:boolean) {this.seen[i]=1;return super.getFloat32(i,le);}
}

export function modelFields(file:number,bytes:Buffer) {
  const meter=new Meter(bytes);
  const rows=new Map<string,FieldRow>();
  let error:string|undefined;
  try {
    withModelView(bytes,meter,()=>{
      readSkin(bytes);
      if (bytes.readUInt32LE(0x13c)) readParticles(bytes);
      if (bytes.readUInt32LE(0x134)) readRibbons(bytes);
    });
  } catch (e) { error=String(e); }
  function record(prefix:string,name:string,stride:number,start:number,count:number) {
    if (!count) return;
    if (start<0x14c || start+count*stride>bytes.length) {error ??= "Invalid "+name+" bounds";return;}
    const ranges:[string,number,number][]=[["",0,stride],...segments[name] ?? []];
    for (const [part,from,to] of ranges) {
      let read=0;
      for(let i=0,p=start;i<count;i++,p+=stride) {
        for (let j=p+from;j<p+to;j++) if (meter.seen[j]) { read++;break; }
      }
      const path=prefix+name+"[]"+(part?"."+part:"");
      mergeFields(rows,[{path,present:count,read,...(read<count && {example:file})}]);
    }
    if (name==="profiles") {
      for (let i=0;i<count;i++) walk(start+i*stride,profileTables,"PFM1.profiles[].");
    }
    if (name==="particles") {
      const footer=bytes.length-12;
      const offset=bytes.readUInt32LE(footer+4);
      if (bytes.toString("latin1",footer,footer+4)!=="PFP6" ||
          bytes.readUInt32LE(footer+8)!==count || offset+248*count!==footer) {
        error ??= "Missing or mismatched PFP6 particle directory";
      } else record("PFP6.","extensions",248,offset,count);
    }
  }
  function walk(base:number,layout:typeof tables,prefix:string) {
    for (const [header,name,stride] of layout) {
      const p=base+header;
      if (p+8>bytes.length) break;
      record(prefix,name,stride,bytes.readUInt32LE(p+4),bytes.readUInt32LE(p));
    }
  }
  walk(0,tables,"PFM1.");
  return {file,fields:[...rows.values()],error};
}

export function inspectModels(files:Map<string,Buffer>) {
  const counters=new Map<string,FieldRow>();
  const problems:{file:number;error?:string;unread:string[]}[]=[];
  let models=0;
  for (const [key,bytes] of files) if (key.startsWith("model:id:")) {
    models++;
    const {file,fields,error}=modelFields(Number(key.slice(9)),bytes);
    mergeFields(counters,fields);
    const unread=fields.filter(f=>f.read<f.present).map(f=>f.path);
    if (unread.length || error) problems.push({file,error,unread});
  }
  return {models,fields:[...counters.values()],problems};
}
