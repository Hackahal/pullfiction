import assert from "node:assert/strict";
import test from "node:test";
import { hyjalGround } from "../src/hyjal-ground.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { groundAudit } from "../tools/ground-audit.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const catalog={source,spells:{1263244:{speed:6},1250320:{speed:15}}};
const log=(events:object[])=>({gameVersion:"forever",fight:{id:5,startTime:0,endTime:90000,gameZone:{id:2981}},
  actors:[{id:1,type:"NPC",gameID:123},{id:2,type:"Player"},{id:3,type:"Player"},
    {id:4,type:"NPC",gameID:264006},{id:5,type:"NPC",gameID:249823}],events});
const row=(abilityGameID:number,timestamp:number,type:string,targetID:number,x?:number,sourceID=1)=>
  ({abilityGameID,timestamp,type,targetID,sourceID,amount:10,
    ...(x!==undefined && {resourceActor:type==="cast"?1:2,x:-100,y:x*100})});
const locations=(events:object[])=>hyjalGround(readPull(log(events)),events,catalog).landings;

test("Wild Form generates three stationary pools per tick without a destination cast",()=>{
  const raw=log([row(1269048,0,"applybuff",1),row(1269048,0,"cast",-1,0),
    row(1,10000,"damage",1,0,2),row(1,20000,"damage",1,1,2),row(1269048,25000,"removebuff",1)]);
  raw.actors[0].gameID=250079;
  const pull=readPull(raw);
  const motion={...source,targets:{1269048:[{effect:6,trigger:1269526,periodMs:10000}],
    1269526:Array.from({length:3},()=>({effect:64,trigger:1269525})),
    1269525:[{effect:179,areaTrigger:40678,a:18,b:91}]}};
  const db={source,spells:{1269525:{durationMs:20000,speed:0,visuals:[{id:1,difficulty:0,conditions:[]}]}},
    visuals:{1:{events:[{start:"Area Trigger Start",end:"Area Trigger End",target:"Area",delay:0,maxDelay:0,kit:250824}]}},
    kits:{250824:{effects:[{effect:2,delay:0,attachment:-1,flags:0,positioner:0,offset:[0,0,0],rotation:[0,0,0],scale:1.4}]}},
    effects:{2:{fileDataID:1503052,assetFormat:"m2",type:0,alpha:1,speed:0,scale:1}}};
  const draw=()=>readVisuals(raw,pull,db,()=>800,{motion,height:(x)=>x>0?10:undefined});
  const visuals=draw();
  assert.deepEqual(draw(),visuals);
  const pools=visuals.filter(v=>!v.animation);
  assert.deepEqual(pools.map(v=>v.start),[10000,10000,10000,20000,20000,20000]);
  assert.ok(pools.every(v=>v.ground?.point?.estimated && v.ground.point.x>0));
  assert.equal(visuals.filter(v=>v.animation===159).length,6);
  const audit=groundAudit(raw,pull,db,motion,visuals);
  assert.equal(audit.checked,6);
  assert.deepEqual(audit.issues.map(i=>i.reason),Array(2).fill("unrecorded Assimilation destinations"));
  assert.ok(groundAudit(raw,pull,db,motion,[]).issues.some(i=>i.reason.includes("found 0")));
  assert.ok(groundAudit(raw,pull,db,motion,pools).issues.some(i=>i.reason.includes("lifetime")));
});

test("one lunar dispel has one centre, simultaneous Wrath marks have independent centres",()=>{
  const rows=[row(1270650,10,"removedebuff",3),row(1270830,20,"damage",2,4),row(1270830,20,"damage",3,11),
    row(1250387,500,"removedebuff",2),row(1250387,500,"removedebuff",3),
    row(1250396,500,"damage",2,8),row(1250396,500,"damage",3,41)];
  const spots=locations(rows);
  assert.deepEqual(spots.get(rows[1])?.map(p=>p.x),[11]);
  assert.deepEqual(spots.get(rows[5])?.map(p=>p.x),[8,41]);
  assert.equal(spots.size,2);
});

test("splash estimates preserve distinct hits, use missile time, and ignore late occupants",()=>{
  const rows=[row(1263726,10,"cast",-1,10),row(1263733,3010,"damage",2,28),
    row(1294728,4000,"damage",2,2),row(1294728,4010,"damage",3,20),
    row(1288847,5000,"damage",2,2),row(1288847,5000,"damage",3,4),
    row(1289129,6000,"cast",-1,5),row(1289130,6010,"damage",2,20),row(1289130,8400,"damage",3,40),
    row(1293989,9000,"cast",-1,50),row(1294928,9100,"damage",2,52)];
  const p=locations(rows);
  assert.equal(p.get(rows[1])?.[0].x,28);
  assert.equal(p.get(rows[2])?.length,2);
  assert.equal(p.get(rows[4])?.[0].x,3);
  assert.equal(p.get(rows[6])?.[0].x,20);
  assert.equal(p.get(rows[9])?.[0].x,50);
  assert.ok([...p.values()].flat().every(q=>q.estimated));
  assert.equal(locations([rows[0]]).size,0);
});

test("summons fix the bloom position and lifetime and date the treant impact",()=>{
  const rows=[row(1291144,100,"summon",4),row(1291145,100,"cast",-1,21,4),
    row(1291143,105,"damage",2,20),row(1291145,3000,"removebuff",4,undefined,4),
    row(1250320,4000,"cast",-1,5),row(1250350,5000,"summon",5),row(1,5010,"damage",5,20)];
  const p=locations(rows);
  assert.equal(p.get(rows[1])?.[0].until,3000);
  assert.equal(p.get(rows[2])?.[0].x,21);
  assert.equal(p.get(rows[4])?.[0].at,5000);
  assert.equal(hyjalGround(readPull(log(rows)),rows,{source:{buildKey:"other"}}).landings.size,0);
});

test("Mycosis requires the trigger join and counts each stack once including partial dispels",()=>{
  const raw=log([row(1258971,200,"removedebuffstack",2,3),row(1258753,200,"applydebuffstack",2,undefined,2),
    row(1258753,200,"refreshdebuff",2,undefined,2),row(1258971,400,"removedebuff",2,9),
    row(1258753,400,"applydebuff",2,undefined,2)]);
  const db={source,spells:{1258753:{visuals:[],durationMs:300000},
    1258772:{visuals:[{id:170189,conditions:[0],difficulty:0}]}},
    visuals:{170189:{events:[{start:"Area Trigger Start",end:"Area Trigger End",target:"Area",
      delay:0,maxDelay:0,kit:245423}]}},
    kits:{245423:{effects:Array.from({length:7},(_,i)=>({id:i+1,effect:1,scale:1,flags:i<6?8:0,
      attachment:-1,offset:[0,i,0],rotation:[0,0,0],delay:i<6?0:2.8,positioner:0}))}},
    effects:{1:{fileDataID:11,assetFormat:"m2",type:0,scale:1,alpha:1,speed:0}}};
  const motion={...source,targets:{1258753:[{effect:179,a:62,areaTrigger:39965}],1258772:[{effect:6,areaTrigger:39965}]}};
  const pull=readPull(raw), run=()=>readVisuals(raw,pull,db,(_,id)=>!id?3333:undefined,{motion});
  const list=run();
  assert.equal(list.length,14);
  assert.deepEqual(list.filter(v=>v.loop).map(v=>[v.ground?.point?.x,v.start,v.end]),[[3,3000,90000],[9,3200,90000]]);
  const audit=groundAudit(raw,pull,db,motion,list.slice(1));
  assert.equal(audit.checked,14);
  assert.ok(audit.issues.some(i=>i.reason.includes("missing Mycosis")));
  motion.targets[1258772][0].areaTrigger++;
  assert.equal(run().length,0);
});
