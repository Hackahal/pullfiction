import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

const source={product:"wowf",buildKey:"a".repeat(32)};
const selector={index:0,effect:6,a:25,b:0};
const motion={...source,targets:{10:[selector,{...selector,index:1}],11:[{...selector,a:22,b:15}]}};
const info={speed:0,channel:false,durationMs:3000,visuals:[{id:21,difficulty:0,conditions:[]}]};
const impact={start:"Impact",end:"One-Shot",target:"Target (Not Caster)",kit:31,delay:0,maxDelay:0};
const part={attachment:19,effect:41,scale:1,flags:0,delay:0,positioner:0,offset:[0,0,0],rotation:[0,0,0]};
const model={type:0,assetFormat:"m2",fileDataID:51,speed:0,scale:1,alpha:1};
const spells={
  source,spells:{10:info,11:{...info,visuals:[{...info.visuals[0],id:22}]}},
  visuals:{
    21:{events:[impact,{...impact,target:"Caster",kit:32},{...impact,target:"Area",kit:32}]},
    22:{events:[{...impact,target:"Target",kit:32,delay:30,maxDelay:30},
      {...impact,start:"Aura Start",end:"Aura End",target:"Target",kit:33}]},
  },
  kits:{
    31:{authored:{Flags:0x200000},effects:[part,{...part,attachment:34,effect:42}]},
    32:{effects:[{...part,delay:.02}]},33:{effects:[{...part,effect:43}]},
  },
  effects:{41:model,42:{...model,fileDataID:52},43:{...model,fileDataID:53}},
};
const event=(type:string,t:number,extra={})=>({type,timestamp:1000+t,sourceID:1,targetID:2,abilityGameID:10,...extra});
const apply=(t:number,extra={})=>event("applydebuff",t,extra);
function replay(events:unknown[],catalog:unknown=spells,selectors:unknown=motion) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:6000},events,
    actors:[{id:1,type:"NPC"},{id:2,type:"Player"},{id:3,type:"NPC"}]};
  const pull=readPull(raw);
  const list=readVisuals(raw,pull,catalog,(file,clip)=>clip ? undefined : file===51?967:1000,{motion:selectors});
  const expected=expectedSpells(raw,pull,catalog,undefined,selectors).filter(e=>e.stage==="Impact");
  return {list,expected};
}

test("a witnessed debuff plays each target layer once, including an application just after pull",()=>{
  const rows=[apply(32),apply(32),event("damage",32,{tick:true}),event("refreshdebuff",300),
    event("removedebuff",700),apply(1000)];
  const original=structuredClone(rows);
  const {list,expected}=replay(rows);
  assert.deepEqual(list.map(v=>[v.id,v.kit,v.attachment,v.start,v.end]),[
    [2,31,19,32,999],[2,31,34,32,1032],[2,31,19,1000,1967],[2,31,34,1000,2000]]);
  assert.deepEqual(expected.map(e=>[e.kit,e.part,e.at,e.expected]),[[31,0,32,2],[31,1,32,2]]);
  assert.deepEqual(replay(rows).list,list);
  assert.deepEqual(rows,original);
});

test("a player debuff with no cast uses its own target, authored delays and a separate aura lifetime",()=>{
  const fromPlayer={abilityGameID:11,sourceID:2,targetID:3,targetInstance:4};
  const {list,expected}=replay([apply(125,fromPlayer),event("refreshdebuff",300,fromPlayer),
    event("removedebuff",400,fromPlayer)]);
  assert.deepEqual(list.map(v=>[v.id,v.instance,v.kit,v.start,v.end]),[
    [3,4,33,125,400],[3,4,32,175,1142]]);
  assert.deepEqual(expected.map(e=>[e.kit,e.at,e.expected]),[[32,125,1]]);
});

test("a direct hit, heal or miss takes precedence in either batch order, scoped to both instances and spell",()=>{
  const victim={targetID:3,targetInstance:3};
  const {list,expected}=replay([apply(200),event("damage",201),apply(500),event("heal",490),
    apply(800),event("damage",820,{hitType:0}),event("damage",1000,{hitType:14}),apply(1010),
    apply(1300),event("damage",1301,{sourceInstance:2,hitType:7}),
    apply(1500,victim),event("damage",1501,{targetID:3,targetInstance:4,hitType:8}),
    apply(1800),event("damage",1800,{abilityGameID:11,hitType:10}),apply(2200),
    event("damage",2200,{targetInstance:9,hitType:13})]);
  assert.deepEqual(list.filter(v=>v.attachment===19).map(v=>[v.id,v.instance,v.start]),
    [[2,1,201],[2,1,490],[2,1,1300],[3,3,1500],[2,1,1800]]);
  // Only the two direct results can establish an area burst (kit 32).
  assert.deepEqual(expected.map(e=>[e.kit,e.at,e.expected]),[[31,201,5],[31,201,5],[32,201,2]]);
});

test("pull snapshots, updates, stacks, self applications and missing actors cannot establish a hit",()=>{
  const rows=[apply(-10),apply(0),event("refreshdebuff",200),event("applybuff",250),
    event("applydebuffstack",300),event("removedebuffstack",330),event("removedebuff",350),
    apply(375,{stack:2}),apply(400,{sourceID:2}),apply(450,{targetID:-1}),apply(500,{sourceID:-1}),
    apply(600,{fake:true}),apply(650,{isFake:true}),apply(700,{tick:true}),apply(750,{fight:6}),
    apply(900,{hitType:8}),apply(5001)];
  assert.deepEqual(replay(rows),{list:[],expected:[]});
});

test("a later debuff uses the normal attachment replacement rule and keeps the original hit",()=>{
  const catalog={...spells,spells:{...spells.spells,12:info},kits:{...spells.kits,31:{effects:[{...part,id:61}]}}};
  const rows=[event("damage",100,{abilityGameID:12}),apply(450),apply(450,{targetID:3})];
  const {list}=replay(rows,catalog);
  assert.deepEqual(list.map(v=>[v.spell,v.id,v.start,v.end]),[
    [12,2,100,450],[10,2,450,1417],[10,3,450,1417]]);
});

test("only target models inherit the application, and only the matching result batch suppresses it",()=>{
  const kit={...spells.kits[31],proceduralEffects:[{type:3,id:60}]};
  const catalog={...spells,kits:{...spells.kits,31:kit}};
  const {list,expected}=replay([apply(100),event("damage",200,{hitType:8}),apply(301),
    event("removedebuff",405),event("damage",500,{tick:true}),apply(500),apply(500,{targetID:3})],catalog);
  assert.deepEqual(list.filter(v=>v.fileDataID===51).map(v=>[v.kit,v.id,v.start]),
    [[31,2,301],[31,2,500],[31,3,500]]);
  assert.deepEqual(expected.map(e=>[e.kind,e.at,e.expected]),[["model",301,3],["model",301,3]]);
});

test("require unambiguous aura-only effects, an instant non-channel spell and no missile",()=>{
  for (const effects of [[],[{...selector,index:1}],[selector,{...selector,index:1,effect:2}],
    [{...selector,areaTrigger:99}]]) {
    assert.deepEqual(replay([apply(50)],spells,{...source,targets:{10:effects}}),{list:[],expected:[]});
  }
  assert.deepEqual(replay([apply(50)],spells,null),{list:[],expected:[]});
  for (const change of [{speed:10},{channel:true}])
    assert.deepEqual(replay([apply(50)],{...spells,spells:{10:{...info,...change}}}),{list:[],expected:[]});
  const projectile={...spells,visuals:{21:{events:[impact],hasMissile:true,
    missiles:[{id:80,effect:41,attachment:38,destination:34,positioner:0,motion:0}]}}};
  assert.deepEqual(replay([apply(50)],projectile),{list:[],expected:[]});
  const {list}=replay([event("cast",50),apply(550)],{...projectile,spells:{10:{...info,speed:20}}});
  assert.deepEqual(list.map(v=>[v.kit,v.start,v.end]),[[80,50,550],[31,550,1517],[31,550,1550]]);
});
