import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,setLayerTiming,type Mark,type Point} from "../src/plan-document.ts";
import {beginMove} from "../src/plan-formation.ts";
import {positionCaption,type Box} from "../src/plan-captions.ts";
import {boxCorners,boxOutline,insertPoint,resizeStroke,snapDirection,arcArea,area,distance,drawingMeasure,makeDrawing,outline,outlineCache,perimeter,simpleArea,verticesOf} from "../src/plan-ink.ts";
const floor=(x:number,y:number)=>x*.2-y*.1;
const p=(x:number,y:number):Point=>[x,y,floor(x,y)];
const points=[p(0,0),p(4,0),p(4,4),p(2,2),p(0,4)];
test("midpoints split the closing area edge, retain the anchor and reject a crossing",()=>{
  const mark={...makeDrawing("area",points)!,note:"Drop",ink:"gold" as const,start:40,end:80};
  const split=insertPoint(mark,4,p(-1,2))!;
  assert.deepEqual(verticesOf(split),[...points,p(-1,2)]);
  assert.deepEqual(verticesOf(mark),points);
  assert.equal(split.note,"Drop");assert.equal(split.ink,"gold");assert.equal(split.start,40);
  assert.equal(insertPoint(mark,0,p(2,7)),undefined);
  assert.equal(insertPoint(mark,0,p(0,0)),undefined);
  assert.equal(insertPoint(mark,5,p(1,1)),undefined);
});
test("straight arrows become editable routes with an arrowhead and no closing edge",()=>{
  const arrow=makeDrawing("arrow",points.slice(0,2))!;
  const bend=insertPoint(arrow,0,p(2,3))!;
  assert.equal(bend.to,undefined);
  assert.deepEqual(bend.shape,makeDrawing("arrow",[points[0],p(2,3),points[1]])!.shape);
  assert.deepEqual(verticesOf(bend),[points[0],p(2,3),points[1]]);
  assert.equal(outline(bend,floor).head,true);
  assert.equal(insertPoint(bend,2,p(5,4)),undefined);
  assert.equal(insertPoint(makeDrawing("route",Array.from({length:256},(_,i)=>p(i,1)))!,0,p(1,2)),undefined);
});
test("Shift snaps angles, Alt centers bounds and resizing follows the terrain",()=>{
  const square=boxCorners(p(0,0),p(4,2),floor,true,true)!;
  assert.deepEqual(square,[p(-4,-4),p(4,-4),p(4,4),p(-4,4)]);
  const mark=makeDrawing("area",square)!;
  assert.ok(boxOutline(mark));
  assert.equal(boxCorners(p(0,0),p(1,1),()=>undefined),undefined);
  assert.equal(snapDirection(p(0,0),p(4,.05),floor)![1],0);
  assert.deepEqual(verticesOf(resizeStroke(mark,square,2,p(8,6),floor,true,true)!),boxCorners(p(0,0),p(8,8),floor,false,true));
  const stroke=makeDrawing("freehand",points)!;
  assert.deepEqual(verticesOf(resizeStroke(stroke,square,2,p(8,8),floor,false,true)!),points.map(([x,y])=>p(x*2,y*2)));
  assert.equal(resizeStroke(stroke,square,2,p(8,8),()=>undefined,false,true),undefined);
});
test("a cone with an inner radius creates an editable arc on the floor",()=>{
  const arc=arcArea(p(0,0),p(0,27),188,19,floor)!;
  assert.equal(arc.shape?.kind,"area");
  const points=verticesOf(arc);
  assert.ok(simpleArea(points));
  for(const point of points){
    const r=distance(p(0,0),point);
    assert.ok(Math.min(Math.abs(27-r),Math.abs(19-r))<1e-8);
    assert.equal(point[2],floor(point[0],point[1]));
  }
  assert.ok(Math.abs(area(points)-Math.PI*(27*27-19*19)*188/360)<3);
  assert.equal(arcArea(p(0,0),p(0,10),180,10,floor),undefined);
  assert.equal(arcArea(p(0,0),p(0,10),180,3,()=>undefined),undefined);
});
function load(marks:Mark[]){
  const layer=newLayer("Avoid");
  layer.marks=marks;
  setLayerTiming(layer,{title:"Clips",trigger:{kind:"clips"}},[1000,3000]);
  return readStrategy(JSON.stringify({version:3,name:"Example",map:1,encounter:2,layers:[layer]}),1,2).layers[0].marks;
}
test("a concave zone keeps the cutout and rejects crossed, doubled or degenerate edges",()=>{
  assert.equal(area(points),12);assert.equal(simpleArea(points),true);
  assert.equal(simpleArea([...points].reverse()),true);
  assert.equal(simpleArea([p(0,0),p(5,5),p(3,0),p(1,5)]),false);
  assert.equal(simpleArea([p(0,0),p(3,0),p(2,0),p(0,2)]),false);
  assert.equal(simpleArea([...points,points[0]]),false);
  assert.equal(simpleArea(points.slice(0,2)),false);
  assert.equal(drawingMeasure(makeDrawing("area",points)!),"12.0 yd²");
});
test("cones hit both angular boundaries and return to the apex on uneven ground",()=>{
  const cone=makeDrawing("cone",[p(0,0),p(20,0)],60)!;
  const shape=outline(cone,floor);
  assert.equal(shape.closed,true);assert.equal(shape.gap,false);
  assert.deepEqual(shape.points[0],shape.points.at(-1));
  assert.equal(drawingMeasure(cone),"20.0 yd · 60°");
  for(const sample of shape.points){
    const [x,y,z]=sample!;
    assert.equal(z,floor(x,y));
    assert.ok(Math.abs(Math.atan2(y,x))<=Math.PI/6+1e-8);
  }
  for(const y of [-10,10])assert.ok(shape.points.some(q=>distance(q!,p(Math.sqrt(300),y))<1e-8));
});
test("a roof crossing a footprint does not lift the boundary off the arena",()=>{
  for(const kind of ["cone","ring"] as const){
    const mark=makeDrawing(kind,[p(0,0),p(20,0)])!;
    const terrain=(x:number,y:number)=>x>10?110:floor(x,y);
    const shape=outline(mark,terrain);
    assert.ok(shape.closed&&!shape.gap&&shape.points.length>10);
    assert.ok(shape.points.every(point=>point?.[2]===mark.point[2]));
    assert.ok(outline(mark,(x,y)=>x>15?undefined:terrain(x,y)).gap);
  }
});

test("a route is measured in horizontal yards and cannot bridge a missing floor silently",()=>{
  const route=makeDrawing("route",[p(0,0),p(3,4),p(6,0)])!;
  assert.equal(perimeter(verticesOf(route)),10);
  const shape=outline(route,(x,y)=>x>1&&x<2?undefined:floor(x,y));
  assert.equal(shape.closed,false);assert.equal(shape.head,true);assert.equal(shape.gap,true);
  assert.ok(shape.points.includes(undefined));
  const ring=makeDrawing("ring",[p(0,0),p(3,4)])!;
  assert.equal(ring.radius,5);
  assert.ok(outline(ring,(x,y)=>x<0?undefined:floor(x,y)).gap);
});
test("the complete drawing follows layer rotation, translation, scale and invalid-drop recovery",()=>{
  const m=makeDrawing("area",points)!,move=beginMove([m],(x,y)=>x>12?undefined:floor(x,y));
  assert.ok(move.move(2,2,Math.PI/2,1.5));
  const transformed=verticesOf(m);
  assert.equal(area(transformed),27);
  for(const [x,y,z] of transformed)assert.equal(z,floor(x,y));
  assert.equal(move.move(10,0),false);
  assert.deepEqual(verticesOf(m),transformed);
  move.restore();assert.deepEqual(verticesOf(m),points);
});
test("reprojection reuses floor samples until control vertices or the angle change",()=>{
  let calls=0;
  const sample=outlineCache((x,y)=>{calls++;return floor(x,y);});
  const m=makeDrawing("cone",[p(0,0),p(10,0)])!;
  const first=sample(m),count=calls;
  assert.ok(count>0);
  assert.equal(first,sample(m));assert.equal(calls,count);
  m.shape={...m.shape!,angle:120};
  assert.notEqual(sample(m),first);
  const next=sample(m);m.point=p(1,3);
  assert.notEqual(next,sample(m));
});
test("all drawing types preserve color, clip times and vertices across a plan round trip",()=>{
  const marks=(["area","cone","ring","route","arrow","freehand"] as const).map(kind=>{
    const m=makeDrawing(kind,kind==="ring"||kind==="arrow"||kind==="cone"?points.slice(0,2):points)!;
    m.ink="gold";return m;
  });
  const result=load(marks);
  assert.deepEqual(result,marks);
  assert.ok(result.every(m=>m.end===3000&&m.start===1000));
  const cone=result[1];
  for(const bad of [{...cone,shape:{...cone.shape,angle:360}},{...cone,shape:{kind:"unknown",points}},
    {...cone,shape:{kind:"route",points:[]}}, {...cone,shape:{kind:"area",points:points.slice(0,1)}},
    {...cone,shape:{kind:"freehand",points:[["x",0,0]]}},{...cone,ink:"red"},{...cone,radius:5},
    {...cone,assignment:{who:{kind:"raid"},check:"start"}}]){
    assert.throws(()=>load([bad as Mark]),/Invalid layer/);
  }
});
test("a fixed instruction inside a tall UI panel can escape past its nearest free edge",()=>{
  const anchor={x:490,y:109,w:74,h:28};
  const bounds=[{x:490,y:21,w:980,h:42},{x:490,y:165,w:314,h:218}];
  const result=positionCaption(anchor,bounds,980,665);
  assert.ok(result.y>=293||Math.abs(result.x-490)>=199);
  assert.equal(bounds.length,3);
});

test("captions avoid numbered slots and earlier labels, preserving the original ground position",()=>{
  const occupied:Box[]=[{x:320,y:168,w:25,h:25}],anchor={x:320,y:200,w:82,h:30};
  const first=positionCaption(anchor,occupied,640,400);
  assert.equal(first.y,232);assert.equal(first.tipX,320);
  const second=positionCaption(anchor,occupied,640,400);
  assert.ok(Math.abs(second.x-320)>=82||Math.abs(second.y-first.y)>=30);
  assert.deepEqual(anchor,{x:320,y:200,w:82,h:30});
  const edge=positionCaption({...anchor,x:15,y:8},[],640,400);
  assert.ok(edge.x>=41&&edge.y>=15);
});
