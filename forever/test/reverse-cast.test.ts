import assert from "node:assert/strict";
import test from "node:test";
import { effectTime } from "../src/effect-clock.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

function fixture(spell=1292989,kit=263823,anim=36812,file=5874799,speed=-3) {
  const part={id:1,attachment:-1,flags:0,positioner:0,offset:[0,0,0],rotation:[0,0,0],
    effect:1,delay:0,scale:1,authored:{AnimKitID:anim}};
  const cast={start:"Cast",end:"One-Shot",target:"Caster",kit,delay:0,maxDelay:0};
  const segment={ParentAnimKitID:anim,AnimKitConfigID:341,OrderIndex:0,LoopToSegmentIndex:-1,
    SegmentFlags:0,AnimStartTime:0,AnimID:0,Speed:speed};
  const catalog={
    source:{product:"wowf",buildKey:"a".repeat(32)},
    spells:{[spell]:{visuals:[{id:1,difficulty:0,conditions:[]}]}},
    visuals:{1:{events:[cast]}},kits:{[kit]:{effects:[part]}},
    effects:{1:{type:0,assetFormat:"m2",fileDataID:file,speed:0,scale:1,alpha:1}},
    modelDurations:{[file]:5000},
    referenceDefinitions:{tables:{
      AnimKit:{rows:{[anim]:{}}},AnimKitSegment:{rows:{1:segment}},
      AnimKitConfig:{rows:{341:{ConfigFlags:256}}},
      AnimKitConfigBoneSet:{rows:{1:{ParentAnimKitConfigID:341,AnimKitBoneSetID:0}}},
    }},
  };
  const event=(type:string,timestamp:number)=>({type,timestamp,abilityGameID:spell,sourceID:1,targetID:-1});
  const raw={gameVersion:"forever",fight:{id:1,startTime:0,endTime:108500},
    actors:[{id:1,type:"NPC",gameID:50}],events:[
      event("begincast",43527),event("cast",46539),event("cast",108196)]};
  const run=(span?:number)=>readVisuals(raw,readPull(raw),catalog,
    (id,clip)=>id===file && clip===0 ? span : undefined);
  return {part,cast,segment,raw,run};
}

test("Enveloping Shadows expands from the logged release on each seek, even at the pull boundary",()=>{
  const {raw,run}=fixture(),original=structuredClone(raw);
  const list=run(3334);
  assert.deepEqual(list.map(v=>[v.start,v.plantedAt,v.end,v.attachment,v.loop]),[
    [46539,46539,46539+3334/3,-1,false],[108196,108196,108500,-1,false],
  ]);
  for(const v of list){
    assert.deepEqual(v.clock,{kit:36812,clip:0,speed:-3,flags:0,startMs:3333});
    assert.deepEqual([250,0,100,250].map(t=>effectTime(v.clock,t)),[2583,3333,3033,2583]);
  }
  assert.deepEqual(raw,original);
});

test("Mycosis uses the same planted cast rule at normal reverse speed",()=>{
  const {run,part}=fixture(1258772,245429,34939,4752994,-1);
  part.scale=.5;
  const [v]=run(2000);
  assert.deepEqual([v.scale,v.end-v.start,effectTime(v.clock,700)],[.5,2000,1299]);
});

test("reject ambiguous reverse clocks, non-caster placements and missing clip evidence",()=>{
  for(const change of [{Speed:0},{Speed:-Infinity},{SegmentFlags:1},{AnimStartTime:1},
    {LoopToSegmentIndex:0},{EndCondition:1},{BlendInTimeMs:1},{AnimID:2}]){
    const {segment,run}=fixture();
    Object.assign(segment,change);
    assert.deepEqual(run(3334),[]);
  }
  for(const change of [{attachment:19},{flags:4},{positioner:1},{animation:{start:0}}]){
    const {part,run}=fixture();
    Object.assign(part,change);
    assert.deepEqual(run(3334),[]);
  }
  const {run,cast,raw}=fixture();
  assert.deepEqual(run(),[]);
  assert.deepEqual(run(0),[]);
  for(const event of raw.events)event.targetID=1;
  cast.target="Target";
  assert.deepEqual(run(3334),[]);
});
