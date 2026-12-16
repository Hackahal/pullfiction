import test from "node:test";
import assert from "node:assert/strict";
import {reviewSubject,involves,focusedSeries,castSearch} from "../src/review-subject.ts";
import {encounterTrack,type Channel} from "../src/hud-channels.ts";
import type {HudData} from "../src/hud-data.ts";
import type {WatchCast} from "../src/spell-watch.ts";

const roster={actors:[{id:7,name:"Player"}],enemies:[{id:74,name:"Enemy #2",actor:44,instance:2}]} as HudData;
const hit={type:"damage",timestamp:50,sourceID:7,targetID:44,targetInstance:2};

test("the full log accepts boss activity and phases independently of any player selection",()=>{
  const modes:Channel["mode"][]=["boss","trash","cast","channel","event","forms","health","debuff","buff","death"];
  assert.deepEqual(modes.filter(mode=>encounterTrack({mode})),["boss","trash","death"]);
  assert.ok(encounterTrack({mode:"boss",actor:74,enemy:"Enemy #2"}));
  assert.ok(!encounterTrack({mode:"cast",actor:7,spell:3}));
  const encounter={...roster,bosses:[{id:80,name:"Kathris",hp:[]}],
    enemies:[{id:81,name:"Second boss",actor:81,instance:1,hp:[],boss:true}]};
  for(const mode of ["cast","channel","health","forms","buff","debuff"] as const){
    for(const actor of [80,81])assert.ok(encounterTrack({mode,actor},encounter));
    assert.ok(!encounterTrack({mode,actor:7},encounter));
  }
  assert.ok(encounterTrack({mode:"event",marks:{key:"p",title:"P",description:"P",subtitle:"Phase",
    phase:{title:"P",trigger:{kind:"always"}},items:[]}},encounter));
});

test("a player sees their outgoing and incoming records, including credited killing blows",()=>{
  const p=reviewSubject(roster,7);
  assert.ok(involves(hit,p));
  assert.ok(involves({...hit,targetID:7,sourceID:8},p));
  assert.ok(involves({...hit,type:"death",killerID:7,sourceID:-1},p));
  assert.ok(!involves({...hit,sourceID:8},p));
  assert.ok(involves(hit,reviewSubject(roster,0)));
});

test("graph scope follows credited player contributions and exact enemy instance",()=>{
  const rows=[{actor:7,value:11,event:{...hit,sourceID:13}},{actor:8,value:9,event:{...hit,sourceID:8,targetInstance:1}}];
  assert.deepEqual(focusedSeries(rows,reviewSubject(roster,7)),[rows[0]]);
  assert.deepEqual(focusedSeries(rows,reviewSubject(roster,74)),[rows[0]]);
  assert.equal(focusedSeries(rows,reviewSubject(roster,0)),rows);
});

test("cast search keeps simultaneous matches on their own recorded time and preserves unfiltered rows",()=>{
  const rows=[{at:50,group:50,item:{spell:1}},{at:100,group:50,item:{spell:2}},{at:180,group:50,item:{spell:2}}] as WatchCast[];
  const search=(s:string)=>castSearch(s,()=>"Bas Blue",n=>n===2?"Fireball":"Blink")(7,rows);
  assert.deepEqual(search("blue fire, other").map(x=>x.group),[100,100]);
  assert.deepEqual(search("#2"),search("fireball"));
  assert.equal(search(""),rows);
  assert.equal(rows[1].group,50);
  assert.equal(search("unknown").length,0);
});
