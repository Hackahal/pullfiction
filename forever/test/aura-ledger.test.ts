import test from "node:test";
import assert from "node:assert/strict";
import {affected,auraLedger,clipEffect,during,effectRecords} from "../src/aura-ledger.ts";
import {buildHud} from "../src/hud-data.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";

const e=(t:number,type:string,sourceID=3,targetID=1,abilityGameID=99):RecordEvent=>
  ({timestamp:t+1000,type,sourceID,targetID,abilityGameID});
const heal=(t:number,amount:number,sourceID=2)=>({...e(t,"heal",sourceID,1,77),amount});
const range=[0,1000] as const;
const make=(events:RecordEvent[])=>{
  const raw={actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"NPC"},{id:4,type:"Pet",petOwner:1},
    {id:5,type:"Pet",petOwner:2}],events};
  const chapter={start:1000,duration:1000,id:1};
  const data=pullEvidence(raw,chapter);
  const ledger=auraLedger(data,buildHud(raw,chapter,undefined,data));
  const effect=ledger.effects.get("99/1")!;
  return {ledger,effect};
};

test("pet target tracks stay separate by instance and never substitute their owner",()=>{
  const hit=(t:number,n:number)=>({...e(t,"damage",2,4,42),targetInstance:n,amount:10});
  const {ledger,effect}=make([e(100,"applydebuff",3,4),{...e(120,"applydebuff",3,4),targetInstance:2},
    {...e(130,"applydebuffstack",3,4),stack:2,targetInstance:2},e(150,"death",0,4,0),
    hit(155,1),hit(155,2),{...e(170,"removedebuff",3,4),targetInstance:2}]);
  assert.equal(ledger.otherTargets.size,2);
  assert.equal(ledger.resolve(4),0);
  assert.equal(ledger.before(1,ledger.data.events[3]).length,0);
  assert.deepEqual(effect.runs.map(r=>[ledger.otherTargets.get(r.target)?.instance,r.until,r.aura.last]),
    [[1,150,"death"],[2,170,"remove"]]);
  assert.deepEqual(during(ledger,effect,range,"incoming").rows.map(r=>r.event.targetInstance),[2]);
});

test("aura coverage is the union by target with separate source instances and no duplicate heals",()=>{
  const {ledger,effect}=make([e(100,"applydebuff"),{...e(150,"applydebuff"),sourceInstance:2},
    heal(160,20),heal(170,5,1),heal(175,10,4),heal(180,7,5),
    {...e(190,"absorbed",2,1,70),amount:14},e(200,"removedebuff"),heal(300,10),
    {...e(350,"removedebuff"),sourceInstance:2}]);
  assert.equal(affected(effect,range)[0].ms,250);
  const narrow=[175,325] as const;
  const scoped=clipEffect(ledger,effect,narrow,id=>id===1,"3/2");
  assert.equal(affected(scoped,narrow)[0].ms,150);
  assert.deepEqual(during(ledger,effect,range,"external").rows.map(r=>[r.actor,r.value]),[[2,20],[2,7],[2,14],[2,10]]);
  assert.deepEqual(during(ledger,effect,narrow,"healing").rows.map(r=>r.value),[10,7,14,10]);
  assert.deepEqual(during(ledger,scoped,narrow,"external").rows.map(r=>r.value),[7,14,10]);
});
test("same millisecond hits, stack changes, removals and death respect the original record order",()=>{
  const first=heal(100,4),middle=heal(100,9),late=heal(100,6),after=heal(100,8);
  const death=e(100,"death",0,1,0);
  const {ledger,effect}=make([first,e(100,"applydebuff"),middle,{...e(100,"applydebuffstack"),stack:3},late,
    death,e(100,"resurrect",2,1,77),after,e(120,"removedebuff")]);
  assert.equal(ledger.before(1,first).length,0);
  assert.equal(ledger.before(1,middle)[0].stack,1);
  assert.equal(ledger.before(1,death)[0].stack,3);
  assert.equal(ledger.before(1,after).length,0);
  assert.deepEqual(during(ledger,effect,[100,100],"external").rows.map(r=>r.value),[9,6]);
  assert.equal(affected(effect,range)[0].ms,0);
  assert.equal(effect.unpaired.length,1);
  assert.equal(ledger.before(1,middle)[0].stack,1);
});
test("missing boundaries never create measured time or credit after the last observation",()=>{
  const {ledger,effect}=make([e(40,"removedebuff"),heal(50,15),e(70,"refreshdebuff"),heal(80,10),
    e(100,"applydebuffstack"),heal(140,12)]);
  const [target]=affected(effect,range);
  assert.deepEqual([target.ms,target.open,target.partial,target.refreshes,target.applies,target.unpaired.length],[30,900,1,1,0,1]);
  const exact=during(ledger,effect,range,"external");
  assert.equal(exact.uncertain,1);
  assert.deepEqual(exact.rows.map(r=>r.value),[10]);
  assert.deepEqual(during(ledger,effect,range,"external",true).rows.map(r=>r.value),[10,12]);
  assert.deepEqual(effectRecords(ledger,effect).map(r=>r.type),["removedebuff","refreshdebuff","applydebuffstack"]);
  assert.equal(affected(effect,[80,80])[0].ratio,undefined);
});
test("reapplications close the previous run once and distinguish affected casters from their pets",()=>{
  const {ledger,effect}=make([e(30,"applydebuff"),e(50,"applydebuff"),e(60,"cast",1,3,200),
    e(61,"cast",4,3,201),{...e(70,"damage",1,3,200),amount:6},{...e(70,"damage",3,1),amount:15},
    e(90,"removedebuff")]);
  assert.equal(affected(effect,range)[0].ms,60);
  assert.equal(effectRecords(ledger,effect).length,3);
  assert.deepEqual(during(ledger,effect,range,"casts").rows.map(r=>r.event.sourceID),[1]);
  assert.equal(during(ledger,effect,range,"damage").rows[0].value,6);
  assert.equal(during(ledger,effect,range,"taken").rows[0].value,15);
});
test("damage into an affected boss credits players and owned pets only between the boundaries",()=>{
  const chapter={start:1000,duration:1000,id:1};
  const hit=(t:number,id:number)=>({...e(t,"damage",id,3,200),amount:17});
  const raw={actors:[{id:1,type:"Player"},{id:3,type:"NPC"},{id:4,type:"Pet",petOwner:1}],
    events:[hit(10,1),e(20,"applydebuff",1,3),hit(20,1),hit(40,4),e(50,"removedebuff",1,3),hit(50,1)]};
  const data=pullEvidence(raw,chapter);
  const stats=buildHud(raw,chapter,undefined,data,[{id:3,instance:1,fight:1,boss:true,name:"Boss",start:1000,end:2000,first:"combat",last:"wipe"}]);
  const ledger=auraLedger(data,stats);
  const result=during(ledger,ledger.effects.get("99/1")!,range,"incoming");
  assert.equal(result.metric,"damage");
  assert.deepEqual(result.rows.map(r=>[r.actor,r.event.sourceID]),[[1,1],[1,4]]);
});
