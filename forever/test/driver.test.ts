import test from "node:test";
import assert from "node:assert/strict";
import { compilePlayer, velocity } from "../src/driver.ts";
import { compileTrack, type Pose } from "../src/track.ts";

const p=(t:number,x:number,y=0,facing=0)=>({t,x,y,facing});
const at=(sample:Pose)=>{
  assert.ok(sample.kind!=="unknown");
  return sample;
};
function near(a:number,b:number) { assert.ok(Math.abs(a-b)<1e-8, a+" != "+b); }

test("normalized world-space input uses the walk and backward caps",()=>{
  assert.deepEqual(velocity(0,{forward:1,left:0},7),{x:7,y:0});
  assert.equal(velocity(0,{forward:-1,left:0},7).x,-4.5);
  assert.equal(velocity(0,{forward:-1,left:0},7,true).x,-2.5);
  for(const left of [-1,1] as const) {
    const v=velocity(2.4,{forward:1,left},7);
    near(Math.hypot(v.x,v.y),7);
  }
  assert.equal(velocity(Math.PI/2,{forward:0,left:1},7).x,-7);
});

test("press, release and hold position instead of slowing down over a long gap",()=>{
  const move=compilePlayer({samples:[p(0,0),p(400,0),p(1400,0,1.4),p(1900,0,1.4)],breaks:[]});
  assert.equal(at(move(740)).motion?.mode,"idle");
  const middle=at(move(900));
  near(middle.vy,7);
  near(middle.y,.7);
  near(middle.motion!.yards,.7);
  assert.equal(middle.motion?.left,1);
  assert.equal(middle.facing,0);
  assert.equal(at(move(1020)).motion?.mode,"idle");
  assert.equal(at(move(1020)).y,1.4);
  assert.deepEqual(move(900),middle);
});

test("inferred corner uses two normalized inputs with steady aim",()=>{
  const move=compilePlayer({samples:[p(0,0),p(500,3.5),p(1500,7,3.5),p(2000,7,7)],breaks:[]});
  near(at(move(1000)).x,7);
  near(at(move(1000)).y,0);
  near(at(move(1250)).vy,7);
  assert.equal(at(move(750)).motion?.forward,1);
  assert.equal(at(move(1250)).motion?.left,1);
  near(at(move(1250)).motion!.yards,8.75);
});

test("a held forward key follows the integral of a yaw turn",()=>{
  const r=7/(Math.PI/2);
  const move=compilePlayer({samples:[p(0,0),p(1000,r,r,Math.PI/2)],breaks:[]});
  const mid=at(move(500));
  near(mid.x,r*Math.sin(Math.PI/4));
  near(mid.y,r*(1-Math.cos(Math.PI/4)));
  near(mid.facing!,Math.PI/4);
  near(Math.hypot(mid.vx,mid.vy),7);
  assert.equal(mid.motion?.forward,1);
});

test("releasing a strafe carries the leg angle into idle and through a brief restart",()=>{
  const samples=[p(0,0),p(400,0,2.8),p(430,0,2.8),p(830,2.8,2.8),p(1130,2.8,2.8)];
  const move=compilePlayer({samples,breaks:[]});
  const offset=at(move(400)).motion!.twist;
  assert.ok(offset>1.55 && offset<=Math.PI/2);
  near(at(move(420)).motion!.twist,offset-.02*8*Math.PI);
  near(at(move(430)).motion!.twist,offset-.03*8*Math.PI);
  near(at(move(940)).motion!.twist,0);
  assert.deepEqual(at(move(440)).motion!.phase,{gait:"run",start:430});
  assert.deepEqual(at(move(410)).motion!.phase,{gait:"stand",start:400});
  near(at(move(400)).motion!.twist,offset);
  near(at(compilePlayer({samples,breaks:[430]})(430)).motion!.twist,0);
});

test("standing aim leads the feet until the release sweep",()=>{
  const move=compilePlayer({samples:[p(0,0),p(600,0,0,Math.PI*.75),p(900,0,0,Math.PI*.75)],breaks:[]});
  const mid=at(move(300));
  near(mid.facing!+mid.motion!.twist,0);
  near(at(move(600)).motion!.twist,-Math.PI/2);
  near(at(move(675)).motion!.twist,0);
});

test("backpedal diagonals mirror the leg offset and preserve facing",()=>{
  const move=compilePlayer({samples:[p(0,0),p(1000,-4.5/Math.SQRT2,4.5/Math.SQRT2)],breaks:[]});
  const pose=at(move(800));
  assert.equal(pose.motion?.mode,"backpedal");
  assert.equal(pose.motion?.left,1);
  assert.ok(Math.abs(pose.motion!.twist+Math.PI/4)<.001);
  near(pose.facing!,0);
});

test("a charge starts at its cast, ends at ordinary motion and cannot cross a life boundary",()=>{
  const samples=[p(0,0),p(500,3.5),p(700,9),p(940,15.5),p(1040,16.2)];
  const cast={kind:"charge" as const, spell:123,start:500,end:500};
  const move=compilePlayer({samples,breaks:[]},[cast]);
  assert.equal(at(move(499)).motion?.mode,"run");
  for (const t of [501,650,750,939]) {
    const pose=at(move(t));
    assert.equal(pose.motion?.mode,"charge");
    assert.equal(pose.motion?.forward,0);
  }
  assert.equal(at(move(941)).motion?.mode,"run");
  assert.equal(compilePlayer({samples,breaks:[600]},[cast])(650).kind,"unknown");
  assert.equal(compilePlayer({samples,breaks:[]})(650).kind,"unknown");
});

test("teleport boundaries, root release and speed evidence are independent of geometry",()=>{
  const track={samples:[p(0,0),p(1000,3.5)],breaks:[]};
  const root=compilePlayer(track,[{kind:"root",spell:1,start:0,end:500}]);
  assert.equal(at(root(450)).motion?.mode,"root");
  assert.equal(at(root(450)).x,0);
  near(at(root(750)).vx,7);
  const sprint=compilePlayer(track,[{kind:"speed",spell:3,start:0,end:1000,multiplier:1.7}]);
  near(at(sprint(500)).vx,11.9);
  assert.deepEqual(compilePlayer(track,[{kind:"teleport",spell:2,start:120,end:120}])(900),
    {kind:"unknown",reason:"teleport"});
});

test("a late charge timestamp cannot turn a 6.51 yard span into a 465 yard/s launch",()=>{
  const samples=[p(0,0),p(299,6.51)];
  const move=compilePlayer({samples,breaks:[]},[{kind:"charge",start:285,end:285,spell:16979}]);
  near(at(move(292)).vx,6.51/.299);
  assert.equal(at(move(285)).motion?.evidence,"uncertain");
  assert.equal(at(move(286)).motion?.mode,"charge");
  assert.equal(at(move(5)).motion?.forward,0);
});

test("a chain of rapid facing-aligned NPC samples can explain a burst, never an isolated leap",()=>{
  const samples=[p(0,0),p(100,4),p(200,8),p(300,12)];
  const track={samples,breaks:[]};
  assert.equal(at(compileTrack(track,true)(150)).burst,true);
  assert.equal(compilePlayer(track)(150).kind,"unknown");
  assert.equal(compileTrack({samples,breaks:[200]},true)(150).kind,"unknown");
  assert.equal(compileTrack({samples:samples.slice(0,2),breaks:[]},true)(75).kind,"unknown");
});
