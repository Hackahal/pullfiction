import test from "node:test";
import assert from "node:assert/strict";
import {lineLayout,alignmentDrag} from "../src/plan-alignment.ts";
import type {Mark} from "../src/plan-document.ts";

const z=(x:number,y:number)=>x*.25+y*.125;
function mark(x:number,y:number):Mark{
  return {point:[x,y,z(x,y)],start:100,end:500,note:"Go",token:"Priest",assignment:{who:{kind:"slot",name:"Slot 1"}}};
}

test("straightening translates every vertex on terrain without editing the originals or swapping identities",()=>{
  const marks=[mark(2,7),mark(6,-1),mark(3,5)];
  marks[0].to=[5,9,0];
  marks[2].shape={kind:"route",points:[[5,7,0],[4,2,0]]};
  const before=structuredClone(marks);
  const keep=lineLayout(marks,"row","keep",z)!;
  assert.deepEqual(keep.copies.map(m=>m.point),[[4,7,z(4,7)],[4,-1,z(4,-1)],[4,5,z(4,5)]]);
  const auto=lineLayout(marks,"row","even",z)!;
  assert.equal(auto.minimum,4);
  assert.deepEqual(auto.copies[0].to,[7,9,z(7,9)]);
  assert.deepEqual(auto.copies[2].shape?.points,[[6,5,z(6,5)],[5,0,z(5,0)]]);
  assert.deepEqual(auto.copies[2].point,[4,3,z(4,3)]);
  assert.deepEqual(auto.copies[2].assignment,before[2].assignment);
  assert.equal(auto.copies[2].start,100);
  assert.equal(auto.copies[2].end,500);
  assert.deepEqual(marks,before);
  assert.equal(lineLayout(marks,"row","even",(x,y)=>x===5&&y===0?undefined:z(x,y)),undefined);
  assert.deepEqual(marks,before);
});

test("column to row keeps its span and order, including unequal gaps",()=>{
  const column=[mark(10,6),mark(7,6),mark(0,6)];
  const row=lineLayout(column,"row","keep",z)!;
  assert.equal(row.turning,true);
  assert.deepEqual(row.copies.map(m=>m.point),[[5,11,z(5,11)],[5,8,z(5,8)],[5,1,z(5,1)]]);
  assert.deepEqual(lineLayout(row.copies,"column","keep",z)!.copies.map(m=>m.point),column.map(m=>m.point));
  assert.equal(lineLayout(column,"row","even",z)!.minimum,5);
  assert.equal(lineLayout(column,"row",7.5,z)!.minimum,7.5);
  assert.equal(lineLayout(column,"row",0,z),undefined);
  assert.equal(lineLayout(column,"row",NaN,z),undefined);
});

test("stacked positions default to a usable even spread on request",()=>{
  const stack=[mark(0,0),mark(0,0),mark(0,0)];
  assert.equal(lineLayout(stack,"column","keep",z)!.minimum,0);
  assert.deepEqual(lineLayout(stack,"column","even",z)!.linePoints.map(p=>p[0]),[5,0,-5]);
});

test("guides preview first, then latch and release by projected distance per axis",()=>{
  const align=alignmentDrag([0,0,0],[[4,20,0],[22,5,0]]);
  const preview=align([3,5.5,0],[10,20],false,false);
  assert.equal(preview.snapped,false);
  assert.deepEqual(preview.guides.map(g=>g.kind),["delta","near","near"]);
  assert.deepEqual(align([3.5,5.25,0],[10,20],false,false).dest,[4,5,0]);
  assert.deepEqual(align([3.2,5.4,0],[10,20],false,false).dest,[4,5,0]);
  assert.deepEqual(align([3,5.5,0],[10,20],false,false).dest,[3,5.5,0]);
  assert.deepEqual(align([3.7,5.2,0],[10,20],false,true).dest,[3.7,5.2,0]);
  assert.deepEqual(align([2.5,3.8,0],[.5,.5],false,false).dest,[2.5,3.8,0]);
});

test("axis lock keeps the original fixed coordinate even when another line is close",()=>{
  const align=alignmentDrag([4.1,1,0],[[4,20,0],[22,5,0]]);
  const {dest,guides}=align([4.2,4.7,0],[10,10],true,false);
  assert.deepEqual(dest,[4.1,5,0]);
  assert.deepEqual(guides.map(g=>g.kind),["lock","snap"]);
  assert.deepEqual(align([4.2,4.7,0],[10,10],true,true).dest,[4.1,4.7,0]);
  assert.deepEqual(align([10,1.1,0],[10,10],true,false).dest,[10,1,0]);
});
