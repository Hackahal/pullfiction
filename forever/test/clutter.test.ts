import test from "node:test";
import assert from "node:assert/strict";
import { fanPoint, scatter } from "../src/clutter.ts";
import type { GroundEffects } from "../src/clutter.ts";
import { chunks, type TerrainChunk, type WorldDoodad } from "../src/stage.ts";
import { correctAlpha, correctPredominant } from "../tools/spell-supplement.ts";
import { checkCoverage, readAlpha } from "../src/terrain.ts";

test("absolute terrain weights share one budget across both material arrays",()=>{
  const masks=[new Uint8Array(4096*4),new Uint8Array(4096*4)];
  masks[0].set([100,50,80,5]);
  masks[1][0]=20;
  assert.doesNotThrow(()=>checkCoverage(masks));
  masks[1][0]++;
  assert.throws(()=>checkCoverage(masks),/exceed 255/);
});

function fixture():TerrainChunk {
  const vertices:TerrainChunk["vertices"]=[];
  for(let y=0;y<17;y++) for(let x=0;x<9-(y&1);x++)
    vertices.push([x+(y&1)/2,y/2,(y&1)*10]);
  const data=new Uint8Array(128);
  data.fill(0x55,64,80);
  return {vertices,data,index:0,column:3,row:4,uv:[],
    indices:Array.from({length:64},(_,k)=>(k>>3)*17+(k&7)+9)};
}

test("clutter stays on all four terrain triangles, including their common peak",()=>{
  const {vertices}=fixture();
  for(const [x,y,z] of [[.5,.5,10],[.5,.25,5],[.5,.75,5],[.25,.5,5],[.75,.5,5],[1,1,0]])
    assert.deepEqual(fanPoint(vertices,0,x,y),[x,y,z]);
});

test("ground models follow the dominant layer, suppression bits, holes and seeded density",()=>{
  const cell=fixture(), tile={column:39,row:21};
  const catalog:GroundEffects={77:{density:4,slots:[1,2,3,4].map(file=>({file,weight:25,scale:[1,1],yaw:[0,0]}))}};
  const draw=()=>scatter(tile,cell,[0,77],catalog);
  const plants=draw();
  assert.equal(plants.length,64);
  const dense=scatter(tile,cell,[0,77],catalog,true);
  assert.equal(dense.length,192);
  assert.deepEqual(dense.slice(0,64),plants);
  assert.deepEqual(scatter(tile,cell,[0,77],catalog,true),dense);
  const patch=({origin:[x,y]}:WorldDoodad)=>Math.floor(y)*8+Math.floor(x);
  const extra=new Set(dense.slice(64).map(patch));
  assert.equal(extra.size,32);
  assert.ok(plants.every(p=>!extra.has(patch(p))));
  assert.deepEqual(draw(),plants);
  assert.deepEqual(plants.slice(0,4).map(p=>p.fileDataID),[1,2,3,4]);
  assert.notDeepEqual(scatter({...tile,row:22},cell,[0,77],catalog),plants);
  const [x,y]=plants[0].origin;
  const row=Math.floor(y), col=Math.floor(x);
  cell.data[80+row]=1<<col;
  assert.ok(scatter(tile,cell,[0,77],catalog,true).every(p=>patch(p)!==row*8+col));
  const masked=draw();
  assert.ok(masked.length<64 && masked.length>0);
  cell.data[80+row]=0;
  cell.indices=cell.indices.filter(i=>i!==row*17+9+col);
  assert.deepEqual(draw(),masked);
  cell.data.fill(0,64,80);
  assert.deepEqual(draw(),[]);
});

function chunk(name:string,body:Buffer) {
  const header=Buffer.alloc(8);
  header.write(name.split("").reverse().join(""));
  header.writeUInt32LE(body.length,4);
  return Buffer.concat([header,body]);
}

test("MPTX restores the high layer bits and preserves neighboring records",()=>{
  const cell=fixture(), tile={column:39,row:21};
  const catalog:GroundEffects={77:{density:1,slots:[1,2,3,4].map(file=>({file,weight:25,scale:[1,1],yaw:[0,0]}))}};
  const body=Buffer.concat([cell.data,chunk("MCLY",Buffer.alloc(16*6)),chunk("PFH1",Buffer.alloc(8))]);
  const raw=Buffer.concat([chunk("MCNK",body),chunk("MCNK",body),chunk("MCNK",body)]);
  const high=Buffer.alloc(16,0x55).toString("hex");
  const patched=correctPredominant(raw,[[0,high],[2,high]]);
  const cells=[...chunks(patched)].map(c=>c.body);
  assert.equal(cells.length,3);
  assert.deepEqual(cells[1],body);
  assert.deepEqual(cells[0],cells[2]);
  assert.deepEqual([...chunks(cells[0],128)].map(v=>v.tag),["MCLY","PFH1","MPTX"]);
  const plants=(data:Uint8Array)=>scatter(tile,{...cell,data},[0,0,0,0,0,77],catalog);
  assert.equal(plants(cells[0]).length,16);
  assert.equal(plants(cells[1]).length,0);
  assert.throws(()=>correctPredominant(patched,[[0,high]]),/target/);
  assert.throws(()=>correctPredominant(raw,[[0,"ff".repeat(16)]]),/layer/);
  assert.throws(()=>correctPredominant(raw,[[0,high.slice(2)]]),/repair/);
  assert.throws(()=>plants(Buffer.concat([body,chunk("MPTX",Buffer.alloc(8))])),/mask/);
});

test("the overlay only restores verifiable truncated 8-bit masks",()=>{
  const raw=Buffer.from(Array.from({length:4096},(_,i)=>(i+i*i)%256));
  const legacy=Buffer.from(raw.map((_,i)=>((raw[i>>1]>>(4*(i&1)))&15)*17));
  const runs:Buffer[]=[];
  for(let p=0;p<4096;p+=127) runs.push(Buffer.from([Math.min(127,4096-p)]),legacy.subarray(p,p+127));
  const table=Buffer.alloc(32);
  table.writeUInt32LE(768,20);
  const tile=chunk("MCNK",Buffer.concat([Buffer.alloc(128),chunk("MCLY",table),chunk("MCAL",Buffer.concat(runs))]));
  const restored=correctAlpha(Buffer.from(tile),[[0,1,raw.toString("base64")]]);
  assert.deepEqual(Buffer.from(readAlpha(restored.subarray(-4129))),raw);
  raw[1]^=1;
  assert.throws(()=>correctAlpha(tile,[[0,1,raw.toString("base64")]]),/Mismatched/);
});
