import assert from "node:assert/strict";
import test from "node:test";
import { eventLedger } from "../tools/event-ledger.ts";
import { indexRaid } from "../src/raid.ts";
import { readPull } from "../src/log.ts";

const fight={id:1,startTime:1000,endTime:2000};
const raw={gameVersion:"forever",fight,actors:[{id:2,type:"Player"},{id:3,type:"NPC"}],events:[]};
const pull=readPull(raw);
const hit={type:"damage",timestamp:1250,sourceID:2,targetID:3,abilityGameID:71};

test("the ledger groups by type and role, keeps the earliest example and counts every copy",()=>{
  const events=[hit,hit,{...hit,timestamp:1100,abilityGameID:80},{...hit,tick:true},
    {...hit,abilityGameID:1},{...hit,type:"heal",tick:true},{...hit,isFake:true},
    {...hit,type:"cast",targetID:-1},{...hit,type:"death",abilityGameID:0,sourceID:-1},
    {type:"combatantinfo",timestamp:1000,sourceID:2},{type:"encounterend",timestamp:2000}];
  const a=eventLedger({events},pull);
  assert.equal(a.total,events.length);
  assert.equal(a.classified,a.total);
  assert.equal(a.unhandled,0);
  assert.deepEqual(a.rows.find(r=>r.role==="direct damage result"),
    {type:"damage",count:3,at:100,spell:80,role:"direct damage result"});
  assert.deepEqual(a.rows.filter(r=>r.role.startsWith("periodic")).map(r=>r.count),[1,1]);
  assert.equal(a.rows.reduce((n,r)=>n+r.count,0),events.length);
});

test("unhandled rows count unknown types, malformed, invalid IDs and out-of-fight records individually",()=>{
  const invalid=[null,{},...[-1,0,1.1,NaN,Infinity,"42",0x100000000,Number.MAX_SAFE_INTEGER+1]
    .map(abilityGameID=>({...hit,abilityGameID})),{...hit,type:"not-a-spell"},{...hit,type:"toString"},
    {...hit,timestamp:999},{...hit,timestamp:2001},{...hit,fight:2},
    {...hit,sourceID:0},{...hit,targetID:-1},{...hit,targetInstance:1.5},
    {...hit,type:"interrupt",extraAbilityGameID:-1}];
  const a=eventLedger({events:[...invalid,hit]},pull);
  assert.equal(a.unhandled,invalid.length);
  assert.equal(a.classified,1);
  assert.equal(a.rows.filter(r=>r.role.startsWith("unhandled ")).reduce((n,r)=>n+r.count,0),a.unhandled);
});

test("count only the assigned chapter, including snapshots and utility, never the report-wide roster cache",()=>{
  const log={...raw,fight:{chapters:[fight,{id:2,startTime:2100,endTime:2400}]},events:[
    {...hit,type:"cast",timestamp:2250,fight:2},{...hit,type:"summon",fight:1},
    {...hit,type:"resourcechange",abilityGameID:undefined,ability:{guid:17}},
    {type:"zonechange",timestamp:1800},{type:"worldmarkerplaced",timestamp:1200},
    {...hit,type:"removebuffstack",timestamp:1300}]};
  const raid=indexRaid(log);
  const ledgers=raid.chapters.map(({id})=>{
    const source=raid.source(id);
    return eventLedger(source,readPull(source,id));
  });
  assert.deepEqual(ledgers.map(a=>[a.total,a.classified,a.unhandled]),[[5,5,0],[1,1,0]]);
  assert.equal(ledgers[0].rows.find(r=>r.type==="resourcechange")?.spell,17);
});
