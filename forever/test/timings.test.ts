import test from "node:test";
import assert from "node:assert/strict";
import type {WebGLRenderer} from "three";
import {timings} from "../src/timings.ts";

function timer(trace=true){
  const settings={available:false,disjoint:false,created:0,deleted:0};
  const gl={
    QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,
    getExtension:()=>({GPU_DISJOINT_EXT:3,TIME_ELAPSED_EXT:4}),
    getParameter:()=>settings.disjoint,
    getQueryParameter:(q:number,p:number)=>{
      if(p===1)return settings.available;
      assert.ok(settings.available&&!settings.disjoint);
      return q*1e6;
    },
    createQuery:()=>++settings.created,
    beginQuery(){},endQuery(){},deleteQuery(){settings.deleted++;}
  };
  const render={calls:0,triangles:60};
  const t=timings({getContext:()=>gl,info:{render}} as unknown as WebGLRenderer,trace);
  function frame(n:number){
    render.calls=200+n;
    const at=performance.now();
    t.begin();
    t.end(at-9,at-6,at-5,at-1,n,1);
  }
  return {settings,t,frame};
}

test("GPU results arriving together keep the draw count and clock of their own interval",()=>{
  const {settings,t,frame}=timer();
  frame(1);frame(2);t.markSlow();frame(3);
  assert.match(t.detail(),/202 draws · GPU unavailable/);
  settings.available=true;
  frame(4);
  assert.match(t.detail(),/202 draws · GPU 2.0 ms · GPU P99 3.0 ms \(3 samples\)/);
  t.clear();
  assert.equal(settings.created,settings.deleted);
  assert.doesNotMatch(t.detail(),/Interval start/);
});

test("disjoint query intervals stay unknown and a pending queue never blocks",()=>{
  const {settings,t,frame}=timer();
  for(let i=1;i<=9;i++)frame(i);
  assert.equal(settings.created,5);
  t.markSlow();
  settings.disjoint=true;
  frame(10);
  assert.equal(settings.deleted,5);
  settings.disjoint=false;
  settings.available=true;
  frame(11);
  assert.match(t.detail(),/209 draws · GPU unavailable · GPU P99 6.0 ms \(1 samples\)/);
});

test("normal stats keep the one-in-eight sampling rate",()=>{
  const {settings,t,frame}=timer(false);
  settings.available=true;
  for(let i=1;i<=16;i++)frame(i);
  t.markSlow();
  assert.equal(settings.created,2);
  assert.doesNotMatch(t.detail(),/Interval start/);
});
