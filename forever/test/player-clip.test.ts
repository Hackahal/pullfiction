import test from "node:test";
import assert from "node:assert/strict";
import { playerClip } from "../src/player-clip.ts";
import { animationWindow, type Cue } from "../src/cues.ts";
import { prepareFrame } from "../src/frame.ts";
import type { Unit } from "../src/log.ts";

const sequences = [0,5,16].map(id => ({
  id, variation:0, speed:id===5 ? 7 : 0, duration:500, blendMs:150,
}));

function fixture(cues: Cue[] = [], breaks: number[] = []) {
  const samples = [[0,0],[300,2.1],[350,2.1],[750,4.9],[950,6.3]]
    .map(([t,x]) => ({t,x,y:0,facing:0}));
  const unit: Unit = {id:1, instance:1, type:"Player", role:"", entry:0, track:{samples,breaks}};
  const { motionAt } = prepareFrame({units:[unit],floor:{area:"",indices:[],vertices:[]}});
  return (time:number, origin=0) => playerClip(unit,sequences,1,cues,motionAt,origin,
    motionAt(unit,time)!,animationWindow(cues,time,sequences),time);
}

test("a brief stop interrupts a run without resetting the body to a fully standing pose",()=>{
  const at=fixture();
  const resumed=at(360);
  assert.equal(resumed.id,5);
  assert.equal(resumed.previous?.id,0);
  assert.equal(resumed.previous?.age,10);
  assert.equal(resumed.previous?.previous?.id,5);
  assert.ok(Math.abs(resumed.previous!.previous!.age-50)<.002);
  assert.equal(at(650).previous,undefined);
  assert.deepEqual(at(360),resumed);
  assert.deepEqual(fixture()(360),resumed);
  assert.equal(at(360,350).previous,undefined);
  assert.equal(fixture([], [350])(360).previous,undefined);
});

test("a moving attack keeps the leg clock while the interrupted transition blends",()=>{
  const at=fixture([{id:1,instance:1,kind:"melee",t:380,spell:0,estimated:true,animations:[16]}]);
  const pose=at(420);
  assert.equal(pose.id,5);
  assert.equal(pose.upper?.id,16);
  assert.equal(pose.previous?.id,5);
  assert.equal(pose.previous?.elapsed,pose.elapsed);
  assert.equal(pose.previous?.previous?.id,0);
  assert.equal(pose.previous?.previous?.previous?.id,5);
  assert.equal(at(900).upper,undefined);
  assert.equal(at(900).previous?.upper?.id,16);
});

test("an interrupted upper-body action fades off the continuing stride without crossing death",()=>{
  const begin:Cue={id:1,instance:1,kind:"begin",t:420,spell:21,estimated:false,
    initial:[16],animations:[5],end:900};
  const cancel:Cue={...begin,kind:"interrupt",initial:undefined,animations:[],t:630};
  const at=fixture([begin,cancel]);
  const pose=at(650);
  assert.equal(pose.upper,undefined);
  assert.equal(pose.previous?.upper?.id,16);
  assert.equal(pose.previous?.age,20);
  assert.equal(pose.previous?.elapsed,pose.elapsed);
  assert.equal(at(780).previous,undefined);
  assert.deepEqual(at(650),pose);
  assert.equal(fixture([begin,{...cancel,kind:"stop"}])(650).previous,undefined);
});
