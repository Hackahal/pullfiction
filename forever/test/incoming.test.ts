import test from "node:test";
import assert from "node:assert/strict";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";
import {groupIncoming,incoming,measured,outcome,schoolName} from "../src/incoming.ts";

const damage:RecordEvent={type:"damage",sourceID:9,targetID:1,timestamp:1000,amount:80,abilityGameID:1,hitType:4,blocked:5,mitigated:20,absorbed:10};
function sample(events:RecordEvent[]){
  return pullEvidence({events,actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"Pet",petOwner:1}],
    abilities:[{gameID:1,type:"1"},{gameID:11,type:72},{gameID:12,type:"4"},{gameID:12,type:8},{gameID:13,type:true}]},
  {id:14,start:900,duration:10000});
}

test("a shield is one attribution and never another self-heal",()=>{
  const data=sample([damage,{...damage,type:"absorbed",sourceID:1,amount:10},
    {...damage,type:"heal",sourceID:3,amount:30,overheal:50},{...damage,type:"heal",sourceID:2,amount:10},
    {...damage,type:"heal",sourceID:0,amount:5},{...damage,targetID:2},{...damage,targetID:3}]);
  const result=incoming(data,[0,10000],1);
  assert.equal(result.taken.total,80);
  assert.equal(result.own.total,30);
  assert.equal(result.rate,5);
  assert.equal(result.shields.length,1);
  assert.equal(result.other.length,1);
  assert.equal(result.external[0].sourceID,2);
  assert.equal(measured(result.heals,"overheal").total,50);
  assert.equal(measured(result.attacks,"mitigated").total,20);
  assert.equal(measured(result.attacks,"blocked").total,5);
  assert.equal(measured(result.attacks,"resisted").entries.length,0);
  assert.equal(incoming(data,[0,10000]).taken.total,160);
});
test("attempts include zeroes, exact instance, tied order and inclusive range edges",()=>{
  const miss={...damage,amount:0,hitType:7,blocked:undefined,sourceInstance:2};
  const data=sample([damage,miss,{...miss,timestamp:2000},{...damage,timestamp:2001}]);
  const r=incoming(data,[100,1100],1);
  assert.equal(r.attacks.length,3);
  assert.equal(r.rate,80);
  const a=groupIncoming(data,r.attacks,"attacker","amount");
  assert.deepEqual(a.map(g=>[g.key,g.total,g.rows.length]),[["9/1",80,1],["9/2",0,2]]);
  assert.equal(a[1].rows[0],miss);
  assert.deepEqual(groupIncoming(data,r.attacks,"outcome","count").map(g=>[g.key,g.total]),[["Dodge",2],["Block",1]]);
  assert.equal(incoming(data,[100,100],1).rate,undefined);
  assert.equal(incoming(data,[1102,2000],1).rate,undefined);
});
test("multi-school attacks retain one group and conflicting or invalid classifications stay unknown",()=>{
  const data=sample([1,11,12,13,14].map(abilityGameID=>({...damage,abilityGameID})));
  assert.deepEqual(data.events.map(e=>schoolName(data,e)),["Physical","Nature / Arcane","Unknown school","Unknown school","Unknown school"]);
  assert.equal(groupIncoming(data,data.events,"school","amount").reduce((n,g)=>n+g.total,0),400);
  assert.equal(outcome({...damage,hitType:16,resisted:75}),"Partial resist");
  assert.equal(outcome({...damage,hitType:18}),"Hit type 18");
  assert.equal(outcome({...damage,hitType:undefined}),"Unknown outcome");
});
test("no fabricated amount for missing damage and no clamping negative estimates",()=>{
  const self={...damage,type:"heal",sourceID:1,amount:130};
  const result=incoming(sample([{...damage,amount:undefined},self]),[0,10000]);
  assert.equal(result.taken.entries.length,0);
  assert.equal(result.rate,undefined);
  assert.equal(incoming(sample([damage,self]),[0,10000]).rate,-5);
});
