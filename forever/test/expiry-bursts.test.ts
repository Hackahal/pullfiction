import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

const source={product:"wowf",buildKey:"a".repeat(32)};
const area={index:0,a:22,b:30,effect:165,trigger:0,chain:0};
const aura={...area,a:25,b:0,effect:6};
const info={name:"Phasic Rend",iconFile:3743196,speed:0,channel:false,durationMs:0};
const impact={start:"Impact",end:"One-Shot",target:"Target (Not Caster)",kit:265307,delay:0,maxDelay:0};
const part={id:619057,effect:735,attachment:-1,scale:2,flags:0,delay:0,positioner:0,offset:[0,0,0],rotation:[0,0,0]};
const damage={...info,visuals:[{id:182203,difficulty:0,conditions:[]}]};
const model={assetFormat:"m2",fileDataID:165578,alpha:1,speed:0,type:0,scale:1};
const apply={type:"applydebuff",abilityGameID:1291147,sourceID:-1,targetID:1,timestamp:1100};
const stack={...apply,type:"applydebuffstack",timestamp:2100};
const removal={...apply,type:"removedebuff",timestamp:12100};
const hit={type:"damage",abilityGameID:1294938,sourceID:-1,targetID:2,timestamp:12118,amount:42,isAoE:true,hitType:1};
const carrier={...hit,targetID:1};
const rows=[apply,stack,removal,hit,carrier];

function replay(events:unknown[],selectors=[area],parent=aura,child=damage,attachment=-1) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:20000},events,
    actors:[1,2,3].map(id=>({id,type:"Player"}))};
  const pull=readPull(raw);
  const motion={...source,targets:{1291147:[parent],1294938:selectors,11:[parent],12:selectors}};
  const debuff={...info,durationMs:10000,visuals:[]};
  const spells={source,spells:{1291147:debuff,1294938:child,11:debuff,12:child},
    visuals:{182203:{events:[{...impact,start:"Cast",target:"Caster",kit:265306},impact]}},
    kits:{265306:{effects:[part]},265307:{effects:[{...part,attachment}]}},effects:{735:model}};
  const list=readVisuals(raw,pull,spells,(_file,clip)=>clip?undefined:1600,{motion});
  const expected=expectedSpells(raw,pull,spells,undefined,motion).filter(e=>e.stage==="Impact");
  return {list,expected};
}

test("a split expiry burst plants one impact per other player at their logged hit, never the carrier or cast",()=>{
  const events=[...rows,{...hit,timestamp:12119,targetID:3}];
  const copy=structuredClone(events);
  const result=replay(events);
  assert.deepEqual(result.list.map(v=>[v.id,v.kit,v.fileDataID,v.attachment,v.scale,v.start,v.plantedAt,v.end]),[
    [2,265307,165578,-1,2,11118,11118,12718],[3,265307,165578,-1,2,11119,11119,12719]]);
  assert.deepEqual(result.expected.map(e=>[e.at,e.expected]),[[11118,2]]);
  assert.deepEqual(replay(events.toReversed()),result);
  assert.deepEqual(events,copy);
  assert.deepEqual(replay([...events,hit]).list,result.list);
});

test("a different pair with an explicit trigger and refresh works in either same-time row order",()=>{
  const events=rows.map(e=>({...e,abilityGameID:e.type==="damage"?12:11,
    type:e===stack?"refreshdebuff":e.type,timestamp:e.type==="damage"?removal.timestamp:e.timestamp}));
  const linked={...aura,trigger:12},other={...damage,name:"Burst",iconFile:8};
  const result=replay(events,[area],linked,other);
  assert.deepEqual(result.list.map(v=>[v.id,v.spell,v.start]),[[2,12,11100]]);
  assert.deepEqual(replay(events.toReversed(),[area],linked,other),result);
});

test("missing, early, ambiguous and unrelated expiry evidence cannot establish the excluded player",()=>{
  const none={list:[],expected:[]};
  for (const events of [[hit,carrier],[apply,removal,hit,carrier],[stack,hit,carrier],
    [stack,removal,hit],[stack,removal,carrier],[...rows,{...stack,targetID:3},{...removal,targetID:3}],
    [stack,{...removal,timestamp:12049},hit,carrier],[stack,{...removal,sourceID:2},hit,carrier],
    [stack,removal,{...hit,timestamp:12200},carrier]]) assert.deepEqual(replay(events),none);
  assert.deepEqual(replay(rows,[area],{...aura,trigger:99}),none);
  assert.deepEqual(replay(rows,[area],aura,{...damage,name:"Unrelated"}),none);
  assert.deepEqual(replay(rows,[area],aura,{...damage,iconFile:42}),none);
});

test("Sapper, mixed self effects, invalid targets, misses and unsupported placement stay out",()=>{
  for (const selectors of [[],[{...area,b:15,effect:2},{...area,index:1,a:1,b:0,effect:2}],
    [area,{...aura,index:1,a:1}],[{...area,chain:1}],[{...area,effect:2}]])
    assert.deepEqual(replay(rows,selectors),{list:[],expected:[]});
  for (const change of [{targetID:99},{fake:true},{isFake:true},{tick:true},{fight:4},{hitType:7},
    {isAoE:false},{type:"heal"},{amount:0},{sourceID:0},{sourceID:undefined}])
    assert.deepEqual(replay([stack,removal,carrier,{...hit,...change}]).list,[]);
  assert.deepEqual(replay(rows,[area],aura,damage,34).list,[]);
  assert.deepEqual(replay([{...hit,sourceID:2}]).list,[]);
  assert.deepEqual(replay([{...hit,sourceID:1}]).list.map(v=>v.id),[2]);
});
