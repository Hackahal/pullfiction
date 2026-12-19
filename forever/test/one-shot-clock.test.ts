import assert from "node:assert/strict";
import test from "node:test";
import { effectTime } from "../src/effect-clock.ts";
import { readPull } from "../src/log.ts";
import { readVisuals, type Trace } from "../src/spell-visuals.ts";

const cast={start:"Cast",end:"One-Shot",target:"Caster",kit:261157,delay:0,maxDelay:0};
const exit={...cast,start:"Aura End",target:"Target"};
const shift={id:613486,attachment:19,effect:1,scale:2,flags:0,delay:0,positioner:0,
  offset:[0,0,0],rotation:[0,0,0],authored:{AnimKitID:35601}};
const firework={...shift,id:568904,attachment:21,effect:2,scale:1,authored:{AnimKitID:32968}};
const model={type:0,assetFormat:"m2",fileDataID:3636578,speed:0,scale:1,alpha:1};
const segment={ParentAnimKitID:35601,AnimKitConfigID:341,OrderIndex:0,LoopToSegmentIndex:-1,
  SegmentFlags:0,AnimStartTime:0,Speed:.5,AnimID:0};
const spell=(id:number)=>({visuals:[{id,difficulty:0,conditions:[]}]});
const catalog={
  source:{product:"wowf",buildKey:"a".repeat(32)},
  spells:{1289136:spell(1),1289137:spell(1),1294092:spell(1),1281765:spell(2)},
  visuals:{1:{events:[cast,exit]},2:{events:[{...cast,kit:229118}]}},
  kits:{261157:{effects:[shift]},229118:{effects:[firework,{...firework,id:568905,effect:3,authored:{}}]}},
  effects:{1:model,2:{...model,fileDataID:166166},3:{...model,fileDataID:166602}},
  referenceDefinitions:{tables:{
    AnimKit:{rows:{35601:{},32968:{}}},
    AnimKitSegment:{rows:{1:segment,2:{...segment,ParentAnimKitID:32968,Speed:2}}},
    AnimKitConfig:{rows:{341:{ConfigFlags:256}}},
    AnimKitConfigBoneSet:{rows:{1:{ParentAnimKitConfigID:341,AnimKitBoneSetID:0}}},
  }},
};
const event=(type:string,t:number,abilityGameID:number,instance=1)=>({
  timestamp:1000+t,type,abilityGameID,sourceID:1,sourceInstance:instance,
  targetID:type==="cast" ? -1 : 1,targetInstance:instance,
});
const log=(...events:unknown[])=>({gameVersion:"forever",fight:{id:5,startTime:1000,endTime:11000},
  actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],events});
const duration=(file:number,clip=0)=>clip===0 ? file===166166 ? 3000 : 1000 : undefined;

test("a form swap shares the timed socket across spells in either event order",()=>{
  const enter=event("cast",3200,1289137),leave=event("removebuff",3200,1289136);
  for (const swap of [[enter,leave],[leave,enter]]) {
    const raw=log(event("cast",100,1289136),event("applybuff",100,1289136),...swap,
      event("applybuff",3200,1289137),event("refreshbuff",4100,1289137),event("removebuff",6300,1289137));
    const original=structuredClone(raw),traces:Trace[]=[],decisions:string[]=[];
    const list=readVisuals(raw,readPull(raw),catalog,duration,{
      trace:(_,t)=>traces.push(t),decision:(_,__,reason)=>decisions.push(reason),
    });
    assert.deepEqual(list.map(v=>[v.spell,v.start,v.end,v.attachment]),[
      [1289136,100,2100,19],[1289137,3200,5200,19],[1289137,6300,8300,19],
    ]);
    assert.deepEqual(traces.map(t=>[t.stage,t.sharedAuraEnd]),[
      ["Cast",undefined],["Cast",1289136],["Aura End",undefined],
    ]);
    assert.equal(effectTime(list[0].clock,600),300);
    assert.ok(decisions.length && decisions.every(d=>d==="scheduled"));
    assert.deepEqual(raw,original);
  }
});

test("distinct instances, later replacements and pull boundaries keep their own times",()=>{
  const raw=log(event("cast",100,1294092),event("cast",100,1294092,2),
    {...event("removebuff",500,1294092),sourceID:2},event("cast",9700,1294092,2));
  const list=readVisuals(raw,readPull(raw),catalog,duration);
  assert.deepEqual(list.map(v=>[v.id,v.instance,v.start,v.end]),[
    [1,1,100,500],[1,2,100,2100],[1,1,500,2500],[1,2,9700,10000],
  ]);
});

test("Force of Nature runs the firework at double speed without replacing the other hand effect",()=>{
  const raw=log(event("cast",250,1281765));
  const list=readVisuals(raw,readPull(raw),catalog,duration);
  assert.deepEqual(list.map(v=>[v.fileDataID,v.attachment,v.start,v.end,effectTime(v.clock,300)]),[
    [166166,21,250,1750,600],[166602,21,250,1250,300],
  ]);
});

test("one-shots require an unconditional forward clip with no flags, offsets or competing animation",()=>{
  const raw=log(event("cast",300,1289136)),pull=readPull(raw);
  const run=(change:object,part={},root={},bone=0)=>{
    const data=structuredClone(catalog),tables=data.referenceDefinitions.tables;
    Object.assign(tables.AnimKitSegment.rows[1],change);
    Object.assign(tables.AnimKit.rows[35601],root);
    Object.assign(data.kits[261157].effects[0],part);
    tables.AnimKitConfigBoneSet.rows[1].AnimKitBoneSetID=bone;
    return readVisuals(raw,pull,data,duration);
  };
  for (const change of [{Speed:0},{Speed:-1},{Speed:Infinity},{AnimStartTime:1},{AnimID:123},
    {LoopToSegmentIndex:0},{SegmentFlags:1},{StartCondition:1},{BlendOutTimeMs:50},{ForcedVariation:1}])
    assert.deepEqual(run(change),[]);
  assert.deepEqual(run({},{animation:{start:0}}),[]);
  assert.deepEqual(run({},{},{OneShotDuration:100}),[]);
  assert.deepEqual(run({},{},{},1),[]);
  assert.deepEqual(readVisuals(raw,pull,catalog,()=>undefined),[]);
});
