import test from "node:test";
import assert from "node:assert/strict";
import {indexRaid,type Chapter} from "../src/raid.ts";
import {readPull} from "../src/log.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";
import {onlineBuild} from "../src/library-build.ts";
import {closestWipe,encounterRows,percentLeft} from "../src/library-data.ts";
import {dispelWindows} from "../src/library-meter.ts";
import {wipeHealth} from "../tools/library-health.ts";

const wipe:Chapter={id:1,title:"Kathris",start:1000,duration:60000,kind:"Wipe",encounterID:3346};
const fight={id:1,enemyNPCs:[{id:2},{id:3}]};
const sample:RecordEvent={type:"damage",timestamp:3500,targetID:2,resourceActor:2,hitPoints:142,maxHitPoints:10000};
const players=[{id:1,type:"Player"}];

test("wipe health prioritizes the report and only infers a low for an unambiguous single boss",()=>{
  const bosses=new Set([2]);
  const events=[sample,{...sample,hitPoints:1,timestamp:999},{...sample,targetID:3,hitPoints:1},
    {...sample,hitPoints:1,resourceActor:1},{...sample,hitPoints:1,fake:true}];
  const result=wipeHealth(wipe,fight,bosses,events);
  assert.deepEqual(result,{remaining:1.42,observed:true});
  assert.equal(percentLeft({...wipe,...result}),"1.4%");
  assert.deepEqual(wipeHealth(wipe,{...fight,fightPercentage:6,bossPercentage:2},bosses,events),{remaining:6});
  assert.deepEqual(wipeHealth(wipe,fight,new Set([2,3]),events),{});
  assert.deepEqual(wipeHealth(wipe,{id:1,enemyNPCs:[{id:2,instanceCount:2}]},bosses,events),{});
  assert.deepEqual(wipeHealth({...wipe,kind:"Kill"},fight,bosses,events),{});
});

test("one row per encounter keeps every attempt and prioritizes the kill then closest playable wipe",()=>{
  const closest={...wipe,remaining:1.42};
  const pulls:Chapter[]=[closest,{...wipe,id:2,remaining:.5,reason:"No combat"},{...wipe,id:3,remaining:63}];
  assert.equal(encounterRows(pulls)[0].chosen,closest);
  pulls.push({...wipe,id:4,kind:"Kill"});
  assert.equal(closestWipe(pulls),closest);
  assert.equal(encounterRows(pulls)[0].chosen.id,4);
  assert.deepEqual(encounterRows(pulls)[0].pulls,pulls);
  const all=[...pulls,{...wipe,id:5,kind:"Trash" as const,encounterID:undefined}];
  assert.deepEqual(encounterRows(all,true).map(x=>x.chosen),all);
});

test("a same-tick removal counts once, but a later dispel cannot resolve an expired application",()=>{
  const aura={type:"applydebuff",targetID:1,abilityGameID:40};
  const remove={...aura,type:"removedebuff"};
  const dispel={type:"dispel",targetID:1,extraAbilityGameID:40};
  const events=[{...aura,timestamp:1100},{...remove,timestamp:2000},{...dispel,timestamp:2000},
    {...dispel,timestamp:2000},{...aura,timestamp:2500},{...remove,timestamp:3000},{...dispel,timestamp:4000}];
  const data=pullEvidence({events,actors:players},wipe);
  assert.deepEqual(dispelWindows(data).get(40)?.map(w=>[w.time,w.handled]),[[100,true],[1500,false]]);
});

test("a build lookup never merges characters with matching names on different realms",()=>{
  const details={data:{playerDetails:{healers:[{id:2,name:"Priest",server:"A",specs:[{spec:"Holy"}]},
    {id:3,name:"Priest",server:"B",specs:[{spec:"Discipline"}]}]}}};
  assert.equal(onlineBuild(details,{name:"Priest"}),undefined);
  assert.equal(onlineBuild(details,{name:"priest",server:"b"})?.spec,"Discipline");
  assert.equal(onlineBuild(details,{name:"Priest",id:2})?.spec,"Holy");
});

test("the legacy WCL feign flag does not produce a death in the raid, report or standalone pull",()=>{
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:61000},actors:players,
    events:[{type:"death",targetID:1,feign:true,timestamp:1200},{type:"death",targetID:1,timestamp:3000}]};
  const source=indexRaid(raw).source(1);
  assert.equal(source.events[0].isFeign,true);
  assert.equal(pullEvidence(raw,wipe).events[0].isFeign,true);
  for(const log of [raw,source])assert.deepEqual(readPull(log).units[0].deaths?.map(d=>d.start),[2000]);
});
