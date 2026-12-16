import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,type Assignment,type Mark} from "../src/plan-document.ts";
import {positionConflicts} from "../src/plan-conflicts.ts";
import type {Window} from "../src/plan-timing.ts";

function setup(){
  const a=newLayer("Stack"),b=newLayer("Spread");
  const mark=(x:number,who:Assignment["who"]={kind:"player",name:"One"}):Mark=>
    ({start:0,end:0,point:[x,0,0],note:"",assignment:{who}});
  a.marks=[mark(1)];b.marks=[mark(2)];
  const all:Window[]=[{start:0,end:8000}];
  const input={layers:[a,b],players:[{id:1,name:"One"},{id:2,name:"Two"}],bindings:new Map<string,string[]>(),
    resolved:new Map([[a,all],[b,all]]),duration:8000,time:4000};
  return {a,b,mark,input};
}

test("moving destinations compare portable anchors instead of example coordinates",()=>{
  const {a,b,input}=setup();
  a.marks[0].anchor=b.marks[0].anchor={kind:"boss",entry:123};
  assert.equal(positionConflicts(input).conflicts.length,0);
  b.marks[0].point=a.marks[0].point;
  b.marks[0].anchor={kind:"player",name:"Two"};
  assert.equal(positionConflicts(input).conflicts.length,1);
  delete b.marks[0].anchor;
  assert.equal(positionConflicts(input).conflicts.length,1);
});

test("last row wins at different destinations, reversing order reverses the result, isolation or hiding clears it",()=>{
  const {a,b,input}=setup();
  let result=positionConflicts(input);
  assert.equal(result.conflicts.length,1);assert.equal(result.conflicts[0].winner.layer,b);
  assert.equal(result.conflicts[0].name,"One");assert.deepEqual([...result.overridden],[a.marks[0]]);
  input.layers.reverse();
  result=positionConflicts(input);
  assert.equal(result.conflicts[0].winner.layer,a);
  assert.equal(positionConflicts({...input,solo:a}).conflicts.length,0);
  b.visible=false;
  assert.equal(positionConflicts(input).conflicts.length,0);
});
test("a whole-raid stack remains visible when just one assigned player must spread",()=>{
  const {a,mark,input}=setup();
  a.marks=[mark(1,{kind:"raid"})];
  const result=positionConflicts(input);
  assert.deepEqual(result.conflicts.map(c=>c.name),["One"]);
  assert.equal(result.overridden.size,0);
});
test("named slot bindings, ambiguous names, same position and overlapping instructions in a standalone plan",()=>{
  const {a,b,mark,input}=setup();
  a.marks=[mark(1,{kind:"slot",name:"Tank 1"})];
  assert.equal(positionConflicts(input).conflicts.length,0);
  input.bindings.set("Tank 1",["One"]);
  assert.equal(positionConflicts(input).conflicts.length,1);
  assert.equal(positionConflicts({...input,players:[...input.players,{id:5,name:"One"}]}).conflicts.length,0);
  b.marks=[mark(1)];
  assert.equal(positionConflicts(input).conflicts.length,0);
  b.marks=[mark(4,{kind:"slot",name:"Tank 1"})];
  assert.equal(positionConflicts({...input,players:[],bindings:new Map(),standalone:b}).conflicts[0].name,"Tank 1");
});
test("adjacent fixed clips never conflict, overlapping ones resolve consistently on rewind and at the final frame",()=>{
  const {a,b,input}=setup();
  a.rule=b.rule={title:"Fixed",trigger:{kind:"clips"}};
  a.marks[0].end=4000;b.marks[0].start=4000;b.marks[0].end=8000;
  assert.equal(positionConflicts(input).conflicts.length,0);
  a.marks[0].end=8000;
  for(const [time,count] of [[4000,1],[8000,1],[3999,0],[4000,1]])
    assert.equal(positionConflicts({...input,time}).conflicts.length,count);
});
test("aura bearers are resolved per occurrence, even if an earlier application overlaps",()=>{
  const {a,b,mark,input}=setup();
  b.marks=[mark(10,{kind:"affected"})];
  b.rule={title:"Marked",trigger:{kind:"debuff",spell:42,subject:{kind:"raid"}}};
  input.resolved.set(b,[{actor:2,start:2000,end:5000},{actor:1,start:3000,end:4500},{actor:1,start:3100,end:4300}]);
  const result=positionConflicts(input);
  assert.equal(result.conflicts.length,1);
  assert.equal(result.conflicts[0].others.length,1);
  assert.ok(result.overridden.has(a.marks[0]));
  assert.equal(positionConflicts({...input,time:4500}).conflicts.length,0);
});
test("paths and unavailable actors cannot silently override destinations",()=>{
  const {a,b,mark,input}=setup();
  b.marks[0].to=[1,2,3];
  assert.equal(positionConflicts(input).conflicts.length,0);
  a.marks=b.marks=[mark(7,{kind:"player",name:"Absent"}),mark(5,{kind:"player",name:"Absent"})];
  assert.equal(positionConflicts(input).conflicts.length,0);
});
