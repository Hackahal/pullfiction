import test from "node:test";
import assert from "node:assert/strict";
import {compileQuery,lastEventIndex,resultTotals,type AuraCondition,type Condition} from "../src/event-query.ts";
import {type RecordEvent,pullEvidence} from "../src/evidence.ts";
import {buildHud} from "../src/hud-data.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {trackCondition} from "../src/hud-event-query.ts";

const record=(type:string,sourceID=3,targetID=1,spell=45):RecordEvent=>({type,sourceID,targetID,timestamp:1000,abilityGameID:spell});
const hit=(amount:number,src=3,dst=1):RecordEvent=>({...record("damage",src,dst,80),amount});
const active:AuraCondition={kind:"aura",side:"target",status:"active",harmful:true,spell:45,caster:"",minimum:1};
test("live tail tracks the last matching event through gaps, ties and backward seeks",()=>{
  const rows=[1000,1111,1111,1111,1300].map(timestamp=>({...hit(1),timestamp}));
  assert.deepEqual([900,1000,1110,1111,1150,1350,1111,999].map(t=>lastEventIndex(rows,t)),[-1,0,0,3,3,4,3,-1]);
  assert.equal(lastEventIndex([],1000),-1);
});
const external:Condition={kind:"rule",test:"external",minimum:1};
test("the pinned condition keeps the aura, side, uncertainty and stack threshold visible",()=>{
  assert.equal(trackCondition({join:"all",conditions:[]}),undefined);
  assert.deepEqual(trackCondition({join:"all",conditions:[external,{...active,minimum:2}]}),{spell:45,text:"×2+ Target +1"});
  assert.deepEqual(trackCondition({join:"any",conditions:[{...active,side:"source",status:"unknown"},external]}),{spell:45,text:"? Source or 1"});
  assert.deepEqual(trackCondition({join:"all",conditions:[{kind:"rule",test:"amount",minimum:1500}]}),{text:"≥1,500"});
});
function fixture(events:RecordEvent[]){
  const raw={actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"NPC"},{id:4,type:"Pet",petOwner:1},{id:5,type:"Pet",petOwner:2}],events};
  const chapter={start:900,id:2,duration:1000};
  const data=pullEvidence(raw,chapter),ledger=auraLedger(data,buildHud(raw,chapter,undefined,data));
  function matches(conditions:Condition[],join:"any"|"all"="all"){
    return data.events.filter(compileQuery(ledger,{join,conditions})).filter(e=>e.amount).map(e=>e.amount);
  }
  return {data,ledger,matches};
}
test("school and outcome rules include avoided hits and combine with auras without matching heal codes",()=>{
  const dodge={...hit(0),hitType:7};
  const {matches,ledger,data}=fixture([dodge,record("applydebuff"),{...hit(5),hitType:4,blocked:25},
    {...hit(6),hitType:16,resisted:3,abilityGameID:99},{...hit(10),type:"heal",hitType:4},record("removedebuff")]);
  data.schools={80:1,99:72};
  const physical:Condition={kind:"rule",test:"school",match:"Physical",minimum:1};
  assert.deepEqual(matches([active,physical]),[5]);
  assert.deepEqual(matches([{...physical,match:"Nature"}]),[]);
  assert.deepEqual(matches([{...physical,match:"Nature / Arcane"}]),[6]);
  assert.deepEqual(matches([{...physical,test:"outcome",match:"Block"}]),[5]);
  assert.deepEqual(matches([{...physical,test:"blocked"},{...physical,test:"resisted"}],"any"),[5,6]);
  assert.deepEqual(data.events.filter(compileQuery(ledger,{join:"all",conditions:[{...physical,test:"outcome",match:"Dodge"}]})),[dodge]);
});
test("before the record covers tied hits, stack changes, overlapping casters, removal and death",()=>{
  const {matches,ledger,data}=fixture([hit(1),record("applydebuff"),hit(2),{...record("applydebuffstack"),stack:2},hit(3),
    {...record("applydebuff"),sourceInstance:2},hit(4),record("removedebuff"),hit(5),record("death"),hit(6),record("resurrect"),hit(7)]);
  assert.deepEqual(matches([active]),[2,3,4,5]);
  assert.deepEqual(matches([{...active,caster:"3/2"}]),[4,5]);
  assert.deepEqual(matches([{...active,minimum:2}]),[3,4]);
  assert.deepEqual(matches([{...active,status:"absent"}]),[1,6,7]);
  const test=compileQuery(ledger,{join:"all",conditions:[active]});
  assert.equal(test(data.events[7]),true);
  assert.equal(test(data.events[1]),false);
  assert.equal(test(data.events[9]),true);
  assert.throws(()=>test({...data.events[0]}),/pull/);
});
test("missing openings and tails cannot be mistaken for absence or measured coverage",()=>{
  const {matches}=fixture([hit(1),record("removedebuff"),hit(2),record("death"),record("resurrect"),hit(3),
    record("refreshdebuff"),hit(4),record("refreshdebuff"),hit(5),hit(6,3,-1)]);
  assert.deepEqual(matches([active]),[4]);
  assert.deepEqual(matches([{...active,status:"unknown"}]),[1,3,5]);
  assert.deepEqual(matches([{...active,status:"absent"}]),[2]);
});
test("check the actual source and pet instance, independent of credit",()=>{
  const {matches}=fixture([{...record("applydebuff",3,5),targetInstance:2},hit(1,5),{...hit(2,5),sourceInstance:2},
    hit(3,2),{...record("removedebuff",3,5),targetInstance:2}]);
  assert.deepEqual(matches([{...active,side:"source"},external]),[2]);
  assert.deepEqual(matches([external]),[1,2,3]);
});
test("all and any preserve exact, non-duplicated event membership and shield accounting",()=>{
  const heal=(amount:number,src:number)=>({...record("heal",src),amount,overheal:2});
  const {matches,data,ledger}=fixture([heal(1,2),record("applydebuff"),heal(2,1),heal(3,4),heal(4,5),
    {...record("absorbed",2),amount:5},record("removedebuff"),heal(6,2)]);
  assert.deepEqual(matches([external,active]),[4,5]);
  assert.deepEqual(matches([external,active],"any"),[1,2,3,4,5,6]);
  assert.deepEqual(matches([],"any"),[1,2,3,4,5,6]);
  const rows=data.events.filter(compileQuery(ledger,{join:"all",conditions:[active,external]}));
  const totals=resultTotals(data,rows);
  assert.equal(totals.get("healing")!.total,9);
  assert.equal(totals.get("overheal")!.total,2);
  assert.equal(totals.get("shields")!.total,5);
  assert.equal(totals.get("healing")!.rows[0].actor,2);
  assert.equal(totals.get("healing")!.rows[1].event,data.events[5]);
  assert.deepEqual(matches([{kind:"rule",test:"amount",minimum:4},active]),[4,5]);
});
