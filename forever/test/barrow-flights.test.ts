import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { interceptReleases } from "../src/barrow-flights.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const selector={effect:2,a:138,b:16,chain:0,trigger:0};
const cast={start:"Cast",end:"One-Shot",target:"Area",kit:266215,delay:0,maxDelay:0};
const part={attachment:-1,flags:0,offset:[0,0,0],rotation:[0,0,0],delay:0,positioner:0,effect:1,scale:2};
const model={assetFormat:"m2",type:0,scale:1,speed:0,alpha:1,fileDataID:915908};
const catalog={
  source,spells:{1297881:{visuals:[{id:21,difficulty:0,conditions:[]}]}},
  visuals:{21:{events:[cast,{...cast,start:"Impact",target:"Target",kit:266211}]}},
  kits:{
    266164:{effects:[{...part,effect:3}]},
    266215:{effects:[part,{...part,effect:2,scale:1.5}]},
    266211:{effects:[{...part,effect:4,attachment:19}]},
  },
  effects:{1:model,2:{...model,fileDataID:949681},3:{...model,fileDataID:963808},4:{...model,fileDataID:400}},
};
const launch={type:"cast",timestamp:1300,abilityGameID:1295752,sourceID:1,sourceInstance:2,
  targetID:2,resourceActor:1,x:500,y:300};
const hit={...launch,type:"damage",timestamp:2100,abilityGameID:1297881,resourceActor:2,x:750,y:1100,hitType:16};
const other={...hit,targetID:3,x:1000,y:500};
const log=(events:unknown[])=>({
  gameVersion:"forever",fight:{id:5,startTime:1000,endTime:6000,gameZone:{id:3052}},
  actors:[{id:1,type:"NPC",gameID:259911},{id:2,type:"Player"},{id:3,type:"Player"}],events,
});
function schedule(events:unknown[],selectors=[selector],data=catalog){
  const raw=log(events);
  return readVisuals(raw,readPull(raw),data,(file,clip)=>clip?0:file===915908?800:file===949681?2000:500,
    {motion:{...source,targets:{1297881:selectors}}});
}

test("one grounded Cast per intercept, with independent one-shot clips and normal victim impacts",()=>{
  const rows=[launch,other,hit],copy=structuredClone(rows);
  const list=schedule(rows);
  assert.deepEqual(rows,copy);
  const flight=list.find(v=>v.travel)!.travel!;
  assert.deepEqual(flight.to,{x:11,y:-7.5});
  const waves=list.filter(v=>v.kit===266215);
  assert.deepEqual(waves.map(v=>[v.fileDataID,v.scale,v.start,v.end,v.loop]),
    [[915908,2,1100,1900,false],[949681,1.5,1100,3100,false]]);
  for(const v of waves){
    assert.equal(v.plantedAt,flight.end);
    assert.equal(v.ground?.stage,"Cast");
    assert.equal(v.ground?.source,"1:2");
    assert.deepEqual(v.ground?.point,{...flight.to,at:flight.end,method:"Measured flight intercept",estimated:true});
  }
  assert.deepEqual(list.filter(v=>v.kit===266211).map(v=>v.id),[3,2]);
  assert.deepEqual(schedule([launch,hit,other]).filter(v=>v.kit===266215),waves);
  assert.deepEqual(schedule(rows),list);
});

test("repeated landings stay separate and a same-batch debuff can precede damage",()=>{
  const debuff={...hit,type:"applydebuff",abilityGameID:1298674};
  const rows=[launch,debuff,hit,hit,other,{...launch,timestamp:3200},
    {...other,timestamp:4500},{...hit,timestamp:4500,y:900}];
  const waves=schedule(rows).filter(v=>v.kit===266215);
  assert.deepEqual(waves.map(v=>[v.start,v.ground?.point?.x,v.end]),
    [[1100,11,1900],[1100,11,3100],[3500,9,4300],[3500,9,5000]]);
});

test("reject ambiguous, missing, missed or unsupported evidence",()=>{
  for(const rows of [
    [other,hit],[launch,hit],[launch,hit,hit],[launch,other,{...hit,tick:true}],
    [launch,other,{...hit,hitType:7}],[launch,other,{...hit,isFake:true}],
    [launch,other,{...hit,resourceActor:1}],[launch,other,{...hit,x:0,y:0}],
    [launch,other,hit,{...hit,x:300}],[launch,other,{...hit,sourceInstance:3}],
    [launch,{...other,timestamp:2101},hit],[launch,other,hit,{...hit,type:"cast"}],
    [{...launch,targetID:-1},other,hit],[launch,{...launch,timestamp:1500},other,hit],
    [launch,other,{...hit,timestamp:2099,abilityGameID:1298674,type:"applydebuff"},hit],
  ])assert.equal(schedule(rows).some(v=>v.kit===266215),false,JSON.stringify(rows));
  for(const selectors of [[],[selector,selector],[{...selector,a:87}],[{...selector,b:0}],
    [{...selector,effect:32}],[{...selector,chain:2}]]){
    assert.equal(schedule([launch,other,hit],selectors).some(v=>v.kit===266215),false);
  }
  const different={...catalog,visuals:{21:{events:[{...cast,start:"Travel End"}]}}};
  assert.equal(schedule([launch,other,hit],[selector],different).some(v=>v.kit===266215),false);
});

test("the evidence matcher accepts another child spell and the planner follows the supplied kit",()=>{
  const primary={...hit,abilityGameID:100},splash={...other,abilityGameID:100};
  const rows=[launch,primary,splash],pull=readPull(log(rows));
  const map=interceptReleases(pull,rows,[{launch,impact:primary,child:100}],{100:[selector]});
  assert.equal(map?.size,1);
  assert.equal(map?.get(primary)?.x,11);
  const alternate={...catalog,kits:{...catalog.kits,900:{effects:[{...part,delay:.1,scale:.75}]}},
    visuals:{21:{events:[{...cast,kit:900,delay:20,maxDelay:20}]}}};
  const list=schedule([launch,hit,other],[selector],alternate);
  assert.deepEqual(list.filter(v=>v.kit===900).map(v=>[v.start,v.end,v.scale]),[[1220,2020,.75]]);
});
