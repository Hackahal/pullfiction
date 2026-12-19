import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { CSL } from "../src/effect-data.ts";
import { missilePath } from "../src/projectile-path.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const selector={index:0,effect:2,a:16,b:0,chain:0,trigger:0};
const cast={timestamp:1100,type:"cast",sourceID:1,targetID:-1,resourceActor:1,x:-100,y:100};
const hit=(targetID:number,x:number)=>({timestamp:2100,type:"damage",sourceID:1,targetID,
  isAoE:true,resourceActor:2,x,y:1500,amount:42});
const left=hit(2,-500),right=hit(3,300);
const impact={start:"Impact",end:"One-Shot",target:"Target",kit:213,delay:0,maxDelay:0};
const missile={id:11681,effect:31,attachment:-1,destination:19,positioner:0,motion:0};
const fx={type:0,assetFormat:"m2",speed:0,scale:1,alpha:1,fileDataID:165980};
const part={effect:32,attachment:34,offset:[0,0,0],rotation:[0,0,0],positioner:0,delay:0,flags:0,scale:1};

function schedule(events:object[],{spell=99,speed=14,visual=148,selectors=[selector],clip=1067,
    buildKey=source.buildKey,shot=missile}={}) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:6000},
    events:events.map(e=>({abilityGameID:spell,...e})),actors:[1,2,3,4].map(id=>({id,type:"Player"}))};
  const spells={source:{...source,buildKey},spells:{[spell]:{speed,attributes:[0],visuals:[{id:visual,difficulty:0,conditions:[]}]}},
    visuals:{[visual]:{hasMissile:true,missiles:[shot],events:[impact,{...impact,start:"Travel End",target:"Area",kit:152462}]}},
    effects:{31:fx,32:{...fx,fileDataID:166116}},kits:{213:{effects:[part]},152462:{effects:[{...part,attachment:-1}]}}};
  const motion={...source,buildKey,targets:{[spell]:selectors}};
  const original=structuredClone(raw);
  const list=readVisuals(raw,readPull(raw),spells,(_,anim)=>anim===144?clip:100,{motion});
  assert.deepEqual(raw,original);
  return list;
}

test("one measured throw per splash, with independent impacts and no invented ground blast",()=>{
  for (const spell of [23063,1269282]) {
    const list=schedule([cast,right,{...left,timestamp:2101}],{spell});
    assert.deepEqual(list.filter(v=>!v.missile).map(v=>[v.kit,v.id,v.start]),[[213,3,1100],[213,2,1101]]);
    const shots=list.filter(v=>v.missile);
    assert.equal(shots.length,1);
    const [v]=shots;
    assert.deepEqual([v.spell,v.id,v.attachment,v.start,v.end,v.animation],[spell,1,-1,100,1100,144]);
    assert.deepEqual(v.missile?.point,{x:15,y:1,at:1100,estimated:true,splashRadius:5,method:"throw time and splash"});
    assert.equal(v.missile?.id,undefined);
    assert.equal(v.clock?.speed,1.067);
    assert.deepEqual(schedule([cast,{...left,timestamp:2101},right],{spell}),list);
  }
});

test("distance follows the measured clock even when the centroid is short",()=>{
  const [v]=schedule([cast,{...left,y:1400},{...right,y:1400}]);
  assert.equal(v.missile?.point?.x,15);
  assert.equal(v.missile?.point?.y,1);
  // A second source cannot borrow this release or add an outlier to its batch.
  const list=schedule([cast,left,right,{...hit(2,2000),sourceID:4}]);
  assert.equal(list.filter(v=>v.missile).length,1);
});

test("reject incomplete, coincident, unrelated and geometrically impossible evidence",()=>{
  for (const events of [
    [cast,left], [cast,left,{...right,targetID:2}], [cast,left,{...left,targetID:3}],
    [cast,left,{...right,sourceID:4}], [cast,left,{...right,isAoE:false}],
    [cast,left,{...right,resourceActor:1}], [cast,left,{...right,amount:0}],
    [cast,left,{...right,hitType:7}], [cast,left,{...right,fake:true}], [cast,left,{...right,tick:true}],
    [cast,left,right,{...hit(4,0),x:undefined}], [cast,left,right,hit(4,1100)],
    [cast,{...left,y:2300},{...right,y:2300}], [cast,left,{...right,timestamp:2200}],
    [{...cast,targetID:2},left,right], [{...cast,x:undefined},left,right],
    [cast,{...cast,timestamp:1200},left,right],
    [cast,left,right,{...left,timestamp:2200},{...right,timestamp:2200}],
  ]) assert.equal(schedule(events).some(v=>v.missile),false,JSON.stringify(events));
});

test("a shared missile or destination selector alone cannot establish radius and motion",()=>{
  for(const options of [
    {buildKey:"0".repeat(32)}, {visual:149}, {speed:15}, {clip:0}, {shot:{...missile,id:11682}},
    {selectors:[{...selector,trigger:12}]}, {selectors:[selector,{...selector,index:1}]},
    {selectors:[{...selector,b:16,a:87}]}
  ]) assert.equal(schedule([cast,left,right],options).some(v=>v.missile),false,JSON.stringify(options));
});

test("fixed flight uses a real launch socket, never a victim, and can seek backwards",()=>{
  const [v]=schedule([cast,left,right]);
  const world={origin:[0,0,0] as [number,number,number],height:()=>2};
  const path=missilePath(v,(key,slot,t,out)=>{
    assert.deepEqual([key,slot,t],["1:1",CSL,100]);
    out.makeTranslation(1,1,3);
    return true;
  },false,false,world)!;
  const point=(t:number)=>new Vector3().setFromMatrixPosition(path(t,new Matrix4())).toArray();
  assert.deepEqual(point(1100),[15,1,2]);
  assert.deepEqual(point(600),[8,1,2.5]);
  assert.deepEqual(point(100),[1,1,3]);
  assert.deepEqual(point(600),[8,1,2.5]);
  assert.equal(missilePath(v,()=>false,false,false,world),null);
  assert.equal(missilePath(v,()=>true,false,false,{...world,height:()=>undefined}),null);
});
