import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Mark} from "../src/plan-document.ts";
import {copyMarks,screenStep,clipContains} from "../src/plan-selection.ts";

const floor=(x:number,y:number)=>x+y;
const slot=():Mark=>({start:200,end:700,point:[4,3,7],note:"",token:"Slot",
  assignment:{who:{kind:"slot",name:"Slot 1"},check:"start",tolerance:2}});
const path=():Mark=>({start:0,end:0,point:[2,1,3],note:"Move",ink:"coral",shape:{kind:"route",points:[[3,3,6],[4,5,9]]}});

test("duplicate keeps timing and layer ownership, clones route vertices and gives numbered slots new identities",()=>{
  const a=newLayer("Pull"),b=newLayer("Spread");
  a.rule={title:"Fixed clips",trigger:{kind:"clips"}};
  a.marks=[slot()];b.marks=[path(),slot()];
  const refs=[{layer:a,mark:a.marks[0]},{layer:b,mark:b.marks[0]},{layer:b,mark:b.marks[1]}];
  const result=copyMarks([a,b],refs,floor,[1,-3])!;
  assert.equal(a.marks.length,2);assert.equal(b.marks.length,4);
  assert.equal(a.marks[1],result[0]);assert.equal(b.marks[2],result[1]);
  assert.deepEqual(result[0].point,[5,0,5]);
  assert.deepEqual(result[1].shape?.points,[[4,0,4],[5,2,7]]);
  assert.deepEqual(result[0].assignment?.who,{kind:"slot",name:"Slot 2"});
  assert.deepEqual(result[2].assignment?.who,result[0].assignment?.who);
  assert.deepEqual([result[0].start,result[0].end],[200,700]);
  result[1].shape!.points[1][0]=42;result[0].assignment!.tolerance=9;
  assert.deepEqual(a.marks[0],slot());assert.deepEqual(b.marks[0],path());
});
test("paste into a new step retains assignments and coordinates and takes timing from the destination",()=>{
  const layer=newLayer("Next step"),mark=slot();
  layer.rule={title:"Cast",trigger:{kind:"cast",spell:1269404,subject:{kind:"boss",entry:250077}}};
  const result=copyMarks([layer],[{layer,mark}],floor,[0,0],{layer,span:[500,900]})!;
  assert.deepEqual(JSON.parse(JSON.stringify(result[0])),{...slot(),start:0,end:0});
  layer.rule={title:"Clips",trigger:{kind:"clips"}};
  assert.equal(copyMarks([layer],[{layer,mark}],floor,[0,0],{layer,span:[0,0]}),undefined);
  assert.equal(layer.marks.length,1);
  const [clip]=copyMarks([layer],[{layer,mark}],floor,[0,0],{layer,span:[500,900]})!;
  assert.deepEqual(JSON.parse(JSON.stringify(clip)),{...slot(),start:500,end:900});
});
test("no partial writes if one route point leaves the floor, or a destination is locked, hidden or full",()=>{
  const a=newLayer("Pull"),b=newLayer("Run");
  const refs=[{layer:a,mark:slot()},{layer:b,mark:path()}];
  assert.equal(copyMarks([a,b],refs,(x,y)=>y===6?undefined:x+y,[0,1]),undefined);
  for(const flags of [{locked:true},{locked:false,visible:false},{visible:true,marks:Array(1999).fill(slot())}]){
    Object.assign(b,flags);
    const before=b.marks.length;
    assert.equal(copyMarks([a,b],[...refs,refs[1]],floor,[1,1]),undefined);
    assert.equal(b.marks.length,before);
  }
  assert.equal(a.marks.length,0);
});
test("old plan files remain editable and locks survive round trips with strict validation",()=>{
  const layer=newLayer("Keep"),doc={version:3,name:"Example",map:2981,encounter:3337,layers:[layer]};
  assert.equal(readStrategy(JSON.stringify(doc),2981,3337).layers[0].locked,undefined);
  layer.locked=true;
  assert.equal(readStrategy(JSON.stringify(doc),2981,3337).layers[0].locked,true);
  assert.throws(()=>readStrategy(JSON.stringify({...doc,layers:[{...layer,locked:"false"}]}),2981,3337));
});
test("arrow steps follow camera orientation and remain constant as the projection changes",()=>{
  assert.deepEqual(screenStep(0,-.8,1,0),[0,-1]);
  assert.deepEqual(screenStep(0,-.6,0,.25),[.25,0]);
  assert.equal(screenStep(0,0,1,0),undefined);
  assert.ok(Math.abs(Math.hypot(...screenStep(.2,-.4,0,1)!)-1)<1e-10);
});
test("only the incoming clip is active at a cut, and a final frame remains inspectable",()=>{
  const first=slot(),last={...slot(),start:700,end:1000};
  assert.equal(clipContains(first,700,1000),false);
  assert.equal(clipContains(last,700,1000),true);
  assert.equal(clipContains(last,1000,1000),true);
  assert.equal(clipContains(path(),0,0),false);
});
