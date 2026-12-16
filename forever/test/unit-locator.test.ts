import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,OrthographicCamera,Vector3} from "three";
import {openSpace,screenTarget,translatedOrbit,nextPosition,gapLabel,centerHeight} from "../src/unit-locator.ts";
import type {Unit} from "../src/log.ts";
import type {Positioned} from "../src/frame.ts";

test("the reticle projects through the same perspective and asymmetric map cameras as the actor",()=>{
  for(const cam of [new PerspectiveCamera(42,1.5,.1,600),new OrthographicCamera(-12,12,6,-14,.1,1600)]){
    cam.up.set(1,0,0);
    cam.position.set(-5,21,30);cam.lookAt(0,20,0);cam.updateMatrixWorld();
    const p=new Vector3(3,19,1);
    const ndc=p.clone().project(cam);
    const actual=screenTarget(cam,p,1200,800);
    assert.ok(Math.abs(actual.x-(ndc.x+1)*600)<1e-6);
    assert.ok(Math.abs(actual.y-(1-ndc.y)*400)<1e-6);
    assert.equal(actual.behind,false);
    assert.deepEqual(p.toArray(),[3,19,1]);
  }
});
test("a target behind the camera stays on the correct shoulder, including near-plane crossings",()=>{
  const cam=new PerspectiveCamera(52,1.5,.1,1000);
  for(const z of [-3,-.001,0,.001,4]){
    for(const x of [-1,1]){
      const target=screenTarget(cam,{x,y:1,z},1200,800);
      assert.equal(target.behind,z>=0);
      assert.equal(Math.sign(target.x-600),x);
      assert.ok(target.y<400&&Number.isFinite(target.x+target.y));
    }
  }
  assert.ok(screenTarget(cam,{x:0,y:0,z:4},1200,800).y>800);
});
test("a locator stays clear of the roster, timeline, overlapping boss windows and edges",()=>{
  const bounds=[{left:16,top:58,width:260,height:360},{left:60,top:450,width:920,height:238},
    {left:300,top:50,width:314,height:113},{left:540,top:52,width:326,height:192}];
  const fit=openSpace(1024,690,144,38,bounds);
  assert.deepEqual(fit({x:485,y:321}),{x:485,y:321});
  for(let x=-100;x<1200;x+=16)for(let y=-400;y<1200;y+=25){
    const p=fit({x,y});
    assert.ok(p&&p.x>=78&&p.x<=946&&p.y>=67&&p.y<=665);
    for(const b of bounds)assert.ok(p.x<=b.left-78||p.x>=b.left+b.width+78||p.y<=b.top-25||p.y>=b.top+b.height+25);
  }
  assert.equal(openSpace(320,480,144,38,[{left:0,top:0,width:320,height:480}])({x:160,y:240}),undefined);
});
test("centering preserves the unclipped camera offset and does not change the saved free pose",()=>{
  const eye=[11,2,43] as [number,number,number],aim=[5,-3,31] as typeof eye;
  const centered=translatedOrbit({eye,aim},[-21,1,7]);
  assert.deepEqual(centered,{eye:[-15,6,19],aim:[-21,1,7]});
  assert.deepEqual(eye,[11,2,43]);assert.deepEqual(aim,[5,-3,31]);
});
test("gap seek skips invalid floors, conflicting samples and dead holds even when rewinding",()=>{
  const unit:Unit={type:"NPC",id:12,instance:3,role:"Enemy",entry:90,
    track:{breaks:[],samples:[100,200,300,400,700].map(t=>({x:0,y:0,t,facing:null}))}};
  function at(u:Unit,t:number){
    assert.equal(u,unit);
    if(t===200||t===300)return {kind:"unknown",reason:t===200?"floor":"conflict"} as const;
    return {kind:t===400?"interpolated":"observed",deadSince:t===400?390:undefined,
      x:0,y:0,z:5,t,vx:0,vy:0,facing:null} as Positioned;
  }
  assert.equal(nextPosition(unit,101,at),700);
  assert.equal(nextPosition(unit,700,at),undefined);
  assert.equal(nextPosition(unit,0,at),100);
  assert.equal(nextPosition(unit,100,at),700);
  assert.equal(gapLabel(at(unit,200)),"Unverified floor");
  assert.equal(gapLabel(undefined),"No position track");
  assert.equal(centerHeight(at(unit,400) as Positioned,2),5.25);
});
