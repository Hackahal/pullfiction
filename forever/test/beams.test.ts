import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { beams } from "../src/beams.ts";
import { beamStyle, type Beam } from "../src/beam-events.ts";

const beam: Beam={start:100,end:2100,spell:689,from:"1:1",to:"2:1",attachment:35,
  texture:"read:id:186202",halfWidth:.25,avgSegLen:0,noiseScale:0,scrollPeriod:-.5,strands:1};
function setup(entries:Beam[]=[beam]) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const state={available:true,x:10,slot:34};
  const calls:string[]=[];
  const update=beams(scene,entries,(key,flags)=>{
    assert.equal(key,beam.texture);
    assert.equal(flags,1);
    return new T.Texture();
  },(key,slot,t,out)=>{
    calls.push(key+"@"+slot);
    if(key===beam.from && slot===-6) out.makeTranslation(0,0,-1);
    else if(key===beam.to && slot===state.slot && state.available) out.makeTranslation(state.x,0,-1);
    else return false;
    return true;
  });
  assert.equal(scene.children.length,1);
  const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  const pos=mesh.geometry.getAttribute("position"),uv=mesh.geometry.getAttribute("uv");
  function point(i:number) { return [pos.getX(i),pos.getY(i),pos.getZ(i),uv.getX(i),uv.getY(i)]; }
  return {mesh,point,state,calls,camera,at:(t:number)=>update(t,camera)};
}
test("beams use live attachment positions and collapse both ends with half-height UV",()=>{
  const {mesh,point,state,calls,at}=setup();
  at(99);
  assert.equal(mesh.visible,false);
  assert.deepEqual(calls,[]);
  at(225);
  assert.deepEqual(calls,["1:1@-6","2:1@35","2:1@34"]);
  assert.equal(mesh.geometry.drawRange.count,12);
  assert.deepEqual(point(0),[0,0,-1,.25,.5]);
  assert.deepEqual(point(1),[5,-.25,-1,.75,1]);
  assert.deepEqual(point(2),[5,.25,-1,.75,0]);
  assert.deepEqual(point(5),[10,0,-1,1.25,.5]);
  assert.equal(mesh.material.blendSrc,T.SrcAlphaFactor);
  assert.equal(mesh.material.blendDst,T.OneFactor);
  assert.equal(mesh.material.depthWrite,false);
  assert.equal(mesh.material.depthTest,true);
  assert.equal(mesh.material.side,T.DoubleSide);
  state.slot=35; state.x=6;
  calls.length=0;
  at(600);
  assert.deepEqual(calls,["1:1@-6","2:1@35"]);
  assert.deepEqual(point(5),[6,0,-1,1,.5]);
  state.available=false;
  at(650);
  assert.equal(mesh.visible,false);
  state.available=true;
  at(2100);
  assert.equal(mesh.visible,false);
});
test("camera-facing rails rotate with view and positive or disabled UV scroll is repeatable",()=>{
  const {camera,at,point}=setup([{...beam,scrollPeriod:1},{...beam,start:2100,end:3200,scrollPeriod:0}]);
  camera.rotateX(Math.PI/2);
  at(350);
  assert.ok(Math.abs(point(2)[2]+.75)<1e-6);
  assert.equal(point(0)[3],-.25);
  at(2200);
  assert.equal(point(0)[3],0);
});
test("deterministic strands share geometry by texture and survive scrubbing and paused frames",()=>{
  const {mesh,point,at}=setup([{...beam,avgSegLen:2.5,noiseScale:.02,strands:2},
    {...beam,start:1000,scrollPeriod:0}]);
  const buffer=mesh.geometry.getAttribute("position").array;
  at(452);
  assert.equal(mesh.geometry.drawRange.count,6*6*2);
  const first=point(2);
  assert.notDeepEqual(first,point(26));
  at(452);
  assert.deepEqual(point(2),first);
  at(1210);
  assert.equal(mesh.geometry.drawRange.count,6*6*2+12);
  assert.notDeepEqual(point(2),first);
  at(452);
  assert.deepEqual(point(2),first);
  assert.equal(mesh.geometry.getAttribute("position").array,buffer);
});

test("one-layer repeated ribbons require a decoded constant unit width and no active modifiers",()=>{
  const proc={type:0,values:[9394,1,1,0]};
  const authored={ID:9394,Flags:4,BlendMode:3,Red:255,Green:255,Blue:255,Alpha:255,
    StartWidth:1048576000,EndWidth:1048576000,WidthScaleCurveID:105,
    JointsPerMinorJoint:1,MinorJointsPerMajorJoint:1,TextureFileDataID:[186186,0,0],
    TextureRepeatLengthU:[1073741824,0,0],TextureCoordScaleU:Array(3).fill(1065353216)};
  const curve={status:"decoded",rows:{105:{ID:105,Type:0,Flags:1}}};
  const point={CurveID:105,OrderIndex:0,Pos:[0,1]};
  const run=(changes={},points:unknown[]=[point])=>beamStyle({9394:{
    ...beam,avgSegLen:2.78,textureFileDataIDs:[186186,0,0],rendererCompatible:false,
    authored:{...authored,...changes},
  }},{},proc,true,{tables:{Curve:curve,CurvePoint:{status:"decoded",rows:{...points}}}});
  assert.equal(run()?.repeatLength,2);
  assert.equal(run()?.texture,"read:id:186186");
  assert.equal(run({},[]),undefined);
  assert.equal(run({},[point,{...point,OrderIndex:1}]),undefined);
  assert.equal(run({},[{...point,Pos:[0,2]}]),undefined);
  for(const changes of [{Flags:0},{RenderLayer:2},{JointCount:1},{WaveHeight:1},{PulseSpeed:1},
    {JointsPerMinorJoint:3},{SpellChainEffectID:[9460,9461]},{EndWidth:0},
    {TextureRepeatLengthU:[0x7f800000,0,0]},{TextureRepeatLengthU:[1073741824,1,0]}])
    assert.equal(run(changes),undefined);
});

test("repeat length tracks live endpoint distance and combines with the authored scroll",()=>{
  const {point,state,at}=setup([{...beam,repeatLength:2}]);
  at(225);
  assert.equal(point(1)[3],2.75);
  assert.equal(point(5)[3],5.25);
  state.x=6;
  at(225);
  assert.equal(point(5)[3],3.25);
});
