import test from "node:test";
import assert from "node:assert/strict";
import {TimingSeries} from "../src/frame-monitor.ts";

test("the frame chart keeps the worst hitch in each column and ages samples by wall time",()=>{
  const series=new TimingSeries(),columns=new Float32Array(60);
  series.add(1000,90);series.add(1001,4);series.add(1300,6);
  const stats=series.read(1450,columns);
  assert.equal(columns[55],90);
  assert.equal(columns[58],6);
  assert.equal(stats.peak,90);
  assert.equal(stats.p99,90);
  assert.equal(series.read(2050,columns).fps,1000/6);
  assert.equal(series.read(2300,columns).fps,0);
  assert.equal(series.read(7300,columns).count,0);
  assert.ok(columns.every(v=>v===0));
});

test("p99 and peak distinguish one dropped frame from sustained slow frames",()=>{
  const series=new TimingSeries(),columns=new Float32Array(320);
  for(let i=1;i<=99;i++)series.add(i*8,8);
  series.add(842,50);
  series.add(843,-1);series.add(844,NaN);series.add(Infinity,1);
  assert.deepEqual(series.read(850,columns),{count:100,average:8.42,p99:8,peak:50,fps:100000/842});
});

test("frame samples wrap without resurrecting stale spikes and reset on reopening",()=>{
  const series=new TimingSeries(),columns=new Float32Array(320);
  series.add(0,200);
  for(let i=1;i<=9000;i++)series.add(i/2,1);
  const stats=series.read(4500,columns);
  assert.equal(stats.count,8192);
  assert.equal(stats.peak,1);
  series.clear();
  assert.deepEqual(series.read(4500,columns),{fps:0,count:0,average:0,peak:0,p99:0});
});
