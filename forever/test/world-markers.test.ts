import test from "node:test";
import assert from "node:assert/strict";
import {copyBeacons,markerEvents,markerSpans,markerVisible,type MarkerEvent} from "../src/world-markers.ts";
import {markerTracks} from "../src/hud-markers.ts";
import {eventGroups} from "../src/event-tracks.ts";
import {pullEvidence} from "../src/evidence.ts";
import {readStrategy,newLayer} from "../src/plan-document.ts";
import {handout} from "../src/plan-handout.ts";
import {markerRule,timingOptions} from "../src/hud-timing.ts";
import {activeWindow,resolveTiming,type Evidence} from "../src/plan-timing.ts";

const place={type:"worldmarkerplaced",icon:3,mapID:2981,x:-370135,y:-532724};
const clear={type:"worldmarkerremoved",icon:3};
const data=pullEvidence({actors:[],events:[
  {...clear,timestamp:1000,icon:6},
  {...place,timestamp:1200},
  {...place,timestamp:1210,icon:1,fake:true},
  {type:"damage",timestamp:1250},
  {...place,timestamp:1290,icon:7},
  {...clear,timestamp:1340},
  {...place,timestamp:1340,x:-300000},
  {...place,timestamp:1390,icon:7,mapID:3000},
  {...clear,timestamp:1480,icon:7},
  {...clear,timestamp:1490,fight:4}
]}, {id:29,start:1000,duration:500});
const rows=markerEvents(data);
const spans=markerSpans(rows,500,2981,()=>5);
test("rewind, clears, same-time replacement and final tick retain exact symbol identities",()=>{
  const visible=(t:number)=>spans.filter(s=>markerVisible(s,t)).map(s=>s.record);
  assert.deepEqual(visible(500),[5]);
  assert.deepEqual(visible(390),[5]);
  assert.deepEqual(visible(340),[3,5]);
  assert.deepEqual(visible(339),[1,3]);
  assert.deepEqual(visible(200),[1]);
  assert.deepEqual(visible(199),[]);
  assert.equal(spans[0].gap,"No placement recorded in this pull");
  assert.deepEqual(spans[1].point,[-5327.24,3701.35,5]);
  assert.equal(spans[1].closed,4);
  assert.equal(spans[5].gap,"Different map");
});
test("unsupported positions remain inspectable and never produce invented world coordinates",()=>{
  const input:MarkerEvent[]=[{...rows[1],x:undefined},{...rows[1],x:0,y:0},{...rows[1],map:undefined},rows[1]];
  const missing=markerSpans(input,500,2981,()=>undefined);
  assert.deepEqual(missing.map(s=>s.gap),["Position missing","Position missing","Map missing","Outside loaded floor"]);
  assert.deepEqual(copyBeacons(missing,400),[]);
});
test("a track follows one symbol and event search separates placements and clears by symbol",()=>{
  const tracks=markerTracks(spans,29);
  assert.equal(tracks.length,3);
  assert.deepEqual(tracks.map(track=>track.marks!.items.map(i=>i.record)),[[1,4,5],[0],[3,6,7]]);
  assert.equal(eventGroups(data.events.filter(e=>e.type.startsWith("worldmarker"))).length,5);
});
test("a copied layout is an independent, untimed portable plan",()=>{
  const layer=newLayer("World markers");
  layer.marks=copyBeacons(spans,339);
  const plan=readStrategy(JSON.stringify({version:3,name:"Routes",encounter:3346,map:2981,layers:[layer]}),2981,3346);
  assert.deepEqual(plan.layers[0].marks.map(m=>[m.marker,m.start,m.end]),[[3,0,0],[7,0,0]]);
  layer.marks[0].point[0]=10;
  assert.equal(spans[1].point![0],-5327.24);
  assert.deepEqual(Object.keys(layer.marks[0]).sort(),["end","marker","note","point","start"]);
});
function timing(worldMarkers:MarkerEvent[]):Evidence{
  return {scene:{duration:500,fight:29,units:[]},raid:{initial:29,chapters:[]},
    stats:{bosses:[],actors:[],bossHP:[],worldMarkers,combat:{names:{},units:{},spells:{}}}};
}
test("symbol timing follows recorded placements across pulls and survives a plan-only handout",()=>{
  const layer=newLayer("Route");layer.rule=markerRule(3);
  const doc=handout({version:3,name:"Routes",encounter:3346,map:2981,layers:[layer],
    steps:[{title:"Go",instruction:"",layers:[0]}]},new Set([0]),true).doc;
  const rule=doc.layers[0].rule;
  assert.deepEqual(rule.trigger,{kind:"marker",icon:3});
  const match=resolveTiming(rule,timing(rows));
  assert.deepEqual(match.windows.map(w=>[w.start,w.end,w.open]),[[200,340,false],[340,500,true]]);
  assert.equal(activeWindow(match.windows,500,500),true);
  assert.equal(resolveTiming(rule,timing([])).reason,"No recorded Diamond placement on this pull");
  const next=resolveTiming(rule,timing([{...rows[1],t:24},{...rows[4],t:500}]));
  assert.equal(activeWindow(next.windows,24,500),true);
  assert.equal(activeWindow(next.windows,500,500),false);
  const cross=markerRule(7);
  const paired=resolveTiming({...rule,until:cross,occurrence:1},timing(rows));
  assert.deepEqual(paired.windows.map(w=>[w.start,w.end]),[[200,290]]);
  const choices=timingOptions(timing(rows),markerTracks(spans,29));
  assert.deepEqual(choices.filter(c=>c.rule.trigger.kind==="marker").map(c=>c.rule.title),["Diamond","Cross"]);
});
