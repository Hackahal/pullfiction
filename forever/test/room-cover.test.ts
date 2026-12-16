import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {roomCover} from "../src/room-cover.ts";
import {spriteVisibility} from "../src/sprite-visibility.ts";
import {clipBuilding} from "../src/visibility.ts";

function wall(){
  const item=new T.PlaneGeometry(120,120);
  item.addGroup(0,6,0);
  const mesh=new T.Mesh(item,[new T.ShaderMaterial({defines:{BLEND:0}})]);
  mesh.position.z=-40;mesh.updateMatrix();
  const camera=new T.PerspectiveCamera(60,1,.1,1000);
  const room=roomCover();
  room.add(mesh);
  const update=()=>{camera.updateMatrixWorld();room.update(camera,true,true);};
  update();
  return {mesh,room,camera,update};
}

test("a solid wall covers the shared diagonal, never an opening or a fading island",()=>{
  const {mesh,room,update}=wall();
  assert.ok(room.hidden(0,0,-80,2));
  assert.ok(!room.hidden(0,0,-39,1));
  assert.ok(!room.hidden(0,0,-46,6));
  mesh.geometry.groups[0].count=3;
  update();
  assert.ok(!room.hidden(0,0,-80,2));
  mesh.geometry.groups[0].count=6;
  mesh.material[0].defines.BLEND=1;update();
  assert.ok(!room.active);
  mesh.material[0].defines.BLEND=0;update();
  mesh.geometry.clearGroups();update();
  assert.ok(!room.active);
});

test("camera reversal, near clipping, and changing projection invalidate coverage",()=>{
  const {camera,room}=wall();
  camera.rotation.y=Math.PI;camera.updateMatrixWorld();room.update(camera,true);
  assert.ok(!room.active);
  camera.rotation.y=0;camera.updateMatrixWorld();room.update(camera,true);
  assert.ok(room.active);
  camera.near=42;camera.updateProjectionMatrix();room.update(camera,true);
  assert.ok(!room.active);
  room.update(undefined,false);
  assert.ok(!room.active);
});

test("a hidden group is restored before the next visibility decision",()=>{
  const {room}=wall();
  const geo=new T.PlaneGeometry(5,5);
  geo.addGroup(0,6,0);
  const mesh=new T.Mesh(geo);
  mesh.position.z=-90;mesh.updateMatrix();
  const clip=clipBuilding(mesh);
  const f=new T.Frustum();f.intersectsBox=()=>true;
  clip(f);
  clip.occlude(room);
  assert.equal(mesh.geometry.groups.length,0);
  clip.restore();
  assert.deepEqual(mesh.geometry.groups,geo.groups);
});

test("a particle trail reaching in front of an occluder is retained",()=>{
  const {camera,room}=wall(),sprites=spriteVisibility();
  const geo=new T.InstancedBufferGeometry();
  const data=new T.InstancedInterleavedBuffer(new Float32Array(19),19);
  geo.setAttribute("center",new T.InterleavedBufferAttribute(data,3,0));
  geo.instanceCount=1;
  const mesh=new T.Mesh(geo);
  mesh.position.z=-80;mesh.updateMatrixWorld();
  data.array[6]=data.array[7]=1;
  sprites.begin(camera);
  assert.ok(!sprites.visible(mesh,room));
  data.array[5]=55;
  assert.ok(sprites.visible(mesh,room));
  data.array[5]=0;mesh.position.x=100;mesh.updateMatrixWorld();
  assert.ok(!sprites.visible(mesh));
  data.array[3]=-100;
  assert.ok(sprites.visible(mesh));
});

test("a narrow unfilled doorway inside an otherwise solid group stays open",()=>{
  const geometry=new T.BufferGeometry();
  const vertices:number[]=[],indices:number[]=[];
  for(const [x0,x1] of [[-60,-.04],[.04,60]]){
    const i=vertices.length/3;
    vertices.push(x0,-50,0,x1,-50,0,x1,50,0,x0,50,0);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.addGroup(0,indices.length,0);
  const mesh=new T.Mesh(geometry,[new T.ShaderMaterial({defines:{BLEND:0}})]);
  mesh.position.z=-40;mesh.updateMatrix();
  const camera=new T.PerspectiveCamera(60,1,.1,1000);
  camera.updateMatrixWorld();
  const room=roomCover();room.add(mesh);room.update(camera,true);
  assert.ok(room.active);
  assert.equal(room.hidden(0,0,-80,.01),false);
  assert.equal(room.hidden(-15,0,-80,1),true);
  assert.equal(room.hidden(15,0,-80,1),true);
  assert.equal(room.hidden(10,0,-80,12),false);
  mesh.visible=false;room.update(camera,true,true);
  assert.equal(room.hidden(-15,0,-80,1),false);
});
