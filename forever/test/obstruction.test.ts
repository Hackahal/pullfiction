import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { modelHull, obstructions } from "../src/obstruction.ts";

test("the nearest collision surface pulls the eye forward without mutating orbit distance",()=>{
  const walls=obstructions(), surface=new T.PlaneGeometry(10,10);
  const aim=new T.Vector3(-65,327,1), eye=aim.clone().setZ(21), out=new T.Vector3();
  for (const z of [16,9]) walls.add(surface,new T.Matrix4().makeTranslation(aim.x,aim.y,z));
  assert.equal(walls.clip(aim,eye,out).z,8.6);
  assert.equal(eye.z,21);
  assert.equal(walls.clip(aim,eye,out).z,8.6);
  aim.x+=70; eye.x+=70;
  assert.ok(walls.clip(aim,eye,out).equals(eye));
  aim.x-=70; eye.x-=70;
  assert.equal(walls.clip(aim,eye,out).z,8.6);
});

test("moving cameras match exhaustive double-sided raycasts on shared, transformed hulls",()=>{
  const walls=obstructions(), hull=new T.BoxGeometry(18,30,7,9,10,5);
  const center=new T.Vector3(-5054,4868,1142);
  const material=new T.MeshBasicMaterial({side:T.DoubleSide});
  const meshes=[-19,16].map(x=>{
    const mesh=new T.Mesh(hull,material);
    mesh.matrixWorld.compose(center.clone().setX(center.x+x),
      new T.Quaternion().setFromEuler(new T.Euler(.1,.2,x/30)),new T.Vector3(1,.8,1.3));
    walls.add(hull,mesh.matrixWorld);
    return mesh;
  });
  const ray=new T.Raycaster(), out=new T.Vector3();
  for(let i=0;i<120;i++) {
    const theta=i*Math.PI/60;
    const eye=center.clone().add(new T.Vector3(78*Math.sin(theta),77*Math.cos(theta),9*Math.sin(theta*3)));
    const dir=eye.clone().sub(center);
    ray.far=dir.length()+.4;
    ray.near=.05;
    ray.set(center,dir.normalize());
    const hit=ray.intersectObjects(meshes,false)[0];
    const expected=center.clone().addScaledVector(dir,Math.max(.05,(hit?.distance ?? ray.far)-.4));
    assert.deepEqual(walls.clip(center,eye,out),expected);
  }
});

test("render culling cannot remove camera faces and a new hull invalidates the static ray",()=>{
  const walls=obstructions(), surface=new T.PlaneGeometry(34,2,17,1);
  const aim=new T.Vector3(16.5,.4,0), eye=aim.clone().setZ(20), out=new T.Vector3();
  assert.deepEqual(walls.clip(aim,eye,out),eye);
  // The target pair is in the short final run. Swapping the render index
  // must leave the complete original collision data available.
  walls.add(surface,new T.Matrix4().makeTranslation(0,0,9));
  surface.setIndex([0,1,2]);
  assert.equal(walls.clip(aim,eye,out).z,8.6);
  assert.deepEqual(walls.clip(aim,aim,out),aim);
});

test("doodad hulls use collision tables, independent of the visible skin",()=>{
  const bytes=Buffer.alloc(400);
  assert.equal(modelHull(bytes),undefined);
  [3,336,3,344].forEach((n,i)=>bytes.writeUInt32LE(n,236+4*i));
  [0,2,1].forEach((n,i)=>bytes.writeUInt16LE(n,336+2*i));
  bytes.writeFloatLE(14.5,344);
  const geo=modelHull(bytes)!;
  assert.deepEqual([...geo.index!.array],[0,2,1]);
  assert.equal(geo.getAttribute("position").getX(0),14.5);
  bytes.writeUInt16LE(3,336);
  assert.throws(()=>modelHull(bytes),/index/);
});
