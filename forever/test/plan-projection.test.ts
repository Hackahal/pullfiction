import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {newLayer} from "../src/plan-document.ts";
import {planProjection} from "../src/plan-projection.ts";

test("a stationary camera reprojects a moving center on playback and reverse seeks",()=>{
  const cache=planProjection(),cam=new PerspectiveCamera(),layer=newLayer("Roam");
  layer.marks.push({point:[0,0,0],start:0,end:0,note:"Spread",anchor:{kind:"affected"}});
  cache.rebuild(new Map([[layer,[{start:0,end:3000}]]]));
  assert.deepEqual([20,20,50,21,21].map(t=>cache.unchanged(cam,t,800,600,1)),[false,true,false,false,true]);
});

test("reusing an overlay follows clip edges and linked windows on advance, rewind, exact cuts and replacement",()=>{
  const cache=planProjection(),cam=new PerspectiveCamera();
  const same=(ms:number)=>cache.unchanged(cam,ms,1280,720,1);
  const a=newLayer("Effect"),b=newLayer("Arrow");
  a.marks=[{point:[0,0,0],start:0,end:0,note:""}];
  b.rule={title:"Clips",trigger:{kind:"clips"}};
  b.marks=[{point:[0,0,0],start:75,end:80,note:""}];
  cache.rebuild(new Map([[a,[{start:50,end:90},{start:110,end:130}]],[b,[]]]));
  assert.deepEqual([0,49,50,51,75,80,81,91,110,120,115,89,79,76,74,60].map(same),
    [false,true,false,true,false,false,true,false,false,true,true,false,false,true,false,true]);
  cache.invalidate();assert.equal(same(60),false);
  cache.rebuild(new Map());assert.equal(same(60),false);assert.equal(same(0),true);
});
test("camera, projection, screen dimensions and pixel ratio invalidate the same paused view",()=>{
  const cache=planProjection(),camera=new PerspectiveCamera();
  const same=(w=1200,h=800,dpr=1)=>cache.unchanged(camera,70,w,h,dpr);
  assert.equal(same(),false);assert.equal(same(),true);
  camera.position.x=2;camera.updateMatrixWorld();assert.equal(same(),false);
  camera.zoom=1.1;camera.updateProjectionMatrix();assert.equal(same(),false);
  assert.equal(same(1000),false);assert.equal(same(1000,600),false);
  assert.equal(same(1000,600,2),false);assert.equal(same(1000,600,2),true);
});
