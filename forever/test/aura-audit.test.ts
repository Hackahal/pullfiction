import assert from "node:assert/strict";
import test from "node:test";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { auraAudit } from "../tools/aura-audit.ts";

const event=(type:string,ms:number)=>({type,timestamp:1000+ms,fight:5,
  sourceID:1,targetID:2,targetInstance:3,abilityGameID:10});
const part={id:321,effect:41,attachment:20,delay:.125,positioner:0};
const spells={
  spells:{10:{durationMs:500,visuals:[{id:21,difficulty:0,conditions:[0]}]}},
  visuals:{21:{events:[
    {start:"Aura Start",end:"Aura End",target:"Target",kit:31,delay:25,maxDelay:25},
    {start:"Aura Start",end:"Aura End",target:"Caster",kit:32,delay:25,maxDelay:25},
  ]}},
  kits:{31:{effects:[part]},32:{effects:[part]},33:{effects:[{...part,id:345}]}},
  effects:{41:{assetFormat:"m2",type:0,fileDataID:401}},
};
function fixture() {
  const raw={fight:{id:5,startTime:1000},events:[
    event("removedebuff",950),event("applydebuff",100),event("refreshdebuff",500),
  ]};
  const birth:Visual={id:2,instance:3,spell:10,kit:31,fileDataID:401,attachment:20,
    start:250,end:400,scale:1,loop:true};
  const hold={...birth,start:400,end:950,animation:158};
  const decay={...hold,start:950,end:1250,animation:159,loop:false};
  const scene={fight:5,duration:1600,units:[{id:1,instance:1,type:"Player"},{id:2,instance:3,type:"NPC"}],
    visuals:[decay,hold,birth]} as unknown as Scene;
  return {raw,scene,birth,hold,decay,run:()=>auraAudit(raw,scene,spells)};
}

test("the client opacity, clip, start offset and signed speed survive into every scheduled model",()=>{
  const {raw,scene,birth}=fixture();
  const catalog={...spells,kits:{31:{effects:[{...part,authored:{AnimKitID:50}}]}},
    effects:{41:{...spells.effects[41],alpha:.15}},
    referenceDefinitions:{tables:{AnimKitSegment:{rows:{
      11:{ParentAnimKitID:50,AnimID:0,AnimStartTime:250,Speed:-.01,SegmentFlags:0},
    }}}}};
  const clock={kit:50,clip:0,startMs:250,speed:-.01,flags:0};
  const check=(change={},alpha=.15)=>{
    scene.visuals=[{...birth,end:950,alpha,clock:{...clock,...change}}];
    return auraAudit(raw,scene,catalog).issues;
  };
  assert.deepEqual(check(),[]);
  assert.match(check({},1)[0].reason,/opacity/);
  for (const change of [{speed:.01},{startMs:0},{clip:158},{kit:51},{flags:1}])
    assert.match(check(change)[0].reason,/animation kit/);
});

test("the observed removal supersedes nominal expiry and decay does not prolong the held aura",()=>{
  const {run,decay}=fixture();
  assert.deepEqual(run(),{checked:1,issues:[]});
  decay.end=1500;
  assert.deepEqual(run(),{checked:1,issues:[]});
});

test("mutating either client delay or observed removal independently fails the expected clock",()=>{
  const {run,birth,hold}=fixture();
  birth.start-=125;
  assert.match(run().issues[0].reason,/wrong aura start/);
  assert.equal(run().issues[0].at,250);
  birth.start+=125;
  hold.end=600;
  assert.match(run().issues[0].reason,/wrong aura expiry/);
  assert.equal(run().issues[0].at,950);
  hold.end=1250;
  assert.match(run().issues[0].reason,/wrong aura expiry/);
});

test("a restart on refresh, a gap in playback and the wrong actor instance all fail",()=>{
  const {run,hold,scene}=fixture();
  hold.end=500;
  scene.visuals.push({...hold,start:500,end:950});
  assert.match(run().issues[0].reason,/reset on refresh/);
  scene.visuals.pop();
  hold.start=430; hold.end=950;
  assert.match(run().issues[0].reason,/discontinuous/);
  for (const visual of scene.visuals) visual.instance=1;
  assert.match(run().issues[0].reason,/missing held aura/);
  assert.equal(run().issues[0].actor,"2:3");
});

test("a competing source, changed stack, missing application or mismatched close is ambiguous",()=>{
  for (const extra of [{...event("applydebuff",220),sourceID:7},event("applydebuffstack",300)]) {
    const {raw,run}=fixture();
    raw.events.push(extra);
    assert.deepEqual(run(),{checked:0,issues:[]});
  }
  const {raw,run}=fixture();
  raw.events[0].sourceID=3;
  assert.equal(run().checked,0);
  raw.events[0].sourceID=1;
  raw.events.splice(1,1);
  assert.equal(run().checked,0);
});

test("only replacement by the same client attachment record exempts a shortened interval",()=>{
  const {scene,run,hold}=fixture();
  hold.end=650;
  const other={...hold,start:650,end:1400,spell:20,kit:32};
  scene.visuals.push(other);
  assert.deepEqual(run(),{checked:0,issues:[]});
  other.kit=33;
  assert.match(run().issues[0].reason,/wrong aura expiry/);
});
