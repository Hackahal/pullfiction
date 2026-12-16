import test from "node:test";
import assert from "node:assert/strict";
import {restoreEncounterBoss,type HudData} from "../src/hud-data.ts";
import { adjustClip } from "../src/hud-plan.ts";
import { assignRows, engagements, reportLives } from "../src/engagements.ts";
import { nearestCombat, reportClock } from "../src/hud-encounters.ts";
import { amountIn } from "../src/hud-raid.ts";
import { timecode } from "../src/hud-track.ts";

test("moving an edit preserves length and trimming cannot cross the other edge",()=>{
  assert.deepEqual(adjustClip([3000,6000],-4000,"move",10000),[0,3000]);
  assert.deepEqual(adjustClip([3000,6000],5200,"move",10000),[7000,10000]);
  assert.deepEqual(adjustClip([3000,6000],5500,"start",10000),[5750,6000]);
  assert.deepEqual(adjustClip([3000,6000],-6500,"end",10000),[3000,3250]);
  assert.deepEqual(adjustClip([3000,6000],-500,"end",10000),[3000,5500]);
});

test("period boundaries include events from both endpoints and preserve original totals",()=>{
  const data:[number,number][]=[[0,10],[100,20],[200,50],[400,70]];
  assert.equal(amountIn(data,[0,0]),10);
  assert.equal(amountIn(data,[100,200]),40);
  assert.equal(amountIn(data,[101,199]),0);
  assert.equal(amountIn(data,[0,500]),70);
  assert.equal(timecode(32124),"00:32.124");
  assert.equal(timecode(6900123),"115:00.123");
});

const chapter={id:1,title:"A",kind:"Kill" as const,start:100,duration:2000};
const enemies=[{id:7,type:"NPC",name:"A",subType:"Boss"},{id:8,type:"NPC",name:"B"}];
const events=[
  {timestamp:105,type:"cast",sourceID:7,targetID:1},
  {timestamp:115,type:"damage",sourceID:1,targetID:8,targetInstance:2},
  {timestamp:180,type:"damage",sourceID:1,targetID:8,targetInstance:1},
  {timestamp:205,type:"death",targetID:8,targetInstance:1},
  {timestamp:200,type:"damage",sourceID:8,sourceInstance:2,targetID:1},
  {timestamp:300,type:"removedebuff",targetID:8,targetInstance:1},
  {timestamp:400,type:"damage",sourceID:8,sourceInstance:3,targetID:1},
  {timestamp:600,type:"damage",targetID:8,targetInstance:3,resourceActor:2,hitPoints:0,maxHitPoints:100},
  {timestamp:650,type:"damage",sourceID:1,targetID:8,targetInstance:4,fake:true},
  {timestamp:750,type:"damage",sourceID:1,targetID:8,targetInstance:5,fight:2},
  {timestamp:850,type:"damage",sourceID:1,targetID:9},
];
const raw={fight:{enemyNPCs:enemies},actors:[...enemies,{id:9,type:"NPC"}],events};
test("an encounter boss with friendly combat records remains reviewable even when the enemy list is empty",()=>{
  const friendly={...raw,fight:{enemyNPCs:[]},events:events.map(e=>({...e,sourceIsFriendly:true}))};
  const pull={...chapter,encounterID:3348,kind:"Wipe" as const};
  assert.deepEqual(engagements(friendly,pull).map(m=>[m.id,m.start,m.last]),[[7,105,"wipe"]]);
  assert.deepEqual(engagements(friendly,{...pull,title:"Other"}),[]);
  assert.deepEqual(engagements(friendly,{...pull,kind:"Trash"}),[]);
  assert.deepEqual(engagements({...friendly,events:[]},pull),[]);
});
test("a named hostile and its tagged boss partner both own encounter cues on old and new imports",()=>{
  const pull={...chapter,encounterID:3340};
  const pair=[{...enemies[0],subType:"NPC"},{...enemies[1],subType:"Boss"}];
  const data={...raw,actors:pair,events:events.slice(0,2)};
  assert.deepEqual(engagements(data,pull).map(m=>m.boss),[true,true]);
  assert.deepEqual(engagements(data,{...pull,kind:"Trash"}).map(m=>m.boss),[false,true]);
  const named={id:7,actor:7,instance:1,name:"A",boss:false,hp:[[0,100,100]]};
  const stats={bosses:[{id:8,name:"B",hp:[]}],enemies:[named]} as unknown as HudData;
  restoreEncounterBoss(stats,{...pull,kind:"Trash"});
  assert.equal(named.boss,false);
  restoreEncounterBoss(stats,pull);
  restoreEncounterBoss(stats,pull);
  assert.deepEqual(stats.bosses.map(b=>b.id),[8,7]);
  assert.equal(named.boss,true);
  assert.equal(stats.bosses[1].hp,named.hp);
});
test("engagements retain identical enemies, timestamps, distinct evidence and concurrent rows",()=>{
  const spans=engagements(raw,chapter);
  assert.deepEqual(spans.map(x=>[x.id,x.instance,x.start,x.end,x.last]),[
    [7,1,105,2100,"kill"],[8,2,115,200,"last seen"],[8,1,180,205,"death"],[8,3,400,600,"lethal hit"]]);
  assert.deepEqual(assignRows(spans.filter(x=>!x.boss)).map(x=>x.lane),[0,1,0]);
});
test("tiny death tails join the exact preceding instance without consuming a fresh pull",()=>{
  const spans=engagements(raw,chapter);
  const tail={...chapter,kind:"Trash" as const,id:2,start:2101,duration:13,reason:"No track"};
  const death=engagements({...raw,events:[{timestamp:2114,type:"death",targetID:7}]},tail);
  const result=reportLives([chapter,tail],[...spans,...death]);
  assert.equal(result.length,4);assert.equal(result[0].end,2114);assert.equal(result[0].last,"death");
  assert.equal(spans[0].end,2100);
  assert.equal(reportLives([chapter,{...tail,reason:undefined}],[...spans,...death]).length,5);
});
test("report navigation preserves downtime and seeks to the nearest playable boundary",()=>{
  const chapters=[chapter,{...chapter,id:2,start:5000,reason:"No data"},{...chapter,id:3,start:8000}];
  assert.equal(reportClock(15785036),"04:23:05");
  assert.equal(nearestCombat(chapters,3700)?.local,2000);
  assert.equal(nearestCombat(chapters,6800)?.chapter.id,3);
  assert.equal(nearestCombat(chapters,8015)?.local,15);
});
