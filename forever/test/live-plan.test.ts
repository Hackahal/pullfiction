import test from "node:test";
import assert from "node:assert/strict";
import {liveCalls} from "../src/live-plan.ts";
import {cueSpans,mechanicClip,recordedSpans} from "../src/plan-steps.ts";
import {newLayer} from "../src/plan-document.ts";
import {resolveTiming,type Evidence} from "../src/plan-timing.ts";
import {loopTime} from "../src/playback.ts";

const layers=["Spread","Run out","Independent"].map(name=>({...newLayer(name),rule:{
  title:name,trigger:{kind:"debuff" as const,subject:{kind:"raid" as const},spell:32}
}}));
const steps=layers.slice(0,2).map((layer,i)=>({title:layer.name,instruction:"",cue:i,layers:[i]}));

test("live review seeks backwards and restores the underlying call without hiding unrelated annotations",()=>{
  const plan=liveCalls(steps,layers,new Map([
    [layers[0],[{start:2300,end:32000}]],
    [layers[1],[{start:6200,end:7000},{start:11400,end:12100}]]
  ]),33000);
  assert.equal(plan.at(12100)?.step,steps[0]);
  const second=plan.at(6200)!;
  assert.equal(second.step,steps[1]);
  assert.equal(plan.include(second,layers[0]),false);
  assert.equal(plan.include(second,layers[1]),true);
  assert.equal(plan.include(second,layers[2]),true);
  assert.equal(plan.at(7000)?.step,steps[0]);
  assert.equal(plan.at(0),undefined);
  assert.equal(plan.next(6200)?.start,11400);
  assert.equal(plan.previous(6200)?.start,2300);
  assert.equal(plan.previous(0),undefined);
  assert.equal(plan.at(33000),undefined);
  assert.equal(liveCalls(steps,layers,new Map(),10000).count,0);
});

test("a step that includes a second timed mechanic keeps its own call through the overlap",()=>{
  const joint={...steps[0],layers:[0,1]};
  const plan=liveCalls([joint,steps[1]],layers,new Map([
    [layers[0],[{start:100,end:500}]], [layers[1],[{start:250,end:600}]]
  ]),1000);
  assert.equal(plan.at(250)?.step,joint);
  assert.equal(plan.next(100),undefined);
  assert.equal(plan.previous(300)?.start,100);
  assert.equal(plan.include(plan.at(300)!,layers[1]),true);
  assert.equal(plan.at(500)?.step,steps[1]);
  assert.equal(plan.at(600),undefined);
});

test("a teaching cue used as a follow-up survives an intervening tank call",()=>{
  const plan=liveCalls([{...steps[0],layers:[0,1],through:1},steps[1],
    {title:"Taunt",instruction:"",cue:2,layers:[2]}],layers,new Map([
    [layers[0],[{start:0,end:500}]], [layers[1],[{start:500,end:2000}]], [layers[2],[{start:700,end:950}]]
  ]),3000);
  assert.equal(plan.at(750)?.layer,layers[2]);
  assert.ok(plan.include(plan.at(750)!,layers[1]));
  assert.equal(plan.at(950)?.layer,layers[1]);
});

test("overlapping Fixates remain selectable and a batch of simultaneous carriers stays together",()=>{
  const windows=[{start:151101,end:167432},{start:158854,end:180292},{start:158855,end:182632},{start:166937,end:184161}];
  const spans=cueSpans(layers[0],windows,401937);
  assert.deepEqual(spans.map(s=>s.start),[151101,158854,166937]);
  assert.equal(spans[1].end,182632);
});

test("mechanic playback wraps after the outcome, bounded by the recording, without modifying the cue",()=>{
  const span={start:7511,end:7793};
  const loop=mechanicClip(span,12000);
  assert.ok(loop[0]<span.start&&loop[1]>span.end);
  assert.equal(loopTime(loop[1],loop),loop[0]);
  assert.equal(loopTime(loop[1]+span.start-loop[0],loop),span.start);
  assert.deepEqual(span,{start:7511,end:7793});
  assert.deepEqual(mechanicClip({start:0,end:100},101),[0,101]);
  assert.ok(mechanicClip({start:188966,end:203972},400000)[1]>203972);
});

test("staggered hits from one release share a replay but retain individual timers",()=>{
  const player=(start:number,end:number)=>({auras:[{spell:32,harmful:true,start,end,changes:[],last:"remove"}]});
  const e={scene:{duration:20000},stats:{bosses:[{id:1}],actors:[2,3,4,5].map(id=>({id})),
    combat:{names:{2:"A",3:"B",4:"C",5:"D"},units:{
      1:{casts:[],releases:[[1000,32],[3000,32]]},2:player(1200,8000),3:player(2600,9000),
      4:player(3100,6000),5:player(7500,12500)
    }}}} as unknown as Evidence;
  const {windows}=resolveTiming(layers[0].rule,e);
  assert.deepEqual(windows.map(w=>w.start),[1200,2600,3100,7500]);
  const spans=recordedSpans(layers[0],windows,e.scene.duration,e.stats);
  assert.deepEqual(spans.map(s=>[s.start,s.end,s.bearers]),[[1200,9000,"A, B"],[3100,6000,"C"],[7500,12500,"D"]]);
});

test("the walkthrough reports cast release before the drawing's tail ends",()=>{
  const layer=newLayer("Roar");
  layer.rule={title:"Bellowing Roar",trigger:{kind:"cast",spell:22686,subject:{kind:"boss",entry:10184}},lead:2500,tail:3500};
  const windows=[{start:284696,end:292203,release:288703,note:"Released"}];
  const [span]=recordedSpans(layer,windows,350000,{} as Parameters<typeof recordedSpans>[3]);
  assert.equal(span.releasedAt,288703);
  assert.equal(span.end,292203);
});

test("replaying a tank handoff includes the real cast and the recipient on that attempt",()=>{
  const stats={bosses:[{id:1}],combat:{names:{2:"Tank A",3:"Tank B"},units:{1:{casts:[
    {spell:32,start:12538,end:15546,outcome:"cast"},{spell:32,start:29590,end:32590,outcome:"cast"}
  ]}}}} as unknown as Parameters<typeof recordedSpans>[3];
  const windows=[{start:15546,end:45552,actor:2},{start:32591,end:62591,actor:3}];
  const spans=recordedSpans(layers[0],windows,70000,stats);
  assert.deepEqual(spans.map(s=>[s.castStart,s.bearers]),[[12538,"Tank A"],[29590,"Tank B"]]);
  assert.ok(mechanicClip(spans[1],70000)[0]<29590);
  assert.equal(mechanicClip(spans[1],70000)[1],32591+15000);
  const timed=newLayer("Tank bleed");
  timed.rule=layers[0].rule;
  timed.marks.push({point:[0,0,0],start:0,end:0,note:"Bleed",anchor:{kind:"affected",timer:true}});
  const tracked=recordedSpans(timed,windows,70000,stats);
  assert.equal(mechanicClip(tracked[1],70000)[1],62591+3500);
});
