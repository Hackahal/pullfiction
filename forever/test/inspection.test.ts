import test from "node:test";
import assert from "node:assert/strict";
import {snapshotIndex,snapshots,powerAt,powerRecords} from "../src/inspection.ts";
import {cooldownBook,recoveryAt,recoveryHistory} from "../src/cooldowns.ts";
import type {RecordEvent} from "../src/evidence.ts";
import {inspectionIndex} from "../tools/inspect-data.ts";
import {buildHud} from "../src/hud-data.ts";
import type {Scene} from "../src/scene.ts";
import type {Chapter} from "../src/raid.ts";

const player={id:1,type:"Player",name:"Healer"};
const chapter:Chapter={id:3,start:5000,duration:9000,title:"Test",kind:"Kill"};
const gear=(timestamp:number,fight:number,id:number)=>({type:"combatantinfo",sourceID:1,timestamp,fight,gear:[{id}]});
test("loadout observations are distinct from the report name dictionary and unavailable before their timestamp",()=>{
  const past={...gear(800,1,1),talentTree:[{id:2,nodeID:3,rank:1}]};
  const events=[gear(4000,2,2),gear(6000,3,3),gear(15000,4,4),gear(7000,2,8),past,{...gear(4500,2,9),fake:true}];
  const known=snapshots(snapshotIndex(events).get(1)!,chapter);
  assert.deepEqual(known.map(s=>s.timestamp),[800,4000,6000]);
  assert.equal(known.findLast(s=>s.timestamp<=5000&&s.gear)?.gear?.[0].id,2);
  assert.equal(known.findLast(s=>s.timestamp<=6000&&s.gear)?.gear?.[0].id,3);
  assert.equal(known.findLast(s=>s.timestamp<=5000&&s.talentTree)?.talentTree?.[0].rank,1);
  const raw={actors:[player],events,playerDetails:{data:{playerDetails:{dps:[{combatantInfo:{gear:[{id:3,name:"Observed"},{id:4,name:"Later"}]}}]}}}};
  const inspect=inspectionIndex(raw,{items:{3:{iconFile:14}},enchantments:{}},
    {trees:[{name:"Tree",traits:[{id:2,nodeID:3,spellID:77,maxRank:2}]}]},{77:{name:"Talent",iconFile:99}},{},x=>x);
  const info=inspect(chapter,buildHud(raw,chapter),{appearances:[]} as unknown as Scene);
  assert.deepEqual(info.gear[3],{name:"Observed",icon:14});
  assert.equal(info.gear[4],undefined);
  assert.equal(info.talents[2].name,"Talent");
  assert.equal(info.talents[2].icon,99);
});

test("power attribution keeps gains, costs, drains and waste distinct across a seek and mixed resources",()=>{
  const events:RecordEvent[]=[
    {type:"resourcechange",timestamp:5020,sourceID:2,targetID:1,resourceActor:2,resourceChange:12,resourceChangeType:0,
      waste:4,classResources:[{amount:99,max:100,type:0}]},
    {type:"cast",timestamp:5040,sourceID:1,targetID:2,resourceActor:1,classResources:[
      {amount:85,max:100,type:3,cost:35},{amount:5,max:5,type:4,cost:5}]},
    {type:"resourcechange",timestamp:5050,sourceID:1,targetID:1,resourceChange:-2,resourceChangeType:4},
    {type:"cast",timestamp:5070,sourceID:1,resourceActor:1,classResources:[{type:1,amount:0,max:0}]},
    {type:"heal",timestamp:5090,sourceID:2,targetID:1,resourceActor:2,classResources:[{type:0,amount:50,max:100}],
      targetResources:{classResources:[{type:0,amount:51,max:100}]}}
  ];
  const {samples,ledger}=powerRecords(events,5000,new Set([1,2]),1);
  assert.deepEqual(ledger.map(r=>[r.type,r.change??r.cost,r.waste]),[[0,12,4],[3,35,undefined],[4,5,undefined],[4,-2,undefined]]);
  assert.equal(samples[2],undefined);assert.equal(samples[1].length,4);
  assert.deepEqual(powerAt(samples[1],90),[90,0,51,100]);
  assert.deepEqual(powerAt(samples[1],40),[40,3,85,100]);
  assert.deepEqual(powerAt(samples[1],21),[20,0,99,100]);
  assert.equal(powerAt(samples[1],19),undefined);
});

test("base timers derive from the last observed release in either seek direction",()=>{
  const times=[1000,2500,10000],base={categoryMs:4000,recoveryMs:2000,lockout:0};
  const book=cooldownBook([...times.map((t):[number,number]=>[t,1]),[10000,2]],{1:{name:"Legacy",cooldown:base}});
  const track=book.get(1)!;
  assert.equal(recoveryAt(track,8000).remaining,0);
  assert.equal(recoveryAt(track,2500).remaining,4000);
  assert.equal(recoveryAt(track,2499).remaining,2501);
  assert.equal(recoveryAt(track,999).own,undefined);
  assert.equal(recoveryAt(book.get(2)!,10000).own?.at,10000);
  assert.equal(recoveryAt(book.get(2)!,10000).remaining,undefined);
});

test("a category starts on the triggering spell and retains the player's separate longer recovery",()=>{
  const book=cooldownBook([[100,10],[2000,20],[9000,10]],{
    10:{name:"First",cooldown:{category:4,categoryMs:5000,recoveryMs:8000}},
    20:{name:"Second",cooldown:{category:4,categoryMs:1000,recoveryMs:0}}
  });
  const first=book.get(10)!,second=book.get(20)!;
  assert.equal(recoveryAt(second,1999).own,undefined);
  assert.equal(recoveryAt(second,1999).source?.spell,10);
  assert.equal(recoveryAt(second,1999).remaining,3101);
  assert.equal(recoveryAt(second,2000).remaining,1000);
  assert.equal(recoveryAt(first,2000).remaining,6100);
  assert.equal(recoveryAt(first,2000).source?.spell,10);
  assert.equal(recoveryAt(second,99).remaining,undefined);
  assert.deepEqual(recoveryHistory(book,second).map(e=>[e.use.index,e.gap,e.earlier]),[[0,undefined,0],[1,1900,3100],[2,7000,0]]);
});

test("simultaneous different uses and charge categories do not imply a known timer",()=>{
  const cd={category:4,categoryMs:10000,recoveryMs:0};
  const book=cooldownBook([[1,1],[1,1],[1,2],[5,3],[2000,1]],{
    1:{name:"A",cooldown:cd},2:{name:"B",cooldown:cd},3:{name:"C",cooldown:{...cd,category:5,chargeCategory:1}}
  });
  const track=book.get(1)!;
  assert.equal(recoveryAt(track,1).ambiguous,true);
  assert.equal(recoveryAt(track,1).remaining,undefined);
  assert.equal(recoveryAt(track,2000).remaining,10000);
  assert.equal(recoveryAt(book.get(3)!,10).remaining,undefined);
  assert.deepEqual(recoveryHistory(book,track).map(e=>e.earlier),[0,0,0,0]);
});
