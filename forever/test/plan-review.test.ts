import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Mark,type Strategy} from "../src/plan-document.ts";
import {reviewContext,reviewKey,readReview,setPositionChecks,layerReview,checkSummary,rosterSuggestions,tolerance,nearestOccurrence,reviewPriority} from "../src/plan-review.ts";
import {reportRoles,type Raid} from "../src/raid.ts";
import {combatIndex} from "../src/hud-combat.ts";
import {prepareFrame} from "../src/frame.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Unit} from "../src/log.ts";
import {capturePositions,formationMarks,beginMove} from "../src/plan-formation.ts";
import {anchorResolver,atCenter,densityStyle} from "../src/plan-anchor.ts";
import {resolveTiming} from "../src/plan-timing.ts";

function fixture(){
  const units:Unit[]=[1,2].map(id=>({id,instance:1,type:"Player",role:"Mage",entry:0,track:{
    samples:[0,1000,4000,5000].map(t=>({x:id===1?3:6,y:4,t,facing:0})),breaks:[]
  }}));
  units[1].deaths=[{start:500,end:3900,returnBy:"resurrect",anchor:units[1].track.samples[0]}];
  const scene={fight:1,duration:5000,units};
  const raid:Raid={initial:1,recording:"recording-A",chapters:[{id:1,title:"Boss",kind:"Kill",start:0,duration:5000,encounterID:123}]};
  const frame=prepareFrame({units,floor:{area:"arena",vertices:[[0,0,0],[20,0,0],[0,20,0]],indices:[0,1,2]}});
  const combat=combatIndex([],0,5000,{1:"Amy",2:"Bo"},new Set([1,2]));
  const stats={actors:[{id:1,name:"Amy"},{id:2,name:"Bo"}],bosses:[],combat} as unknown as HudData;
  const layer=newLayer("Star");
  layer.rule={title:"Clips",trigger:{kind:"clips"}};
  const mark:Mark={note:"Stand",start:0,end:5000,point:[0,0,42],radius:5,assignment:{who:{kind:"raid"},check:"start"}};
  layer.marks.push(mark);
  const bindings=new Map<string,string[]>();
  const e={scene,stats,raid},at=frame.positionAt;
  const check=reviewContext(e,at,bindings);
  return {layer,mark,check,raid,bindings,combat,e,at};
}
test("raid density uses living neighbors on a boss buff and survives portable plan round trips",()=>{
  const {e,layer,at,mark}=fixture();
  const resolve=anchorResolver(e,at);
  const a={kind:"density" as const};
  layer.rule={title:"Metamorphosis",trigger:{kind:"buff",spell:1291019,subject:{kind:"boss",entry:250081}}};
  mark.anchor=a;mark.radius=10;delete mark.assignment;
  const raw=()=>JSON.stringify({name:"Spread",version:3,map:2981,encounter:3339,layers:[layer]});
  assert.deepEqual(readStrategy(raw(),2981,3339).layers[0].marks[0].anchor,a);
  const centers=(t:number)=>resolve.current(a,t,layer,[{start:0,end:5000,actor:99}]);
  assert.deepEqual(centers(0).map(c=>c.id),[1,2]);
  assert.equal(resolve.nearby(centers(0)[0],0,3),1);
  assert.equal(resolve.nearby(centers(0)[0],0,2.99),0);
  assert.deepEqual(centers(1000).map(c=>c.id),[1]);
  assert.equal(resolve.nearby(centers(1000)[0],1000,10),0);
  assert.equal(resolve.nearby(centers(4000)[0],4000,10),1);
  const missing=anchorResolver(e,(u,t)=>u.id===2?undefined:at(u,t));
  assert.equal(missing.nearby(centers(0)[0],0,10),undefined);
  assert.deepEqual([0,1,2,3,4,5,19,undefined].map(n=>densityStyle(n).color),
    ["#55edac","#ffe06e","#ffe06e","#ff973e","#ff973e","#ff5058","#ff5058","#b2bdcc"]);
  mark.radius=0;
  assert.throws(()=>readStrategy(raw(),2981,3339));
});

test("a range check ignores self and corpses, includes other marked players and tracks individual expiry",()=>{
  const {e,layer,at}=fixture();
  const resolve=anchorResolver(e,at);
  const a={kind:"affected" as const,range:true as const};
  layer.rule={title:"Wrath",trigger:{kind:"debuff",spell:8,subject:{kind:"raid"}}};
  const spans=[{start:0,end:4100,actor:1},{start:0,end:4200,actor:2}];
  const [first,second]=resolve.current(a,0,layer,spans);
  assert.deepEqual([first.expires,second.expires],[4100,4200]);
  assert.equal(resolve.clearance(first,0,3),"near");
  assert.equal(resolve.clearance(first,0,2.99),"clear");
  assert.equal(resolve.clearance(first,1000,10),"clear");
  assert.equal(resolve.clearance(first,4000,10),"near");
  const missing=anchorResolver(e,(u,t)=>u.id===2?undefined:at(u,t));
  assert.equal(missing.clearance(first,0,10),"unknown");
  assert.equal(resolve.current(a,4150,layer,spans).length,1);
});
test("timed aura markers follow stacks backwards and use actual removal instead of layer duration",()=>{
  const {e,layer,at}=fixture();
  const resolve=anchorResolver(e,at);
  const aura:typeof e.stats.combat.units[1]["auras"][number]={spell:90,source:3,harmful:true,start:50,end:450,
    first:"apply",last:"remove",changes:[[50,1],[200,2],[300,3]],refresh:[]};
  e.stats.combat.units[1].auras.push(aura);
  layer.rule={title:"Bleed",trigger:{kind:"debuff",spell:90,subject:{kind:"raid"}}};
  const get=(t:number)=>resolve.current({kind:"affected",timer:true},t,layer,[{actor:1,start:0,end:500}])[0];
  assert.deepEqual([0,50,299,300,450,200].map(t=>get(t).stacks),[undefined,1,2,3,undefined,2]);
  assert.equal(get(199).expires,450);
  assert.equal(get(450).expires,undefined);
  aura.last="unknown";
  assert.equal(get(199).expires,undefined);
});
test("the affected-player timer belongs to the selected hostile application, even at the same timestamp",()=>{
  const {e,layer,at}=fixture();
  e.stats.bosses.push({id:3,name:"Boss",hp:[]});
  for(const [source,end] of [[1,200],[3,450]])e.stats.combat.units[1].auras.push({
    spell:90,source,harmful:true,start:50,end,first:"apply",last:"remove",changes:[[50,source]],refresh:[]
  });
  e.stats.combat.units[1].auras.push({spell:90,source:3,harmful:true,start:500,end:800,
    first:"apply",last:"remove",changes:[[500,2]],refresh:[]});
  layer.rule={title:"Bleed",trigger:{kind:"debuff",spell:90,subject:{kind:"raid"},hostileOnly:true},tail:100};
  const windows=resolveTiming(layer.rule,e).windows;
  const centers=anchorResolver(e,at);
  const get=(t:number)=>centers.current({kind:"affected",timer:true},t,layer,windows)[0];
  assert.equal(windows.length,2);
  assert.equal(get(100).expires,450);
  assert.equal(get(100).stacks,3);
  assert.equal(get(451).expires,undefined);
  assert.equal(get(510).expires,800);
  assert.equal(get(100).expires,450);
});
test("spell countdown shows the deadline, never the future dispel, and rewinds across refreshes",()=>{
  const {e,layer,at,combat}=fixture();
  const resolve=anchorResolver(e,at);
  const a:typeof combat.units[1]["auras"][number]={spell:90,source:3,harmful:true,start:50,end:450,
    first:"apply",last:"remove",dispelled:"exact",changes:[[50,1],[200,1]],refresh:[200]};
  combat.units[1].auras.push(a);
  layer.rule={title:"Curse",trigger:{kind:"debuff",spell:90,subject:{kind:"raid"}}};
  const get=(t:number)=>resolve.current({kind:"affected",timer:"duration"},t,layer,[{actor:1,start:50,end:450}])[0];
  assert.equal(get(60).expires,undefined);
  combat.spells[90]={name:"Curse",durationMs:10000};
  assert.deepEqual([50,199,200,449,450,100].map(t=>get(t).expires),[10050,10050,10200,10200,undefined,10050]);
  assert.equal(get(450).point,undefined);
  a.first="stack";
  assert.equal(get(100).expires,undefined);
  assert.equal(get(250).expires,10200);
});
test("a simultaneous debuff on the same player gets dispel priority only until removal",()=>{
  const {e,layer,at}=fixture();
  const resolve=anchorResolver(e,at);
  const aura={spell:91,start:200,end:400,harmful:true};
  e.stats.combat.units[1].auras.push(aura as typeof e.stats.combat.units[1]["auras"][number]);
  layer.rule={title:"Roots",trigger:{kind:"debuff",spell:90,subject:{kind:"raid"}}};
  const spans=[1,2].map(actor=>({start:0,end:500,actor}));
  for(const time of [199,200,399,400,320]){
    const list=resolve.current({kind:"affected",dispelFirstWith:91},time,layer,spans);
    assert.deepEqual(list.map(c=>c.priority),[time>=200&&time<400,false]);
  }
});
test("an inward arrow follows the target at the tip",()=>{
  const {mark}=fixture();
  const m=atCenter({...mark,anchor:{kind:"boss",entry:90,tip:true},to:[3,3,0]},[9,8,7],()=>0)!;
  assert.deepEqual(m.point,mark.point);
  assert.deepEqual(m.to,[9,8,7]);
});
test("a moving destination checks the recorded center and never rewards following yourself",()=>{
  const {mark,layer,check}=fixture();
  mark.anchor={kind:"player",name:"Amy"};
  const [a,b]=check(layer,mark)[0].readings;
  assert.match(a.reason!,/independent/);
  assert.equal(b.position?.distance,3);
  assert.equal(b.position?.inside,true);
  assert.deepEqual(mark.point,[0,0,42]);
  mark.anchor={kind:"player",name:"Unknown"};
  assert.match(check(layer,mark)[0].readings[0].reason!,/Absent/);
});

test("aura bearers deduplicate by identity, not time, and end checks retain their original target",()=>{
  const {mark,layer,e,at,check}=fixture(),resolve=anchorResolver(e,at);
  mark.anchor={kind:"affected"};
  layer.rule={title:"Burn",trigger:{kind:"debuff",spell:8,subject:{kind:"raid"}}};
  const windows=[{start:0,end:200,actor:1},{start:0,end:100,actor:2},{start:10,end:150,actor:1}];
  for(const t of [50,120,50]){
    const observed=resolve.current(mark.anchor,t,layer,windows);
    assert.deepEqual(observed.map(c=>c.id),t===50?[1,2]:[1]);
  }
  mark.assignment={who:{kind:"player",name:"Amy"},check:"end"};
  const r=check(layer,mark,{windows:[windows[1]]})[0].readings[0];
  assert.equal(r.center?.id,2);
  assert.equal(r.position?.distance,3);
  assert.equal(r.position?.kind,"interpolated");
});

test("anchor movement preserves direction, samples terrain and keeps unsupported vertices out",()=>{
  const m:Mark={note:"Kite",start:0,end:0,point:[0,0,5],shape:{kind:"route",points:[[1,0,5],[2,1,6]]}};
  const shifted=atCenter(m,[12,15,0],x=>x/2);
  assert.deepEqual(shifted?.shape?.points,[[13,15,6.5],[14,16,7]]);
  assert.equal(atCenter(m,[12,15,0],x=>x>13?undefined:0),undefined);
  assert.deepEqual(m.shape?.points,[[1,0,5],[2,1,6]]);
});

test("formations only copy live supported positions and class slots leave out identities",()=>{
  const {e,at}=fixture();
  e.stats.actors.forEach(p=>p.role="Mage");
  assert.equal(capturePositions(e,at,2000).missing,1);
  const {spots,dead}=capturePositions(e,at,750);
  assert.equal(dead,1);assert.equal(spots.length,1);
  assert.equal(formationMarks(spots,true)[0].assignment?.who.kind,"player");
  const anonymous=formationMarks(spots,false);
  assert.doesNotMatch(JSON.stringify(anonymous),/Amy|Bo/);
  assert.equal(anonymous[0].estimated,true);
  assert.deepEqual(anonymous[0].assignment?.who,{kind:"slot",name:"Mage 1"});
  const later=formationMarks(capturePositions(e,at,4000).spots,false);
  assert.equal(later.length,2);
  assert.equal(later[0].estimated,false);
  assert.deepEqual(later[1].assignment?.who,{kind:"slot",name:"Mage 2"});
});
test("group translation keeps spacing, terrain height and arrow vectors without partial updates",()=>{
  const {mark}=fixture(),arrow:Mark={...mark,point:[2,3,7],to:[4,4,0]};
  const group=beginMove([mark,arrow],(x,y)=>x>10?undefined:x+y);
  assert.ok(group.move(3,4));
  assert.ok(group.move(4,4));
  assert.deepEqual(mark.point,[4,4,8]);assert.deepEqual(arrow.point,[6,7,13]);assert.deepEqual(arrow.to,[8,8,16]);
  assert.equal(group.move(7,1),false);
  assert.deepEqual(mark.point,[4,4,8]);assert.deepEqual(arrow.to,[8,8,16]);
  group.restore();assert.deepEqual(mark.point,[0,0,42]);assert.deepEqual(arrow.to,[4,4,0]);
});

test("position checks distinguish horizontal measurements, reconstruction, death, resurrection and gaps in any seek order",()=>{
  const {mark,layer,check}=fixture();
  const at=(t:number)=>{mark.start=t;return check(layer,mark)[0].readings;};
  assert.equal(at(0)[0].position?.inside,true);
  assert.equal(at(0)[1].position?.inside,false);
  assert.equal(at(1000)[0].position?.distance,5);
  assert.equal(at(1000)[0].position?.kind,"observed");
  assert.match(at(2000)[0].reason!,/sparse/);
  assert.equal(at(4000)[1].position?.kind,"observed");
  assert.match(at(750)[1].reason!,/Dead/);
  assert.deepEqual(at(750)[0].position?.between,[0,1000]);
  assert.equal(at(750)[0].position?.kind,"interpolated");
  delete mark.assignment!.check;
  assert.ok(at(0).every(r=>!r.position));
});
test("cast offsets never change release evidence and interruptions cannot pass",()=>{
  const {mark,layer,check,combat}=fixture();
  mark.assignment={who:{kind:"player",name:"Amy"},check:"release"};
  layer.rule={title:"Blast",lead:100,tail:400,trigger:{kind:"cast",spell:9,subject:{kind:"player",name:"Amy"}}};
  combat.units[1].casts.push({start:200,end:500,spell:9,outcome:"interrupt"},{start:700,end:1000,spell:9,outcome:"cast"});
  const [stop,release]=check(layer,mark);
  assert.equal(stop.reason,"No release");assert.equal(stop.readings.length,0);
  assert.equal(release.time,1000);assert.equal(release.readings[0].position?.kind,"observed");
  mark.to=[2,2,2];
  assert.match(check(layer,mark)[0].reason!,/destination ring/);
});
test("two simultaneous aura bearers resolve separately and a missing removal does not become an end check",()=>{
  const {mark,layer,check,combat}=fixture();
  layer.rule={title:"Brand",trigger:{kind:"debuff",subject:{kind:"raid"},spell:9}};
  for(const id of [1,2])combat.units[id].auras.push({start:0,end:id===1?1000:5001,first:"apply",last:id===1?"remove":"unknown",
    changes:[[0,1]],refresh:[],source:10,spell:9,harmful:true});
  mark.assignment={who:{kind:"affected"},check:"start"};
  assert.deepEqual(check(layer,mark).map(c=>c.readings.map(r=>r.id)),[[1],[2]]);
  mark.assignment.check="end";
  const [closed,open]=check(layer,mark);
  assert.equal(closed.time,1000);
  assert.equal(open.reason,"End unobserved");
});
test("a named slot has no guessed members, roster hints preserve ambiguity, pull identity includes the report",()=>{
  const {mark,layer,check,bindings,raid}=fixture();
  mark.assignment={who:{kind:"slot",name:"Tank 1"},check:"start"};
  assert.match(check(layer,mark)[0].reason!,/roster/);
  bindings.set("Tank 1",["Amy","Cy"]);
  const [present,absent]=check(layer,mark)[0].readings;
  assert.equal(present.id,1);assert.match(absent.reason!,/Absent/);
  assert.deepEqual(reportRoles({data:{playerDetails:{tanks:[{id:1}],dps:[{id:1},{id:1}]}}})[1],["Tank","DPS"]);
  assert.notEqual(reviewKey(raid,1,12,123),reviewKey({...raid,recording:"recording-B"},1,12,123));
  assert.equal(reviewKey(raid,1,12,124),undefined);
});
test("layer checks keep drawing geometry intact and independent of measurement tolerance across saves",()=>{
  const {layer,mark,check}=fixture();
  const plain:Mark={note:"B",start:0,end:5000,point:[1,2,3],assignment:{who:{kind:"slot",name:"B"}}};
  const arrow:Mark={...structuredClone(plain),to:[5,5,5]};
  layer.marks.push(plain,arrow,{note:"Unassigned",point:[0,0,0],start:0,end:5000});
  assert.equal(tolerance(mark),5);
  assert.throws(()=>setPositionChecks(layer,"release",5),/cast/);
  assert.throws(()=>setPositionChecks(layer,"start",NaN),/radius/);
  setPositionChecks(layer,"start",3);
  assert.equal(mark.radius,5);
  assert.equal(plain.radius,undefined);
  assert.equal(tolerance(plain),3);
  assert.equal(arrow.assignment?.check,undefined);
  assert.equal(layer.marks[3].assignment,undefined);
  assert.equal(check(layer,mark)[0].readings[0].position?.inside,false);
  const doc:Strategy={version:3,name:"Team",map:1,encounter:2,layers:[layer]};
  assert.deepEqual(readStrategy(JSON.stringify(doc),1,2),doc);
  assert.throws(()=>readStrategy(JSON.stringify(doc).replace('"tolerance":3','"tolerance":0'),1,2));
  setPositionChecks(layer,undefined,0);
  assert.equal(mark.assignment?.check,undefined);
  assert.equal(mark.radius,5);
  assert.equal(tolerance(plain),undefined);
});
test("review groups only simultaneous checks, counts estimates and missing players separately, and survives rewind",()=>{
  const {layer,mark,at,e,bindings}=fixture();
  const second=structuredClone(mark);second.start=750;
  const missing=structuredClone(mark);missing.assignment={who:{kind:"slot",name:"Tank 1"},check:"start"};
  const instruction=structuredClone(mark);instruction.assignment={who:{kind:"player",name:"Amy"}};
  layer.marks.push(second,missing,instruction);
  const view=layerReview(layer,e,at,bindings);
  const groups=view.occurrence(0);
  assert.deepEqual(groups.map(g=>g.time),[0,750]);
  assert.deepEqual(checkSummary(groups[0].rows),{inside:1,outside:1,estimates:0,gaps:1,dead:0,instructions:1});
  assert.deepEqual(checkSummary(groups[1].rows),{inside:0,outside:0,estimates:1,gaps:0,dead:1,instructions:0});
  assert.deepEqual(groups,view.occurrence(0));
  assert.deepEqual(groups[0].rows.map(reviewPriority),[4,0,1,5]);
  assert.deepEqual(groups[1].rows.map(reviewPriority),[3,1]);
});
test("the sheet opens at the closest occurrence including the exact end of a channel",()=>{
  const windows=[{start:22172,end:32178},{start:43988,end:51067},{start:73146,end:73775}];
  assert.equal(nearestOccurrence(windows,51067),1);
  assert.equal(nearestOccurrence(windows,0),0);
  assert.equal(nearestOccurrence(windows,71700),2);
  assert.equal(nearestOccurrence(windows,45000),1);
  assert.equal(nearestOccurrence([],1000),0);
});
test("the release comparison keeps an interrupted cast distinct from the next successful cast",()=>{
  const {layer,mark,e,at,combat,bindings}=fixture();
  layer.rule={title:"Blast",trigger:{kind:"cast",spell:9,subject:{kind:"player",name:"Amy"}}};
  combat.units[1].casts.push({start:200,end:500,spell:9,outcome:"interrupt"},{start:700,end:1000,spell:9,outcome:"cast"});
  layer.marks.push(structuredClone(mark));
  setPositionChecks(layer,"release",6);
  const view=layerReview(layer,e,at,bindings);
  assert.equal(view.windows.length,2);
  assert.equal(view.occurrence(1)[0].time,1000);
  assert.equal(view.occurrence(0)[0].reason,"No release");
  assert.equal(view.occurrence(0)[0].time,undefined);
  assert.equal(view.occurrence(1)[0].rows.length,4);
});
test("roster suggestions require a unique match in both directions and never alter confirmed choices",()=>{
  const raid=[{name:"A",role:"Mage",hints:["DPS"]},{name:"B",role:"Mage",hints:[]},{name:"C",role:"Paladin",hints:["Tank"]}];
  const saved=new Map([["Mage 1",["B"]]]);
  assert.deepEqual([...rosterSuggestions(["Mage 1","Mage 2","Tank 1","Slot 1"],saved,raid)],[["Mage 2","A"],["Tank 1","C"]]);
  assert.deepEqual([...saved],[["Mage 1",["B"]]]);
  assert.equal(rosterSuggestions(["Mage 2","Tank 1","Paladin 1"],saved,raid).size,0);
  assert.equal(rosterSuggestions(["Tank 1"],saved,[...raid,raid[2]]).size,0);
});
test("saved version keeps its plan and mapping when the working plan and roster change",()=>{
  const {layer,mark}=fixture();
  mark.assignment={who:{kind:"slot",name:"Group 2"},check:"end"};
  const doc:Strategy={version:3,name:"Example",map:12,encounter:123,layers:[layer]};
  const raw=JSON.stringify({slots:[["Group 2",["Bo"]]],copies:[{date:1000,slots:[["Group 2",["Amy"]]],doc}]});
  const review=readReview(raw,12,123);
  const frozen=review.copies[0];
  mark.radius=10;review.bindings.clear();
  assert.equal(frozen.doc.layers[0].marks[0].radius,5);
  assert.deepEqual(frozen.slots,[["Group 2",["Amy"]]]);
  assert.throws(()=>readReview(raw,12,456));
  assert.throws(()=>readStrategy(JSON.stringify(doc).replace('"check":"end"','"check":"fake"'),12,123));
});
