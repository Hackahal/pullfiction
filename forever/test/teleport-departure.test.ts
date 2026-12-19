import assert from "node:assert/strict";
import test from "node:test";
import {compilePlayer} from "../src/driver.ts";
import {prepareFrame} from "../src/frame.ts";
import type {Unit} from "../src/log.ts";
import type {MotionEvent} from "../src/motion-events.ts";

const point=(t:number,x:number,y=1)=>({t,x,y,facing:0});
const teleport=(start:number,spell=1953):MotionEvent=>({kind:"teleport",start,end:start,spell});

test("a sampled teleport departure holds until the observed arrival, even on a backward seek",()=>{
  const a=point(1000,1,18),b=point(2832,18,1);
  const unit:Unit={type:"Player",id:1,instance:1,entry:0,role:"Mage",
    track:{samples:[a,b,point(3332,21.5)],breaks:[a.t]}};
  const frame=prepareFrame({units:[unit],duration:4000,motion:{1:[teleport(a.t)]},
    floor:{area:"room",vertices:[[0,0,0],[40,0,0],[0,40,0]],indices:[0,1,2]}},{start:0});
  const pose=(t:number)=>{
    const p=frame(t)[0].pose;
    assert.ok(p.kind!=="unknown");
    return p;
  };
  assert.equal(pose(a.t).kind,"observed");
  assert.deepEqual(frame.positionAt(unit,1900),{kind:"unknown",reason:"teleport"});
  const mid=pose(1900);
  for(const p of [pose(a.t+1),mid,pose(b.t-1)]){
    assert.deepEqual([p.x,p.y,p.vx,p.vy,p.motion?.mode,p.continuity],[a.x,a.y,0,0,"idle","held"]);
  }
  assert.deepEqual([pose(b.t).kind,pose(b.t).x,pose(b.t).y],["observed",b.x,b.y]);
  assert.equal(pose(3082).motion?.mode,"run");
  assert.deepEqual(pose(1900),mid);
});

test("only an exact teleport with travel outside the supported run pace cuts the outgoing leg",()=>{
  const track={samples:[point(100,1),point(1600,20)],breaks:[]};
  const jump=teleport(100,29208);
  const at=(events:MotionEvent[])=>compilePlayer(track,events)(850);
  assert.deepEqual(at([jump]),{kind:"unknown",reason:"teleport"});
  assert.equal(at([]).kind,"interpolated");
  assert.deepEqual(at([teleport(99)]),at([]));
  assert.equal(at([{...jump,kind:"charge"}]).kind,"interpolated");
  for(const effect of [
    {kind:"speed",start:0,end:1600,spell:1,multiplier:2},
    {kind:"forced",start:0,end:1600,spell:2},
  ] as const)assert.deepEqual(at([jump,effect]),at([effect]));
});

test("repeated observations and ordinary adjustments before a fast jump remain intact",()=>{
  for(const [dt,dx] of [[7,0],[41,.22],[206,1.11],[681,5.01]]){
    const track={samples:[point(0,1),point(dt,1+dx),point(dt+223,21+dx)],breaks:[]};
    const at=compilePlayer(track,[teleport(0)]);
    assert.deepEqual(at(dt/2),compilePlayer(track)(dt/2));
    assert.equal(at(dt).kind,"observed");
    assert.deepEqual(at(dt+1),{kind:"unknown",reason:"displacement"});
    assert.equal(at(dt+223).kind,"observed");
  }
});

test("an exact departure does not override existing movement or life boundaries",()=>{
  const samples=[point(100,1),point(1600,20)],events=[teleport(100)];
  assert.deepEqual(compilePlayer({samples,breaks:[800]},events)(900),{kind:"unknown",reason:"boundary"});
  assert.deepEqual(compilePlayer({samples,breaks:[],blocked:{100:"prop"}},events)(900),
    {kind:"unknown",reason:"prop"});
  assert.deepEqual(compilePlayer({samples:[point(100,2),...samples],breaks:[]},events)(900),
    {kind:"unknown",reason:"conflict"});
});
