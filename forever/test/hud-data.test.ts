import assert from "node:assert/strict";
import test from "node:test";
import { atTime, buildHud } from "../src/hud-data.ts";

const chapter={id:5,start:1000,duration:2000};
const actors=[
  {id:1,type:"Player",name:"Singer",subType:"Hunter"},
  {id:2,type:"Player",name:"Shield",subType:"Priest"},
  {id:3,type:"Pet",petOwner:1},
  {id:4,type:"NPC",name:"Watcher",subType:"Boss"},
  {id:5,type:"NPC",name:"Sentinel",subType:"NPC"},
  {id:6,type:"Player",name:"Visitor"},
];
const event=(timestamp:number,type:string,sourceID:number,targetID:number,amount=0)=>
  ({timestamp,type,sourceID,targetID,amount});
const hud=(events:object[])=>buildHud({actors,events,
  rosterEvents:[event(1000,"cast",6,1)],
  fight:{chapters:[{id:5,name:"Sentinel",friendlyPlayers:[1,2]}]}},chapter);

test("chapter-only totals include pets, shields and effective amounts exactly once",()=>{
  const {actors:people}=hud([
    event(2500,"damage",1,4,50),
    event(1000,"removebuff",6,1),
    {...event(1200,"damage",3,4,618),overkill:163},
    event(1200,"damage",1,4,12),
    {...event(1400,"heal",3,2,14),overheal:100},
    {...event(1401,"heal",2,1),overheal:300},
    event(1500,"absorbed",2,1,7),
    {...event(1500,"damage",4,1,10),absorbed:7},
    event(1800,"damage",1,1,20),
    event(1900,"damage",4,3,200),
    {...event(2000,"damage",1,4,100),fake:true},
    {...event(2000,"damage",1,4,100),isFake:true},
    {...event(2000,"damage",1,4,100),fight:4},
    event(999,"damage",1,4,100),event(3001,"damage",1,4,100),
  ]);
  assert.deepEqual(people.map(a=>[a.name,a.role]),[["Singer","Hunter"],["Shield","Priest"]]);
  assert.deepEqual(people[0].damage,[[200,630],[1500,680]]);
  assert.deepEqual(people[0].taken,[[500,10],[800,30]]);
  assert.deepEqual(people[0].healing,[[400,14]]);
  assert.deepEqual(people[1].healing,[[500,7]]);
});

test("health stays with the observed actor, even for pets and simultaneous bosses",()=>{
  const hp=(hitPoints:number)=>({hitPoints,maxHitPoints:100});
  const data=hud([
    {...event(1000,"cast",4,2),resourceActor:1,...hp(95)},
    {...event(1001,"cast",4,2),resourceActor:1,...hp(90)},
    {...event(1200,"damage",1,5,20),sourceResources:hp(45),targetResources:hp(80)},
    {...event(1200,"damage",1,5,5),resourceActor:2,...hp(75)},
    {...event(1210,"cast",3,4),resourceActor:1,...hp(90)},
    event(1300,"instakill",4,1),event(1320,"death",-1,1),
    event(1800,"resurrect",2,1),
    {...event(1900,"heal",2,1,15),resourceActor:2,...hp(35)},
    event(3000,"death",-1,1),
  ]);
  assert.equal(data.bossName,"Sentinel");
  assert.deepEqual(data.bossHP,[[200,75,100]]);
  assert.deepEqual(data.actors[0].hp,[[200,45,100],[300,0,100],[900,35,100],[2000,0,100]]);
  assert.deepEqual(data.actors[0].deaths,[300,2000]);
  assert.deepEqual(data.actors[1].hp,[]);
});

test("binary clock lookup includes the full server batch and never looks ahead on a seek",()=>{
  const series:[number,number][]=[[1,4],[12,8],[12,10],[18,11]];
  assert.equal(atTime([],100),undefined);
  assert.equal(atTime(series,12),series[2]);
  assert.equal(atTime(series,100),series[3]);
  assert.equal(atTime(series,11.9),series[0]);
  assert.equal(atTime(series,0),undefined);
});

test("death review preserves separate hits within a batch and across lives",()=>{
  const person=hud([
    {...event(1400,"damage",4,1,25),abilityGameID:71},
    {...event(1400,"damage",4,1,76),ability:{guid:72}},
    event(1400,"death",4,1),event(1600,"resurrect",2,1),
    {...event(1700,"damage",4,1,2),abilityGameID:73},
  ]).actors[0];
  assert.deepEqual(person.hits,[[400,71,25],[400,72,76],[700,73,2]]);
  assert.deepEqual(person.deaths,[400]);
  assert.deepEqual(atTime(person.taken,400),[400,101]);
});
