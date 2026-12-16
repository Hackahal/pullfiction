import test from "node:test";
import assert from "node:assert/strict";
import {handout} from "../src/plan-handout.ts";
import {newLayer,readStrategy,validMark,type Point} from "../src/plan-document.ts";
import {fillOf,roughnessOf,bendPoint,geometryOf,makeDrawing,outlineCache,outline,verticesOf} from "../src/plan-ink.ts";
import {animatedMark} from "../src/plan-studio.ts";
import {styleMarks} from "../src/plan-style.ts";
import {clipDepth,sketchCache,sketchKnots,strokes} from "../src/plan-sketch.ts";

const floor=(x:number,y:number)=>x*x*.01+y;
const p=(x:number,y:number):Point=>[x,y,floor(x,y)];
const route=()=>makeDrawing("route",[p(0,0),p(5,6),p(10,0)])!;

test("attachment switches ink on the same outline without overwriting the drawing",()=>{
  const m=makeDrawing("area",[p(0,0),p(8,0),p(8,8),p(0,8)])!;
  styleMarks([m],{roughness:2,fill:"cross",curved:true});
  const shape=outline(m,floor),paint=sketchCache(floor),drawn=paint(shape,m);
  assert.ok(drawn.stroke?.length&&drawn.hatch?.length);
  for(const anchor of [{kind:"boss",entry:1},{kind:"player",name:"Lin"},{kind:"affected"},{kind:"density"}] as const){
    m.anchor=anchor;
    assert.equal(fillOf(m),"solid");
    assert.deepEqual(paint(shape,m),{});
  }
  const other=route();
  styleMarks([m,other],{roughness:1,fill:"hatch"});
  assert.equal(other.roughness,1);
  delete m.anchor;
  assert.equal(m.roughness,2);
  assert.equal(m.fill,"cross");
  assert.deepEqual(paint(shape,m),drawn);
});

test("a range stays complete at a ledge without filling gaps in the ground drawing",()=>{
  const ring=makeDrawing("ring",[p(0,0),p(30,0)])!,sample=outlineCache((x,y)=>x>29?undefined:floor(x,y));
  assert.ok(sample(ring).gap);
  ring.anchor={kind:"boss",entry:250070};
  const rim=sample(ring);
  assert.ok(rim.closed&&!rim.gap);
  for(const [x,y,z] of rim.points as Point[]){
    assert.ok(Math.abs(Math.hypot(x,y)-30)<1e-8);
    assert.equal(z,ring.point[2]);
  }
  delete ring.anchor;
  assert.ok(sample(ring).gap);
});

test("live unit cues use precise ink while recorded ground paths retain the pen",()=>{
  const m=route(),paint=sketchCache(floor),shape=outline(m,floor);
  m.roughness=2;
  for(const replay of ["caster","facing","adds","toAdd","addAura","recipient","kick","groups","toRemoval"] as const){
    m.replay=replay;
    assert.deepEqual(paint(shape,m),{});
  }
  m.dash="dotted";
  assert.ok(paint(shape,m).stroke?.length);
  delete m.dash;
  for(const replay of ["example","paths","impactMove","crossing"] as const){
    m.replay=replay;
    assert.equal(roughnessOf(m),2);
    assert.ok(paint(shape,m).stroke?.length);
  }
});

test("round routes follow the terrain through editable points, including during draw-on",()=>{
  const m=route(),sample=outlineCache(floor),sharp=sample(m);
  styleMarks([m],{curved:true,head:false});
  const curved=sample(m);
  assert.notEqual(curved,sharp);
  assert.equal(curved.head,false);
  for(const a of verticesOf(m))assert.ok(curved.points.some(b=>a[0]===b?.[0]&&a[1]===b[1]));
  for(const [x,y,z] of curved.points as Point[])assert.equal(z,floor(x,y));
  assert.ok(geometryOf(m).length>3);
  const head=animatedMark({...m,motion:"Move along path"},{fade:1,progress:1,scale:1,t:.25});
  const trail=animatedMark({...m,motion:"Draw on"},{fade:1,progress:.25,scale:1,t:.25});
  assert.deepEqual(verticesOf(trail).at(-1),head.point);
  assert.equal(trail.curved,false);
  assert.equal(outline(m,x=>x>4&&x<6?undefined:0).gap,true);
});

test("round arrows bend between fixed ends and share their edit handle and animation path",()=>{
  const arrow=makeDrawing("arrow",[p(0,0),p(20,0)])!;
  arrow.curved=true;
  const path=geometryOf(arrow),middle=bendPoint(verticesOf(arrow),0,.5,false);
  assert.deepEqual(path[0],arrow.point);
  assert.deepEqual(path.at(-1),arrow.to);
  assert.ok(middle[1]>1);
  assert.deepEqual(path[path.length/2-.5],middle);
  const frame={fade:1,progress:.5,scale:1,t:.5};
  const trail=animatedMark({...arrow,motion:"Draw on"},frame);
  const head=animatedMark({...arrow,motion:"Move along path"},frame);
  assert.deepEqual(verticesOf(trail).at(-1),head.point);
  assert.ok(Math.abs(head.point[1]-middle[1])<.001);
  assert.deepEqual(geometryOf({...arrow,replay:"facing"}),verticesOf(arrow));
  assert.deepEqual(geometryOf({...arrow,curved:false}),verticesOf(arrow));
});

test("sketch pen is stable across frames and preserves exact measurement geometry",()=>{
  const ring=makeDrawing("ring",[p(0,0),p(10,0)])!;
  const before=outline(ring,floor);
  styleMarks([ring],{curved:true,roughness:2,fill:"cross"});
  assert.equal(ring.curved,undefined);
  assert.deepEqual(outline(ring,floor),before);
  assert.equal(sketchKnots(before),sketchKnots(before));
  assert.deepEqual(sketchKnots({...before,gap:true}),[]);
  const draw=()=>strokes([[0,0],[90,200],[140,50]],2,"solid");
  assert.deepEqual(draw(),draw());
  assert.ok(draw().some(s=>s.op==="bcurveTo"));
});

test("camera frames reuse terrain-space ink, hatching and arrow tips without resampling",()=>{
  let reads=0;
  const terrain=(x:number,y:number)=>{reads++;return floor(x,y);};
  const paint=sketchCache(terrain);
  const zone=makeDrawing("area",[p(0,0),p(20,0),p(15,9),p(1,10)])!;
  const arrow=route();
  for(const mark of [zone,arrow]){
    styleMarks([mark],{roughness:2,curved:true,dash:"dashed",fill:"cross"});
    const shape=outline(mark,terrain),ink=paint(shape,mark),before=reads;
    assert.ok(ink.stroke?.length);
    assert.ok(shape.head?ink.tip?.length:ink.hatch?.length);
    for(const path of [ink.stroke,ink.tip,ink.hatch])for(const point of path??[]){
      if(point)assert.equal(point[2],floor(point[0],point[1]));
    }
    for(let i=0;i<60;i++)assert.equal(paint(shape,mark),ink);
    assert.equal(reads,before);
    assert.deepEqual(paint(outline(mark,terrain),mark),ink);
    mark.roughness=1;
    assert.notEqual(paint(shape,mark),ink);
  }
  assert.deepEqual(paint(outline(zone,()=>undefined),zone),{});
});

test("a partially visible zone keeps its fill at both clip planes without closing floor gaps",()=>{
  const shape={closed:true,head:false,gap:false,points:[
    [-2,0,-2],[2,0,2],[2,1,2],[-2,1,-2]
  ] as Point[]};
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  assert.deepEqual(clipDepth(shape,identity),[[-1,0,-1],[1,0,1],[1,1,1],[-1,1,-1]]);
  assert.deepEqual(clipDepth({...shape,gap:true},identity),[]);
  assert.deepEqual(clipDepth({...shape,closed:false},identity),[]);
});

test("box tools round inward and the editable bounds survive a saved plan",()=>{
  const corners=[p(0,0),p(20,0),p(20,10),p(0,10)];
  const layer=newLayer("Shapes");
  for(const primitive of [undefined,"ellipse","diamond"] as const){
    const mark=makeDrawing("area",corners)!;
    mark.shape!.primitive=primitive;
    mark.curved=true;
    const points=geometryOf(mark);
    assert.ok(points.length>4);
    assert.ok(points.every(([x,y])=>x>=0&&x<=20&&y>=0&&y<=10));
    assert.deepEqual(verticesOf(mark),corners);
    layer.marks.push(mark);
  }
  const doc=handout({name:"Bounds",map:2981,encounter:3346,version:3,layers:[layer],
    steps:[{title:"Shapes",instruction:"",layers:[0]}]},new Set([0]),true).doc;
  assert.deepEqual(doc.layers[0].marks.map(m=>m.shape?.primitive),[undefined,"ellipse","diamond"]);
});

test("authored curves and ink survive a handout, invalid settings are rejected",()=>{
  const layer=newLayer("Bends"),m=route();
  styleMarks([m],{head:false,curved:true,roughness:2,dash:"dotted"});
  layer.marks=[m];
  const result=handout({name:"Guide",map:2981,encounter:3346,version:3,layers:[layer],steps:[{title:"Bends",instruction:"",layers:[0]}]},new Set([0]),true);
  assert.deepEqual(readStrategy(JSON.stringify(result.doc),2981,3346).layers[0].marks[0],m);
  for(const bad of [{curved:"yes"},{head:null},{roughness:3},{dash:"broken"}])
    assert.equal(validMark(Object.assign({},m,bad)),false);
});
