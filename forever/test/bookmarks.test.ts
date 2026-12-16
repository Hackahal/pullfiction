import test from "node:test";
import assert from "node:assert/strict";
import {bookmarkTicks,mergeMarks,openNotebook,readNotebook,resolveView,subjectRef,type Bookmark,type Viewpoint} from "../src/bookmarks.ts";
import {buildHud} from "../src/hud-data.ts";
import type {Chapter} from "../src/raid.ts";
import type {Engagement} from "../src/engagements.ts";

const chapters:Chapter[]=[{id:2,start:1200,duration:9000,kind:"Kill",title:"A"},
  {id:5,start:29000,duration:90000,kind:"Trash",title:"B"}];
const lives:Engagement[]=[1,4].map(instance=>({id:53,instance,name:"Fungus",fight:5,
  start:29000,end:80000,first:"summon",last:"last seen",boss:false}));
const sample=(highest:number,spawns=lives)=>buildHud({actors:[{id:1,name:"Moon",type:"Player"},
  {id:53,name:"Fungus",type:"NPC"},{id:highest,type:"Pet"}],
  events:[{type:"cast",timestamp:30000,sourceID:1,abilityGameID:41}]},chapters[1],undefined,undefined,spawns);
const source=sample(96);
const target=subjectRef(source,source.enemies![1].id)!;
const view:Viewpoint={eye:[101,12,30],aim:[89,11,8],map:3349,selected:target,focus:subjectRef(source,1),follow:target,
  range:[1021,6002],overhead:{span:40,x:103,y:240,tracking:false,filter:"Enemies",names:true,grid:false,radius:8}};
const mark:Bookmark={id:"item",ms:2300,fight:5,note:"Check spacing",view};
const encode=(marks:unknown[])=>JSON.stringify({recording:"session",version:1,marks});
const decode=(...marks:unknown[])=>readNotebook(encode(marks),"session",chapters);

test("bookmarks round trip without storing transient IDs, combat records or plan contents",()=>{
  const saved=decode({...mark,rawEvents:[1],plan:"x",view:{...view,log:"x"}});
  assert.deepEqual(saved.marks,[mark]);
  const changed=sample(314);
  assert.deepEqual(resolveView(changed,saved.marks[0].view!,3349),{selected:316,focus:1,follow:316});
  assert.throws(()=>resolveView(sample(96,lives.slice(0,1)),view,3349),/missing/);
  assert.throws(()=>resolveView(source,view,3),/another map/);
});

test("reject foreign notebooks, invalid ranges, camera coordinates, unresolved identities and duplicate IDs",()=>{
  assert.throws(()=>readNotebook(encode([mark]),"other",chapters),/different recording/);
  assert.throws(()=>decode(mark,mark));
  for(const ms of [-1,2400.5,90001])assert.throws(()=>decode({...mark,ms}));
  assert.throws(()=>decode({...mark,fight:4}));
  for(const invalid of [{eye:[2,3]},{aim:view.eye},{eye:[null,33,45]},{range:[200,150]},{range:[0,91000]},
    {selected:{kind:"enemy",id:53}},{follow:null},{overhead:{...view.overhead,span:0}}]){
    assert.throws(()=>decode({...mark,view:{...view,...invalid}}));
  }
  for(const ms of [0,90000])assert.equal(decode({...mark,ms}).marks[0].ms,ms);
});

test("ruler ticks use absolute report time including downtime, zoom and identical timestamps",()=>{
  const marks=[mark,{...mark,id:"a",fight:2,ms:0},{...mark,id:"b",ms:2400}];
  const wide=bookmarkTicks(marks,chapters,t=>(t-1200)/100,350);
  assert.deepEqual(wide.map(p=>[p.x,p.marks.length]),[[0,1],[301,2]]);
  const zoom=bookmarkTicks(marks,chapters,t=>(t-31300)/2,50);
  assert.deepEqual(zoom.map(p=>[p.x,p.marks.length]),[[0,1],[50,1]]);
  assert.equal(bookmarkTicks([mark,{...mark,id:"dup"}],chapters,t=>t,31300)[0].marks.length,2);
});

test("merge is idempotent and keeps notes independently edited under the same bookmark ID",()=>{
  const incoming=decode({...mark,note:"Other note"}).marks;
  const merged=mergeMarks([mark],incoming,()=>"new");
  assert.deepEqual(merged.map(m=>m.id),["item","new"]);
  assert.deepEqual(mergeMarks(merged,incoming,()=>"again"),merged);
  assert.deepEqual(mergeMarks(merged,decode(mark).marks,()=>"again"),merged);
  assert.equal(mark.note,"Check spacing");
});

test("blocked writes keep unsaved changes for retry and a conflicting save cannot clobber another tab",()=>{
  let file:string|null=null,denied=true;
  const storage={getItem:()=>file,setItem:(_:string,s:string)=>{if(denied)throw Error();file=s;}};
  const store=openNotebook("session",chapters,storage);
  store.book.marks.push(mark);
  assert.equal(store.save(),false);assert.equal(store.dirty,true);
  store.load();assert.equal(store.book.marks.length,1);
  denied=false;assert.equal(store.save(),true);assert.equal(store.dirty,false);
  const reopened=openNotebook("session",chapters,storage);
  assert.deepEqual(reopened.book.marks,[mark]);
  file=encode([]);
  reopened.book.marks[0].note="Local note";
  assert.equal(reopened.save(),false);assert.match(reopened.error,/elsewhere/);assert.equal(file,encode([]));
  file="corrupt";
  const bad=openNotebook("session",chapters,storage);
  assert.ok(bad.error);assert.equal(bad.save(),false);assert.equal(file,"corrupt");
});
