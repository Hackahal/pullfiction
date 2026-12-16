import test from "node:test";
import assert from "node:assert/strict";
import {hudSchedule} from "../src/hud-schedule.ts";
import {combatClock,type Aura} from "../src/hud-combat.ts";

test("HUD rates are independent of replay speed and render frequency",()=>{
  for(const fps of [30,60,90,120,144,240]){
    for(const speed of [.25,1,4]){
      const clock=hudSchedule();
      clock.sample(0,0,true);
      const counts={motion:0,health:0,map:0,log:0,statistics:0,panels:0};
      for(let i=1;i<=fps*2;i++){
        const ms=i*1000/fps;
        const pulse=clock.sample(ms,ms*speed,true);
        for(const lane of Object.keys(counts) as (keyof typeof counts)[])if(pulse[lane])counts[lane]++;
      }
      assert.deepEqual(counts,{motion:2*Math.min(60,fps),health:60,map:30,log:25,statistics:10,panels:10});
    }
  }
});

test("camera-only frames refresh the paused map without waking other tools",()=>{
  const clock=hudSchedule();
  assert.ok(clock.sample(0,100,false,true).full);
  let maps=0;
  for(let i=1;i<=120;i++){
    const {map,...others}=clock.sample(i*1000/120,100,false,true);
    if(map)maps++;
    assert.ok(!Object.values(others).some(Boolean));
  }
  assert.equal(maps,15);
  clock.invalidate();
  assert.ok(clock.sample(1001,100,false,true).full);
  assert.ok(clock.sample(1002,200,false,true).full);
  assert.ok(clock.sample(1003,200,false).full);
  assert.ok(clock.sample(1004,200,true,true).full);
  assert.ok(clock.sample(1005,200,false,true).full);
});

test("pause, seek, target invalidation and a resumed clock refresh all HUD consumers",()=>{
  const clock=hudSchedule();
  const full=(now:number,time:number,on=true)=>Object.values(clock.sample(now,time,on)).every(Boolean);
  assert.ok(full(0,100));
  assert.equal(full(1,101),false);
  assert.ok(full(2,50));
  assert.ok(full(3,2000));
  assert.ok(full(4,2000,false));
  assert.ok(full(5,2001,false));
  assert.ok(full(6,2001));
  assert.equal(full(7,2002),false);
  clock.invalidate();
  assert.ok(full(8,2002));
});

test("HUD work is phased, missed periods do not create a burst of catch-up frames",()=>{
  const clock=hudSchedule();
  clock.sample(0,0,true);
  const a=clock.sample(17,17,true);
  assert.ok(a.map&&!a.health);
  const b=clock.sample(34,34,true);
  assert.ok(b.health&&!b.map);
  const c=clock.sample(100,100,true);
  assert.ok(c.statistics&&!c.panels);
  const d=clock.sample(150,150,true);
  assert.ok(!d.statistics&&d.panels);
  const late=clock.sample(2010,200,true);
  assert.ok(late.motion&&late.panels&&late.log);
  assert.ok(!Object.values(clock.sample(2011,201,true)).some(Boolean));
});

test("aura invalidation follows application, stack, refresh, swap, death and rewind",()=>{
  const a:Aura={spell:1,source:1,harmful:true,start:12,end:25,first:"apply",last:"remove",
    changes:[[12,1],[15,2]],refresh:[18]};
  const b:Aura={...a,spell:2,start:25,end:30,changes:[[25,1]],refresh:[],last:"death"};
  const at=combatClock({auras:[a,b],casts:[],releases:[]});
  for(const t of [12,15,18,25,30])assert.notEqual(at.auraVersion(t-1),at.auraVersion(t));
  assert.equal(at.auraVersion(19),at.auraVersion(24));
  assert.deepEqual(at(25).auras,[b]);
  assert.deepEqual(at(30).auras,[]);
  assert.deepEqual(at(14).auras,[a]);
  assert.equal(at.auraVersion(14),at.auraVersion(12));
});
