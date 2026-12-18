import test from "node:test";
import assert from "node:assert/strict";
import {routeClock} from "../src/plan-route.ts";
import {activeWindow} from "../src/plan-timing.ts";
import type {Raid} from "../src/raid.ts";

const raid:Raid={initial:1,recording:"run",chapters:[
  {id:1,title:"Trash",kind:"Trash",start:100000,duration:20000},
  {id:2,title:"Boss",kind:"Kill",start:130000,duration:30000}
]};
const empty={getItem:()=>null};
const first=routeClock(raid,7,1)!,second=routeClock(raid,7,2)!;

test("route persists across trash, a gap and a boss on the same map",()=>{
  assert.equal(first.key,second.key);
  assert.notEqual(first.key,routeClock(raid,8,2)!.key);
  assert.notEqual(first.key,routeClock({...raid,recording:"other"},7,2)!.key);
  const [layer]=first.load(empty);
  assert.deepEqual(second.span(layer.rule),[0,60000]);
  layer.marks.push({point:[1,2,3],shape:{kind:"route",points:[[4,5,6],[7,8,9]]},start:0,end:0,note:"Skip left"});
  layer.rule=first.rule([15000,35000]);
  const store=new Map([["boss","original"]]);
  first.save({setItem:(k,v)=>store.set(k,v)},[layer]);
  assert.equal(store.get("boss"),"original");
  const [copy]=second.load({getItem:k=>store.get(k)??null});
  assert.deepEqual(copy,layer);
  const visible=(t:number)=>activeWindow(second.windows(copy.rule),t,30000);
  assert.equal(activeWindow(first.windows(layer.rule),20000,20000),true);
  assert.equal(visible(0),true);
  assert.equal(visible(4999),true);
  assert.equal(visible(5000),false);
  assert.deepEqual(second.fromPull([0,5000]),[30000,35000]);
});

test("route cuts exclude the outgoing layer and include the recording's last frame",()=>{
  const early=first.rule([0,20000]),late=second.rule([30000,60000]);
  assert.equal(activeWindow(first.windows(early),20000,20000),false);
  assert.deepEqual(second.windows(early),[]);
  assert.deepEqual(first.windows(late),[]);
  assert.equal(activeWindow(second.windows(late),30000,30000),true);
  assert.equal(first.rule([0,60000]).trigger.kind,"always");
  assert.throws(()=>first.load({getItem:()=>JSON.stringify([{...first.load(empty)[0],rule:first.rule([0,60001])}])}));
  assert.equal(routeClock({...raid,chapters:raid.chapters.slice(0,1)},7,1),undefined);
});
