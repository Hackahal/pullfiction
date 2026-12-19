import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const ricochet=1272758, lightning=465700;
const windup={start:"Precast Start",end:"Precast End",target:"Target",kit:281892,delay:0,maxDelay:0};
const ref={id:1,difficulty:0,conditions:[0,0,0,0]};
const part=(attachment:number,effect:number)=>({attachment,effect,scale:1,flags:0,delay:0,positioner:0,
  offset:[0,0,0],rotation:[0,0,0]});
const effect=(fileDataID:number)=>({type:0,assetFormat:"m2",fileDataID,speed:0,scale:1,alpha:1});
const catalog={
  source:{product:"wowf",buildKey:"a".repeat(32)},
  spells:{[ricochet]:{castMs:2000,visuals:[ref]},[lightning]:{castMs:3000,visuals:[{...ref,id:2}]}},
  visuals:{1:{events:[windup]},2:{events:[{...windup,kit:211990},{...windup,target:"Caster",kit:3}]}},
  kits:{281892:{effects:[part(20,1),part(34,2)]},211990:{effects:[part(34,3),part(19,4)]},3:{effects:[part(19,3)]}},
  effects:{1:effect(166363),2:effect(166362),3:effect(166492),4:effect(165759)},
};
const begin={type:"begincast",timestamp:1100,sourceID:1,sourceInstance:3,abilityGameID:ricochet,targetID:-1};
const cast={...begin,type:"cast",timestamp:3110,targetID:2};
const raw=(events:unknown[])=>({
  gameVersion:"forever",fight:{id:7,startTime:1000,endTime:11000},
  actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"},{id:4,type:"NPC",gameID:51}],
  events,
});
const run=(events:unknown[],spells:unknown=catalog)=>{
  const log=raw(events);
  return readVisuals(log,readPull(log),spells,(_,clip)=>clip?undefined:1200);
};

test("Ricochet uses the primary release for both precast attachments, never a bounce",()=>{
  const events=[{...cast,type:"damage",targetID:3,timestamp:3170},cast,begin,
    {...cast,type:"damage",targetID:2,timestamp:3150}];
  const saved=structuredClone(events);
  const list=run(events);
  assert.deepEqual(list.map(v=>[v.id,v.instance,v.kit,v.attachment,v.start,v.end]),[
    [2,1,281892,20,100,2110],[2,1,281892,34,100,2110]]);
  assert.deepEqual(run(events),list);
  assert.deepEqual(events,saved);
});

test("Chain Lightning recovers a different timed target kit and preserves its caster kit",()=>{
  const start={...begin,sourceID:2,abilityGameID:lightning,targetID:undefined};
  const release={...start,type:"cast",timestamp:4090,abilityGameID:undefined,ability:{guid:lightning},
    sourceInstance:1,targetID:4,targetInstance:6};
  assert.deepEqual(run([start,release]).map(v=>[v.id,v.instance,v.kit,v.attachment,v.end]),[
    [4,6,211990,34,3090],[4,6,211990,19,3090],[2,1,3,19,3090]]);
  assert.deepEqual(run([start,{...release,timestamp:3110}]).map(v=>v.kit),[3]);
});

test("the arrow holds without a second fade-in, the chest flashes once and only the arrow decays",()=>{
  const log=raw([begin,cast]);
  function duration(file:number,clip=0) {
    if (file===166363 && [0,158,159].includes(clip)) return 1500;
    if (file===166362 && !clip) return 1200;
  }
  const list=readVisuals(log,readPull(log),catalog,duration);
  assert.deepEqual(list.filter(v=>v.attachment===20).map(v=>[v.animation??0,v.start,v.end]),[
    [0,100,1600],[158,1600,2110],[159,2110,3610]]);
  assert.deepEqual(list.filter(v=>v.attachment===34).map(v=>[v.loop,v.start,v.end]),[[false,100,1300]]);
  const solo={...catalog,kits:{281892:{effects:[part(34,2)]}}};
  assert.equal(readVisuals(log,readPull(log),solo,duration)[0].end,2110);
});

test("only a unique, in-window, same-instance cast with a known primary is evidence",()=>{
  for(const rows of [
    [],[{...cast,sourceInstance:1}],[{...cast,abilityGameID:lightning}],[{...cast,targetID:99}],
    [{...cast,targetID:-1},{...cast,type:"damage"}],[{...cast,type:"damage",hitType:8}],
    [{...cast,fight:8}],[{...cast,fake:true}],[{...cast,tick:true}],
    [{...cast,timestamp:3049}],[{...cast,timestamp:3151}],
    [cast,{...cast,targetID:3,timestamp:3120}],[cast,cast],[{...cast,timestamp:1400},cast],
  ]) assert.deepEqual(run([begin,...rows]),[],JSON.stringify(rows));
  for(const timestamp of [3050,3150])assert.equal(run([begin,{...cast,timestamp}]).length,2);
});

test("interrupts, cast replacement and life boundaries invalidate an inferred target",()=>{
  const stop={type:"interrupt",timestamp:1500,targetID:1,targetInstance:3};
  for(const boundary of [
    stop,{...stop,extraAbilityGameID:ricochet},{...stop,extraAbility:{guid:ricochet}},
    {...begin,timestamp:1500,abilityGameID:lightning},{...stop,type:"death"},
    {...stop,type:"despawn"},{...stop,type:"instakill",targetID:2},
    {...stop,type:"death",targetID:2,timestamp:1020},
  ])assert.deepEqual(run([begin,boundary,cast]).filter(v=>v.spell===ricochet),[],JSON.stringify(boundary));
  assert.equal(run([begin,{...stop,extraAbilityGameID:lightning},{...stop,targetInstance:4},
    {...stop,type:"death",targetID:2,isFeign:true},cast]).length,2);
});

test("restarts and simultaneous NPC instances cannot borrow each other's releases",()=>{
  const next={...begin,timestamp:3500};
  assert.deepEqual(run([begin,next,{...cast,timestamp:5500,targetID:3}]).map(v=>[v.id,v.start]),[[3,2500],[3,2500]]);
  assert.deepEqual(run([begin,{...begin,timestamp:1120},cast]),[]);
  const events=[begin,{...begin,sourceInstance:4},cast,{...cast,sourceInstance:4,targetID:3},
    {...next,timestamp:3110},{...cast,timestamp:5110,targetID:3}];
  assert.deepEqual(run(events).filter(v=>v.attachment===20).map(v=>[v.id,v.start,v.end]),
    [[2,100,2110],[3,100,2110],[3,2110,4110]]);
});

test("explicit targets win and unbound, one-shot or caster-excluding rows stay guarded",()=>{
  assert.deepEqual(run([{...begin,targetID:3},cast]).map(v=>v.id),[3,3]);
  assert.deepEqual(run([{...begin,targetID:99},cast]),[]);
  const change=(fields:object)=>({...catalog,visuals:{1:{events:[{...windup,...fields}]}}});
  assert.deepEqual(run([begin,{...cast,targetID:1,targetInstance:3}],change({target:"Target (Not Caster)"})),[]);
  assert.deepEqual(run([begin,cast],change({end:"One-Shot"})),[]);
  assert.deepEqual(run([begin,cast],{...catalog,kits:{281892:{effects:[part(-1,1)]}}}),[]);
  assert.deepEqual(run([begin,cast],{...catalog,spells:{[ricochet]:{visuals:[ref]}}}),[]);
});
