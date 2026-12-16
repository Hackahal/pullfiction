import assert from "node:assert/strict";
import test from "node:test";
import type { Scene } from "../src/scene.ts";
import { summons } from "../tools/summon-audit.ts";

const event=(type:string,t:number,instance=1)=>({type,timestamp:1000+t,targetID:7,targetInstance:instance,
  abilityGameID:40});
const raw=(...events:unknown[])=>({events,fight:{chapters:[{id:2,startTime:1000,endTime:2000}]}});
const scene=()=>({
  fight:2,duration:1000,
  units:[1,2,3].map(instance=>({id:7,instance,type:"NPC",track:{samples:[]}})),
  appearances:[1,2,3].map(instance=>({id:7,instance,forms:[],
    base:instance===3?null:{alpha:instance===2?0:1}}))
}) as unknown as Scene;

test("summons come from the log even without submitted units or displays",()=>{
  const input=raw(event("summon",-1),event("summon",1000),event("summon",300,3),event("summon",100),
    {...event("summon",150),fight:4},{...event("summon",160),fake:true},event("summon",200,2),
    {...event("death",275,2),isFeign:true},event("summon",400,4),event("instakill",500));
  assert.deepEqual(summons(input,scene()).map(v=>[v.key,v.start,v.end,v.issue]),[
    ["7:1",100,500,undefined],["7:2",200,1000,"invisible helper"],
    ["7:3",300,1000,"missing display"],["7:4",400,1000,"missing unit"]
  ]);
});

test("a new life ends the previous one, and stationary spell evidence limits the expected duration",()=>{
  const data=scene();
  data.units[0].track={samples:[],breaks:[],stationary:{start:400,begin:405,cast:500,end:650,spell:50,summon:40}};
  const input=raw({...event("summon",100),abilityGameID:undefined,ability:{guid:39}},
    event("summon",400),event("death",700),event("summon",800),event("despawn",990));
  assert.deepEqual(summons(input,data,{40:{durationMs:250}}).map(v=>[v.spell,v.start,v.end]),[[39,100,400],[40,400,650],[40,800,990]]);
});

test("the strict audit catches a lifetime copied from the burst clip, even with a visible actor",()=>{
  const data=scene(), input=raw(event("summon",100));
  const held={start:100,begin:101,cast:500,end:630,spell:50,summon:40};
  data.units[0].track={samples:[],breaks:[],stationary:held};
  const check=(durationMs?:number)=>summons(input,data,{40:{durationMs}})[0];
  assert.equal(check(530).issue,undefined);
  assert.equal(check(800).end,900);
  assert.equal(check(800).issue,"wrong summon lifetime");
  assert.equal(check(300).issue,"wrong summon lifetime");
  assert.equal(check().issue,"missing client summon duration");
  held.end=1000;
  assert.equal(check(5000).issue,undefined);
});

test("audit mapped forms only with log evidence and clip them at the next life boundary",()=>{
  const data=scene();
  const look=data.appearances[0];
  look.forms=[{start:0,end:90,display:look.base,entry:2,spell:40},
    {start:100,end:500,display:look.base,entry:2,spell:40},
    {start:600,end:900,display:null,entry:2,spell:11}];
  const input=raw(event("removebuff",90),event("applybuff",100),event("death",300));
  assert.deepEqual(summons(input,data).map(v=>[v.kind,v.start,v.end]),[["form",0,90],["form",100,300]]);
});
