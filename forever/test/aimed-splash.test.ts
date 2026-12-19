import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { missilePath } from "../src/projectile-path.ts";
import { CSL } from "../src/effect-data.ts";
import { groundAudit } from "../tools/ground-audit.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const primary={index:0,a:53,b:16,chain:0,effect:2};
const shot={id:11631,effect:1,attachment:-1,destination:34,positioner:0,motion:0};
const fx={type:0,assetFormat:"m2",speed:0,scale:2,alpha:1,fileDataID:166674};
const part={attachment:19,offset:[0,0,0],rotation:[0,0,0],positioner:0,flags:0,delay:0,scale:1};
const zone={start:"Travel End",end:"One-Shot",target:"Area",kit:152459,delay:0,maxDelay:0};
const event=(type:string,timestamp:number,targetID=2)=>({timestamp,type,sourceID:1,targetID});
const cast={...event("cast",100),sourceResources:{x:500,y:500}}, hit=event("damage",1051);
const samples=Array.from({length:7},(_,i)=>[2,3].map(id=>({
  ...event("sample",1000*i,id),sourceResources:{x:500,y:500},targetResources:{x:500,y:5600+700*i}
}))).flat();

function schedule(rows:object[],{spell=18392,selectors=[primary],missiles=[shot],tracks=samples,area=zone}={}) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:0,endTime:6000},
    actors:[1,2,3].map(id=>({id,type:id===1?"NPC":"Player"})),
    events:[...tracks,...rows.map(e=>({...e,abilityGameID:spell}))]};
  const db={source,spells:{[spell]:{speed:65,visuals:[{id:42,difficulty:0,conditions:[]}] }},
    visuals:{42:{hasMissile:true,missiles,events:[area,{...zone,start:"Impact",target:"Target",kit:17}]}},
    effects:{1:fx,2:{...fx,fileDataID:166144},3:{...fx,fileDataID:937087}},
    kits:{152459:{effects:[{...part,effect:2,scale:2.3,flags:4},{...part,effect:3,delay:.1}]},
      17:{effects:[{...part,effect:3,attachment:34}]}}};
  const motion={...source,targets:{[spell]:selectors}}, pull=readPull(raw);
  const original=structuredClone(raw);
  const list=readVisuals(raw,pull,db,file=>file===166144?867:2000,{motion});
  assert.deepEqual(raw,original);
  return {shots:list.filter(v=>v.missile),zones:list.filter(v=>v.ground),hits:list.filter(v=>v.kit===17),
    audit:()=>groundAudit(raw,pull,db,motion,list)};
}

test("a named destination gets one flight and one frozen, layered Travel End, independent of victim order",()=>{
  const {shots,zones,hits,audit}=schedule([cast,event("damage",1048,3),hit,hit,event("applydebuff",1055)],
    {selectors:[primary,{index:1,a:6,b:0,chain:0,effect:140}]});
  assert.deepEqual(shots.map(v=>[v.id,v.kit,v.fileDataID,v.attachment,v.start,v.end,v.scale,v.missile]),
    [[1,11631,166674,-1,100,1051,2,{id:2,instance:1,speed:65,attachment:34,ranged:false}]]);
  assert.deepEqual(zones.map(v=>[v.id,v.start,v.end,v.plantedAt,v.attachment,v.scale,v.ground!.part,v.ground!.source]),
    [[2,1051,1918,1051,-1,2.3,0,"1:1"],[2,1151,3151,1051,-1,1,1,"1:1"]]);
  assert.deepEqual(hits.map(v=>v.id),[3,2]);
  assert.deepEqual(audit(),{checked:2,issues:[]});
  // The target moves. Sample its authored socket in flight, then stop
  // sampling at arrival. A seek back must reproduce the same path.
  const path=missilePath(shots[0],(key,slot,t,out)=>{
    if (key==="1:1") { assert.equal(slot,CSL); assert.equal(t,100); out.makeTranslation(7,0,33); }
    else { assert.equal(slot,34); assert.ok(t<=1051); out.makeTranslation(51+.007*t,0,1); }
    return true;
  },true,true)!;
  const point=(t:number)=>new Vector3().setFromMatrixPosition(path(t,new Matrix4()));
  const mid=point(550);
  assert.ok(mid.x>7 && mid.x<58 && mid.z<33 && mid.z>1);
  assert.ok(point(1051).distanceTo(new Vector3(51+.007*1051,0,1))<1e-8);
  assert.deepEqual(point(550),mid);
});

test("other straight 53/16 missiles and consecutive releases use the same evidence",()=>{
  const {shots,zones}=schedule([cast,hit,event("cast",1500),event("damage",2580),event("damage",2581,3)],
    {spell:19781,missiles:[{...shot,id:11783}]});
  assert.deepEqual(shots.map(v=>[v.spell,v.kit,v.start,v.end]),[[19781,11783,100,1051],[19781,11783,1500,2580]]);
  assert.deepEqual(zones.map(v=>v.plantedAt),[1051,1051,2580,2580]);
});

test("do not cross a release or steal a splash after an intervening cast",()=>{
  const {shots}=schedule([cast,event("cast",300,3),event("cast",500),hit,
    event("cast",3500),event("damage",4800)]);
  assert.deepEqual(shots.map(v=>[v.start,v.end]),[[3500,4800]]);
});

test("a miss still ends travel without a successful target Impact, and a released shot survives caster death",()=>{
  const {shots,zones,hits}=schedule([cast,event("death",500,1),{...hit,hitType:14},event("damage",1050,3)]);
  assert.equal(shots.length,1);
  assert.equal(zones.length,2);
  assert.deepEqual(hits.map(v=>v.id),[3]);
});

test("never derive a splash aim or timing from victims, competing launches, gaps or another life",()=>{
  for(const rows of [[cast],[hit],[cast,event("damage",1051,3)],[event("cast",100,-1),hit],
    [cast,{...hit,sourceInstance:2}],[cast,{...hit,tick:true}],[cast,{...hit,fake:true}],[cast,{...hit,fight:2}],
    [cast,event("applydebuff",1051)],[cast,event("heal",1051)],[cast,event("damage",100)],
    [cast,event("damage",5500)],[cast,hit,event("damage",1111)],[cast,event("cast",300),hit],
    [cast,event("death",500),hit],[event("death",50,1),cast,hit],[cast,event("cast",500,3),hit]]){
    const {shots,zones}=schedule(rows);
    assert.deepEqual([shots,zones],[[],[]],JSON.stringify(rows));
  }
  for(const opts of [{tracks:[]},{tracks:samples.filter(s=>s.targetID!==2 || s.timestamp>2000)},
    {missiles:[shot,shot]},{missiles:[{...shot,positioner:45}]},
    {missiles:[{...shot,motion:4900}]},...[{a:86},{a:16},{a:63},{chain:2},{effect:6}].map(s=>({selectors:[{...primary,...s}]})),
    {selectors:[primary,{...primary,index:1,a:86}]}]){
    const {shots,zones}=schedule([cast,hit],opts);
    assert.deepEqual([shots,zones],[[],[]],JSON.stringify(opts));
  }
  assert.equal(schedule([cast,hit],{area:{...zone,start:"Cast"}}).zones.length,0);
});
