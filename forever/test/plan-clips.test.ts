import test from "node:test";
import assert from "node:assert/strict";
import {clipClusters,clipTargets,snapClip} from "../src/plan-clips.ts";
import {newLayer,type Mark} from "../src/plan-document.ts";

const clip=(start:number,end:number):Mark=>({start,end,note:"",point:[0,0,0]});
test("collapsed clips merge transitive overlaps, preserve input order and separate exact cuts",()=>{
  const a=clip(500,2200),b=clip(1800,3000),c=clip(2800,3200),d=clip(3200,3500),e=clip(1800,3000);
  const input=[d,b,a,c,e];
  assert.deepEqual(clipClusters(input),[
    {start:500,end:3200,members:[a,b,e,c]},
    {start:3200,end:3500,members:[d]}
  ]);
  assert.deepEqual(input,[d,b,a,c,e]);
});
test("snap priority, hidden layers, unresolved ends and active handles",()=>{
  const linked=newLayer("Cast"),fixed=newLayer("Wall"),hidden=newLayer("Hidden");
  linked.rule={title:"Cast",trigger:{kind:"fixed",start:1,end:1500}};
  hidden.visible=false;hidden.rule=linked.rule;
  fixed.rule={title:"Clips",trigger:{kind:"clips"}};
  const moving=clip(400,500);
  fixed.marks=[clip(200,850),moving];
  const windows=new Map([[linked,[{start:600,end:1500,open:true}]],[hidden,[{start:620,end:800,open:false}]]]);
  assert.deepEqual(clipTargets(100,[150,200],[{t:100,label:"First"},{t:200,label:"Second"},{t:300,label:"Kick"}],
    [linked,fixed,hidden],windows,[moving],1500),
    [{t:100,label:"Playhead"},{t:150,label:"Range start"},{t:200,label:"Range end"},
      {t:300,label:"Kick"},{t:600,label:"Cast · Start"},{t:850,label:"Wall · End"}]);
});
test("nearest leading or trailing edge snaps without changing length, and Alt can bypass",()=>{
  const points=[{t:42101,label:"Release"},{t:51067,label:"Interrupted by Gendis Sham"}];
  assert.deepEqual(snapClip([30000,40000],11000,"move",160000,points,15),{span:[41067,51067],anchor:points[1]});
  assert.deepEqual(snapClip([30000,40000],12100,"move",160000,points,15).span,[42101,52101]);
  assert.deepEqual(snapClip([30000,40000],11000,"move",160000,[],15).span,[41000,51000]);
});
test("trimming respects duration and minimum length, zoom and maximum tolerance",()=>{
  const point=[{t:5000,label:"Cast"}];
  assert.deepEqual(snapClip([2000,4000],955,"end",6000,point,10).span,[2000,5000]);
  assert.deepEqual(snapClip([2000,4000],955,"end",6000,point,5).span,[2000,4955]);
  assert.deepEqual(snapClip([2000,5200],2970,"start",6000,point,50).span,[4950,5200]);
  assert.equal(snapClip([2000,5200],2970,"start",6000,point,50).anchor,undefined);
  assert.deepEqual(snapClip([100,300],3500,"move",6000,point,2000).span,[3600,3800]);
  assert.deepEqual(snapClip([2000,4000],2900,"move",6000,point,40).span,[4000,6000]);
});
