import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const fixed = (ms:number) => ({EndMinOffsetMs:ms,EndMaxOffsetMs:ms});
const release = {start:"Cast",end:"Cast",target:"Caster",kit:279277,delay:0,maxDelay:0,authored:fixed(1700)};
const part = {attachment:19,effect:1,scale:2,flags:0,delay:0,positioner:0,offset:[0,0,0],rotation:[0,0,0]};
const model = {type:0,assetFormat:"m2",fileDataID:166205,speed:0,scale:1,alpha:1};
const event = (type:string, timestamp:number, targetID=-1) =>
  ({type,timestamp,sourceID:1,targetID,abilityGameID:1270648});

function replay(events:ReturnType<typeof event>[], row={}, attachment={}, spell=1270648) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:0,endTime:100000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],
    events:events.map(e=>({...e,abilityGameID:spell}))};
  const catalog={
    source:{product:"wowf",buildKey:"a".repeat(32)},
    spells:{[spell]:{durationMs:10000,visuals:[{id:173787,difficulty:0,conditions:[]}]}},
    visuals:{173787:{events:[{...release,...row},
      {start:"Aura Start",end:"Aura End",target:"Target",kit:279273,delay:0,maxDelay:0}]}},
    kits:{279277:{effects:[{...part,...attachment}]},
      279273:{effects:[{...part,effect:2,attachment:17,delay:1.7,scale:3}]}},
    effects:{1:model,2:{...model,fileDataID:166988}},
  };
  return readVisuals(raw,readPull(raw),catalog,(file,clip)=>clip ? undefined : file===166205 ? 4034 : 1000);
}

test("Dreamless Waking ends on the cast offset and leaves the delayed self aura independent",()=>{
  const events=[event("cast",86417),event("applybuff",86417,1),event("removebuff",96433,1)];
  const list=replay(events);
  assert.deepEqual(list.map(v=>[v.id,v.kit,v.fileDataID,v.attachment,v.scale,v.start,v.end]),[
    [1,279277,166205,19,2,86417,88117],
    [1,279273,166988,17,3,88117,96433],
  ]);
  assert.deepEqual(replay(events.slice(1)),list.slice(1));
  assert.deepEqual(replay([event("begincast",86417),event("damage",86500,2)]),[]);
});

test("fixed caster windows count both delays from release and clamp at pull end",()=>{
  const events=[event("cast",1000,2),event("cast",99500,2)];
  const row={delay:100,maxDelay:100,authored:fixed(1000)};
  const list=replay(events,row,{attachment:20,delay:.25},42);
  assert.deepEqual(list.map(v=>[v.id,v.attachment,v.start,v.end]),[[1,20,1350,2000],[1,20,99850,100000]]);
});

test("ambiguous or empty cast windows and unverified attachment clocks stay unsupported",()=>{
  const cast=[event("cast",1000,2)];
  for(const row of [{target:"Target"},{target:"Area"},{end:"Impact"},{delay:10,maxDelay:50},
      {authored:{}},{authored:{EndMinOffsetMs:500}},{authored:{EndMinOffsetMs:500,EndMaxOffsetMs:800}},
      {authored:{...fixed(800),Flags:1}},{authored:fixed(0)},{authored:fixed(-1)},
      {authored:fixed(65535)},{delay:1700,maxDelay:1700}])
    assert.deepEqual(replay(cast,row),[],JSON.stringify(row));
  assert.deepEqual(replay(cast,{}, {delay:2}),[]);
  assert.deepEqual(replay(cast,{}, {authored:{AnimKitID:29641}}),[]);
});
