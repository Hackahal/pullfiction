import assert from "node:assert/strict";
import test from "node:test";
import {barrowEffects} from "../src/barrow-effects.ts";
import {effectTime} from "../src/effect-clock.ts";
import type {Visual} from "../src/spell-visuals.ts";

const boss={id:1,instance:1,type:"NPC",entry:259867,track:{breaks:[],samples:[
  {t:1000,x:10,y:2,facing:0},{t:1500,x:20,y:2,facing:0}]}};
const pull={map:3052,units:[boss,{...boss,type:"Player",id:2,entry:0}],players:new Set([2]),
  duration:10000,startTime:0} as unknown as Parameters<typeof barrowEffects>[0];
const smash={type:"cast",timestamp:1000,sourceID:1,abilityGameID:1304936};
const cast={kit:272951,start:"Cast",end:"One-Shot",target:"Area",delay:0,maxDelay:0};
const hold={...cast,start:"Area Trigger Start",end:"Area Trigger End"};
const shard={effect:1,delay:0,scale:.3,authored:{AnimKitID:37837}};
const puff={effect:2,delay:0,scale:2};
const model=(fileDataID:number)=>({fileDataID,assetFormat:"m2",alpha:1});
const ref=(id:number)=>({visuals:[{id,difficulty:0,conditions:[0,0,0,0]}]});
const catalog={
  source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
  spells:{1309064:ref(188365),1302846:ref(186192)},
  visuals:{186943:{events:[hold]},188365:{events:[cast]},
    186192:{events:[{...cast,kit:274934,start:"Impact"}]}},
  kits:{272951:{effects:[...Array(16).fill(shard),puff]},274934:{effects:[{...puff,effect:3}]}},
  effects:{1:model(332869),2:model(166298),3:model(166912)},
};
const length=(file:number,clip=0):number=>file===332869?(clip===146?1000:133):1000;
function run(data=catalog,events:Parameters<typeof barrowEffects>[1]=[smash],duration=pull.duration,ms=length){
  const out:Visual[]=[];
  barrowEffects({...pull,duration},events,data,out,ms);
  return out;
}

test("the selected child cast plays each shard once and gives the puff its own clock",()=>{
  const events=[{...smash,type:"begincast"},smash,{...smash,type:"damage"},smash];
  const original=structuredClone(events),parts=run(catalog,events);
  assert.equal(parts.length,17);
  assert.ok(parts.every(v=>v.start===1000&&!v.loop&&v.spell===1304936&&
    v.ground?.stage==="Cast"&&v.ground.point?.until===v.end&&v.ground.witness===1000));
  for(const v of parts.slice(0,16)){
    assert.deepEqual([v.animation,effectTime(v.clock,250),v.end],[146,500,1500]);
  }
  assert.deepEqual([parts[16].animation,parts[16].clock,parts[16].end],[0,undefined,2000]);
  assert.deepEqual(events,original);
  assert.deepEqual(run(catalog,events),parts);
});

test("the same rule times Snowlder's observed area impact from its own model",()=>{
  const release={...smash,abilityGameID:1302770};
  const hit={...smash,timestamp:1500,targetID:2,abilityGameID:1302846,type:"damage"};
  const parts=run(catalog,[release,hit],10000,(_file,clip)=>clip?700:900);
  assert.deepEqual(parts.map(v=>[v.kit,v.ground?.stage,v.start,v.end,v.loop]),[[274934,"Impact",1500,2400,false]]);
  assert.deepEqual(run(catalog,[release]),[]);
});

test("missing clips never become holds and delayed starts are bounded by pull end",()=>{
  assert.deepEqual(run(catalog,[smash],10000,()=>0),[]);
  const data=structuredClone(catalog);
  data.kits[272951].effects=[{...shard,delay:.1},{...puff,delay:.7}];
  assert.deepEqual(run(data,[smash],1550,(_file,clip)=>clip===146?800:1000)
    .map(v=>[v.start,v.end]),[[1100,1500]]);
  const truncated=run(catalog,[smash],1200);
  assert.equal(truncated.length,17);
  assert.ok(truncated.every(v=>v.end===1200&&v.ground?.point?.until===1200));
});

test("a reused kit, conditional selection or unsupported timing cannot establish a burst",()=>{
  for(const events of [[hold],[cast,hold],[{...cast,target:"Caster"}],[{...cast,maxDelay:100}]]){
    const data=structuredClone(catalog);
    data.visuals[188365].events=events;
    assert.deepEqual(run(data),[]);
  }
  const data=structuredClone(catalog);
  data.spells[1309064].visuals[0].conditions[0]=1;
  assert.deepEqual(run(data),[]);
  assert.deepEqual(run(catalog,[{...smash,type:"begincast"}]),[]);
});
