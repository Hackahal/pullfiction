import test from "node:test";
import assert from "node:assert/strict";
import {pullEvidence,participant,ability,contributions,breakdown,leadUp,type RecordEvent} from "../src/evidence.ts";
import {buildHud} from "../src/hud-data.ts";

const actors=[{id:1,type:"Player",name:"One"},{id:2,type:"Player",name:"Two"},{id:3,type:"Pet",petOwner:1},{id:4,type:"NPC"}];
const pull={id:1,start:1000,duration:9000};
const e=(ms:number,type:string,sourceID:number,targetID:number,extras:Partial<RecordEvent>={}):RecordEvent=>
  ({timestamp:pull.start+ms,type,sourceID,targetID,...extras});
const payload=(...events:RecordEvent[])=>pullEvidence({actors,events},pull);

test("evidence preserves batch order and isolates the fight without changing the report",()=>{
  const x=e(6,"cast",1,4),y=e(6,"cast",2,4),early=e(0,"cast",1,4);
  const events=[x,y,early,e(-1,"cast",2,4),e(9001,"cast",2,4),{...x,fight:3},{...x,isFake:true},{...y,fake:true}];
  const d=pullEvidence({actors,events},pull);
  assert.deepEqual(d.events,[early,x,y]);
  assert.equal(events[0],x);
  assert.deepEqual(contributions(d,"casts",[6,6]).map(r=>r.actor),[1,2]);
  assert.deepEqual(contributions(d,"casts",[0,5]).map(r=>r.actor),[1]);
});

test("pet and owner roll up together while preserving individual enemy instances",()=>{
  const d=payload(e(100,"damage",3,4,{amount:30,targetInstance:2}),e(100,"damage",1,4,{amount:12}),
    e(150,"damage",2,4,{amount:40}),e(200,"damage",1,4,{amount:0}));
  const rows=contributions(d,"damage",[100,200],1);
  assert.deepEqual(rows.map(r=>[r.actor,r.event.sourceID,r.value]),[[1,3,30],[1,1,12]]);
  assert.deepEqual(breakdown(rows,r=>participant(r.event,"target").join("/")).map(g=>g.value),[30,12]);
  assert.equal(contributions(d,"damage",[0,99],1).length,0);
});

test("shield credits are separate from hit metadata and excess healing includes zero-effective heals",()=>{
  const d=payload(e(20,"absorbed",1,2,{amount:26}),e(20,"damage",4,2,{absorbed:26,amount:2714}),
    e(25,"heal",1,2,{amount:0,overheal:421}),e(30,"heal",1,2,{amount:9,overheal:3}));
  const values=(key:Parameters<typeof contributions>[1])=>contributions(d,key,[0,30]).map(r=>r.value);
  assert.deepEqual(values("healing"),[26,9]);assert.deepEqual(values("shields"),[26]);
  assert.deepEqual(values("taken"),[2714]);assert.deepEqual(values("overheal"),[421,3]);
});

test("recap stops at this life, preserves lethal attribution, and cannot credit later events",()=>{
  const d=payload(e(0,"death",4,2),e(20,"resurrect",1,2),e(21,"cast",2,4),
    e(22,"damage",4,2,{sourceInstance:4,amount:2714}),e(29,"damage",4,2,{sourceInstance:8,amount:2770}),
    e(30,"removedebuff",4,2),e(30,"death",-1,2,{killerID:4,killerInstance:8,killingAbilityGameID:1315458}),
    e(31,"resurrect",1,2));
  const lead=leadUp(d,2,30,10,20);
  assert.equal(lead.start,20);assert.deepEqual(lead.rows.map(e=>e.type),["resurrect","damage","damage","death"]);
  assert.deepEqual(participant(lead.lethal!,"source"),[4,8]);assert.equal(ability(lead.lethal!),1315458);
  assert.equal(leadUp(d,2,30,5,20,true).rows.length,6);
  assert.equal(leadUp(d,2,28,5,20).lethal,undefined);
});

test("feign death is not a recap, and interrupted and dispelled spell art resolves independently",()=>{
  const data=buildHud({actors,events:[e(0,"death",4,2,{isFeign:true}),e(1,"interrupt",1,4,{abilityGameID:4,extraAbilityGameID:2000}),
    e(2,"dispel",1,2,{abilityGameID:7,extraAbilityGameID:4000})]},pull,id=>({name:String(id),icon:id+1}));
  assert.deepEqual(data.actors[1].deaths,[]);
  assert.deepEqual(data.actors[0].interrupts,[[1,1]]);assert.deepEqual(data.actors[0].dispels,[[2,1]]);
  assert.equal(data.combat.spells[2000].icon,2001);assert.equal(data.combat.spells[4000].icon,4001);
});
