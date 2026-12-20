import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import { CombatFrame } from "../src/combat-frame.ts";

const part={attachment:34,effect:1,scale:1,flags:4,delay:0,positioner:0,offset:[0,0,1],rotation:[0,0,0]};
const impact={start:"Impact",end:"One-Shot",target:"Target",kit:2,delay:0,maxDelay:0};
const ref={id:1,difficulty:0,conditions:[]};
const catalog={
  source:{product:"wowf",buildKey:"a".repeat(32)},
  spells:{10:{visuals:[ref]},11:{visuals:[ref]}},
  visuals:{1:{events:[impact,{...impact,start:"Aura Start",end:"Aura End"}]}},
  kits:{2:{effects:[part]}},
  effects:{1:{fileDataID:3,type:0,assetFormat:"m2",speed:0,scale:1,alpha:1}}
};
const hit={timestamp:1100,type:"damage",abilityGameID:10,sourceID:1,targetID:2,targetInstance:3,
  x:300,y:400,amount:20,hitPoints:15,resourceActor:2};
const fatal={...hit,timestamp:1355,abilityGameID:11,hitPoints:0};
const death={timestamp:1373,type:"death",targetID:2,targetInstance:3,killerID:1,killingAbilityGameID:11};
function visuals(events:unknown[]=[hit,fatal,death],type="Pet") {
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:4000},
    actors:[{id:1,type:"Player"},{id:2,type,gameID:33}],events};
  return readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip?undefined:1000);
}

test("only direct target impacts span the terminal sample gap, without retiming either clip",()=>{
  const list=visuals([hit,{...hit,type:"applydebuff"},fatal,death]);
  assert.deepEqual(list.map(v=>[v.spell,v.start,v.end,v.impactGap]),[
    [10,100,1100,{hit:355,death:373}],[10,100,3000,undefined],[11,355,1355,{hit:355,death:373}]
  ]);
});

test("reject unrelated deaths, stale, ambiguous or reused poses and missing kill evidence",()=>{
  for (const events of [
    [hit,fatal],[hit,death],[hit,fatal,{...death,killerID:9}],[hit,fatal,{...death,killingAbilityGameID:10}],
    [hit,fatal,{...death,targetInstance:4}],[hit,fatal,{...death,timestamp:1500}],
    [hit,fatal,{...death,isFeign:true}],[hit,{...fatal,hitPoints:1},death],
    [hit,{...fatal,fake:true},death],[hit,fatal,{...fatal,x:800},death],
    [hit,fatal,{type:"zonechange",timestamp:1360},death],
    [hit,{...death,type:"despawn",timestamp:1250},fatal,death],
    [hit,fatal,{...death,type:"despawn",timestamp:1360},death],
    [hit,fatal,{...death,type:"summon",timestamp:1360},death],
    [hit,fatal,death,{...death,type:"resurrect",timestamp:1400}],
    [hit,fatal,death,{...hit,timestamp:1400}]
  ]) assert.ok(visuals(events).every(v=>!v.impactGap),JSON.stringify(events));
  for (const type of ["Player","NPC"]) assert.ok(visuals(undefined,type).every(v=>!v.impactGap));
});

test("a new summon or teleport cannot inherit impacts from an earlier pose",()=>{
  for (const boundary of [
    {...death,type:"summon",timestamp:1250},
    {type:"cast",sourceID:2,sourceInstance:3,abilityGameID:1953,timestamp:1250}
  ]) {
    const list=visuals([hit,boundary,fatal,death]);
    assert.deepEqual(list.map(v=>v.impactGap),[undefined,{hit:355,death:373}]);
  }
});

// One synthetic 33 Hz strip. Tick nine falls at 372.727... ms, inside
// the gap even though both the previous and next rendered poses exist.
function ribbon(){
  const b=Buffer.alloc(1024);
  b.write("MD20"); b.writeUInt32LE(256,4); b.write("PFM1",0x144); b.writeUInt32LE(1,0x148);
  let next=0x14c;
  function one(at:number,size:number){
    b.writeUInt32LE(1,at); b.writeUInt32LE(next,at+4);
    next+=size;
    return next-size;
  }
  b.writeUInt32LE(1000,one(0x1c,68)+8);
  b.writeInt16LE(-1,one(0x34,108)+8);
  const texture=one(0x5c,16), path="__classic/10.blp\0";
  b.writeUInt32LE(path.length,texture+8); b.writeUInt32LE(next,texture+12);
  b.write(path,next); next+=path.length;
  b.writeUInt16LE(4,one(0x84,4)+2);
  const strip=one(0x134,220);
  one(strip+20,2); one(strip+28,2);
  b.writeFloatLE(33,strip+148); b.writeFloatLE(.5,strip+152);
  return b;
}

test("seek across a fractional edge, preserving the hit socket, world origin, clip and worker order",()=>{
  const [v]=visuals();
  const scene=new T.Scene(), host=new T.Group(), camera=new T.Camera();
  scene.position.x=900;
  scene.add(host);
  const data={visuals:[v],ribbonModels:[3],particleModels:[],effectMeshes:[]} as unknown as Scene;
  let missing=false;
  const fx=spells(scene,data,ribbon,()=>new T.Texture(),()=>{throw Error("unexpected skin")},(key,slot,t,out)=>{
    assert.equal(key,"2:3"); assert.equal(slot,34);
    if (missing || t>355 && t<373) return false;
    out.makeTranslation(t,2,3);
    return true;
  });
  const rig={mesh:host,attachment:(_:number,m:T.Matrix4)=>{m.identity();return true;}} as unknown as Parameters<typeof fx.show>[1];
  function sample(t:number,packet?:CombatFrame,hidden=false){
    fx.begin(packet);
    host.visible=t<=355 || t>=373;
    host.position.set(t,2,3);
    if(host.visible)fx.show("2:3",rig,t,camera.quaternion,false,packet);
    fx.finish(t,camera,hidden);
    packet?.end();
    scene.updateMatrixWorld(true);
    const result:number[][]=[];
    scene.traverseVisible(node=>{
      if(!(node instanceof T.Mesh))return;
      const g=node.geometry, p=g.getAttribute("position");
      const a=new T.Vector3().fromBufferAttribute(p,2).applyMatrix4(node.matrixWorld);
      result.push([g.drawRange.count/6,...a.toArray()]);
    });
    return result;
  }
  const after=sample(390);
  assert.deepEqual(after,[[9,1255,2,4]]);
  const gap=sample(365);
  assert.equal(gap[0][0],8);
  assert.ok(Math.abs(gap[0][1]-(1000+8000/33))<.001);
  assert.equal(host.visible,false);
  assert.equal(sample(355).length,1);
  assert.deepEqual(sample(373),after);
  assert.deepEqual(sample(1600),[]);
  assert.deepEqual(sample(390),after);
  const writer=new CombatFrame(true);
  sample(365,writer);
  assert.deepEqual(sample(365,new CombatFrame(false,writer.buffer)),gap);
  assert.deepEqual(sample(365,undefined,true),[]);
  missing=true;
  assert.deepEqual(sample(365),[]);
});
