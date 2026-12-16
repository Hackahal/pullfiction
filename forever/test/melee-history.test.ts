import test from "node:test";
import assert from "node:assert/strict";
import {meleeHistory,meleeSources,lastSwing,betweenSwings,targetChannel} from "../src/melee-history.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";

const enemy={actor:90,instance:2,name:"Treant #2"};
const swing=(t:number,id:number,extra:Partial<RecordEvent>={}):RecordEvent=>({
  type:"damage",timestamp:1000+t,sourceID:90,sourceInstance:2,targetID:id,abilityGameID:1,amount:0,...extra
});
function data(...events:RecordEvent[]):Evidence{
  return {start:1000,fight:54,duration:900,events,owners:{},players:{1:true,2:true}};
}
test("the roster cannot hide a second attacker with the same name and instance number",()=>{
  const d=data(swing(10,1),swing(11,2,{sourceID:91}),swing(12,-1,{type:"cast",abilityGameID:5209}),
    swing(13,93,{type:"applydebuff",abilityGameID:5209}));
  const units=meleeSources(d,[{...enemy,id:160,boss:false,hp:[]}],{90:"Treant",91:"Treant"});
  assert.equal(units.get("90/2")?.name,"Treant #2");
  assert.equal(units.get("91/2")?.name,"Treant #2 · ID 91");
  assert.ok(units.has("93/1"));assert.ok(!units.has("-1/1"));
  assert.deepEqual(meleeHistory(d,units.get("91/2")!).swings.map(x=>x.t),[11]);
});

test("melee history keeps zero outcomes, isolates both instances, and seeks without revealing a future recipient",()=>{
  const d=data(swing(10,1,{type:"cast"}),swing(11,1),swing(20,2,{sourceInstance:1}),
    swing(22,2,{abilityGameID:123}),swing(25,1),swing(30,2),swing(40,2,{targetInstance:3}));
  const h=meleeHistory(d,enemy);
  assert.deepEqual(h.swings.map(s=>s.index),[1,4,5,6]);
  assert.deepEqual(h.changes.map(c=>[c.from.index,c.to.index]),[[4,5],[5,6]]);
  for(const ms of [40,35,30,29,25,11,10,0,33]){
    assert.equal(lastSwing(h,ms)?.event,h.swings.filter(s=>s.t<=ms).at(-1)?.event);
  }
  const track=targetChannel(d,h,[30,30],e=>String(e.targetID));
  assert.equal(track.marks!.items.length,1);
  assert.match(track.marks!.description,/0:00\.030–0:00\.030/);
  const mark=track.marks!.items[0];
  assert.equal(mark.t,mark.end);assert.equal(d.events[mark.record!],d.events[5]);
  assert.equal(track.pull,d.fight);
});
test("evidence respects ordering at equal timestamps and excludes records outside the observed pair",()=>{
  const taunt=(t:number)=>swing(t,90,{abilityGameID:355,type:"applydebuff",targetInstance:2});
  const d=data(taunt(5),swing(5,1),swing(6,1,{type:"death"}),taunt(6),swing(6,3),taunt(6));
  const h=meleeHistory(d,enemy);
  assert.deepEqual(betweenSwings(h,h.changes[0]).map(e=>d.events.indexOf(e)),[2,3]);
});
test("conflicting targets, missing ids and enemy life boundaries cannot manufacture a swap",()=>{
  const d=data(swing(1,1),swing(2,2),swing(2,3),swing(3,4),swing(4,0),swing(5,1),
    swing(6,90,{type:"death",targetInstance:2}),swing(8,3),swing(9,4),swing(9,4));
  const h=meleeHistory(d,enemy);
  assert.deepEqual(h.swings.filter(s=>s.ambiguous).map(s=>s.t),[2,2,4]);
  assert.deepEqual(h.changes.map(c=>[c.from.t,c.to.t]),[[8,9]]);
  assert.equal(lastSwing(h,2)?.ambiguous,true);
});
test("target change evidence keeps attempted taunts, applications and prior deaths separate from causal claims",()=>{
  const taunt=(t:number,type:string,id=355)=>swing(t,90,{sourceID:3,targetInstance:2,type,abilityGameID:id});
  const d=data(taunt(5,"cast"),swing(10,1),taunt(20,"cast"),taunt(20,"damage"),
    swing(21,1,{type:"death",isFeign:true}),swing(22,1,{type:"death"}),taunt(24,"applydebuff",1161),
    {...taunt(25,"applydebuff"),targetInstance:1},swing(26,3),taunt(30,"removedebuff",1161));
  const h=meleeHistory(d,enemy);
  assert.deepEqual(h.taunts.map(e=>d.events.indexOf(e)),[0,2,3,6,9]);
  assert.deepEqual(betweenSwings(h,h.changes[0]).map(e=>d.events.indexOf(e)),[2,3,5,6]);
});
