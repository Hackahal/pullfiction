import test from "node:test";
import assert from "node:assert/strict";
import {arrange,beginMove,formationClips,formationSummary,slotMarks,spacingFactor,spacingSummary} from "../src/plan-formation.ts";
import {newLayer,readStrategy,setLayerTiming,type Point,type Mark} from "../src/plan-document.ts";

const floor=(x:number,y:number)=>x*.12+y*.31;
const distance=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const center:Point=[123,-43,0];
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,a+" differs from "+b);

for(const shape of ["Circle","Line","Fan"] as const){
  test(shape+" preserves horizontal neighbour spacing over uneven ground for 2–40 slots",()=>{
    for(let n=2;n<=40;n++){
      const gap=7.1,angle=1.42;
      const p=arrange(shape,n,gap,center,angle,floor)!;
      assert.equal(p.length,n);
      for(const [x,y,z] of p)assert.equal(z,floor(x,y));
      for(let j=1;j<n;j++)near(distance(p[j-1],p[j]),gap);
      if(shape==="Circle")near(distance(p[0],p[n-1]),gap);
      if(shape==="Line")near(distance(p[0],p[n-1]),gap*(n-1));
      if(shape==="Fan")near(distance(p[0],p[n-1]),2*distance(p[0],center));
      near(distance(p[0],center)*spacingFactor(shape,n),gap);
    }
  });
}
test("a missing point, bad count or invalid size rejects the entire formation",()=>{
  assert.equal(arrange("Line",3,5,center,0,x=>x===123?undefined:0),undefined);
  for(const n of [1,41,2.1,NaN])assert.equal(arrange("Fan",n,5,center,0,floor),undefined);
  for(const yd of [-5,0,Infinity,NaN])assert.equal(arrange("Circle",5,yd,center,0,floor),undefined);
});
test("formation slots survive export, independent timing, regrouping and a moved exception",()=>{
  const a=newLayer("First"),b=newLayer("Second");
  a.marks=slotMarks(arrange("Line",4,6,center,0,floor)!,[]);
  assert.equal(formationSummary(a),"4 positions · 6.0 yd minimum");
  beginMove([a.marks[0]],floor).move(2,0);
  assert.equal(formationSummary(a),"4 positions · 4.0 yd minimum");
  a.marks.splice(1,1);
  b.marks=slotMarks(arrange("Circle",2,4,center,0,floor)!,[a]);
  assert.deepEqual(b.marks.map(m=>m.assignment?.who),[{kind:"slot",name:"Slot 2"},{kind:"slot",name:"Slot 5"}]);
  setLayerTiming(b,{title:"Clips",trigger:{kind:"clips"}},[100,200]);
  assert.equal(formationSummary(b),undefined);
  const doc={version:3,name:"Example",map:1,encounter:2,layers:[a,b]};
  assert.deepEqual(readStrategy(JSON.stringify(doc),1,2),JSON.parse(JSON.stringify(doc)));
});
test("rotation and spread preserve check radius, arrows and identity, never accumulating drag error",()=>{
  const a:Mark={note:"A",radius:5,point:[0,-4,0],start:0,end:0,assignment:{who:{kind:"raid"},check:"start"}};
  const b:Mark={note:"B",point:[0,0,0],to:[0,4,0],start:0,end:0};
  const group=beginMove([a,b],(x,y)=>x>10?undefined:floor(x,y));
  assert.ok(group.move(1,1,-1,.3));
  assert.ok(group.move(1,1,Math.PI/2,2));
  near(a.point[0],9);near(a.point[1],1);near(a.point[2],floor(9,1));
  assert.equal(a.radius,5);assert.equal(a.assignment?.check,"start");
  near(b.to![0],-7);near(b.to![1],1);
  assert.equal(group.move(3,1,-Math.PI/2,2),false);
  near(a.point[0],9);near(b.to![0],-7);
  group.restore();assert.deepEqual(a.point,[0,-4,0]);assert.deepEqual(b.to,[0,4,0]);
});
test("only simultaneous formation members share a clip, including after reload",()=>{
  const layer=newLayer("Raid");
  layer.marks=slotMarks(arrange("Line",5,7,center,0,floor)!,[]);
  assert.equal(formationClips(layer).size,0);
  setLayerTiming(layer,{title:"Clips",trigger:{kind:"clips"}},[100,200]);
  layer.marks[0].start=120;
  layer.marks[1].end=180;
  const mark:Mark={note:"Stand",start:100,end:200,point:center};
  layer.marks.push(mark);
  const restored=readStrategy(JSON.stringify({version:3,name:"Example",map:1,encounter:2,layers:[layer]}),1,2).layers[0];
  const groups=formationClips(restored);
  const [a,b,c,d,e,f]=restored.marks;
  assert.equal(groups.get(a)?.length,1);assert.equal(groups.get(b)?.length,1);
  assert.equal(groups.get(c),groups.get(e));
  assert.deepEqual(groups.get(d),[c,d,e]);
  assert.equal(spacingSummary(groups.get(c)!),"3 positions · 7.0 yd minimum");
  assert.equal(groups.has(f),false);
});
