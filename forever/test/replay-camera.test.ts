import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {turn,flightStep,flightFocus,raidFraming} from "../src/replay-camera.ts";
import {sceneBlockers} from "../src/scene-blockers.ts";
import {visibilityStep,transitionLayer} from "../src/object-fade.ts";

test("camera fades reuse opaque program keys without blending into the private depth pass",()=>{
  const solid=new T.ShaderMaterial(), translucent=new T.ShaderMaterial({transparent:true});
  const coverage=new T.ShaderMaterial({alphaToCoverage:true});
  const source=new T.Mesh(new T.BufferGeometry(),[solid,translucent,coverage]);
  const layer=transitionLayer();
  const mesh=layer.show(source,.5);
  assert.deepEqual(mesh.material.map(m=>m.transparent),[false,false,false]);
  assert.deepEqual(mesh.material.map(m=>m.blending),[T.NormalBlending,T.NoBlending,T.NoBlending]);
  assert.equal(mesh.material[0].uniforms.objectOpacity.value,.5);
  assert.equal(solid.uniforms.objectOpacity,undefined);
});

test("visibility fades continuously, waits for clearance and can reverse without flashing",()=>{
  const start=visibilityStep(undefined,true,0)!;
  near(start.opacity,1);
  const mid=visibilityStep(start,true,180)!;
  near(mid.opacity,.5);
  const hidden=visibilityStep(mid,true,360)!;
  near(hidden.opacity,0);
  near(visibilityStep(hidden,false,10360)!.opacity,0);
  near(visibilityStep(hidden,false,10570)!.opacity,0);
  const returning=visibilityStep(hidden,false,10905)!;
  near(returning.opacity,.5);
  near(visibilityStep(returning,true,10905)!.opacity,.5);
  near(visibilityStep(returning,true,11085)!.opacity,0);
  near(visibilityStep(returning,false,11100)!.opacity,0);
  assert.equal(visibilityStep(returning,false,11970),undefined);
  near(visibilityStep(undefined,true,0,true)!.opacity,0);
});

test("only substantial foreground coverage clears props, even at shallow camera angles",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(42,1,.1,1000);
  camera.up.set(0,0,1);camera.position.set(0,-20,1.8);
  camera.lookAt(0,0,1);camera.updateMatrixWorld();
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  function blocked(x:number,y:number,z:number,w:number,h:number){
    const geo=new T.BoxGeometry(w,.4,h);
    const poses=new Float64Array(new T.Matrix4().makeTranslation(x,y,z).elements);
    return hiding.prop(geo,poses,new Float64Array([x,y,z,Math.hypot(w,.4,h)/2]),0);
  }
  assert.equal(blocked(2,-1,2,1,4),false,"beside");
  assert.equal(blocked(0,1,2,5,4),false,"behind");
  assert.equal(blocked(0,-4,.5,6,1),false,"low ledge");
  assert.equal(blocked(0,-4,1.5,.4,.6),false,"small detail");
  assert.equal(blocked(.7,-2,2,1,4),false,"one shoulder");
  assert.equal(blocked(0,-2,2,1,4),true,"trunk");
  assert.equal(blocked(0,-12,2,15,4),true,"wall");
  hiding.reset(camera);hiding.add(new T.Vector3(),10);
  assert.equal(blocked(0,-5,3.6,6,1.8),true,"wall across a tall boss's lower torso");
  assert.equal(blocked(3,-5,3.6,1,7),false,"beside a tall boss");
});

const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,a+" differs from "+b);
test("free flight uses camera pitch, horizontal strafe and normalized Benilla speed",()=>{
  const front=new T.Vector3(.6,0,-.8);
  const move=(...codes:string[])=>flightStep(front,new Set(codes),.1);
  near(move("KeyW").z,-8);
  near(move("KeyS").x,-6);
  near(move("KeyD").y,-10);
  near(move("KeyA").y,10);
  near(move("Space").z,10);
  near(move("KeyC").z,-10);
  near(move("KeyW","KeyS","Space","KeyC").length(),0);
  near(move("KeyW","KeyA","Space").length(),10);
  near(move("KeyW","KeyD","ControlLeft").length(),50);
  near(move("KeyW","ShiftLeft").length(),50);
});
test("rightward mouse look turns right and pitch stops one degree short of vertical",()=>{
  const front=new T.Vector3(1,0,0);
  turn(front,Math.PI/.006,0);
  near(front.y,-1);
  turn(front,0,-100000);
  near(front.z,Math.sin(89*Math.PI/180));
  turn(front,0,100000);
  near(front.z,-Math.sin(89*Math.PI/180));
  near(front.length(),1);
});
test("free flight clears scenery up to the visible raid without moving the eye",()=>{
  const camera=new T.PerspectiveCamera(42,1,.1,1000);
  camera.position.set(1,2,70);camera.updateMatrixWorld();
  const focus=flightFocus();
  const front=new T.Vector3(1,2,13),back=new T.Vector3(1,2,100);
  near(focus(camera,[front,back]).distance,55);
  near(focus(camera,[front,back]).floor,13);
  near(focus(camera,[back]).distance,5);
  assert.deepEqual(camera.position.toArray(),[1,2,70]);
});
test("fit raid projects the front and back ranks inside the safe frame at multiple aspects",()=>{
  const aim=new T.Vector3(0,0,2);
  const points=[new T.Vector3(-5,17,1),new T.Vector3(40,22,10),new T.Vector3(-35,-29,-6)];
  for(const aspect of [.6,1.8,3.5]){
    const camera=new T.PerspectiveCamera(42,aspect,.1,1000);
    const boom=new T.Vector3(1,2,3).normalize(), fit=raidFraming();
    const distance=fit(points,aim,boom,42,aspect,0);
    camera.up.set(0,0,1);camera.position.copy(aim).addScaledVector(boom,distance);
    camera.lookAt(aim);camera.updateMatrixWorld();
    for(const p of points)for(const dz of [0,3]){
      const q=p.clone().setZ(p.z+dz).project(camera);
      assert.ok(Math.max(Math.abs(q.x),Math.abs(q.y))<=.72);
    }
    const contracted=fit([aim],aim,boom,42,aspect,17);
    assert.ok(contracted>14&&contracted<distance);
    near(fit([aim],aim,boom,42,aspect,4000),14);
    near(fit(points,aim,boom,42,aspect,4016),distance);
  }
});

test("overlapping props are removed individually and restored when the subject moves",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(42,1,.1,1000);
  camera.position.z=20;camera.updateMatrixWorld();
  const geometry=new T.BoxGeometry(2,2,2);
  const poses=new Float64Array(64),bounds=new Float64Array(16);
  for(const [i,x,z] of [[0,0,10],[1,0,14],[2,4,10],[3,0,-1]]){
    new T.Matrix4().makeTranslation(x,0,z).toArray(poses,i*16);
    bounds.set([x,0,z,2],i*4);
  }
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  const hidden=()=>[0,1,2,3].map(i=>hiding.prop(geometry,poses,bounds,i));
  assert.deepEqual(hidden(),[true,true,false,false]);
  hiding.reset(camera);hiding.add(new T.Vector3(-6,0,0),2);
  assert.deepEqual(hidden(),[false,false,false,false]);
  assert.deepEqual(camera.position.toArray(),[0,0,20]);
});

test("a pillar and a floor in the same WMO draw can be separated without cutting either one",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(42,1,.1,1000);
  camera.position.z=20;camera.updateMatrixWorld();
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute([
    -10,-10,0, 10,-10,0, 10,10,0, -10,10,0,
    -1,-1,8, 1,-1,8, 1,1,8, -1,1,8,
  ],3));
  geo.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);geo.addGroup(0,12,4);
  const placement=hiding.building(geo,new T.Matrix4());
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  assert.ok(placement.update());
  const output=geo.clone();placement.filter(output);
  assert.deepEqual(output.groups,[{start:0,count:6,materialIndex:4}]);
  assert.equal(geo.groups[0].count,12);
  assert.equal(placement.update(),false);
  hiding.add(new T.Vector3(0,0,8),2);
  assert.ok(placement.update());
  const full=geo.clone();placement.filter(full);
  assert.equal(full.groups[0].count,12);
});

test("welded walls fade independently of the floor and adjacent wall",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(50,1,.1,100);
  camera.up.set(0,0,1);camera.position.set(0,-12,5);camera.lookAt(0,0,1);
  camera.updateMatrixWorld();
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute([
    -5,-5,0, 5,-5,0, 5,5,0, -5,5,0, -5,-5,12, 5,-5,12, 5,5,12
  ],3));
  geo.setIndex([0,1,2,0,2,3, 0,1,5,0,5,4, 1,2,6,1,6,5]);
  geo.addGroup(0,18,0);
  const placement=hiding.building(geo,new T.Matrix4());
  hiding.reset(camera);hiding.add(new T.Vector3(),2);placement.update();
  const out=geo.clone();placement.filter(out);
  assert.deepEqual(out.groups.map(g=>[g.start,g.count]),[[0,6],[12,6]]);
  camera.position.y=12;camera.lookAt(0,0,1);camera.updateMatrixWorld();
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  assert.ok(placement.update());
  const restored=geo.clone();placement.filter(restored);
  assert.deepEqual(restored.groups,geo.groups);
});

test("overhead sight lines leave offset scenery and low steps intact while clearing a roof",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(42,1,.1,1000);
  camera.position.z=20;camera.updateMatrixWorld();
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  const props=new T.BoxGeometry(1,1,6);
  assert.equal(hiding.prop(props,new Float64Array(new T.Matrix4().makeTranslation(2.1,0,10).elements),
    new Float64Array([2.1,0,10,3.1]),0),false);
  for(const z of [.25,.75,1,8]){
    const plane=new T.PlaneGeometry(12,12);
    plane.addGroup(0,6,0);
    const placement=hiding.building(plane,new T.Matrix4().makeTranslation(0,0,z));
    assert.equal(placement.update(),z===8);
  }
});

test("a freestanding column fades as a unit across hard edges and material seams",()=>{
  const hiding=sceneBlockers(),camera=new T.PerspectiveCamera(50,1,.1,100);
  camera.up.set(0,0,1);camera.position.set(0,-12,5);camera.lookAt(0,0,1);
  camera.updateMatrixWorld();
  const geo=new T.BoxGeometry(2,2,8);
  const placement=hiding.building(geo,new T.Matrix4().makeTranslation(0,-6,4));
  hiding.reset(camera);hiding.add(new T.Vector3(),2);
  assert.ok(placement.update());
  const out=geo.clone();placement.filter(out);
  assert.equal(out.groups.length,0);
});
