import test from "node:test";
import assert from "node:assert/strict";
import {resolveTiming,planKey,activeWindow,type Evidence,type Rule} from "../src/plan-timing.ts";
import {newLayer,priorLayers,readStrategy,setLayerTiming} from "../src/plan-document.ts";
import {emptyRoom,type PlanArena} from "../src/plan-arena.ts";
import {collectArena} from "../tools/plan-arenas.ts";
import {priority,timingOptions} from "../src/hud-timing.ts";
import type {Scene} from "../src/scene.ts";
import {combatIndex} from "../src/hud-combat.ts";
import {indexRaid} from "../src/raid.ts";

const boss={kind:"boss",entry:250079} as const;
const rule:Rule={trigger:{kind:"buff",subject:boss,spell:1268815},title:"Spider Form"};
test("choosing fixed clips attaches a range only to untimed arena drawings",()=>{
  const layer=newLayer("Stack");
  layer.marks.push({note:"Moon",point:[1,2,3],start:0,end:0},{note:"Old",point:[3,4,5],start:0,end:2000});
  setLayerTiming(layer,rule,[300,800]);
  assert.equal(layer.marks[0].end,0);
  setLayerTiming(layer,{title:"Fixed clips",trigger:{kind:"clips"}},[1000,4000]);
  assert.deepEqual(layer.marks.map(m=>[m.start,m.end]),[[1000,4000],[0,2000]]);
});
test("prepared arenas retain portable mechanics without report subjects or a playback clock",()=>{
  const e=data();
  e.stats.actors.push({id:9,name:"PrivateName",deaths:[1000]} as any);
  const c=e.stats.combat;
  c.names[9]="PrivateName";
  c.units[9]={auras:[],casts:[],releases:[[9999,123]]};
  c.spells[123]={name:"Magic"};
  const scene={...e.scene,map:2981,objects:[],version:"1",
    units:[...e.scene.units,{type:"Player",id:9,name:c.names[9],track:{samples:[{x:1,y:2,t:9999}]}}],
    floor:{area:"test",vertices:[[0,0,1],[4,0,1],[0,4,1]],indices:[0,1,2]}} as unknown as Scene;
  const rooms=new Map<number,PlanArena>();
  collectArena(rooms,"test",{...e.raid.chapters[0],title:"Wild King"},scene,e.stats,e.raid,()=>{throw Error("No resources expected");});
  const room=rooms.get(3349)!;
  assert.ok(room.options.some(o=>o.spell===1268815));
  assert.ok(room.options.some(o=>o.spell===123&&o.group==="Raid"));
  assert.doesNotMatch(JSON.stringify(room),/PrivateName|9999|105711|23223/);
  const detached=emptyRoom(room);
  assert.equal(detached.duration,0);
  assert.deepEqual(detached.units,[]);
  assert.deepEqual(detached.origin,[1,2,3]);
  const choices=timingOptions(e,[{mode:"cast",spell:123,actor:9}]).toSorted((a,b)=>priority(a)-priority(b));
  assert.match(choices[0].group,/Pinned/);
  assert.equal(choices[1].rule.trigger.kind,"health");
  assert.equal(choices[2].spell,1268815);
});
function data(id=335){
  const events=[
    {timestamp:23223,type:"applybuff"},{timestamp:30000,type:"applybuffstack",stack:3},
    {timestamp:35000,type:"refreshbuff",stack:3},{timestamp:40000,type:"removebuffstack",stack:1},
    {timestamp:53230,type:"removebuff"},{timestamp:105711,type:"applybuff"},
    {timestamp:135721,type:"removebuff"},
  ].map(e=>({...e,sourceID:id,targetID:id,abilityGameID:1268815}));
  const combat=combatIndex(events,0,401936,{[id]:"Boss"},new Set([id]));
  return {scene:{duration:401936,fight:72,units:[{id,type:"NPC",entry:250079,instance:1}]},
    raid:{chapters:[{id:72,start:11000,duration:401936,encounterID:3349}]},
    stats:{bosses:[{id,name:"Boss",hp:[[0,100,100],[500,69,100],[950,90,100],[1200,68,100],[1400,38,100]]}],
      combat,actors:[]}} as unknown as Evidence;
}

test("one portable aura rule survives a change of report IDs and a seek out and back",()=>{
  for(const id of [335,101]){
    const e=data(id),{windows}=resolveTiming(rule,e);
    assert.deepEqual(windows.map(w=>[w.start,w.end]),[[23223,53230],[105711,135721]]);
    for(const [t,expected] of [[23222,false],[23223,true],[53230,false],[105711,true],[30000,true],[60000,false]] as const)
      assert.equal(activeWindow(windows,t,e.scene.duration),expected);
  }
  assert.ok(!JSON.stringify(rule).includes("335"));
});
test("stack changes and refreshes follow one continuous threshold",()=>{
  assert.equal(rule.trigger.kind,"buff");
  const res=resolveTiming({...rule,trigger:{...rule.trigger,stacks:3}},data());
  assert.deepEqual(res.windows.map(w=>[w.start,w.end]),[[30000,40000]]);
});
test("occurrences and offsets resolve locally and never carry past the wipe",()=>{
  const e=data();e.scene.duration=110000;
  const {windows}=resolveTiming({...rule,lead:3000,tail:1000,occurrence:2},e);
  assert.deepEqual(windows.map(w=>[w.start,w.end]),[[102711,110000]]);
  assert.ok(resolveTiming({...rule,occurrence:3},e).reason);
  e.stats.combat.units[335].auras=[];
  assert.equal(resolveTiming(rule,e).windows.length,0);
});
test("a collapse ends at full restoration and can recur on the same boss",()=>{
  const e=data();
  const r:Rule={trigger:{kind:"health",entry:250079,from:1,to:0},title:"Exposed"};
  e.stats.bosses[0].hp=[[0,1000,1000],[100,8,1000],[125,1,1000],[300,100,1000],[600,1000,1000],[800,1,1000]];
  assert.deepEqual(resolveTiming(r,e).windows.map(w=>[w.start,w.end]),[[100,600],[800,e.scene.duration]]);
});

test("health uses first downward crossings and skips unobservable starts",()=>{
  const e=data();
  const r:Rule={trigger:{kind:"health",entry:250079,from:70,to:40},title:"Burn"};
  assert.deepEqual(resolveTiming(r,e).windows.map(w=>[w.start,w.end]),[[500,1400]]);
  e.stats.bosses[0].hp.shift();assert.ok(resolveTiming(r,e).reason);
});
test("casts stop on interrupts and release-only triggers require a recorded release",()=>{
  const e=data(),u=e.stats.combat.units[335];
  u.casts.push({spell:1,start:100,end:500,outcome:"interrupt"},{spell:1,start:900,end:1400,outcome:"unknown"});
  const trigger={spell:1,subject:boss};
  const {windows}=resolveTiming({trigger:{...trigger,kind:"cast"},title:"Stop"},e);
  assert.deepEqual(windows.map(w=>[w.start,w.end]),[[100,500]]);
  assert.ok(resolveTiming({trigger:{...trigger,kind:"release",duration:5000},title:"Hit"},e).reason);
});
test("death ends at the unit's own return and add intervals use per-instance times",()=>{
  const e=data();
  e.scene.units.push({id:9,type:"Player",deaths:[{start:500,end:1500,returnBy:"resurrect"}]} as any);
  e.stats.actors.push({id:9,name:"Mage"} as any);
  const deaths=resolveTiming({trigger:{kind:"death",subject:{kind:"raid"}},title:"Down"},e);
  assert.deepEqual(deaths.windows.map(w=>[w.start,w.end]),[[500,1500]]);
  e.raid.engagements=[1,2].map(instance=>({id:12,name:"Add",instance,start:12000+instance,end:13500+instance,
    fight:72,first:"summon",last:"death",boss:false}));
  for(const instance of [1,2])e.scene.units.push({id:12,entry:9000,instance,type:"NPC"} as any);
  assert.deepEqual(resolveTiming({title:"Add",trigger:{kind:"add",entry:9000}},e).windows.map(w=>[w.start,w.end]),[[1001,2501],[1002,2502]]);
});
test("encounter scope is shared across pulls, survives file round trip and rejects incompatible maps",()=>{
  const {chapters}=indexRaid({fight:{chapters:[71,72].map(id=>({id,encounterID:3349,startTime:id*100,endTime:id*100+10}))},events:[]});
  assert.equal(planKey(2981,chapters[0]),"forever.plan.v3.2981.3349");
  assert.equal(planKey(2981,chapters[0]),planKey(2981,chapters[1]));
  const layer=newLayer("Rally");
  layer.rule=rule;layer.marks.push({start:200,end:500,point:[1,2,3],note:"Stack",marker:1,radius:5});
  const doc={version:3,name:"Example",map:2981,encounter:3349,layers:[layer]};
  const raw=JSON.stringify(doc);
  assert.deepEqual(readStrategy(raw,2981,3349),doc);
  assert.throws(()=>readStrategy(raw,2982,3349));
  assert.throws(()=>readStrategy(raw,2981,3350));
  assert.throws(()=>readStrategy(raw.replace('"marker":1','"marker":20'),2981,3349));
  assert.equal(priorLayers(JSON.stringify([{name:"Legacy",visible:true,marks:layer.marks}]))[0].rule.trigger.kind,"clips");
});
