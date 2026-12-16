import test from "node:test";
import assert from "node:assert/strict";
import {timeView,zoomAt,resizeOverview,followTime,snapBoundary,wheelScale} from "../src/timeline-view.ts";
import {layoutWaves,waveHit} from "../src/timeline-waves.ts";
import {matchingTracks,type TrackChoice} from "../src/timeline-picker.ts";
import type {Engagement} from "../src/engagements.ts";

test("zoom keeps the hovered time fixed at every intermediate scale",()=>{
  const view={left:30000,span:80000};
  for(const x of [0,.28,.7,1]){
    for(const scale of [.5,.8,1.1,1.2]){
      const next=zoomAt(view,x,view.span*scale,180000);
      assert.ok(Math.abs((view.left+view.span*x)-(next.left+next.span*x))<1e-8);
    }
  }
  assert.deepEqual(timeView(-1,500,700),{left:0,span:700});
  assert.deepEqual(timeView(9000,2000,10000),{left:8000,span:2000});
  assert.equal(wheelScale({deltaY:3,deltaMode:1}),wheelScale({deltaY:48,deltaMode:0}));
  assert.ok(wheelScale({deltaY:800,deltaMode:0})<1.3);
});

test("resize overview keeps the opposite edge fixed and cannot invert a selection",()=>{
  const view={left:5000,span:5000};
  assert.deepEqual(resizeOverview(view,"left",-6000,30000),{left:0,span:10000});
  assert.deepEqual(resizeOverview(view,"right",40000,30000),{left:5000,span:25000});
  assert.deepEqual(resizeOverview(view,"left",6000,30000),{left:9000,span:1000});
  assert.deepEqual(resizeOverview(view,"right",-6000,30000),{left:5000,span:1000});
});
test("follow holds until 70 percent, then moves with the playhead",()=>{
  const v={left:10000,span:20000};
  assert.deepEqual(followTime(v,23999,60000),v);
  assert.equal(followTime(v,24001,60000).left,v.left+1);
  assert.equal(followTime(v,25000,60000).left,v.left+1000);
  assert.equal(snapBoundary(1000,[900,980,1100],40),980);
  assert.equal(snapBoundary(1000,[900,980,1100],10),1000);
});
test("zooming past a trash death leaves surviving clips at their original coordinates",()=>{
  const mob=(instance:number,start:number,end:number):Engagement=>({
    fight:56,id:7,name:"Treant",boss:false,instance,start,end,first:"summon",last:"death"
  });
  const a=mob(1,10,30),b=mob(2,20,90),c=mob(3,40,60),d=mob(4,120,150);
  const waves=layoutWaves([a,b,c,d],46);
  assert.equal(waves.length,2);
  assert.deepEqual(waves[0].counts.map(c=>c.active),[1,2,1,2,1,0]);
  assert.equal(waves[0].peak,2);
  const bottom=waves[0].clips[1].y+2;
  for(const t of [25,35,55,80]){
    assert.equal(waveHit(waves,t,bottom,1).m,b);
  }
  assert.equal(waveHit(waves,55,waves[0].clips[0].y+2,1).m,c);
  assert.deepEqual(waveHit(waves,55,2,1).group,[a,b,c]);
  assert.equal(waveHit(waves,140,20,1).m,d);
});
test("track search finds a boss, ability, kind or ID from the same field",()=>{
  const list:TrackChoice[]=[
    {name:"Hurricane",group:"Elder Sendariel · Casts",ch:{mode:"cast",spell:77}},
    {name:"Hurricane",group:"Another boss · Buffs",ch:{mode:"buff",spell:78}},
    {name:"Treant",group:"Individual enemies",ch:{mode:"trash",enemy:"Treant"}}
  ];
  assert.deepEqual(matchingTracks(list,"hurr Elder"),[list[0]]);
  assert.deepEqual(matchingTracks(list,"78"),[list[1]]);
  assert.deepEqual(matchingTracks(list,"trea"),[list[2]]);
  assert.deepEqual(matchingTracks(list,"casts"),[list[0]]);
});
