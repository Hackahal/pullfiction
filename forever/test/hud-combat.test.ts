import test from "node:test";
import assert from "node:assert/strict";
import {castProgress,combatClock,combatIndex} from "../src/hud-combat.ts";
import {constrain,freePosition,placeTools} from "../src/hud-workspace.ts";
import {atTime} from "../src/hud-data.ts";

const e=(t:number,type:string,sourceID=1,targetID=2,abilityGameID=123)=>
  ({timestamp:1000+t,type,sourceID,targetID,abilityGameID});
const make=(events:ReturnType<typeof e>[])=>combatIndex(events,1000,25000,{1:"Caster",2:"Tank"},
  new Set([1,2]),()=>({name:"Test",castMs:2000,icon:435}));
test("combat clocks preserve aura applications, stack observations and source across random seeks",()=>{
  const data=make([
    e(30,"applydebuff"),e(35,"applydebuff",3),
    Object.assign(e(40,"applydebuffstack"),{stack:3}),
    e(45,"refreshdebuff"),e(75,"removedebuffstack"),
    e(1100,"removedebuff"),e(1170,"death",0,2,0),e(2300,"applybuff"),
  ]);
  const at=combatClock(JSON.parse(JSON.stringify(data.units[2])));
  assert.equal(at(29).auras.length,0);
  assert.equal(at(1170).auras.length,0);
  assert.equal(at(1100).auras[0].source,3);
  assert.equal(at(1100).auras.length,1);
  assert.equal(at(35).auras.length,2);
  assert.equal(at(2300).auras[0].last,"unknown");
  assert.equal(at(25000).auras[0].harmful,false);
  const a=at(999).auras[0];
  assert.deepEqual(a.refresh,[45]);
  assert.equal(atTime(a.changes,75)?.[1],2);
  assert.equal(atTime(a.changes,45)?.[1],3);
  assert.equal(atTime(a.changes,39)?.[1],1);
  const seek=at(40);at(2400);at(10);
  assert.deepEqual(at(40),seek);
});
test("the fast cast clock follows every replay frame, pause, rewind and interrupted end",()=>{
  const data=make([e(100,"begincast"),Object.assign(e(1100,"interrupt",2,1,7),{extraAbilityGameID:123})]);
  const clock=combatClock(data.units[1]);
  for(const time of [100,116.667,133.333,400,400,900,1099.9,250]){
    const cast=clock.castAt(time)!;
    assert.equal(cast,clock(time).cast);
    assert.equal(castProgress(cast,time),(time-100)/1000);
  }
  assert.equal(clock.castAt(1100),undefined);
  assert.equal(clock.castAt(99.9),undefined);
});
test("floating tools stay reachable on smaller screens and when expanded",()=>{
  assert.deepEqual(constrain({x:2440,y:1080},300,200,1280,720),{x:980,y:520});
  assert.deepEqual(constrain({x:-10,y:15},300,200,1280,720),{x:0,y:15});
  assert.deepEqual(constrain({x:150,y:128},1400,850,1280,720),{x:0,y:0});
});
test("untouched windows keep a free default or settle beside existing tools away from the header",()=>{
  const box={x:1329,y:58,w:386,h:395};
  const obstacles=[{x:0,y:830,w:1920,h:250},{x:1723,y:58,w:185,h:185}];
  assert.deepEqual(freePosition(box,obstacles,1920,1080),{x:1329,y:58});
  for(let i=0;i<4;i++){
    const pos=freePosition(box,obstacles,1920,1080);
    assert.ok(pos.y>=52&&pos.y+box.h<=1080&&pos.x>=0&&pos.x+box.w<=1920);
    assert.ok(obstacles.every(r=>pos.x+box.w<=r.x||pos.x>=r.x+r.w||pos.y+box.h<=r.y||pos.y>=r.y+r.h));
    obstacles.push({...box,...pos});
  }
});
test("three independent investigations fit side by side even when the first is centered",()=>{
  const windows=[{x:432,y:74,w:410,h:394},{x:280,y:82,w:394,h:386},{x:616,y:140,w:420,h:326}];
  const fixed=[{x:8,y:476,w:1264,h:244,weight:6},{x:16,y:58,w:260,h:240},{x:1116,y:58,w:148,h:148}];
  const results=placeTools(windows,fixed,1280,720).sort((a,b)=>a.x-b.x);
  for(const [i,r] of results.entries()){
    assert.ok(r.y>=52&&r.y+r.h<=476&&r.x>=0&&r.x+r.w<=1280);
    if(i)assert.ok(r.x>=results[i-1].x+results[i-1].w);
  }
});
test("short combat tools share a column when two tall tables need the remaining space",()=>{
  for(const [w,h,bottom] of [[1280,720,476],[1024,690,446]]){
    const width=Math.floor(w/3-12);
    const windows=[{x:width+16,y:166,w:width,h:154},{x:w-200-width,y:190,w:width,h:190},
      {x:250,y:64,w:width,h:bottom-74},{x:w-205-width,y:64,w:width,h:bottom-94}];
    const fixed=[{x:8,y:bottom,w:w-16,h:h-bottom,weight:6},{x:16,y:58,w:260,h:240},{x:w-164,y:58,w:148,h:148}];
    const results=placeTools(windows,fixed,w,h);
    for(const [i,r] of results.entries()){
      assert.ok(r.y>=52&&r.y+r.h<=bottom&&r.x>=0&&r.x+r.w<=w);
      assert.ok(results.slice(0,i).every(p=>p.x+p.w<=r.x||r.x+r.w<=p.x||p.y+p.h<=r.y||r.y+r.h<=p.y));
    }
  }
});
test("cast bars stop on a matching interrupt or death, instant releases never create fake progress",()=>{
  const data=make([
    e(5,"cast"),e(50,"begincast"),
    Object.assign(e(113,"interrupt",2,1,7),{extraAbilityGameID:99}),
    Object.assign(e(158,"interrupt",2,1,7),{extraAbilityGameID:123}),
    e(210,"begincast"),e(2000,"cast"),e(3000,"begincast"),e(4220,"death",2,1,0),
    e(5000,"begincast"),
  ]);
  const at=combatClock(data.units[1]);
  assert.equal(at(5).cast,undefined);
  assert.equal(at(158).cast,undefined);
  assert.equal(at(157).cast?.by,2);
  assert.equal(at(157).cast?.outcome,"interrupt");
  assert.equal(at(1999).cast?.outcome,"cast");
  assert.equal(at(2000).cast,undefined);
  assert.equal(at(4220).cast,undefined);
  assert.equal(at(4219).cast?.outcome,"death");
  assert.equal(at(5100).cast?.outcome,"unknown");
  assert.equal(at(7000).cast,undefined);
  assert.deepEqual(data.units[1].releases,[[5,123,2],[2000,123,2]]);
});
test("adjacent forms at the same timestamp do not overlap or carry between chapters",()=>{
  const at=combatClock(make([e(0,"applybuff"),e(999,"removebuff"),e(999,"applybuff",1,2,456)]).units[2]);
  assert.deepEqual(at(999).auras.map(a=>a.spell),[456]);
  assert.deepEqual(at(998).auras.map(a=>a.spell),[123]);
  assert.equal(combatClock(make([]).units[2])(1000).auras.length,0);
});
