import test from "node:test";
import assert from "node:assert/strict";
import {dispelName,raidDetail,raidEffects,raidRole,rosterPage} from "../src/raid-layout.ts";
import {buildHud,atTime} from "../src/hud-data.ts";
import type {Aura,Combat,Release} from "../src/hud-combat.ts";

test("raid detail depends on slot space independently on each axis",()=>{
  assert.deepEqual(raidDetail(124,43),{power:true,cast:false,icon:21,deficit:false,buffs:2,debuffs:2,cooldowns:1});
  assert.deepEqual(raidDetail(205,74),{power:true,cast:true,icon:28,deficit:true,buffs:2,debuffs:2,cooldowns:2});
  for(let width=104;width<=360;width++)for(const height of [43,45,59,60,64,80]){
    const d=raidDetail(width,height);
    const count=d.buffs+d.debuffs+d.cooldowns;
    assert.ok(count*d.icon+(count-1)*2+8<=width);
    assert.ok(d.icon+(d.cast?38:22)<=height);
  }
});
test("only typed harmful effects tint raid frames and the tinting debuff stays visible",()=>{
  const spells={1:{name:"Magic buff",dispelType:1},2:{name:"Curse",dispelType:2},
    3:{name:"Disease",dispelType:3},4:{name:"Poison",dispelType:4},5:{name:"Other",dispelType:5}};
  const a=(spell:number,harmful=true,source=2):Aura=>({spell,harmful,source,start:0,end:5000,changes:[],refresh:[],first:"apply",last:"remove"});
  assert.deepEqual([1,2,3,4,5,6].map(n=>dispelName(a(n),spells)),["Magic","Curse","Disease","Poison",undefined,undefined]);
  assert.equal(dispelName(a(1,false),spells),undefined);
  const active=[a(2,true,8),a(4),a(6,true,8),a(1,false)];
  const order=raidEffects(active,1,spells,new Set([8])).debuffs;
  assert.deepEqual(order.map(x=>x.spell),[2,4,6]);
  assert.deepEqual(active.map(x=>x.spell),[2,4,6,1]);
});
test("raid frames separate support, debuffs and cooldowns, ignoring passive buffs",()=>{
  const a=(spell:number,harmful=false,source=1):Aura=>({spell,harmful,start:0,end:5000,changes:[],refresh:[],first:"apply",last:"remove",source});
  const all=[a(2,true,8),a(3,true),a(10901),a(871),a(25894),a(9841),a(5),a(6,false,7),a(7,false,8)];
  const groups=raidEffects(all,1,{
    5:{name:"Major cooldown",cooldown:{categoryMs:0,recoveryMs:60000}},
    6:{name:"External support",durationMs:12000},25894:{name:"Passive",durationMs:1800000}
  },new Set([8]));
  assert.deepEqual(groups.debuffs,[all[0],all[1]]);
  assert.deepEqual(groups.buffs,[all[8],all[7],all[5],all[2]]);
  assert.deepEqual(groups.cooldowns,[all[3],all[6]]);
});
test("report roles are authoritative when unambiguous and split roles need sustained melee evidence",()=>{
  const bosses=[{id:12,name:"A"}],releases:Release[]=[[0,1,7],[1,1,3],[2,1,3],[3,1,3],[4,1,3],[5,11,7]];
  const combat:Combat={units:{12:{releases,auras:[],casts:[]}},names:{},spells:{}};
  for(const role of ["Healer","DPS","Tank"])assert.equal(raidRole(7,[role],bosses,combat).role,role);
  assert.equal(raidRole(3,["Tank","DPS"],bosses,combat).role,"Tank");
  assert.equal(raidRole(7,["Tank","DPS"],bosses,combat).role,undefined);
  assert.equal(raidRole(3,[],bosses,combat).role,undefined);
  assert.equal(raidRole(3,["Healer","DPS"],bosses,combat).role,undefined);
});
test("paging preserves partial rows and wraps on the last page",()=>{
  assert.deepEqual(rosterPage(20,2,228,23,0),{hidden:0,next:0});
  assert.deepEqual(rosterPage(20,2,184,23,0),{hidden:4,next:184});
  assert.deepEqual(rosterPage(20,2,184,23,49),{hidden:4,next:0});
  assert.deepEqual(rosterPage(20,1,166,23,0),{hidden:13,next:161});
  assert.deepEqual(rosterPage(20,1,166,23,161),{hidden:13,next:322});
  assert.deepEqual(rosterPage(20,1,166,23,292),{hidden:13,next:0});
  assert.deepEqual(rosterPage(20,3,67,23,92),{hidden:12,next:0});
});
test("remaining absorbs are measured independently from absorbed damage, clear on death and rewind",()=>{
  const hp={hitPoints:90,maxHitPoints:100};
  const events=[
    {timestamp:10,type:"cast",sourceID:1,resourceActor:1,...hp,absorb:40},
    {timestamp:11,type:"damage",targetID:1,absorbed:9},
    {timestamp:13,type:"heal",targetID:1,targetResources:{...hp,absorb:40}},
    {timestamp:14,type:"damage",targetID:1,resourceActor:2,...hp,absorb:35},
    {timestamp:14,type:"heal",targetID:1,targetResources:hp},
    {timestamp:15,type:"cast",sourceID:1,sourceResources:{...hp,absorb:30}},
    {timestamp:16,type:"death",targetID:1},
    {timestamp:17,type:"resurrect",targetID:1}
  ];
  const stats=buildHud({actors:[{id:1,type:"Player",name:"A"}],events},{id:1,start:0,duration:20});
  const track=stats.actors[0].absorb!;
  assert.deepEqual(atTime(track,17),[16,0]);
  assert.deepEqual(atTime(track,15),[15,30]);
  assert.deepEqual(atTime(track,14),[14,0]);
  assert.deepEqual(atTime(track,13),[13,40]);
  assert.deepEqual(atTime(track,11),[10,40]);
  assert.equal(atTime(track,9),undefined);
});
