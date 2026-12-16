import test from "node:test";
import assert from "node:assert/strict";
import {castHistory} from "../src/cast-history.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {attemptAt,castReview,interruptDelay,inWindow,outcome} from "../src/cast-review.ts";
import {castFill,combatClock} from "../src/hud-combat.ts";
import {buildHud} from "../src/hud-data.ts";
import {channelOptions} from "../src/hud-channels.ts";
import {spellEvents,momentCaption} from "../src/hud-moments.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";

const e=(t:number,type:string,sourceID=1,targetID=1,abilityGameID=99):RecordEvent=>
  ({timestamp:t+1000,type,sourceID,targetID,abilityGameID});
const kick=(t:number)=>({...e(t,"interrupt",2,1,77),extraAbilityGameID:99});
const clear=(t:number)=>({...e(t,"dispel",2,1,88),extraAbilityGameID:99,isBuff:false});
const lookup=(id:number)=>id===99?{name:"Tranquility",castMs:2000,channel:true,durationMs:10000}:undefined;
function make(events:RecordEvent[]){
  const raw={actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"NPC"}],events};
  const chapter={start:1000,duration:20000,id:1};
  const data=pullEvidence(raw,chapter),stats=buildHud(raw,chapter,lookup,data);
  const ledger=auraLedger(data,stats),review=castReview(ledger,stats);
  return {...review,ledger,stats,clock:combatClock(stats.combat.units[1])};
}

test("a successful windup hands off to a channel, even with removal and kick in one batch",()=>{
  const {attempts,clock,stats,related}=make([e(0,"begincast"),e(2000,"cast"),e(7000,"removebuff"),kick(7000)]);
  assert.equal(attempts.length,1);
  const a=attempts[0];
  assert.equal(outcome(a),"Channel interrupted");
  assert.equal(related.get(a.boundary!),a);
  assert.equal(interruptDelay(a),5000);
  assert.equal(clock.castAt(7000),undefined);
  assert.equal(clock.interruptedAt(7000)?.by,2);
  assert.equal(clock.interruptedAt(7850),undefined);
  assert.equal(castFill(clock.castAt(6000)!,6000),0.6);
  assert.equal(castFill(clock.castAt(2000)!,2000),1);
  assert.equal(clock.castAt(1999)?.outcome,"cast");
  assert.equal(clock.interruptedAt(1999),undefined);
  assert.deepEqual(channelOptions(stats,1).map(ch=>ch.mode),["cast","channel"]);
  assert.deepEqual(spellEvents(stats.combat.units[1]),[{t:0,end:2000,spell:99,note:"",target:1}]);
  assert(inWindow(a.interrupt!,1000,[7000,7000]));
  assert(!inWindow(a.release!,1000,[7000,7000]));
});
test("the two timeline stages open the same attempt, but simultaneous alternatives require a choice",()=>{
  const rows=make([e(0,"begincast"),e(2000,"cast"),kick(3400),e(3500,"cast"),e(3500,"cast")]);
  const at=(t:number,ch:boolean)=>attemptAt(rows,rows.ledger,1,99,t,ch);
  assert.equal(at(0,false),rows.attempts[0]);
  assert.equal(at(2000,true),rows.attempts[0]);
  assert.equal(at(0,true),undefined);
  assert.equal(at(3500,true),undefined);
  assert.equal(attemptAt(rows,rows.ledger,2,99,0,false),undefined);
});
test("an early kick does not accelerate the bar, and an interrupt at release has zero delay",()=>{
  const {attempts,clock}=make([e(0,"begincast"),kick(1000),e(1100,"cast"),kick(1100),kick(1200)]);
  assert.equal(castFill(clock.castAt(500)!,500),0.25);
  assert.equal(castFill(clock.interruptedAt(1050)!,1050),0.5);
  assert.equal(attempts[0].channel,undefined);
  assert.deepEqual(attempts.map(interruptDelay),[1000,0,undefined]);
  assert.deepEqual(attempts.map(outcome),["Interrupted","Channel interrupted","No start"]);
});
test("a death, new channel or another instance cannot complete an unrelated cast",()=>{
  const events=[{...e(10,"begincast"),sourceInstance:2},e(11,"begincast"),{...kick(20),targetInstance:2},
    e(30,"death"),e(35,"cast"),e(40,"begincast",1,1,45),e(50,"cast"),e(80,"death")];
  const a=castHistory(events,1000,20000,lookup);
  assert.deepEqual(a.map(r=>r.windup?.outcome),["interrupt","death",undefined,"unknown",undefined]);
  assert.equal(a[2].channel?.end,40);
  assert.equal(a[4].channel?.outcome,"death");
  assert.equal(a[4].channel?.end,80);
});
test("an unknown duration is a point without a recorded end, and duplicate releases survive",()=>{
  const a=castHistory([e(5,"cast")],1000,20000,()=>({name:"Beam",channel:true,durationMs:-1}))[0];
  assert.equal(a.channel?.end,5);
  assert.equal(a.channel?.outcome,"unknown");
  const items=spellEvents({auras:[],casts:[{start:0,end:5,outcome:"cast",spell:99}],releases:[[5,99],[5,99]]});
  assert.equal(items.length,2);
  assert.equal(momentCaption({name:"Beam",t:0,end:7079,note:"Interrupted by Gendis"},150),"7.1s · Stopped");
  assert.equal(momentCaption({name:"Beam",t:0,end:3000,note:"Unconfirmed"},150),"0:00 · ?");
});

test("the release target never leaks back into the windup or an earlier seek",()=>{
  const bare=(spell:number)=>({name:"Bolt",castMs:1000,channel:false});
  const events=[e(50,"begincast",1,-1),e(1050,"cast",1,2),e(3000,"begincast",1,3),e(4100,"cast",1,2)];
  const raw={actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"NPC"}],events};
  const data=buildHud(raw,{start:1000,duration:10000,id:1},bare);
  const clock=combatClock(data.combat.units[1]);
  assert.equal(clock.castAt(1049)?.target,0);
  assert.equal(clock.releasedAt(1049),undefined);
  assert.deepEqual(clock.releasedAt(1050),[1050,99,2]);
  assert.equal(clock.releasedAt(2550),undefined);
  assert.equal(clock.castAt(4099)?.target,3);
  assert.deepEqual(clock.releasedAt(4100),[4100,99,2]);
  assert.equal(clock.releasedAt(1049),undefined);
  assert.equal(clock.castAt(1049)?.target,0);
});
test("simultaneous release alternatives and melee do not invent a most recent spell target",()=>{
  const clock=combatClock({casts:[],auras:[],releases:[[10,99,2],[11,1,1],[20,99,3],[20,99,2]]});
  assert.deepEqual(clock.releasedAt(19),[10,99,2]);
  assert.equal(clock.releasedAt(20),undefined);
});
test("channel marks use caster instance and direct client links, with one time per simultaneous batch",()=>{
  const events=[e(100,"cast",1,2),e(150,"damage"),e(150,"damage",1,3,111),
    {...e(190,"damage"),sourceInstance:2},e(210,"damage",1,2,122),
    e(400,"removebuff",1,2),e(400,"heal"),e(401,"damage")];
  const [a]=castHistory(events,1000,10000,id=>id===99?{...lookup(99)!,periodicSpells:[111]}:undefined);
  assert.deepEqual(a.hits,[events[1],events[2],events[6]]);
  assert.deepEqual(a.channel?.hits,[150,400]);
  assert.equal(a.inferredHits,undefined);
});
test("a same-name area hit needs the same caster, school, targeting shape and time, and remains inferred",()=>{
  const names:Record<number,string>={99:"Storm",101:"Storm",102:"Snow",103:"Storm"};
  const events=[e(100,"cast",1,-1),e(130,"damage",1,2,101),e(142,"damage",1,2,102),
    e(150,"damage",1,2,103),e(190,"damage",3,2,101),e(200,"heal",1,2,101),e(220,"removebuff"),
    e(400,"damage",1,2,101)];
  events[6].targetID=1;
  const [a]=castHistory(events,1000,10000,id=>id===99?{name:names[id],channel:true,durationMs:500,areaCast:"8/87/16"}:
    {name:names[id],areaDamage:id===103?"64/87/16":"8/87/16"});
  assert.equal(a.hits,undefined);
  assert.deepEqual(a.inferredHits,[events[1]]);
  assert.deepEqual(a.channel?.inferredHits,[130]);
});
test("a hit on a shared channel boundary stays unassigned and can be inspected from either cast",()=>{
  const events=[e(0,"cast"),e(500,"removebuff"),e(500,"damage"),e(500,"cast"),e(501,"damage")];
  const [first,second]=castHistory(events,1000,10000,lookup);
  assert.deepEqual(first.ambiguousHits,[events[2]]);
  assert.deepEqual(second.ambiguousHits,[events[2]]);
  assert.equal(first.hits,undefined);
  assert.deepEqual(second.hits,[events[4]]);
});
test("a stack loss and later full removal keep the application time, and cannot be consumed twice",()=>{
  const {dispels,cleared}=make([e(0,"applydebuff"),{...e(50,"applydebuffstack"),stack:2},
    {...e(60,"removedebuffstack"),stack:1},clear(60),clear(60),e(90,"removedebuff"),clear(91)]);
  assert.deepEqual(dispels.map(r=>[r.match,r.delay,r.stack]),[["exact",60,1],["unpaired",undefined,undefined],["adjacent",90,undefined]]);
  assert.equal(cleared.get(dispels[2].removal!),dispels[2]);
});
test("dispels do not invent timing on competing, missing or mismatched evidence",()=>{
  const {dispels}=make([e(1,"removedebuff"),e(1,"removedebuff",3),clear(1),
    e(2,"removebuff"),clear(2),e(3,"removedebuff"),e(3,"heal"),clear(4),
    e(5,"refreshdebuff"),e(7,"removedebuff"),clear(7)]);
  assert.deepEqual(dispels.map(r=>r.match),["ambiguous","unpaired","unpaired","exact"]);
  assert(dispels.every(r=>r.delay===undefined));
});
