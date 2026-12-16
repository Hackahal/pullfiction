import test from "node:test";
import assert from "node:assert/strict";
import {auraLedger} from "../src/aura-ledger.ts";
import {buildHud} from "../src/hud-data.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";
import {castReview} from "../src/cast-review.ts";
import {occurrences,recordedSlices,mechanicSlices,topics,sharedIntervals,type Topic} from "../src/mechanic-review.ts";
import type {Evidence as Timing} from "../src/plan-timing.ts";
import {phaseChannels} from "../src/hud-phase-track.ts";

const spell=22;
const aura:Topic={name:"Malady",category:"Raid debuff",rule:{title:"Malady",trigger:{kind:"debuff",subject:{kind:"raid"},spell}}};
const event=(t:number,type:string,targetID=1,sourceID=3):RecordEvent=>({timestamp:t+1000,sourceID,targetID,type,abilityGameID:spell});
const heal=(t:number,n:number,id=1)=>({...event(t,"heal",id,2),abilityGameID:31,amount:n});
function setup(events:RecordEvent[]){
  const raw={actors:[{id:1,type:"Player",name:"One"},{id:2,type:"Player",name:"Two"},{id:3,type:"NPC",name:"Three"}],events};
  const chapter={start:1000,id:29,duration:100};
  const data=pullEvidence(raw,chapter);
  const stats=buildHud(raw,chapter,undefined,data);
  stats.combat.names={1:"One",2:"Two",3:"Three"};
  stats.enemies=[{id:3,actor:3,instance:1,name:"Three",boss:true} as NonNullable<typeof stats.enemies>[number]];
  stats.bosses=[{id:3,name:"Three",hp:[[0,100,100],[25,50,100],[80,25,100]]}];
  const timing={scene:{fight:29,duration:100,units:[{id:3,entry:15,type:"NPC"}]},stats,raid:{chapters:[]}} as unknown as Timing;
  const ledger=auraLedger(data,stats),casts=()=>castReview(ledger,stats);
  return {data,ledger,timing,casts,windows:(range:readonly [number,number]=[0,100],open=false)=>
    recordedSlices(ledger,aura,timing,range,casts,open)};
}
test("a hit before removal survives a same-ms seek, even with no measurable wall time",()=>{
  const {ledger,data,windows}=setup([heal(20,1),event(20,"applydebuff"),heal(20,2),heal(20,3),event(20,"removedebuff"),heal(20,5)]);
  const result=occurrences(ledger,data.events,windows([20,20]).slices,"target","healing");
  assert.equal(result.total,5);
  assert.deepEqual(result.events,data.events.slice(2,4));
  assert.equal(result.duration,0);
});
test("overlapping sources and bearers share unique totals, per-window rows preserve both memberships",()=>{
  const {ledger,data,windows}=setup([event(5,"applydebuff"),event(10,"applydebuff",2),event(12,"applydebuff",1,2),
    heal(14,100),heal(14,100),heal(14,75,2),event(16,"removedebuff",1,2),event(21,"removedebuff"),
    heal(23,300),event(30,"removedebuff",2)]);
  const {slices}=windows([8,24]);
  const result=occurrences(ledger,data.events,slices,"target","healing");
  assert.deepEqual(result.rows.map(r=>r.total),[200,75,200]);
  assert.deepEqual(result.rows[2].events(),data.events.slice(3,5));
  assert.equal(result.total,275);
  assert.equal(result.duration,16);
  assert.equal(occurrences(ledger,data.events,slices,"all","healing").total,575);
  const grouped=occurrences(ledger,data.events,sharedIntervals(slices),"all","healing");
  assert.equal(grouped.rows.length,1);
  assert.equal(grouped.total,575);
  assert.equal(grouped.rows[0].members,3);
  assert.equal(grouped.rows[0].window.actor,undefined);
  assert.equal(slices[0].window.actor,1);
  assert.equal(occurrences(ledger,data.events,slices,"source","healing").total,575);
  assert.equal(occurrences(ledger,data.events.slice(4),slices,"target","healing").total,175);
  assert.throws(()=>occurrences(ledger,[...data.events].reverse(),slices,"all","events"),/order/);
});
test("positive observations bound a missing tail, and unpaired removals never imply an application",()=>{
  const {ledger,data,windows}=setup([event(4,"removedebuff"),event(5,"applydebuff"),heal(10,30),event(16,"refreshdebuff"),heal(16,90)]);
  assert.equal(windows().unpaired,1);
  assert.equal(windows().open,1);
  assert.equal(occurrences(ledger,data.events,windows().slices,"target","healing").total,30);
  assert.equal(occurrences(ledger,data.events,windows(undefined,true).slices,"target","healing").total,120);
  assert.equal(windows([20,100]).slices.length,0);
});
test("a named phase follows the plan clock including the start, excluding the transition",()=>{
  const {ledger,data,timing,casts}=setup([heal(20,11),heal(25,12),heal(79,20),heal(80,40),heal(100,50)]);
  const rule={title:"Burn",trigger:{kind:"health" as const,entry:15,from:50,to:25}};
  const phases=phaseChannels([{name:"Burn",rule}],timing,3346);
  const topic=topics(timing,phases)[0];
  const result=occurrences(ledger,data.events,recordedSlices(ledger,topic,timing,[0,100],casts).slices,"all","healing");
  assert.equal(result.total,32);
  assert.equal(result.duration,55);
  const final=mechanicSlices(timing,{...rule,trigger:{...rule.trigger,to:0}},[80,100]);
  assert.equal(occurrences(ledger,data.events,final.slices,"all","healing").total,90);
});
test("only the response that closes the windup counts at the last timestamp",()=>{
  const kick={...event(40,"interrupt",3,1),abilityGameID:36,extraAbilityGameID:spell};
  const {ledger,data,timing,casts}=setup([event(5,"begincast"),kick,{...kick},event(50,"begincast")]);
  const topic:Topic={name:"Shriek",category:"Cast",rule:{title:"Shriek",trigger:{kind:"cast",spell,subject:{kind:"boss",entry:15}}}};
  const group=recordedSlices(ledger,topic,timing,[0,100],casts);
  assert.equal(group.skipped,1);
  assert.equal(group.slices.length,1);
  assert.deepEqual(occurrences(ledger,data.events,group.slices,"all","interrupts").events,[kick]);
});
