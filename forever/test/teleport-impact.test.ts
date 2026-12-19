import assert from "node:assert/strict";
import test from "node:test";
import {readPull} from "../src/log.ts";
import {readVisuals} from "../src/spell-visuals.ts";

const source={product:"wowf",buildKey:"a".repeat(32)};
const impact={start:"Impact",end:"One-Shot",target:"Caster",kit:3394,delay:0,maxDelay:0};
const mirror={...impact,target:"Target (Not Caster)"};
const area={...impact,target:"Area",kit:152433};
const part={attachment:34,effect:1,scale:1,flags:4,delay:0,positioner:0,offset:[0,0,0],rotation:[0,0,0]};
const effect={type:0,assetFormat:"m2",fileDataID:165715,speed:0,scale:1,alpha:1};
const cast={timestamp:1100,type:"cast",sourceID:1,targetID:-1,resourceActor:1,x:500,y:100};
const aura={timestamp:1100,type:"applybuff",sourceID:1,targetID:1};
const arrival={...cast,type:"resourcechange",timestamp:1323,y:2100};
const leap={effect:29,a:1,b:55};

function replay(rows:object[],spell=1953,selectors=[leap],events=[impact,mirror,area],info={},
    movement=[{kind:"teleport",on:"cast"}]) {
  const raw={gameVersion:"forever",fight:{id:7,startTime:1000,endTime:4000},
    actors:[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"NPC"}],
    events:rows.map(e=>({abilityGameID:spell,...e}))};
  const catalog={source,spells:{[spell]:{speed:0,castMs:0,visuals:[{id:263,difficulty:0,conditions:[]}],...info}},
    visuals:{263:{events}},kits:{3394:{effects:[part]},152433:{effects:[{...part,attachment:19}]}},
    effects:{1:effect}};
  const motion={...source,targets:{[spell]:selectors},spells:{[spell]:movement}};
  const pull=readPull(raw);
  const before=structuredClone(pull.players.get(1));
  const result=readVisuals(raw,pull,catalog,()=>1600,{motion});
  assert.deepEqual(pull.players.get(1),before);
  return result;
}

test("Blink starts one socket impact at the observed jump, independent of aura order",()=>{
  const rows=[aura,cast,cast,arrival,{...aura,type:"removebuff",timestamp:2100}];
  const result=replay(rows);
  assert.deepEqual(result,[{id:1,instance:1,spell:1953,kit:3394,fileDataID:165715,
    start:323,end:1923,attachment:34,scale:1,scaleRange:[0,1.5],loop:false}]);
  assert.deepEqual(replay(rows.reverse()),result);
});

test("the same kit works for Tinker: Teleport without an aura and for directional leaps",()=>{
  const rows=[cast,{...arrival,y:cast.y,timestamp:1107},arrival];
  assert.equal(replay(rows,1225960,[leap,{effect:3,a:1,b:0}])[0]?.start,323);
  assert.equal(replay([{...cast,targetID:1},arrival],29210,[{...leap,b:49}])[0]?.start,323);
});

test("no arrival from walking, repeated, conflicting, sparse or interrupted observations",()=>{
  for (const rows of [[cast],[cast,{...arrival,y:cast.y}],[cast,{...arrival,y:150}],
      [cast,{...arrival,y:150,timestamp:1200},arrival],
      [cast,arrival,{...arrival,y:2000}],[cast,{...cast,y:101},arrival],
      [cast,{...arrival,timestamp:3400}],[cast,{type:"zonechange",timestamp:1200},arrival],
      [cast,{type:"death",targetID:1,timestamp:1200},arrival],
      [cast,{...arrival,sourceID:2}],[{...cast,resourceActor:0},arrival]])
    assert.deepEqual(replay(rows),[]);
});

test("only an instant self leap with matching exclusive rows and a real player release qualifies",()=>{
  for (const movement of [[],[{kind:"charge",on:"cast"}],[{kind:"teleport",on:"target"}]])
    assert.deepEqual(replay([cast,arrival],10,[leap],[impact,mirror],{},movement),[]);
  for (const selectors of [[],[{...leap,effect:6}],[{...leap,a:6}],[{...leap,b:72}],[leap,leap]])
    assert.deepEqual(replay([cast,arrival],10,selectors),[]);
  for (const events of [[impact],[mirror],[impact,{...mirror,target:"Target"}],
      [impact,{...mirror,kit:152433}],[{...impact,delay:50,maxDelay:50},mirror]])
    assert.deepEqual(replay([cast,arrival],10,[leap],events),[]);
  for (const info of [{channel:true},{speed:20},{castMs:500}])
    assert.deepEqual(replay([cast,arrival],10,[leap],[impact,mirror],info),[]);
  for (const change of [{targetID:2},{targetID:99},{fake:true},{isFeign:true},{type:"begincast"}])
    assert.deepEqual(replay([{...cast,...change},arrival]),[]);
  assert.deepEqual(replay([aura,arrival]),[]);
  assert.deepEqual(replay([{...cast,sourceID:3},{...arrival,sourceID:3}]),[]);
});
