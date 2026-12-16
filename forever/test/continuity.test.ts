import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareFrame} from "../src/frame.ts";
import type {Unit} from "../src/log.ts";
import type {Floor} from "../src/ground.ts";
import type {Engagement} from "../src/engagements.ts";
import type {MotionEvent} from "../src/motion-events.ts";

const sample=(t:number,x:number)=>({t,x,y:1,facing:0});
const unit=(type:Unit["type"]="Player"):Unit=>({
  id:9,instance:2,entry:0,type,role:"Mage",
  track:{samples:[sample(1000,1),sample(5000,15)],breaks:[]}
});
const floor:Floor={area:"room",vertices:[[0,0,0],[40,0,0],[0,40,0]],indices:[0,1,2]};
const life:Engagement={fight:7,id:9,instance:2,name:"Guard",boss:false,
  start:11000,end:16000,first:"combat",last:"last seen"};
function replay(u:Unit,engagements:Engagement[]=[],events:MotionEvent[]=[]){
  const scene={units:[u],duration:10000,fight:7,floor,motion:{9:events}};
  const frame=prepareFrame(scene,{start:10000,engagements});
  function pose(t:number){
    const p=frame(t)[0].pose;
    assert.ok(p.kind!=="unknown","missing at "+t);
    return p;
  }
  return {frame,pose,hidden:(t:number)=>frame(t)[0].pose.kind==="unknown"};
}

test("draw a player for the full pull, keeping evidence queries independent and seeks deterministic",()=>{
  const player=unit(),{pose,frame,hidden}=replay(player);
  const mid=pose(3000);
  assert.equal(mid.continuity,"inferred");
  assert.equal(mid.motion?.evidence,"uncertain");
  assert.equal(mid.motion?.forward,1);
  assert.equal(mid.vx,7);
  assert.equal(mid.x,8);
  assert.deepEqual(frame.positionAt(player,3000),{kind:"unknown",reason:"sparse"});
  assert.equal(frame.motionAt(player,3000),undefined);
  assert.deepEqual(frame.displayMotionAt(player,3000),mid.motion);
  assert.equal(pose(10000).x,15);
  assert.equal(pose(0).x,1);
  assert.equal(pose(5000).kind,"observed");
  assert.ok(hidden(-1)&&hidden(10001));
  for(let t=0;t<=10000;t+=10)pose(t);
  assert.deepEqual(pose(3000),mid);
});

test("hold through blocked travel and unsupported samples, blink only at its event",()=>{
  const p=unit();
  p.track={...p.track,blocked:{1000:"prop"}};
  assert.equal(replay(p).pose(3000).x,1);
  const {pose}=replay(unit(),[],[{kind:"teleport",spell:1953,start:3500,end:3500}]);
  assert.equal(pose(3499).x,1);
  assert.equal(pose(3500).x,15);
  p.track={samples:[sample(100,50),sample(200,2),sample(300,80)],breaks:[]};
  const held=replay(p);
  assert.equal(held.pose(0).x,2);
  assert.equal(held.pose(300).x,2);
  p.track={samples:[sample(100,50)],breaks:[]};
  assert.ok(replay(p).hidden(50));
});

test("death with no unique anchor stays down through a gap until the logged resurrection",()=>{
  const p=unit();
  p.track={samples:[sample(100,2),sample(200,4),sample(200,5),sample(6000,9)],breaks:[300,5000]};
  p.deaths=[{start:300,end:5000,returnBy:"resurrect"}];
  const {pose}=replay(p);
  assert.equal(pose(4999).deadSince,300);
  assert.equal(pose(300).x,2);
  assert.equal(pose(300).motion,undefined);
  assert.equal(pose(5000).deadSince,undefined);
  assert.equal(pose(5000).motion?.mode,"idle");
  assert.equal(pose(6000).x,9);
});

test("trash fades up before engagement and stays through conflicts and last combat, scoped to its spawn",()=>{
  const mob=unit("NPC");
  mob.track={samples:[sample(3000,6),sample(3500,7),sample(3500,8),sample(4800,9)],breaks:[]};
  const {hidden,pose}=replay(mob,[{...life,fight:8,start:10000},{...life,instance:3,start:10000},
    {...life,start:12000}]);
  assert.ok(hidden(1350));
  assert.equal(pose(1675).opacity,.5);
  assert.equal(pose(2000).opacity,undefined);
  assert.equal(pose(3500).x,6);
  assert.equal(pose(6000).x,9);
  assert.equal(pose(6325).opacity,.5);
  assert.ok(hidden(6650));
  assert.equal(pose(1675).opacity,.5);
});

test("no early summons or extended stationary lifetimes, corpses remain visible",()=>{
  const mob=unit("NPC");
  mob.track={samples:[sample(2400,6)],breaks:[2000,3000]};
  mob.deaths=[{start:3000,end:10001,anchor:mob.track.samples[0]}];
  const {hidden,pose}=replay(mob,[{...life,first:"summon",start:12000,last:"death",end:13000}]);
  assert.ok(hidden(1999));
  assert.equal(pose(2160).opacity,.5);
  assert.equal(pose(10000).deadSince,3000);
  assert.equal(pose(10000).opacity,undefined);
  const fixed=unit("NPC");
  fixed.track={samples:[sample(2400,6)],breaks:[],
    stationary:{start:2000,begin:2300,cast:2400,end:4000,spell:3,summon:4}};
  const at=replay(fixed);
  assert.ok(at.hidden(1999)&&at.hidden(4000));
  assert.equal(at.pose(2400).kind,"observed");
});
