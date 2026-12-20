import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import type { Scene } from "../src/scene.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { auraAudit } from "../tools/aura-audit.ts";

const event=(type:string,timestamp:number,abilityGameID=14325)=>({
  type,timestamp,abilityGameID,sourceID:1,targetID:2,targetInstance:3,
});
const apply=event("applydebuff",1100), cast=event("cast",1099);
const part={positioner:0,scale:1,delay:0,offset:[0,0,0],rotation:[0,0,0]};
const head={...part,id:100,flags:4,attachment:20,effect:1,animation:{start:0,loop:158,end:159}};
const chest={...part,id:101,flags:36,attachment:34,effect:2,authored:{AnimKitID:1}};
const aura={start:"Aura Start",end:"Aura End",target:"Target",kit:31,delay:0,maxDelay:0};
const spell={durationMs:120000,castMs:0,speed:0,channel:false,visuals:[{id:21,difficulty:0,conditions:[0]}]};
const fx={assetFormat:"m2",type:0,scale:1,speed:0,alpha:1};
const segment={ParentAnimKitID:1,AnimKitConfigID:1,OrderIndex:0,LoopToSegmentIndex:-1,
  AnimID:0,SegmentFlags:1,AnimStartTime:0,Speed:1};
const catalog={
  source:{product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
  spells:{14325:spell,1130:spell},
  visuals:{21:{authored:{StateKit:31},events:[aura,{...aura,target:"Caster"}]}},
  kits:{31:{authored:{},effects:[head,chest]}},
  effects:{1:{...fx,fileDataID:166363},2:{...fx,fileDataID:166362}},
  referenceDefinitions:{tables:{
    AnimKit:{rows:{1:{}}},AnimKitSegment:{rows:{1:segment}},
    AnimKitConfig:{rows:{1:{ConfigFlags:256}}},
    AnimKitConfigBoneSet:{rows:{1:{ParentAnimKitConfigID:1,AnimKitBoneSetID:0}}},
  }},
};
function duration(file:number,clip=0):number|undefined {
  if (file===166363 && [0,158,159].includes(clip)) return 1500;
  if (file===166362 && !clip) return 1200;
}
function replay(events:unknown[],spells:unknown=catalog,clips=duration) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:130000},
    actors:[{id:1,type:"Player"},{id:2,type:"NPC",gameID:11},{id:3,type:"Player"}],events};
  const pull=readPull(raw);
  const visuals=readVisuals(raw,pull,spells,clips);
  const scene={fight:5,units:pull.units,duration:pull.duration,visuals} as Scene;
  return {visuals,flashes:visuals.filter(v=>v.attachment===34),audit:()=>auraAudit(raw,scene,spells,clips)};
}

test("a paired mark flashes once, leaving the full head schedule intact across refresh",()=>{
  const events=[event("removedebuff",124000),apply,cast,event("cast",61000),event("refreshdebuff",61000)];
  const saved=structuredClone(events);
  const {visuals,flashes,audit}=replay(events);
  const baseline=replay(events,{...catalog,kits:{31:{authored:{},effects:[head]}}});
  assert.deepEqual(visuals.filter(v=>v.attachment!==34),baseline.visuals);
  assert.deepEqual(baseline.visuals.map(v=>[v.animation??0,v.start,v.end]),
    [[0,100,1600],[158,1600,123000],[159,123000,124500]]);
  assert.deepEqual(flashes.map(v=>[v.id,v.instance,v.loop,v.start,v.end]),[[2,3,false,100,1300]]);
  assert.deepEqual(replay(events).visuals,visuals);
  assert.deepEqual(events,saved);
  assert.deepEqual(audit(),{checked:2,issues:[]});
  const unwitnessed=replay([apply,event("removedebuff",5100)]);
  assert.deepEqual(unwitnessed.audit(),{checked:1,issues:[]});
  flashes[0].end++;
  assert.match(audit().issues[0].reason,/mark flash/);
});

test("another rank uses the model clock and plays again on a new application",()=>{
  const events=[event("cast",1101,1130),event("applydebuff",1100,1130),event("removedebuff",5100,1130),
    event("applydebuff",6100,1130),event("cast",6100,1130)];
  const {flashes}=replay(events,catalog,(file,clip)=>file===166362&&!clip?770:duration(file,clip));
  assert.deepEqual(flashes.map(v=>[v.spell,v.start,v.end]),[[1130,100,870],[1130,5100,5870]]);
});

test("only direct, witnessed applications qualify, never snapshots, reappearance or refresh",()=>{
  for (const events of [[cast],[apply],[cast,cast,apply],[cast,apply,event("applydebuff",1102)],
      [cast,{...apply,targetID:1}],
      [{...cast,targetID:1},{...apply,targetID:1}],[cast,{...apply,stack:2}],[cast,{...apply,hitType:8}],
      [{...cast,sourceID:3},apply],[{...cast,targetInstance:2},apply],[{...cast,abilityGameID:1130},apply],
      [{...cast,fake:true},apply],[{...cast,timestamp:1049},apply],[cast,event("refreshdebuff",1100)],
      [cast,event("applybuff",1100)],[event("cast",1000),event("applydebuff",1000)]])
    assert.deepEqual(replay(events).flashes,[],JSON.stringify(events));
});

test("a short chapter truncates the clip without borrowing a neighboring instance or a different build",()=>{
  const at=129800;
  const events=[event("cast",at),event("applydebuff",at)];
  assert.deepEqual(replay(events).flashes.map(v=>[v.start,v.end]),[[128800,129000]]);
  const other={...catalog,source:{...catalog.source,buildKey:"0".repeat(32)}};
  assert.deepEqual(replay(events,other).flashes,[]);
  assert.deepEqual(replay([...events,{...event("cast",at),targetInstance:4}]).flashes,[]);
});

test("solo kits, unrelated stages, unsupported options and ambiguous animation data stay out",()=>{
  const run=(parts:unknown[],e:unknown=aura)=>replay([apply,cast],
    {...catalog,kits:{31:{authored:{},effects:parts}},visuals:{21:{authored:{StateKit:31},events:[e]}}});
  assert.deepEqual(run([chest]).flashes,[]);
  assert.deepEqual(run([head,chest,head]).flashes,[]);
  assert.deepEqual(run([{...head,animation:{}},chest]).flashes,[]);
  const unsupported={...catalog,kits:{31:{...catalog.kits[31],authored:{Flags:[0,1]}}}};
  assert.deepEqual(replay([cast,apply],unsupported).flashes,[]);
  for (const change of [{flags:32},{flags:44},{delay:.1},{positioner:5},{offset:[0,0,1]},
      {authored:{AnimKitID:1,ScaleVariation:1}},{animation:{loop:158}}])
    assert.deepEqual(run([head,{...chest,...change}]).flashes,[]);
  for (const change of [{target:"Caster"},{delay:1,maxDelay:1},{authored:{Extra:1}},
      {start:"Cast",end:"One-Shot"}])
    assert.deepEqual(run([head,chest],{...aura,...change}).flashes,[]);
  for (const change of [{Speed:.5},{SegmentFlags:0},{AnimStartTime:1},{StartCondition:1}]) {
    const changed=structuredClone(catalog);
    Object.assign(changed.referenceDefinitions.tables.AnimKitSegment.rows[1],change);
    assert.deepEqual(replay([apply,cast],changed).flashes,[]);
  }
  for (const id of [158,159]) {
    for (const file of [166362,166363]) {
      const clips=(f:number,c=0)=>f===file&&c===id?(f===166362?500:undefined):duration(f,c);
      assert.deepEqual(replay([apply,cast],catalog,clips).flashes,[]);
    }
  }
  assert.deepEqual(replay([apply,cast],catalog,()=>undefined).flashes,[]);
});
