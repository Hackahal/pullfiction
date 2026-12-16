import test from "node:test";
import assert from "node:assert/strict";
import {graphHits,graphSlice,graphPoints,graphRange,graphAverage,peakColumns} from "../src/combat-graph.ts";
import type {Evidence} from "../src/evidence.ts";

const data:Evidence={fight:1,start:1000,duration:10000,owners:{9:2},players:{1:true,2:true},events:[
  {type:"damage",timestamp:1000,amount:10,sourceID:1,targetID:4,abilityGameID:40},
  {type:"damage",timestamp:5000,amount:45,sourceID:9,targetID:4,abilityGameID:41},
  {type:"damage",timestamp:6000,amount:100,sourceID:2,targetID:4,targetInstance:2,abilityGameID:42},
  {type:"damage",timestamp:6000,amount:25,sourceID:2,targetID:4,targetInstance:2,abilityGameID:42},
  {type:"damage",timestamp:6000,amount:15,sourceID:1,targetID:4,targetInstance:2,abilityGameID:40},
  {type:"damage",timestamp:7000,amount:70,sourceID:4,sourceInstance:2,targetID:1,abilityGameID:3,absorbed:50},
  {type:"absorbed",timestamp:7000,amount:50,sourceID:2,targetID:1,abilityGameID:4},
  {type:"heal",timestamp:7500,amount:81,overheal:90,sourceID:2,targetID:1,abilityGameID:5},
  {type:"damage",timestamp:11000,amount:60,sourceID:2,targetID:4,abilityGameID:42}
]};
const raid=graphHits(data,"damage");
test("raid, player, target instance and ability totals agree, including pets and both endpoints",()=>{
  const pull=graphSlice(raid,[0,10000],0,"");
  assert.equal(pull.series.total,255);
  assert.deepEqual(pull.rows.map(r=>[r.id,r.series.total]),[[2,230],[1,25]]);
  assert.deepEqual(graphSlice(raid,[4000,5000],2,"").rows.map(r=>[r.id,r.series.total]),[[42,125],[41,45]]);
  const second=graphSlice(raid,[4000,5000],2,"4/2");
  assert.equal(second.series.total,125);
  assert.equal(graphAverage(second.series.total,[4000,5000]),125);
  assert.equal(graphAverage(3,[2,2]),0);
  assert.equal(graphSlice(raid,[5001,6000],0,"").series.total,0);
});
test("zoom preserves rolling DPS while cumulative totals restart at the selection",()=>{
  const full=graphSlice(raid,[0,10000],0,"").series;
  const zoom=graphSlice(raid,[5000,10000],0,"").series;
  assert.equal(zoom.at(5000),140);
  assert.equal(zoom.total,200);
  assert.equal(zoom.rate(5000,5000),37);
  assert.equal(zoom.rate(9000,5000),28);
  assert.equal(zoom.rate(10000,5000),12);
  for(const time of [5000,5600,8999,9000,10000])assert.equal(full.rate(time,5000),zoom.rate(time,5000));
  const curve=graphPoints(zoom,[5000,10000],"rate",5000,500);
  assert.equal(curve.peak,37);
  assert.deepEqual(curve.points[0],[0,37]);
  assert.deepEqual(curve.points.at(-1),[500,12]);
  assert.deepEqual(graphPoints(zoom,[5000,10000],"total",5000,500).points.at(-1),[500,200]);
});
test("the largest hit in a crowded column is the one displayed and inspected",()=>{
  const series=graphSlice(raid,[4000,10000],0,"").series;
  const peaks=peakColumns(series,[4000,10000],2);
  assert.deepEqual(peaks.map(h=>h?.value),[100,60]);
  assert.equal(peaks[0]?.event.timestamp,6000);
  assert.equal(graphPoints(series,[4000,10000],"hits",5000,2).peak,100);
  assert.equal(series.nearest(3999)?.value,45);
});
test("incoming damage uses the attacker and healing credits shields once",()=>{
  assert.equal(graphHits(data,"taken")[0].other,"4/2");
  assert.equal(graphHits(data,"taken")[0].value,70);
  assert.deepEqual(graphHits(data,"healing").map(h=>h.value),[50,81]);
  assert.equal(graphHits(data,"overheal")[0].value,90);
  assert.equal(graphHits(data,"shields")[0].value,50);
  assert.deepEqual(graphRange(12000,-10,10000),[0,10000]);
});
