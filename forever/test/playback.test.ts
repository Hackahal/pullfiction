import test from "node:test";
import assert from "node:assert/strict";
import {parseTime,loopTime,stepRecord} from "../src/playback.ts";
import {nearestCombat} from "../src/hud-encounters.ts";
import type {Chapter} from "../src/raid.ts";

test("exact playback input supports pull and report clocks without accepting ambiguous values",()=>{
  assert.equal(parseTime("26.079"),26079);
  assert.equal(parseTime(" 01:04.2 "),64200);
  assert.equal(parseTime("03:07:04.01"),11224010);
  assert.equal(parseTime("240:00"),14400000);
  assert.equal(parseTime("0"),0);
  for(const s of ["","-2","3:64","1:60:02","5.02:03","1.0001","2:","NaN","0:1:2:3","e2"])assert.equal(parseTime(s),undefined);
});

test("loop cut never plays the end and preserves sub-millisecond overshoot at all speeds",()=>{
  const range=[33990,39137] as const;
  assert.equal(loopTime(39137,range),33990);
  assert.equal(loopTime(39137.75,range),33990.75);
  assert.equal(loopTime(39137+5147*2+9,range),33999);
  assert.equal(loopTime(0,range),33990);
  for(const speed of [.25,.5,1,1.5,2]){
    let t=33990;
    for(let i=0;i<10000;i++){
      t=loopTime(t+16.25*speed,range);
      assert.ok(t>=range[0]&&t<range[1]);
    }
    assert.equal(t,range[0]+(162500*speed)%(range[1]-range[0]));
  }
  assert.throws(()=>loopTime(1,[2,2]));
});

test("step through simultaneous records in source order without a fake frame between them",()=>{
  const rows=[1001,1003,1003,1003,1004].map(timestamp=>({timestamp,type:"cast"}));
  assert.equal(stepRecord(rows,1002.99,1),1);
  assert.equal(stepRecord(rows,1003,1,1),2);
  assert.equal(stepRecord(rows,1003,1,2),3);
  assert.equal(stepRecord(rows,1003,-1,3),2);
  assert.equal(stepRecord(rows,1003,1),4);
  assert.equal(stepRecord(rows,1003,-1),0);
  assert.equal(stepRecord(rows,1004,-1,1),3);
  assert.equal(stepRecord(rows,1001,-1),-1);
  assert.equal(stepRecord(rows,1004,1),rows.length);
});

test("report gaps respect unplayable pulls and keep exact end points",()=>{
  const chapters:Chapter[]=[{id:1,start:100,duration:230,kind:"Kill",title:"A"},
    {id:2,start:370,duration:250,kind:"Trash",title:"B",reason:"No track"},
    {id:3,start:680,duration:90,kind:"Kill",title:"C"}];
  assert.deepEqual(nearestCombat(chapters,370),{chapter:chapters[0],local:230});
  assert.deepEqual(nearestCombat(chapters,620),{chapter:chapters[2],local:0});
  assert.deepEqual(nearestCombat(chapters,770),{chapter:chapters[2],local:90});
});
