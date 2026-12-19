import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { readPull } from "../src/log.ts";
import { readVisuals, type Visual } from "../src/spell-visuals.ts";
import { restoreRicochet } from "../src/ricochet.ts";
import { missilePath } from "../src/projectile-path.ts";
import { BWR, CSL, CSR } from "../src/effect-data.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const event=(type:string,t:number,targetID=2)=>({timestamp:1000+t,type,sourceID:1,targetID,abilityGameID:99});
const tracks=Array.from({length:6},(_,t)=>[2,3].map(id=>({
  ...event("sample",1000*t,id),sourceResources:{x:500,y:500},targetResources:{x:500,y:500+1000*id}
}))).flat();
const impact={start:"Impact",end:"One-Shot",target:"Target",kit:12,delay:30,maxDelay:30};
const missile={id:17,effect:31,attachment:38,destination:34,positioner:0,motion:0};
const fx={type:0,assetFormat:"m2",speed:0,scale:1,alpha:1,fileDataID:63};
const part={effect:31,attachment:34,offset:[0,0,0],rotation:[0,0,0],positioner:0,delay:.02,flags:0,scale:1};
const selector={index:0,a:6,b:0,chain:0};
function schedule(rows:unknown[],target=selector,m=missile,buildKey=source.buildKey) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:6000},events:[...tracks,...rows],
    actors:[1,2,3].map(id=>({id,type:"Player"}))};
  const spells={source:{...source,buildKey},spells:{99:{speed:20,visuals:[{id:42,difficulty:0,conditions:[]}]}},
    visuals:{42:{hasMissile:true,missiles:[m],events:[impact]}},effects:{31:fx},kits:{12:{effects:[part]}}};
  const motion={...source,buildKey,targets:{99:[target]}};
  return readVisuals(raw,readPull(raw),spells,()=>100,{motion});
}

test("several outstanding launches retain their clocks, including a miss and a delayed impact",()=>{
  const list=schedule([event("cast",50),event("cast",550),event("cast",1050),
    {...event("damage",150),tick:true},event("applydebuff",1050),event("damage",1050),
    {...event("damage",1550),hitType:0},event("damage",2050)]);
  assert.deepEqual(list.filter(v=>v.missile).map(v=>[v.start,v.end]),[[50,1050],[550,1550],[1050,2050]]);
  assert.deepEqual(list.filter(v=>!v.missile).map(v=>v.start),[1100,2100]);
});

test("chains jump between logged targets while area volleys still start at the caster",()=>{
  const shots=[event("cast",100),event("damage",1100),event("damage",1600,3)];
  assert.equal(schedule(shots).filter(v=>v.missile).length,1);
  assert.deepEqual(schedule(shots,{...selector,chain:2}).filter(v=>v.missile)
    .map(v=>[v.id,v.attachment,v.missile?.id,v.start,v.end]),[[1,38,2,100,1100],[2,34,3,1100,1600]]);
  const area=[event("cast",100,-1),...shots.slice(1)];
  assert.deepEqual(schedule(area,{...selector,a:22,b:15,chain:2}).filter(v=>v.missile)
    .map(v=>[v.id,v.start]),[[1,100],[1,100]]);
  assert.equal(schedule(area,{...selector,a:16}).filter(v=>v.missile).length,0);
});

test("Ricochet uses the last impact socket, resets at the next cast and keeps batched hits",()=>{
  const results=schedule([event("cast",100,3),event("damage",1600,3),event("damage",2100,2),
    event("cast",2500),event("damage",3500,3),event("damage",3500,2)],{...selector,a:25,chain:20});
  const legs=results.filter(v=>v.missile);
  assert.deepEqual(legs.map(v=>[v.id,v.missile!.id,v.start,v.end]),[
    [1,3,100,1600],[3,2,1600,2100],[1,3,2500,3500],[1,2,2500,3500]]);
  const socket=(key:string,slot:number,t:number,out:Matrix4)=>{
    out.makeTranslation(Number(key.split(":")[0])*5,slot,t/1000);return true;
  };
  const path=(v:Visual)=>missilePath(v,socket,false,true)!;
  assert.ok(point(path(legs[0])(1600,new Matrix4())).distanceTo(point(path(legs[1])(1600,new Matrix4())))<1e-6);
  assert.deepEqual(results.filter(v=>!v.missile).map(v=>v.start),[1650,2150,3550,3550]);
});

test("prepared Sylvestris chapters restore missing flights and keep every original impact exactly once",()=>{
  const spell=1272758;
  const shot={...visual,id:94,kit:29086,spell,start:16950,attachment:-1,missile:{...visual.missile!,id:14},end:17521};
  const impacts=[[14,17521],[8,17743],[1,17955]].map(([id,start])=>({
    ...shot,kit:269118,missile:undefined,id,start,end:start+667,attachment:34
  }));
  const scene={cues:[{id:94,instance:1,spell,t:16950,kind:"cast" as const,animations:[],estimated:true}],
    visuals:[shot,{...shot,missile:{...shot.missile,id:1},end:17955},...impacts]};
  restoreRicochet(scene);
  restoreRicochet(scene);
  assert.deepEqual(scene.visuals.filter(v=>v.missile).map(v=>[v.id,v.missile!.id,v.start,v.end,v.attachment]),
    [[94,14,16950,17521,-1],[14,8,17521,17743,34],[8,1,17743,17955,34]]);
  assert.deepEqual(scene.visuals.filter(v=>!v.missile),impacts);
});

test("an isolated direct result beats an inconsistent horizontal travel estimate",()=>{
  const casts=[event("cast",100),event("damage",3600)];
  const exact=schedule(casts).filter(v=>v.missile);
  assert.deepEqual(exact.map(v=>[v.start,v.end,v.missile?.estimated]),[[100,3600,undefined]]);
  const ambiguous=schedule([...casts,event("damage",3800)]).filter(v=>v.missile);
  assert.equal(ambiguous[0].missile?.estimated,"arrival");
});

test("sparse records estimate just the missing flight clock using yards per second",()=>{
  const cast=schedule([event("cast",600)]);
  assert.deepEqual(cast.map(v=>[v.start,v.end,v.missile?.estimated]),[[600,1600,"arrival"]]);
  const hit=schedule([event("damage",1400)]);
  assert.deepEqual(hit.map(v=>[v.start,v.end,v.missile?.estimated]),[[400,1400,"launch"],[1450,1550,undefined]]);
  assert.equal(schedule([event("damage",999)]).some(v=>v.missile),false);
  assert.equal(schedule([event("cast",4500)]).length,0);
  assert.equal(schedule([event("cast",500),event("damage",500)]).some(v=>v.missile),false);
});

test("known motion definitions are build-specific and all indexed siblings survive",()=>{
  const events=[event("cast",100),event("damage",1100)];
  const four={...missile,motion:5217};
  assert.deepEqual(schedule(events,selector,four).filter(v=>v.missile).map(v=>v.missile?.index),[0,1,2,3]);
  assert.equal(schedule(events,selector,four,"a".repeat(32)).some(v=>v.missile),false);
  assert.equal(schedule(events,selector,{...missile,motion:123456}).some(v=>v.missile),false);
});

const visual={id:1,instance:1,start:100,end:1100,spell:99,kit:31,loop:true,scale:1,
  fileDataID:63,attachment:38,missile:{id:2,instance:1,speed:20,attachment:34}} satisfies Visual;
const point=(m:Matrix4)=>new Vector3().setFromMatrixPosition(m);
test("development rejects substituted projectile sockets and missing in-flight samples",()=>{
  function rootOnly(key:string,slot:number,_t:number,m:Matrix4) {
    m.makeTranslation(key==="1:1"?0:12,0,0);
    return slot===-1;
  }
  assert.ok(missilePath(visual,rootOnly,false));
  assert.equal(missilePath(visual,rootOnly,false,true),null);
  const sparse=(key:string,_slot:number,t:number,m:Matrix4)=>rootOnly(key,-1,t,m) && (t===100 || t===1100);
  assert.equal(missilePath(visual,sparse,true,true),null);
});

test("homing follows a moving socket, with world up, no roll and seek-independent samples",()=>{
  const path=missilePath(visual,(key,slot,t,m)=>{
    if (key==="1:1") { assert.equal(slot,38); m.identity(); }
    else { assert.equal(slot,34); m.makeTranslation(-20,(t-100)/100,4); }
    return true;
  },true)!;
  const first=path(600,new Matrix4());
  assert.ok(point(first).y>0 && point(first).y<5);
  assert.ok(Math.abs(first.elements[6])<1e-8 && first.elements[10]>0);
  assert.deepEqual(point(path(1500,new Matrix4())).toArray(),[-20,10,4]);
  assert.deepEqual(first,path(600,new Matrix4()));
});

test("accelerated and arcing shots use the game release marker and end at the target socket",()=>{
  const checked:number[]=[];
  function run(motion:number,ranged:boolean) {
    checked.length=0;
    const v={...visual,attachment:-1,missile:{...visual.missile!,motion,ranged}};
    const path=missilePath(v,(key,slot,_,out)=>{
      checked.push(slot);
      if (key==="1:1" && (slot===BWR || slot===CSR)) out.identity();
      else if (key==="2:1" && slot===15) out.makeTranslation(20,0,0);
      else return false;
      return true;
    },false)!;
    assert.deepEqual(point(path(1100,new Matrix4())).toArray(),[20,0,0]);
    return point(path(600,new Matrix4()));
  }
  assert.ok(Math.abs(run(4659,false).x-20*.35/1.2)<1e-8);
  assert.deepEqual(checked,[CSL,CSR,34,15]);
  assert.equal(run(13,true).z,3);
  assert.deepEqual(checked,[BWR,34,15]);
});
