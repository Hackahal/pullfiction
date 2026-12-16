import assert from "node:assert/strict";
import test from "node:test";
import { flightPredictions } from "../tools/check-flight-predictions.ts";

const source={product:"wowf",buildKey:"a".repeat(32)};
const missile={speed:10,visuals:[{id:30,difficulty:0,conditions:[0]}]};
const spells={source,spells:{10:missile,11:missile},visuals:{30:{hasMissile:true}}};
const motion={...source,targets:{10:[{index:0,a:6,b:0,chain:0}],11:[{index:0,a:6,b:0,chain:3}]}};
function event(type:string,at:number,spell=10) {
  return {timestamp:1000+at,type,abilityGameID:spell,sourceID:1,targetID:2,
    sourceResources:{x:100,y:100},targetResources:{x:100,y:1100}};
}
function predict(...events:unknown[]) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:11000},
    actors:[{id:1,type:"Player"},{id:2,type:"NPC"}],events};
  return flightPredictions(raw,spells,undefined,motion);
}

test("the held-out label changes the error, never the estimate for a fixed position track",()=>{
  const run=(delay:number)=>predict(event("damage",4000+delay),event("cast",4000),event("resourcechange",5300));
  const early=run(800),late=run(1200);
  assert.equal(early.summary.biasMs,200);
  assert.equal(late.summary.biasMs,-200);
  assert.equal(early.isolated.predicted,1);
  assert.equal(late.bySpell[10].p95Ms,200);
  assert.equal(early.summary.within100ms,0);
  assert.equal(late.summary.within250ms,1);
});

test("a missing position leaves the eligible pair in the denominator without a fabricated error",()=>{
  const masked=(type:string,t:number)=>({...event(type,t),targetResources:undefined});
  const {summary}=predict(masked("cast",400),masked("heal",1200));
  assert.equal(summary.paired,1);
  assert.equal(summary.predicted,0);
  assert.equal(summary.missing,1);
  assert.equal(summary.coveragePct,0);
  assert.equal(summary.maeMs,null);
});

test("a run of overlapping launches, duplicate results and ties cannot yield spurious pairs",()=>{
  const {summary}=predict(event("cast",10),event("cast",20),event("damage",30),event("cast",40),
    event("damage",50),event("damage",60),event("cast",100),event("damage",110),event("damage",120),
    event("cast",200),event("damage",200));
  assert.equal(summary.paired,0);
});

test("match explicit instances and exclude chains, ticks, fake hits and misses",()=>{
  const {summary}=predict(event("cast",400),{...event("damage",510),targetInstance:2},
    event("cast",800,11),event("damage",1800,11),event("cast",2100),{...event("damage",2400),hitType:7},
    event("cast",3200),{...event("damage",3210),tick:true},{...event("damage",3400),isFake:true},
    event("damage",4200));
  assert.equal(summary.paired,1);
  assert.equal(summary.predicted,1);
  assert.equal(summary.maeMs,0);
});
