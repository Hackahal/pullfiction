import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { groundSurfaces } from "../src/ground-surface.ts";
import { readPull } from "../src/log.ts";
import { readModel } from "../src/model.ts";
import { modelDraws } from "../src/model-assets.ts";
import { readSkin } from "../src/skin.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { program } from "../src/webgpu-shaders.ts";
import { worldModel } from "./world-model.ts";

function fixture(object=1288849) {
  const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
  const hit=(targetID:number,y:number)=>({abilityGameID:1288847,type:"damage",timestamp:5000,
    sourceID:1,targetID,amount:10,resourceActor:2,x:-100,y:y*100});
  const raw={gameVersion:"forever",fight:{id:5,startTime:0,endTime:90000,gameZone:{id:2981}},
    actors:[{id:1,type:"NPC",gameID:250074},{id:2,type:"Player"},{id:3,type:"Player"}],
    events:[hit(2,2),hit(3,4)]};
  const spell=(id:number,durationMs=-1)=>({durationMs,name:"Test",iconFile:111,speed:0,
    visuals:[{id,difficulty:0,conditions:[] as number[]}]});
  const visual=(kit:number,area=false)=>({events:[{start:area?"Travel End":"Aura Start",
    end:area?"One-Shot":"Aura End",target:area?"Area":"Target",delay:0,maxDelay:0,kit}]});
  const kit=(effect:number,attachment=-1,scale=1)=>({effects:[{effect,delay:0,attachment,
    flags:0,positioner:0,offset:[0,0,0],rotation:[0,0,0],scale,animation:{} as {loop?:number}}]});
  const model=(fileDataID:number)=>({fileDataID,assetFormat:"m2",type:0,alpha:1,speed:0,scale:1});
  const db={source,spells:{1288847:spell(1,0),1288851:spell(2),[object]:spell(3),1288852:spell(4,60000)},
    visuals:{1:visual(10,true),2:visual(20),3:visual(30)},
    kits:{10:kit(1),20:kit(2),30:kit(3,19,1.6)},effects:{1:model(50),2:model(60),3:model(70)}};
  const motion={...source,targets:{1288851:[{effect:6,a:1,b:0,trigger:42,periodMs:1000}],
    [object]:[{effect:6,a:1,b:0,trigger:0}]}};
  const lengths:Record<number,Record<number,number>>={50:{0:200},60:{0:800,158:400,159:700},70:{145:734,0:1000}};
  const run=()=>readVisuals(raw,readPull(raw),db,(f,i=0)=>lengths[f]?.[i]??0,{motion}).filter(v=>v.spell!==1288847);
  return {raw,db,motion,lengths,run};
}

test("one located splash anchors a spawning model and delayed projection on a shared lifetime",()=>{
  for (const id of [1288849,987654]) {
    const {raw,db,run}=fixture(id);
    db.kits[10].effects.push({...db.kits[10].effects[0]});
    const original=structuredClone(raw), v=run();
    assert.deepEqual(v.map(r=>[r.spell,r.animation,r.start,r.end]),[
      [id,145,5000,5734],[id,0,5734,65000],[1288851,0,8000,8800],
      [1288851,158,8800,65000],[1288851,159,65000,65700]]);
    assert.ok(v.every(r=>r.plantedAt===5000 && r.attachment===-1 && r.ground?.point?.estimated &&
      r.ground.point.x===3 && r.ground.point.until===65000));
    assert.equal(v[0].scale,1.6);
    assert.deepEqual(run(),v);
    assert.deepEqual(raw,original);
  }
});

test("incomplete or ambiguous companion evidence leaves only the original field",()=>{
  for (const change of [
    ({db})=>{db.spells[1288849].visuals[0].conditions.push(1);},
    ({db})=>{db.spells[1288849].iconFile++;},
    ({db})=>{db.kits[30].effects[0].animation.loop=0;},
    ({db})=>{db.kits[30].effects[0].attachment=0;},
    ({db})=>{db.kits[30].effects[0].offset[0]=1;},
    ({motion})=>{motion.targets[1288849][0].a=6;},
    ({motion})=>{motion.targets[1288851][0].periodMs=0;},
    ({motion})=>{Object.assign(motion,{targets:{}});},
    ({lengths})=>{delete lengths[70][145];},
    ({lengths})=>{lengths[70][158]=100;},
    ({db,motion})=>{
      Object.assign(db.spells,{99:db.spells[1288849]});
      Object.assign(motion.targets,{99:motion.targets[1288849]});
    },
  ] as ((f:ReturnType<typeof fixture>)=>void)[]) {
    const f=fixture();
    change(f);
    assert.deepEqual(f.run().map(v=>v.spell),[1288851,1288851,1288851]);
  }
});

test("a player splash or missing landing cannot plant a state, and pull end clips arming",()=>{
  const player=fixture(), missing=fixture(), short=fixture();
  player.raw.actors[0].gameID=0;
  player.raw.actors[0].type="Player";
  missing.raw.events.forEach(e=>e.resourceActor=0);
  short.raw.fight.endTime=5400;
  assert.deepEqual(player.run(),[]);
  assert.deepEqual(missing.run(),[]);
  assert.deepEqual(short.run().map(v=>[v.animation,v.start,v.end]),[[145,5000,5400]]);
});

// Extend the synthetic animated model to a projected quad. Three texture
// bindings, two UV channels, two transforms and a static final sampler.
function projection() {
  const b=Buffer.concat([worldModel(true),Buffer.alloc(512)]);
  let next=1280;
  function array(field:number,n:number,stride:number) {
    b.writeUInt32LE(n,field);
    b.writeUInt32LE(next,field+4);
    next+=n*stride;
    return next-n*stride;
  }
  const v=array(0x44,4,48);
  for (const [i,[x,y]] of [[-1,-1],[1,-1],[1,1],[-1,1]].entries()) {
    b.writeFloatLE(x,v+48*i);
    b.writeFloatLE(y,v+48*i+4);
    b[v+48*i+12]=255;
    b.writeFloatLE((x+1)/2,v+48*i+32);
    b.writeFloatLE((y+1)/2,v+48*i+36);
  }
  const view=b.readUInt32LE(0x50),batch=b.readUInt32LE(view+36),material=b.readUInt32LE(0x88);
  b.set([0,0,1,0,2,0,3,0],array(view,4,2));
  b.set([0,0,1,0,2,0,2,0,3,0,0,0],array(view+8,6,2));
  b.writeUInt16LE(6,b.readUInt32LE(view+28)+10);
  b.writeUInt16LE(0x4014,batch+2);
  b.writeUInt16LE(3,batch+14);
  b[batch]=0x8c;
  b.set([0x40,0,2,0],material);
  const tex=array(0x5c,3,16);
  for (let i=0;i<3;i++) {
    const path="__classic/"+(i+1)+".blp\0";
    b[tex+16*i+4]=i===2?0:3;
    b.write(path,array(tex+16*i+8,path.length,1));
  }
  b.set([0,0,1,0,2,0],array(0x94,3,2));
  b.set([0,0,1,0],array(0x9c,2,2));
  b.set([0,0,0,0,255,255],array(0xac,3,2));
  return {b,batch,material,tex};
}

test("a projected mask stays fixed while detail scrolls and the face samples the terrain grid",()=>{
  const {b}=projection(), model=readModel(b);
  assert.deepEqual(modelDraws(model,{})[0].keys,["read:id:1","read:id:2","read:id:3"]);
  const skin=readSkin(b), spawn=()=>skin.spawn({scale:1},()=>new T.Texture())!;
  const rig=spawn(), {geometry,material}=rig.mesh, m=material[0];
  const bind=groundSurfaces([0,0],x=>x*x)(geometry,material)!;
  bind(new T.Matrix4());
  assert.equal(geometry.groups[0].count,16*16*6);
  assert.equal(geometry.getAttribute("uv").getX(4+8*17+8),.5);
  assert.equal(geometry.getAttribute("skinWeight").getX(4+8*17+8),1);
  assert.equal(spawn().mesh.geometry.index!.count,6);
  assert.equal(m.defines.OP,29);
  assert.equal(rig.mesh.renderOrder,-1);
  const gpu=program(m);
  assert.deepEqual(gpu.images,["primary","secondary","tertiary","groundOffsets"]);
  assert.match(gpu.code,/textureSample\(t2,s2,i\.c\.xy\)/);
  for (const now of [1000,1500,1000]) {
    assert.ok(rig.animateVisual(0,0,now,new T.Quaternion()));
    assert.equal(m.uniforms.firstUV.value.elements[6],now/2000);
    assert.equal(m.uniforms.otherUV.value.elements[6],now/2000);
  }
});

test("old chapters bind only the original two layers while fresh imports include the mask",()=>{
  const {b}=projection();
  const keys=modelDraws(readModel(b),{})[0].keys;
  const views=keys.slice(0,2);
  function prepare(list:string[]){
    const used:string[]=[];
    const load=(key:string)=>{
      assert.ok(list.includes(key),"undeclared texture "+key);
      used.push(key);
      return new T.Texture();
    };
    const skin=readSkin(b,undefined,new Set(list));
    const rig=skin.spawn({scale:1},load)!;
    assert.deepEqual(used,list);
    return rig.mesh.material[0];
  }
  for(const list of [views,keys,views]){
    const material=prepare(list);
    const masked=list.length===3;
    assert.equal(material.defines.OP,masked ? 29 : 8);
    assert.equal(Boolean(material.uniforms.firstUV),masked);
    assert.equal(Boolean(material.uniforms.tertiary),masked);
    assert.deepEqual(program(material).images,masked ? ["primary","secondary","tertiary"] : ["primary","secondary"]);
  }
  const broken=(key:string)=>{
    if(key===keys[2])throw Error("broken BLP");
    return new T.Texture();
  };
  const skin=readSkin(b,undefined,new Set(keys));
  assert.throws(()=>skin.spawn({scale:1},broken),/broken BLP/);
});

test("similar packed effects keep two samples without the complete projection signature",()=>{
  for (const change of [
    ({b,material})=>b[material]=0,
    ({b,material})=>b[material+2]=4,
    ({b,batch})=>b[batch]=0x84,
    ({b,tex})=>b[tex+36]=3,
    ({b})=>b.writeUInt32LE(2,0x94),
    ({b})=>b.writeUInt16LE(0,b.readUInt32LE(0xb0)+4),
  ] as ((p:ReturnType<typeof projection>)=>void)[]) {
    const p=projection();
    change(p);
    assert.equal(readModel(p.b).batches[0].layers.length,2);
  }
});
