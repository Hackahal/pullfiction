import test from "node:test";
import assert from "node:assert/strict";
import {buildHud,atTime} from "../src/hud-data.ts";
import {combatClock} from "../src/hud-combat.ts";
import {hostileIndex,unitKeys} from "../src/hud-hostiles.ts";
import type {Engagement} from "../src/engagements.ts";
import {arrangePlates} from "../src/plate-layout.ts";

const lives:Engagement[]=[1,2].map(instance=>({fight:4,id:68,instance,name:"Druid",boss:false,
  start:1000,end:5000,first:"combat",last:"last seen"}));

test("distinct enemy identities persist across selection paths without claiming unrelated pets or actors",()=>{
  const names={68:"Druid",190:"Mage"};
  const {enemies,resolve}=hostileIndex([...lives,lives[0],{...lives[0],id:99,name:"Boss",boss:true}],names);
  assert.deepEqual(enemies.map(e=>e.name),["Druid #1","Druid #2","Boss"]);
  assert.deepEqual(enemies.map(e=>e.id),[191,192,99]);
  assert.equal(resolve(68,undefined),191);
  assert.equal(resolve(68,3),0);
  assert.equal(resolve(99,1),99);
  const pick=unitKeys(enemies);
  assert.equal(pick({id:68,instance:2,type:"NPC"}),192);
  assert.equal(pick({id:190,instance:1,type:"Player"}),190);
  assert.equal(pick({id:7,instance:1,type:"Pet"}),0);
  const later=hostileIndex([lives[1]],{68:"Druid"});
  assert.equal(later.resolve(68,1),0);
  assert.equal(later.enemies[0].name,"Druid #2");
});

test("interrupt, aura removal and death affect only the recorded copy, including after rewind",()=>{
  const actors=[{id:68,type:"NPC",name:"Druid"},{id:1,type:"Player",name:"Mage"}];
  const druid={sourceID:68,targetID:1,abilityGameID:99,type:"begincast",timestamp:1100};
  const mage={sourceID:1,targetID:68,abilityGameID:100,type:"applydebuff",timestamp:1200};
  const events=[{...druid,sourceResources:{hitPoints:57,maxHitPoints:100}},
    {...druid,sourceInstance:2,resourceActor:1,hitPoints:42,maxHitPoints:100},
    mage,{...mage,targetInstance:2},
    {...mage,type:"interrupt",timestamp:1500,extraAbilityGameID:99},
    {...mage,type:"removedebuff",timestamp:1650},
    {...druid,type:"cast",timestamp:2100,sourceInstance:2},
    {...mage,type:"death",timestamp:2200,targetInstance:2}];
  const h=buildHud({actors,events,fight:{encounterID:0,name:"Druid"}},{id:4,start:1000,duration:4000},
    ()=>({name:"Spell",castMs:1000}),undefined,lives);
  assert.equal(h.bosses.length,0);
  const [a,b]=h.enemies!;
  const one=combatClock(h.combat.units[a.id]),two=combatClock(h.combat.units[b.id]);
  assert.equal(atTime(a.hp,1500)?.[1],57);
  assert.equal(atTime(b.hp,1500)?.[1],0);
  assert.equal(atTime(b.hp,150)?.[1],42);
  assert.equal(one(200).cast?.outcome,"interrupt");
  assert.equal(one(500).cast,undefined);
  assert.equal(two(500).cast?.outcome,"cast");
  assert.equal(two(500).cast?.target,1);
  assert.deepEqual(h.combat.units[b.id].releases,[[1100,99,1]]);
  assert.equal(one(660).auras.length,0);
  assert.equal(two(1200).auras.length,0);
  assert.equal(two(660).auras[0].last,"death");
  assert.equal(one(210).auras[0].last,"remove");
});

test("crowded plates protect selected and focused actors, avoid UI, and reclaim free space",()=>{
  const items=Array.from({length:25},(_,id)=>({id,x:240,y:180,width:100,height:22,rank:id<2?id:5}));
  const block={left:180,top:118,width:120,height:70};
  const prior=new Map();
  const draw=()=>arrangePlates(items.slice().reverse(),480,320,prior,[block]);
  const boxes=draw();
  assert.deepEqual(boxes.slice(0,2).map(b=>b.id),[0,1]);
  assert.deepEqual(draw(),boxes);
  assert.ok(boxes.length<items.length);
  for(const [i,a] of boxes.entries())for(const b of [block,...boxes.slice(0,i)]){
    assert.ok(a.left+a.width<=b.left||b.left+b.width<=a.left||a.top+a.height<=b.top||b.top+b.height<=a.top);
  }
  const [chosen]=arrangePlates(items,480,320,prior);
  assert.equal(chosen.left,190);
  assert.equal(chosen.top,158);
});

import {keyFor,lifetimeTrack,trackLives} from "../src/hud-channels.ts";
test("one lifetime row never picks up a different spawn or another pull",()=>{
  const {enemies}=hostileIndex(lives,{68:"Druid"});
  const all=[...lives,{...lives[1],fight:8}];
  const row=lifetimeTrack(enemies[1]);
  assert.deepEqual(trackLives(row,all,4,enemies),[lives[1]]);
  assert.deepEqual(trackLives(row,all,4,[]),[]);
  assert.notEqual(keyFor(row),keyFor(lifetimeTrack(enemies[0])));
  assert.deepEqual(trackLives({mode:"trash",enemy:"Druid"},all,4,enemies),all);
});

test("hover expansion keeps the previously visible plate under the cursor",()=>{
  const prior=new Map([[2,{dx:0,dy:52}]]);
  const [box]=arrangePlates([{id:2,x:250,y:180,width:148,height:22,rank:2,hold:{x:240,y:225}}],500,400,prior);
  assert.ok(box.top<=225&&box.top+box.height>=225);
});
