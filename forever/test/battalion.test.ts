import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { battalionAudit, checkBoulderPose } from "../tools/battalion-audit.ts";
import { summons } from "../tools/summon-audit.ts";
import { readVisuals, type Visual } from "../src/spell-visuals.ts";
import { rollingPath, orbPath } from "../src/projectile-path.ts";
import { prepareFrame } from "../src/frame.ts";
import { castDuration, castFill } from "../src/hud-combat.ts";
import type { Scene } from "../src/scene.ts";
import type { Unit, readPull } from "../src/log.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const spells=(id:number,speed=0)=>({speed,visuals:[{id,difficulty:0,conditions:[]}]});
const model=(fileDataID:number)=>({fileDataID,assetFormat:"m2",type:0,scale:1,alpha:1,speed:0});
const kit=(...ids:number[])=>({effects:ids.map(effect=>({effect,attachment:effect===165756?22:-1,scale:1,
  offset:[0,0,0],rotation:[0,0,0],flags:0,positioner:0,delay:0}))});
const missile=(id:number,effect:number,motion:number)=>({id,effect,attachment:-1,destination:19,positioner:0,motion});
const db={source,spells:{1291080:spells(1),1291087:{...spells(2),durationMs:30000},1291026:spells(3,25),1291151:spells(4,100)},
  visuals:{
    1:{events:[{start:"Precast Start",end:"Precast End",kit:1,target:"Caster",delay:0,maxDelay:0}]},
    2:{events:[{start:"Area Trigger Start",end:"Area Trigger End",kit:2,target:"Area",delay:0,maxDelay:0}]},
    3:{hasMissile:true,missiles:[missile(28600,166412,5084),missile(28779,1595249,5084)]},
    4:{hasMissile:true,missiles:[missile(28630,1007493,5069),missile(30206,304542,0)],
       events:[{start:"Cast",end:"Cast",kit:262908,target:"Area",delay:3000,maxDelay:3000}]}},
  kits:{1:kit(165756),2:kit(6336238),262908:kit(165578,166525)},
  effects:Object.fromEntries([165756,6336238,166412,1595249,1007493,304542,165578,166525].map(f=>[f,model(f)]))};
const motion={...source,targets:{1291026:[{effect:32,trigger:1294592}],1291151:[{effect:32,trigger:1291152}]}};
const sample=(t:number,x:number)=>({t,x,y:5,facing:0});
function unit(id:number,entry:number,x:number):Unit{
  return {id,instance:1,entry,role:"",type:entry?"NPC":"Player",
    track:{breaks:[],samples:[0,1000,2000,3000,4000,5000,6000].map(t=>sample(t,x))}};
}
function run(events:unknown[],units:Unit[]){
  const raw={fight:{id:1,startTime:0,endTime:6000},events,actors:[]};
  const pull={id:1,startTime:0,duration:6000,units,players:new Map(),map:2981,title:"Test"} as ReturnType<typeof readPull>;
  const visuals=readVisuals(raw,pull,db,()=>500,{motion});
  const data={fight:1,duration:6000,units:units.filter(u=>u.track.samples.length),appearances:[],
    visuals,effectMeshes:[165756,166412,1007493,304542],particleModels:[6336238,1595249,1007493,165578,166525]} as unknown as Scene;
  const audit=(list:Visual[])=>battalionAudit(events,0,{...data,visuals:list}).issues;
  return {visuals,raw,data,audit};
}

test("Boulder Toss keeps the summoned instance on misses and follows release facing across seeks",()=>{
  const rock=unit(9,263934,0);
  rock.instance=3;rock.track={samples:[],breaks:[]};
  const cast={timestamp:1000,sourceID:8,abilityGameID:1291080,type:"cast"};
  const birth={...cast,type:"summon",targetID:9,targetInstance:3};
  const boss=unit(8,250080,3);
  boss.track={breaks:[],samples:[sample(1000,3),{...sample(1800,7),facing:Math.PI}]};
  const {visuals,raw,data,audit}=run([cast,birth,{...birth,type:"despawn",timestamp:3500}], [boss,rock]);
  assert.deepEqual(audit(visuals),[]);
  assert.deepEqual(summons(raw,data),[]);
  const body=visuals.find(v=>v.roll&&!v.roll.dust)!;
  assert.equal(body.end,3500);
  assert.equal(body.animation,0);
  const pose=(_clip:number,ms:number,now=ms)=>[new Matrix4().makeRotationY(now*2*Math.PI/800)];
  assert.equal(checkBoulderPose(body,{pose}),undefined);
  assert.match(checkBoulderPose(body,{pose:(_clip,ms)=>[pose(0,ms)[0].setPosition(0,0,ms/200)]})!,/center/);
  assert.match(checkBoulderPose(body,{pose:(_clip,ms)=>pose(0,ms*2)})!,/rotation/);
  assert.ok(audit(visuals.map(v=>v===body?{...body,animation:144}:v)).length);
  const path=rollingPath(body,[1,2,0],x=>x/10)!;
  const position=(t:number)=>new Vector3().setFromMatrixPosition(path(t,new Matrix4()));
  assert.equal(position(2000).x,22);
  assert.equal(position(1000).x,2);
  assert.equal(position(2000).y,3);
  assert.ok(position(2000).z>position(1000).z);
  // A hand prop, dust and an impact alone are not a moving boulder.
  const broken=[...visuals.filter(v=>v!==body),{...body,roll:undefined,attachment:22},{...body,roll:undefined,spell:1291088}];
  assert.match(audit(broken)[0].reason,/boulder mesh/);
  assert.equal(summons(raw,{...data,visuals:broken})[0].issue,"missing unit");
  assert.ok(audit(visuals.filter(v=>!v.roll?.dust)).length);
});

test("one Chaotic Attack per batch, including a projectile already in flight at death",()=>{
  const boss=unit(2,250081,1);
  boss.track={breaks:[],samples:[sample(1000,1),sample(2000,1)]};
  boss.deaths=[{start:2010,end:6001,anchor:sample(2000,1)}];
  const hit={timestamp:2500,type:"damage",sourceID:2,targetID:4,abilityGameID:1294592};
  const {visuals,audit}=run([hit,{...hit,targetID:5,timestamp:2501}], [boss,unit(4,0,26),unit(5,0,28)]);
  assert.deepEqual(audit(visuals),[]);
  assert.equal(visuals.length,2);
  assert.ok(visuals.every(v=>v.start===1500&&v.end===2500&&v.missile?.speed===25));
  assert.ok(audit(visuals.slice(1)).length);
  assert.ok(audit([...visuals,...visuals]).length);
});

test("Aegis keeps the orb, terrain shadow and both landing effects after shield removal",()=>{
  const hit={timestamp:5000,type:"damage",sourceID:3,targetID:4,abilityGameID:1291152};
  const {visuals,audit}=run([{...hit,type:"removebuff",abilityGameID:1291149,timestamp:2800,targetID:3},
    hit,{...hit,targetID:5}], [unit(3,261790,0),unit(4,0,18),unit(5,0,22)]);
  assert.deepEqual(audit(visuals),[]);
  assert.equal(visuals.length,4);
  for(const v of visuals)assert.ok(audit(visuals.filter(p=>p!==v)).length);
  for(const v of visuals.filter(v=>v.orb)){
    assert.equal(v.orb!.x,20);
    const path=orbPath(v,(_k,_s,_t,out)=>{out.makeTranslation(0,5,0);return true;},[0,0,0],()=>0)!;
    const p=new Vector3().setFromMatrixPosition(path(3500,new Matrix4()));
    assert.deepEqual(p.toArray(),[10,5,v.orb!.shadow?0:4]);
  }
  const shield={start:0,end:10491,spell:1291148,channel:true,expected:3600000,outcome:"remove" as const};
  assert.equal(castDuration(shield),10491);
  assert.equal(castFill(shield,5245.5),.5);
});

test("withdrawn Battalion bosses fade out instead of hiding the next boss",()=>{
  const boss=unit(2,250080,1);
  boss.track={breaks:[],samples:[sample(1000,1),sample(21000,3)]};
  const stage=prepareFrame({units:[boss],duration:25000,
    floor:{area:"arena",vertices:[[0,0,0],[40,0,0],[0,40,0]],indices:[0,1,2]}},{start:0,engagements:[]});
  assert.equal(stage(10000)[0].pose.kind,"unknown");
  const returning=stage(20900)[0].pose;
  assert.ok(returning.kind!=="unknown"&&returning.x===3&&returning.opacity!<1);
  assert.equal(stage(21000)[0].pose.kind,"observed");
});
