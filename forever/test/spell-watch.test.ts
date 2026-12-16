import test from "node:test";
import assert from "node:assert/strict";
import {auraLedger} from "../src/aura-ledger.ts";
import {castReview} from "../src/cast-review.ts";
import {buildHud} from "../src/hud-data.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";
import {cooldownBook} from "../src/cooldowns.ts";
import {activeEffects,castAtTime,castGroups,currentCast,pastIndex,responses,timerAt,watchedCasts} from "../src/spell-watch.ts";

const e=(t:number,type:string,sourceID=1,targetID=0,abilityGameID=99):RecordEvent=>
  ({timestamp:t+1000,type,sourceID,targetID,abilityGameID});
const kick=(t:number)=>({...e(t,"interrupt",2,1,77),extraAbilityGameID:99});
function make(events:RecordEvent[]){
  const raw={actors:[{id:1,type:"Player"},{id:2,type:"Player"}],events};
  const chapter={start:1000,duration:20000,id:1};
  const data=pullEvidence(raw,chapter);
  const stats=buildHud(raw,chapter,k=>k===99?{name:"Stream",castMs:2000,channel:true,durationMs:4000}:undefined,data);
  const ledger=auraLedger(data,stats),casts=castReview(ledger,stats);
  return {lanes:watchedCasts(ledger,casts),answers:responses(ledger,casts),stats,ledger};
}
test("aura watch keeps sources separate, uses the observed stack and leaves missing tails uncertain",()=>{
  const {ledger}=make([e(0,"applybuff",1,2),e(100,"applybuff",2,2),{...e(250,"applybuffstack",2,2),stack:3},
    e(400,"removebuff",1,2),e(500,"refreshbuff",2,2)]);
  const runs=ledger.effects.get("99/0")!.runs;
  assert.deepEqual(activeEffects(runs,250).active.map(a=>[a.run.source,a.stack]),[["1/1",1],["2/1",3]]);
  assert.equal(activeEffects(runs,400).active.length,1);
  assert.deepEqual(activeEffects(runs,501),{active:[],unknown:1});
  assert.deepEqual(activeEffects(runs,249).active.map(a=>a.stack),[1,1]);
});
test("a live lane follows windup, channel and interruption without revealing later evidence",()=>{
  const {lanes,answers}=make([e(0,"begincast",1,-1),e(1500,"cast",1,2),kick(2600)]);
  const lane=lanes.get(1)!;
  assert.equal(lane.length,1);
  const row=lane[0];
  assert.equal(castAtTime(row,-1),undefined);
  assert.equal(castAtTime(row,0)?.state,"Casting");
  assert.equal(castAtTime(row,1499)?.target,0);
  assert.equal(castAtTime(row,1500)?.target,2);
  assert.equal(castAtTime(row,2599)?.state,"Channeling");
  assert.equal(castAtTime(row,2600)?.state,"Interrupted");
  assert.equal(castAtTime(row,1500)?.state,"Channeling");
  assert.equal(answers[0].delay,1100);
  assert.equal(answers[0].item,row.item);
});
test("same-time casts remain separately inspectable and an instant never steals a running bar",()=>{
  const {lanes}=make([e(0,"begincast"),e(120,"cast",1,1,12),e(120,"cast",1,1,12),e(750,"cast",1,1,13)]);
  const rows=lanes.get(1)!;
  assert.deepEqual(rows.map(r=>r.group),[0,0,0,750]);
  assert.equal(castGroups(rows,0,pastIndex(rows,119)).get(0)?.length,1);
  assert.deepEqual(castGroups(rows,0,pastIndex(rows,120)).get(0),rows.slice(0,3));
  assert.equal(pastIndex(rows,-1),-1);
  assert.equal(pastIndex(rows,120),2);
  assert.equal(currentCast(rows,2,120),rows[0]);
  assert.equal(currentCast(rows,3,2000),rows[3]);
  assert.equal(castAtTime(rows[0],2000)?.state,"Unconfirmed");
  assert.notEqual(rows[1].item,rows[2].item);
});
test("response history keeps unpaired actions and exact order within a millisecond",()=>{
  const dispel=(t:number)=>({...e(t,"dispel",2,1,44),extraAbilityGameID:11});
  const {answers}=make([e(0,"applydebuff",2,1,11),e(300,"removedebuff",2,1,11),dispel(300),kick(300),dispel(500)]);
  assert.deepEqual(answers.map(r=>[r.at,r.kind,r.delay]),[[300,"dispel",300],[300,"interrupt",undefined],[500,"dispel",undefined]]);
  assert.equal(answers[1].note,"No matching start");
  assert.equal(answers[2].note,"Unpaired");
});
test("observed effects, category timers and unknown charges remain independent after rewind",()=>{
  const {stats}=make([e(0,"applybuff",1,2,11),e(200,"removebuff",1,2,11),e(400,"applybuff",1,2,11)]);
  const buffs=stats.combat.units[2].auras;
  const cooldown={recoveryMs:0,categoryMs:2000,category:4};
  const book=cooldownBook([[0,11],[1000,12],[2000,13]],{11:{name:"A",cooldown},12:{name:"B",cooldown},13:{name:"C",cooldown:{...cooldown,chargeCategory:1}}});
  const track=book.get(11)!;
  assert.equal(timerAt(track,buffs,10).until,200);
  assert.equal(timerAt(track,buffs,200).active,0);
  assert.equal(timerAt(track,buffs,1000).until,undefined);
  assert.equal(timerAt(track,buffs,1000).state.source?.spell,12);
  assert.equal(timerAt(book.get(13)!,[],2100).state.remaining,undefined);
  assert.equal(timerAt(track,buffs,5000).elapsed,true);
  assert.equal(timerAt(track,buffs,100).state.remaining,1900);
});
