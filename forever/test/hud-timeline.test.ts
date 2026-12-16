import test from "node:test";
import assert from "node:assert/strict";
import {arrangeMoments,spellEvents} from "../src/hud-moments.ts";
import {healthTrace,bossBands} from "../src/hud-health.ts";
import type {HudData} from "../src/hud-data.ts";
import {assignRows,engagementWaves,type Engagement} from "../src/engagements.ts";
import {enemyOptions,keyFor} from "../src/hud-channels.ts";
import {auraBands,observedEnd} from "../src/hud-aura-track.ts";
import type {Aura} from "../src/hud-combat.ts";
import {subjects} from "../src/hud-track-focus.ts";

test("narrowing a track keeps one unit and one action, counts completed attempts once and restores the category",()=>{
  const data={combat:{spells:{9:{name:"Pulse"},14:{name:"Surge"}},units:{4:{
    auras:[{harmful:true,spell:9},{harmful:false,spell:14}],
    casts:[{start:0,end:500,spell:9,outcome:"cast"},{start:510,end:600,spell:9,outcome:"interrupt"}],
    releases:[[500,9],[800,14],[900,1]],channels:[{spell:14}]
  }}}} as unknown as HudData;
  const choices=subjects({mode:"cast",actor:4,spell:14},data,[]);
  assert.deepEqual(choices.map(c=>[c.label,c.count,keyFor(c.track)]),[
    ["All casts",3,"cast/4/"],["Pulse",2,"cast/4/9"],["Surge",1,"cast/4/14"]]);
  assert.deepEqual(subjects({mode:"debuff",actor:4},data,[]).map(c=>keyFor(c.track)),["debuff/4/","debuff/4/9"]);
  assert.equal(subjects({mode:"channel",actor:4},data,[])[1].count,1);
  assert.deepEqual(subjects({mode:"health",actor:4},data,[]),[]);
});

test("death filters count repeat deaths and enemy filters preserve the boss/trash boundary",()=>{
  const data={actors:[{name:"A",id:12,deaths:[1,6]},{name:"B",id:13,deaths:[]}]} as HudData;
  const options=subjects({mode:"death",actor:12},data,[]);
  assert.deepEqual(options.map(x=>[x.count,keyFor(x.track)]),[[2,"death//"],[2,"death/12/"]]);
  const enemies=enemyOptions([{name:"King",boss:true,fight:3},{name:"Add",boss:false,fight:3},
    {name:"Add",boss:false,fight:4}] as Engagement[],3);
  assert.deepEqual(subjects({mode:"trash"},data,enemies).map(x=>[x.label,x.count]),[["All trash & adds",2],["Add",2]]);
  assert.deepEqual(subjects({mode:"trash",enemy:"Add",actor:17},data,enemies),[]);
});

test("pinned effects separate casters and only step at a new stack count",()=>{
  const aura:Aura={spell:15258,source:11,harmful:true,start:627,end:66415,first:"apply",last:"remove",
    changes:[[627,1],[2146,2],[5170,3],[5170,3],[5213,4],[5213,4],[8195,5],[9290,5]],refresh:[9290]};
  const other:Aura={...aura,source:12,start:1959,changes:[[1959,1],[1959,2],[3446,3]]};
  const later:Aura={...aura,start:68846,end:115422,changes:[[68846,1]]};
  const {bands,rows}=auraBands([aura,other,later]);
  assert.equal(rows,2);
  assert.deepEqual(bands.map(b=>b.row),[0,1,0]);
  assert.deepEqual(bands[0].steps,[[627,1],[2146,2],[5170,3],[5213,4],[8195,5]]);
  assert.deepEqual(bands[1].steps,[[1959,2],[3446,3]]);
  assert.equal(aura.changes.length,8);
});

test("overlapping uncredited applications do not hide one another or extend past removal",()=>{
  const a:Aura={spell:7,source:0,harmful:false,start:100,end:201,first:"refresh",last:"unknown",
    changes:[[100,2],[130,3],[130,2],[201,4]],refresh:[100]};
  const {bands,rows}=auraBands([a,{...a,start:130,changes:[[130,1]]}]);
  assert.equal(rows,2);
  assert.deepEqual(bands[0].steps,[[100,2]]);
  assert.equal(bands[0].aura.last,"unknown");
  assert.equal(observedEnd(bands[1].aura),130);
  assert.equal(observedEnd({...a,last:"remove"}),201);
});

test("enemy tracks keep separate lives and group labels without joining adjacent pulls",()=>{
  const lives:Engagement[]=[1,2,3,4,5].map(instance=>({
    name:"Fungus",id:80,fight:instance===5?6:5,instance,boss:false,
    start:instance*100,end:instance*100+(instance<3?120:1),first:"summon",last:"last seen"
  }));
  const rows=assignRows(lives);
  const choices=enemyOptions([...lives,{...lives[0],name:"Other",fight:7}],5);
  assert.deepEqual(choices.map(c=>[c.ch.enemy,c.count,c.here]),[["Fungus",5,4],["Other",1,0]]);
  assert.equal(new Set([...choices.map(c=>keyFor(c.ch)),keyFor({mode:"trash"})]).size,3);
  assert.deepEqual(engagementWaves(rows).map(w=>w.items.length),[3,1,1]);
  const grouped=engagementWaves(rows,500);
  assert.deepEqual(grouped.map(w=>w.items.length),[4,1]);
  assert.deepEqual(grouped.flatMap(w=>w.items),rows);
});

test("health graph keeps sampled flats and one point beyond the viewport",()=>{
  assert.deepEqual(healthTrace([[0,100,100],[5,98,100],[7,96,100],[20,85,100],[21,84,100],[45,3,100],[72,2,100]],
    ms=>ms/10-1,2),[[0,.96],[1,.84],[4,.03]]);
});

test("boss transformations take precedence over unrelated buff intervals",()=>{
  const stats={combat:{units:{6:{auras:[]}},spells:{12:{name:"Spider Form",icon:451}}}} as unknown as HudData;
  assert.deepEqual(bossBands(stats,[{id:6,instance:1,base:null,entry:3,forms:[
    {start:12,end:27,entry:1,display:null,spell:12}]}],6,1),
    [{start:12,end:27,spell:12,name:"Spider Form",icon:451}]);
});

test("releases pair with completed casts and interruptions remain explicit",()=>{
  assert.deepEqual(spellEvents({auras:[],casts:[
    {start:0,end:2300,spell:12,outcome:"cast"},{start:3000,end:3200,spell:42,outcome:"interrupt"}],
    releases:[[2300,12],[2550,1],[2590,23]]}),[
    {t:0,end:2300,spell:12,note:""},{t:2590,end:2590,spell:23,note:""},{t:3000,end:3200,spell:42,note:"Interrupted"}]);
});

test("crowded casts retain every occurrence, even at the same timestamp",()=>{
  const items=Array.from({length:60},(_,i)=>({t:i%2,end:i%2,name:"Cast "+i})).sort((a,b)=>a.t-b.t);
  for(const rows of [1,2,3,8]){
    const lanes=arrangeMoments(items,t=>t,700,rows);
    assert.deepEqual(new Set(lanes.flatMap(list=>list.flatMap(c=>c.items))),new Set(items));
    assert.equal(lanes.length,rows);
  }
});

test("near the end of the pull death markers point right and labels stay inside",()=>{
  const times=[510,571,832,834,866];
  const lanes=arrangeMoments(times.map(t=>({t,end:t,name:"Player"})),t=>t,880,3,true);
  assert.equal(lanes.flat().length,5);
  for(const cell of lanes.flat()){
    assert.ok(cell.left>=0 && cell.right<=880);
    assert.equal(cell.back?cell.right:cell.left,cell.items[0].t);
  }
});


test("the same spell can independently track a cast, aura and a different actor",async()=>{
  const {channelOptions,keyFor}=await import("../src/hud-channels.ts");
  const unit={auras:[{spell:13,harmful:false},{spell:13,harmful:false},{spell:9,harmful:true}],
    casts:[{spell:13}],releases:[[25,13],[27,1],[30,22]]};
  const data={combat:{units:{11:unit,15:unit}}} as unknown as HudData;
  assert.deepEqual(channelOptions(data,11).map(keyFor),["buff/11/13","debuff/11/9","cast/11/13","cast/11/22"]);
  assert.equal(new Set([11,15].flatMap(id=>channelOptions(data,id).map(keyFor))).size,8);
});
