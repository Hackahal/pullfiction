import test from "node:test";
import assert from "node:assert/strict";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { spellAudit } from "../tools/spell-audit.ts";
import { probeTimes, type Probe } from "../tools/probe-spells.ts";
import { strictFailure, type Integrity } from "../tools/strict.ts";

const raw={fight:{id:5,startTime:1000,endTime:2000},events:[]};
const scene={fight:5,title:"test",duration:1000,units:[],appearances:[],visuals:[],
  effectMeshes:[],particleModels:[],ribbonModels:[]} as unknown as Scene;
const good:Integrity={actors:[],animations:[],resources:[],events:{total:0,classified:0,unhandled:0,rows:[]}};
const visual:Visual={id:1,instance:1,start:100,end:500,spell:11,fileDataID:42,kit:20,scale:1,attachment:19,loop:false};
const row={spell:11,stage:"Cast",kit:20,file:42,kind:"model",expected:1,at:100};
const read=()=>{throw Error("unexpected resource");};

test("a missing sibling cannot hide behind the same file, and a dropped interval fails before drawing",()=>{
  const audit=spellAudit({11:{name:"multi"}});
  audit.trace(visual,{stage:"Cast",kit:20,part:0});
  const result=audit.run(raw,scene,read,[{...row,part:0},{...row,part:1}],[visual],()=>({batches:2}));
  const s=result.bySpell[11];
  assert.equal(s.scheduled,1);
  assert.equal(s.submitted,0);
  assert.equal(s.complete,0);
  assert.equal(s.issues.filter(i=>i.reason==="no scheduled model").length,1);
  assert.equal(s.issues.find(i=>i.reason==="no scheduled model")?.part,1);
  assert.ok(s.issues.some(i=>i.reason==="discarded before scene"));
  assert.match(strictFailure(result,good)!,/\+100ms · multi · 11 · Cast · kit 20 · model 42/);
});

test("a simultaneous exit shares just the matching cast row and still gets probed in isolation",()=>{
  const exit={...row,spell:12,stage:"Aura End"};
  for (const focus of [undefined,12]) {
    const audit=spellAudit({},focus);
    audit.trace(visual,{stage:"Cast",kit:20,part:0,sharedAuraEnd:12});
    const result=audit.run(raw,scene,read,[{...row,part:0},{...exit,part:0},{...exit,part:1}],
      [visual],()=>({batches:1}));
    assert.equal(result.scheduled,1);
    const outgoing=result.bySpell[12];
    assert.deepEqual(outgoing.issues.filter(i=>i.reason==="no scheduled model").map(i=>i.part),[1]);
    assert.ok(result.bySpell[focus??11].issues.some(i=>i.reason==="discarded before scene"));
  }
});

test("an authored empty visual is valid, an actor, animation, resource or event gap blocks it",()=>{
  const audit=spellAudit({});
  const result=audit.run(raw,scene,read,[{...row,kind:"event",issue:"no visual"}],[],read);
  assert.equal(strictFailure(result,good),undefined);
  const issue={actor:"2:1",reason:"missing clip",at:23};
  for (const extra of [{actors:[issue]},{animations:[issue]},{resources:["missing rig"]},
    {events:{total:1,classified:0,unhandled:1,rows:[{role:"unhandled record",type:"mystery",count:1,at:3}]}}])
    assert.match(strictFailure(result,{...good,...extra})!,/Strict mode stopped fight 5/);
});

test("probes share frames and include sub-frame intervals, retries are limited to unconfirmed parts",()=>{
  const sample=(start:number,end:number):Probe=>({start,end,actor:String(start),need:new Set(["mesh:0"]),seen:new Set()});
  const a=sample(1,501),b=sample(2,502),c=sample(5,5.1),d=sample(700,701);
  const all=[a,b,c,d];
  const frames=probeTimes(all,.28,.63);
  assert.equal(frames.length,3);
  for (const p of all) assert.ok(frames.some(f=>f.t>=p.start && f.t<p.end && f.actors.has(p.actor!)));
  c.seen.add("mesh:0");
  assert.equal(probeTimes(all,.78,.94).length,2);
});
