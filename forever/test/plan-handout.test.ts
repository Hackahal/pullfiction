import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Strategy} from "../src/plan-document.ts";
import {handout} from "../src/plan-handout.ts";

function sample():Strategy{
  const a=newLayer("Unshared"),b=newLayer("Spread"),c=newLayer("Stack");
  a.marks.push({note:"Private notes",point:[9,0,1],start:0,end:0});
  b.rule={title:"Tranquility",trigger:{kind:"channel",subject:{kind:"boss",entry:123},spell:740},
    until:{title:"Tranquility",trigger:{kind:"interrupt",subject:{kind:"boss",entry:123},spell:740,duration:5000}}};
  b.marks.push({start:0,end:0,note:"Tank",point:[1,2,3],token:"Mage",estimated:true,
    assignment:{who:{kind:"player",name:"Nef"},check:"start",tolerance:5}});
  c.marks.push({start:0,end:0,note:"NEF here",point:[4,5,6],assignment:{who:{kind:"slot",name:"Raider 1"}}});
  c.marks.push({start:0,end:0,note:"route",point:[1,1,1],shape:{kind:"route",points:[[1,2,3],[2,2,3]]}});
  return {version:3,name:"Raid",encounter:3347,map:2981,layers:[a,b,c],steps:[
    {title:"Private",instruction:"Me only",layers:[0]},
    {title:"Stack on Nef",instruction:"Wait for Łight+.",layers:[2,1],cue:1,frame:{eye:[40,50,80],aim:[40,50,40]}}
  ]};
}
test("handouts retain moving drawings without report IDs and protect named anchors",()=>{
  const doc=sample(),m=doc.layers[2].marks[1];
  m.anchor={kind:"player",name:"Rain"};
  assert.throws(()=>handout(doc,new Set([1]),true),/named player/);
  const copy=handout(doc,new Set([1]),false);
  assert.ok(copy.names.includes("Rain"));
  assert.deepEqual(copy.doc.layers[1].marks[1].anchor,m.anchor);
  m.anchor={kind:"boss",entry:123};
  assert.deepEqual(handout(doc,new Set([1]),true).doc.layers[1].marks[1].anchor,m.anchor);
  Object.assign(m.anchor,{actorID:123});
  assert.throws(()=>readStrategy(JSON.stringify(doc),doc.map,doc.encounter),/Invalid layer/);
});
test("a handout is an independent, directly importable plan containing only selected steps and required layers",()=>{
  const doc=sample();
  Object.assign(doc.layers[2].marks[0],{report:"private",name:"do not include"});
  const before=structuredClone(doc);
  const out=handout(doc,new Set([1]),true,["Łight+"]);
  assert.deepEqual(doc,before);
  assert.deepEqual(out.doc,readStrategy(out.raw,2981,3347));
  assert.deepEqual(out.doc.steps![0].layers,[1,0]);
  assert.equal(out.doc.steps![0].cue,0);
  assert.deepEqual(out.doc.layers[0].rule,doc.layers[1].rule);
  assert.deepEqual(out.doc.layers[1].marks[1],doc.layers[2].marks[1]);
  assert.deepEqual(out.doc.layers[0].marks[0].assignment!.who,{kind:"slot",name:"Raider 2"});
  assert.equal(out.doc.layers[1].marks[0].note,"Raider 2 here");
  assert.doesNotMatch(out.raw,/nef|private|me only|Łight|do not include|unshared/i);
  assert.equal(out.redacted,2);assert.deepEqual(out.names,[]);
});
test("preserving names lists direct assignments, roster matches and both timing subjects",()=>{
  const doc=sample();
  doc.layers[1].rule.until!.trigger={kind:"death",subject:{kind:"player",name:"Solo"}};
  assert.throws(()=>handout(doc,new Set([1]),true),/named player/);
  const out=handout(doc,new Set([1]),false,["Łight+"]);
  assert.deepEqual(out.doc.layers,doc.layers.slice(1));
  assert.ok(out.names.includes("Solo")&&out.names.includes("Nef")&&out.names.includes("Łight+"));
  assert.equal(out.redacted,0);
});
test("an instruction alone can travel without any private layers",()=>{
  const doc=sample();
  assert.throws(()=>handout(doc,new Set(),true),/one step/);
  doc.steps![0].layers=[];
  const out=handout(doc,new Set([0]),true);
  assert.deepEqual(out.doc.layers,[newLayer("Positions")]);
  assert.deepEqual(out.doc.steps![0].layers,[]);
});
