import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { CSL } from "../src/effect-data.ts";
import { readPull } from "../src/log.ts";
import { missilePath } from "../src/projectile-path.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const splash=1288847;
const cast=(timestamp=1000,abilityGameID=1288850)=>({timestamp,abilityGameID,type:"cast",
  sourceID:1,targetID:-1,resourceActor:1,x:-100,y:100});
const hit=(timestamp:number,targetID:number,yards:number)=>({timestamp,abilityGameID:splash,type:"damage",
  sourceID:1,targetID,resourceActor:2,x:-100,y:100+yards*100,amount:10,hitType:1});

function fixture(release=1288850,parent=1288845,speed=25) {
  const ref=(id:number)=>[{id,difficulty:0,conditions:[]}];
  const info={name:"Volley "+release,iconFile:release,schoolMask:16};
  const spells={source,spells:{
    [release]:{...info,speed:0,visuals:[]},
    [parent]:{...info,speed,visuals:ref(1)},
    [splash]:{...info,speed:0,visuals:ref(2)}
  },visuals:{
    1:{hasMissile:true,missiles:[{id:28485,effect:1,attachment:-1,destination:19,positioner:0,motion:13}],
      events:[{start:"Impact",end:"One-Shot",target:"Target",kit:1,delay:0,maxDelay:0}]},
    2:{events:[{start:"Travel End",end:"One-Shot",target:"Area",kit:2,delay:0,maxDelay:0}]}
  },kits:{
    1:{effects:[part(19)]},2:{effects:[part(-1),part(-1)]}
  },effects:{1:effect(904950),2:effect(916376)}};
  function part(attachment:number) {
    return {effect:2,attachment,offset:[0,0,0],rotation:[0,0,0],delay:0,positioner:0,scale:1,flags:0};
  }
  function effect(fileDataID:number) {
    return {fileDataID,assetFormat:"m2",type:0,scale:1,alpha:1,speed:0};
  }
  const motion={...source,targets:{
    [release]:[{effect:3,a:22,b:15,trigger:0}],
    [parent]:[{effect:32,a:63,b:0,trigger:splash},{effect:32,a:63,b:0,trigger:88}],
    [splash]:[{effect:2,a:87,b:16,trigger:0}]
  }};
  function schedule(events:object[]) {
    const raw={gameVersion:"forever",fight:{id:5,startTime:0,endTime:9000,gameZone:{id:2981}},
      actors:[{id:1,type:"NPC",gameID:250074},{id:2,type:"Player"},{id:3,type:"Player"}],events};
    return readVisuals(raw,readPull(raw),spells,(_file,clip)=>clip===144?0:600,{motion});
  }
  return {schedule,spells,motion};
}

test("one socket flight per located splash, independent of victims and impact parts",()=>{
  const {schedule}=fixture();
  const events=[cast(),hit(1160,2,4),hit(1514,2,12),hit(1514,3,14)];
  const original=structuredClone(events),list=schedule(events);
  assert.deepEqual(schedule(events),list);
  assert.deepEqual(events,original);
  const shots=list.filter(v=>v.missile);
  assert.deepEqual(shots.map(v=>[v.start,v.end,v.missile?.point?.x]),[[1000,1160,5],[1000,1514,14]]);
  for (const v of shots) {
    assert.deepEqual([v.spell,v.kit,v.fileDataID,v.missile?.speed,v.missile?.motion],[1288845,28485,904950,25,13]);
    assert.equal(v.missile?.id,undefined);
    assert.equal(v.animation,undefined);
    assert.ok(v.missile?.point?.estimated);
    assert.equal(list.filter(h=>h.ground?.point===v.missile?.point && h.start===v.end).length,2);
  }
});

test("other dummy and missile IDs and speeds work with the same located damage structure",()=>{
  const {schedule}=fixture(300,301,10);
  const shots=schedule([cast(1000,300),hit(2000,2,10),hit(2000,3,-10)]).filter(v=>v.missile);
  assert.deepEqual(shots.map(v=>[v.spell,v.end,v.missile?.point?.x]),[[301,2000,-9],[301,2000,11]]);
});

test("no cast-only guesses, misses, stale, competing or wrong-instance launches",()=>{
  const {schedule}=fixture(), e=hit(1500,2,12);
  for (const events of [[cast()],[e],[cast(),{...e,amount:0}],[cast(),{...e,hitType:7}],
    [cast(),{...e,fake:true}],[cast(),{...e,tick:true}],[{...cast(),sourceInstance:2},e],
    [{...cast(),resourceActor:undefined,x:undefined,y:undefined},e],
    [cast(),cast(1100),e],[cast(1500),e],[cast(),hit(5000,2,12)],
    [cast(),{...cast(1050),abilityGameID:1288845},e],[{...cast(),targetID:2},e]]) {
    assert.equal(schedule(events).some(v=>v.missile?.point),false);
  }
});

test("ambiguous trigger, unsupported motion, mismatched art or selector fail closed",()=>{
  for (const mutate of [
    ({motion:{targets:t}}:ReturnType<typeof fixture>)=>t[100]=t[1288845],
    ({motion:{targets:t}}:ReturnType<typeof fixture>)=>t[1288845][0].effect=64,
    ({motion:{targets:t}}:ReturnType<typeof fixture>)=>t[splash][0].b=8,
    ({spells:s}:ReturnType<typeof fixture>)=>s.spells[1288850].iconFile=42,
    ({spells:s}:ReturnType<typeof fixture>)=>s.spells[1288850].schoolMask=1,
    ({spells:s}:ReturnType<typeof fixture>)=>s.spells[1288845].speed=0,
    ({spells:s}:ReturnType<typeof fixture>)=>s.visuals[1].missiles[0].motion=999,
    ({spells:s}:ReturnType<typeof fixture>)=>s.kits[1].effects[0].effect=1
  ]) {
    const f=fixture();
    mutate(f);
    const list=f.schedule([cast(),hit(1500,2,12)]);
    assert.ok(list.some(v=>v.ground?.point));
    assert.ok(!list.some(v=>v.missile));
  }
});

test("motion 13 seeks from the release socket to fixed terrain even with tracking enabled",()=>{
  const v=fixture().schedule([cast(),hit(1500,2,12)]).find(v=>v.missile)!;
  const socket=(key:string,slot:number,t:number,out:Matrix4)=>{
    assert.deepEqual([key,slot,t],["1:1",CSL,1000]);
    out.makeTranslation(0,0,2);
    return true;
  };
  const origin:[number,number,number]=[1,1,7];
  const path=missilePath(v,socket,true,false,{origin,height:(x,y)=>x===13 && y===1?9:undefined})!;
  const at=(t:number)=>new Vector3().setFromMatrixPosition(path(t,new Matrix4())).toArray();
  assert.deepEqual(at(1500),[12,0,2]);
  assert.deepEqual(at(1000),[0,0,2]);
  assert.deepEqual(at(1250),[6,0,3.8]);
  assert.deepEqual(at(1800),at(1500));
  assert.deepEqual(at(1250),[6,0,3.8]);
  assert.equal(missilePath(v,socket,false,false,{origin,height:()=>undefined}),null);
  assert.equal(missilePath(v,()=>false,false,false,{origin,height:()=>9}),null);
  assert.equal(missilePath(v,(_key,slot)=>slot===-1,false,false,{origin,height:()=>9}),null);
});
