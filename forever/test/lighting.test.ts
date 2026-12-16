import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import type { Display } from "../src/appearance.ts";
import type { Positioned } from "../src/frame.ts";
import type { Floor } from "../src/ground.ts";
import { towardSun } from "../src/lighting.ts";
import { standBounds, unitShadows, shadowInputs } from "../src/shadows.ts";

test("lighting follows the Z-up day/night table in half-minute units, including midnight wrap",()=>{
  const out=new T.Vector3();
  for (const [time,elevation] of [[0,37],[360,28.5],[720,20],[1440,37],[2160,20],[-720,20],[2880,37]]) {
    assert.equal(towardSun(time,out),out);
    assert.ok(Math.abs(out.length()-1)<1e-7);
    assert.ok(out.x>0 && out.x===out.y);
    assert.ok(Math.abs(T.MathUtils.radToDeg(Math.asin(out.z))-elevation)<1e-4);
  }
});

function model(box=[-1,-1,0,3,1,4]) {
  const bytes=Buffer.alloc(64+3*68);
  bytes.writeUInt32LE(3,0x1c);
  bytes.writeUInt32LE(64,0x20);
  bytes.writeUInt16LE(5,64); // Run
  bytes.writeUInt16LE(1,64+68+2); // Stand variation 1
  box.forEach((v,i)=>bytes.writeFloatLE(v,64+2*68+36+i*4));
  return bytes;
}

test("shadow footprint uses primary Stand bounds and clamps each axis before finding the center",()=>{
  assert.deepEqual(standBounds(model()),{x:1,y:0,rx:2,ry:1,h:2});
  assert.deepEqual(standBounds(model([-9,-7,-6,3,12,8])),{x:-1,y:0,rx:4,ry:5,h:5});
  assert.equal(standBounds(model([1,-1,0,1,1,1])),undefined);
  const absent=model();
  absent.writeUInt32LE(2,0x1c);
  assert.equal(standBounds(absent),undefined);
});

const actor:Display={entry:1,displayID:1,modelID:1,fileDataID:1,classicFileDataID:7,
  textures:[],extraDisplayID:0,bakeFileDataID:0,alpha:128,scale:1,source:"catalog"};
const pose:Positioned={kind:"observed",t:0,x:8,y:7,z:10,vx:0,vy:1,facing:Math.PI/2};

function fixture(backend:"cpu"|"compute"|"compare"="cpu") {
  const scene=new T.Scene(),reads:string[]=[];
  const floor:Floor={area:"slope",vertices:[
    [8,8,10],[9,8,11],[8,6,9], [8,8,17],[9,8,17],[8,6,17],
  ],indices:[0,1,2,3,4,5]};
  const result=unitShadows(scene,{floor,origin:[8,7,10]},key=>{
    reads.push(key);
    return model();
  },(key,flags)=>{
    assert.equal(key,"read:id:186183");
    assert.equal(flags,0);
    return new T.Texture();
  },backend);
  assert.equal(scene.children[0],result.mesh);
  return {...result,reads};
}

test("GPU shadow bins preserve receiver positions, unique ownership and empty-frame resets",()=>{
  const {mesh,cast,finish}=fixture("compute");
  cast(actor,pose);finish();
  const {floor,refs,jobs,count,candidates}=shadowInputs.get(mesh)!;
  assert.equal(count,2);
  assert.equal(candidates,4);
  assert.deepEqual([...floor.slice(4,7)],[1,1,1]);
  const owners:number[]=[];
  for(let i=0;i<count*16;i+=16){
    for(let n=0;n<jobs[i+13];n++){
      const index=refs[jobs[i+12]+n];
      if(Math.max(floor[12*index+3],jobs[i+10])===jobs[i+8]&&
        Math.max(floor[12*index+7],jobs[i+11])===jobs[i+9])owners.push(index);
    }
  }
  assert.deepEqual(owners,[0,1]);
  finish();
  assert.equal(mesh.visible,false);
  assert.equal(shadowInputs.get(mesh)?.count,0);
});

test("a rotated shadow follows the slope once across bin boundaries and excludes the upper level",()=>{
  const {mesh,cast,finish,reads}=fixture();
  cast(actor,pose);
  finish();
  assert.equal(mesh.visible,true);
  assert.equal(mesh.geometry.drawRange.count,3);
  const p=mesh.geometry.getAttribute("position"),uv=mesh.geometry.getAttribute("projection");
  assert.deepEqual([p.getX(1),p.getY(1),p.getZ(1)],[1,1,1]);
  assert.deepEqual([uv.getX(0),uv.getY(0),uv.getZ(0)],[.5,.5,.625]);
  assert.deepEqual([uv.getX(1),uv.getY(1),uv.getZ(1)],[1,.5,.8125]);
  assert.deepEqual([uv.getX(2),uv.getY(2),uv.getZ(2)],[.5,0,.4375]);
  assert.ok(Math.abs(uv.getW(0)-128/255)<1e-6);
  assert.equal(mesh.material.blendSrc,T.DstColorFactor);
  assert.equal(mesh.material.blendDst,T.ZeroFactor);
  assert.equal(mesh.material.depthWrite,false);
  cast({...actor,alpha:0},pose);
  cast({...actor,scale:0},pose);
  cast(actor,{...pose,z:30});
  finish();
  assert.equal(mesh.visible,false);
  assert.equal(mesh.geometry.drawRange.count,0);
  assert.deepEqual(reads,["model:id:7"]);
});

test("shadow batches retain earlier projections when growing and reset each frame",()=>{
  const {mesh,cast,finish}=fixture();
  cast(actor,pose);
  for (let i=0;i<1024;i++) cast({...actor,scale:2,alpha:255},{...pose,facing:null});
  finish();
  assert.equal(mesh.geometry.drawRange.count,3*1025);
  const uv=mesh.geometry.getAttribute("projection");
  assert.ok(Math.abs(uv.getW(0)-128/255)<1e-6);
  assert.equal(uv.getW(3072),1);
  assert.equal(uv.getY(3072),.375);
  cast(actor,pose);
  finish();
  assert.equal(mesh.geometry.drawRange.count,3);
});
