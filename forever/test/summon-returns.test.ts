import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

type Row=Record<string,any>;
const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
function fixture(spell=1292828,speed=20,name="Assimilate",span=169) {
  const [birth,aura,receipt]=spell===1292828?[1295565,1292836,1292832]:[spell+1,spell+2,spell+3];
  const effect=(fileDataID:number)=>({fileDataID,type:0,assetFormat:"m2",speed:0,alpha:1,scale:1});
  const catalog={source,spells:{
    [spell]:{name,speed,visuals:[{id:1,difficulty:0,conditions:[]}]},
    [birth]:{name:"Summon"},[aura]:{name:"Summon",durationMs:-1},[receipt]:{name,speed:0}
  },visuals:{1:{hasMissile:true,missiles:[{id:28691,effect:1,motion:0,positioner:0,attachment:-1,destination:34}],
    events:[{start:"Impact",end:"One-Shot",target:"Target (Not Caster)",kit:263750,delay:0,maxDelay:0}]}},
    kits:{263750:{effects:[{effect:2,attachment:34,delay:0,scale:1,positioner:0,flags:0,
      offset:[0,0,0],rotation:[0,0,0]}]}},effects:{1:effect(1823001),2:effect(1662204)}};
  const selector=(effect:number,a:number,index=0)=>({index,a,b:0,effect,chain:0,trigger:0});
  const targets={[spell]:[selector(32,38)],[birth]:[selector(28,62)],
    [aura]:[selector(6,1)],[receipt]:[selector(6,1),selector(6,1,1)]};
  const owner={sourceID:51,targetID:51}, end=2000+span;
  const events:Row[]=[
    {type:"summon",timestamp:1000,sourceID:51,targetID:54,abilityGameID:birth},
    {type:"applybuff",timestamp:1000,...owner,abilityGameID:aura},
    {type:"cast",timestamp:2000,sourceID:54,targetID:-1,abilityGameID:spell,
      resourceActor:1,hitPoints:190,x:45017,y:105718,facing:-578},
    {type:"damage",timestamp:2000,sourceID:7,targetID:54,abilityGameID:5,
      resourceActor:2,hitPoints:0,x:45017,y:105718,facing:-256},
    {type:"death",timestamp:2026,targetID:54},
    {type:"applybuff",timestamp:end,...owner,abilityGameID:receipt},
    {type:"cast",timestamp:end,sourceID:51,targetID:-1,abilityGameID:receipt,
      resourceActor:1,hitPoints:10000,x:44677,y:105769},
    {type:"removebuff",timestamp:end,...owner,abilityGameID:aura}
  ];
  const actors=[{id:51,type:"NPC"},{id:54,type:"NPC"},{id:55,type:"NPC"},{id:7,type:"Player"}];
  function schedule(rows=events,impact=767){
    const raw={gameVersion:"forever",fight:{id:26,startTime:500,endTime:5000},actors,events:rows};
    return readVisuals(raw,readPull(raw),catalog,(id,clip)=>id===1662204?impact:clip===144?300:333,
      {motion:{...source,targets}});
  }
  return {events,targets,catalog,schedule,actors};
}

test("a summon can launch before death and land on its owner after death",()=>{
  const {events,schedule}=fixture(), original=structuredClone(events);
  const list=schedule(), [shot,hit]=list;
  assert.equal(list.length,2);
  assert.deepEqual([shot.id,shot.kit,shot.start,shot.end,shot.animation],[54,28691,1500,1669,144]);
  assert.deepEqual(shot.missile,{id:51,instance:1,speed:20,attachment:34,ranged:false});
  assert.deepEqual([hit.id,hit.kit,hit.attachment,hit.start,hit.end],[51,263750,34,1669,2436]);
  assert.deepEqual(schedule([...events].reverse()),list);
  assert.deepEqual(events,original);
  assert.deepEqual(schedule(events,0),[shot]);
});

test("different spell family, speed and actor instances use their own observed clocks",()=>{
  const {schedule,events}=fixture(400,10,"Return",345);
  for(const e of events) {
    if(e.sourceID===51)e.sourceInstance=3;
    if(e.targetID===51)e.targetInstance=3;
    if(e.sourceID===54)e.sourceInstance=2;
    if(e.targetID===54)e.targetInstance=2;
  }
  const [shot,hit]=schedule();
  assert.deepEqual([shot.spell,shot.instance,shot.missile?.instance,shot.end,hit.instance,hit.start],
    [400,2,3,1845,3,1845]);
});

test("timing, self casts and proximity alone never identify the recipient",()=>{
  const {events,schedule,actors}=fixture();
  for(const i of [0,1,2,4,5,6,7])assert.deepEqual(schedule(events.filter((_,j)=>i!==j)),[]);
  for(const [i,change] of [
    [0,{sourceID:55}],[1,{timestamp:1050}],[2,{resourceActor:2}],[2,{hitPoints:0}],
    [3,{x:45018}],[4,{timestamp:2250}],[4,{isFeign:true}],[5,{targetInstance:2}],
    [6,{hitType:7}],[6,{resourceActor:2}],[6,{x:44300}],[7,{timestamp:2170}],[7,{fake:true}]
  ] as const)assert.deepEqual(schedule(events.map((e,j)=>i===j?{...e,...change}:e)),[]);
  actors[0].type="Player";
  assert.deepEqual(schedule(),[]);
});

test("reject duplicate releases, owner ambiguity, competing summons and overlapping clocks",()=>{
  const {events,schedule}=fixture();
  for(const i of [0,2,5,6,7])assert.deepEqual(schedule([...events,{...events[i]}]),[]);
  for(const e of [{...events[0],sourceID:55},{...events[0],targetInstance:2},
    {...events[1],type:"refreshbuff",timestamp:1500},{type:"death",targetID:51,timestamp:2040},
    {type:"despawn",targetID:54,timestamp:1876},{...events[6],x:44679,type:"damage"}])assert.deepEqual(schedule([...events,e]),[]);
  assert.deepEqual(schedule([...events,{...events[0],targetID:55},{...events[2],sourceID:55},
    {...events[4],targetID:55}]),[]);
});

test("multi-target selectors, explicit triggers and different names stay out",()=>{
  for(const change of [{b:91},{a:22},{effect:3},{chain:2},{trigger:1292832}]) {
    const {schedule,targets}=fixture();
    Object.assign(targets[1292828][0],change);
    assert.deepEqual(schedule(),[]);
  }
  const {schedule,catalog}=fixture();
  catalog.spells[1292832].name="Other";
  assert.deepEqual(schedule(),[]);
});

test("a direct hit keeps its normal impact and disables the return inference",()=>{
  const {events,schedule}=fixture();
  const result={type:"damage",sourceID:54,targetID:55,abilityGameID:1292828,timestamp:2150};
  assert.deepEqual(schedule([...events,result]).map(v=>[v.id,v.kit,v.start]),[[55,263750,1650]]);
});
