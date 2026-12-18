import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {drawDistance,fogWidth,rangeOf,setViewRange,unlimited,fogBlend} from "../src/draw-distance.ts";
import {visibilityWindow} from "../src/visibility.ts";
import {pullCamera} from "../src/pull-camera.ts";

test("the normal and flying cameras have a fixed 140 to 240 yard fog band",()=>{
  assert.equal(drawDistance(59),240);
  assert.equal(drawDistance(59)-fogWidth,140);
  assert.equal(drawDistance(400,true),240);
  assert.equal(drawDistance(80),240);
  assert.equal(drawDistance(81),241);
  assert.equal(drawDistance(400)-fogWidth,460);
});

test("fog follows the selected range and extends with orbit zoom only",()=>{
  const camera=new T.PerspectiveCamera();
  for(const base of [200,600]){
    setViewRange(camera,.12,drawDistance(30,false,base));
    assert.equal(rangeOf(camera),base);
    assert.equal(rangeOf(camera)-fogWidth,base-100);
    assert.equal(drawDistance(500,true,base),base);
    assert.equal(drawDistance(500,false,base)-fogWidth,560);
  }
});

test("distance rejects off-axis geometry before submission and preserves bounds crossing the limit",()=>{
  const camera=new T.PerspectiveCamera(42,3,.12,240);
  const changed=visibilityWindow();
  camera.updateMatrixWorld();
  const far=new T.Box3(new T.Vector3(181,-1,-202),new T.Vector3(185,1,-200));
  const overlap=new T.Box3(new T.Vector3(100,-1,-202),far.max);
  const planeOnly=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  assert.ok(planeOnly.intersectsBox(far));
  const narrow=changed(camera)!;
  assert.ok(!narrow.intersectsBox(far));
  assert.ok(!narrow.intersectsSphere(far.getBoundingSphere(new T.Sphere())));
  assert.ok(narrow.intersectsBox(overlap));
  assert.equal(changed(camera),undefined);
  setViewRange(camera,.12,drawDistance(400));
  assert.ok(changed(camera)!.intersectsBox(far));
  setViewRange(camera,.12,240);
  assert.ok(!changed(camera)!.intersectsBox(far));
  setViewRange(camera,.12,unlimited);
  assert.equal(rangeOf(camera),0);
  assert.ok(changed(camera)!.intersectsBox(far));
  assert.equal(rangeOf(new T.OrthographicCamera()),0);
});

test("a same-map encounter flight keeps the moving pivot clear even above a ridge",()=>{
  const offset=new T.Vector3(-39,0,45),aim=new T.Vector3(),eye=offset.clone();
  const shot=pullCamera({eye,aim,map:2981},2981,new T.Vector3(400,0,0),offset,()=>({low:0,high:130}),true);
  assert.ok(!shot.remote&&shot.duration>0);
  for(let i=0;i<=40;i++){
    shot.sample(shot.duration*i/40,eye,aim);
    const d=eye.distanceTo(aim);
    assert.ok(drawDistance(d)-fogWidth>=d+59.99);
    if(i===20)assert.equal(aim.x,200);
  }
  assert.equal(aim.x,400);
});

test("fog preserves the neutral contribution of additive spells and multiplicative shadows",()=>{
  const m=new T.ShaderMaterial();
  assert.equal(fogBlend(m),"solid");
  m.blending=T.AdditiveBlending;
  assert.equal(fogBlend(m),"add");
  m.blending=T.CustomBlending;
  m.blendSrc=T.DstColorFactor;m.blendDst=T.ZeroFactor;
  assert.equal(fogBlend(m),"multiply");
  m.blendDst=T.SrcColorFactor;
  assert.equal(fogBlend(m),"double");
});
