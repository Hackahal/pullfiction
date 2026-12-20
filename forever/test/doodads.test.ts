import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, PerspectiveCamera, SkinnedMesh, Sphere, Texture, Vector3 } from "three";
import { visibilityWindow } from "../src/visibility.ts";
import { doodadMeshes, updateDoodads } from "../src/doodads.ts";
import type { WorldDoodad } from "../src/stage.ts";
import { worldModel } from "./world-model.ts";
import {defaults,setGraphics} from "../src/graphics.ts";

test("the visibility cache always contains the camera image through pan, zoom and rotation",()=>{
  const camera=new PerspectiveCamera(42,2.5,.7,65536), changed=visibilityWindow();
  const p=new Vector3();
  let window, refreshed=0;
  for (let frame=0;frame<100;frame++) {
    camera.position.set(-5300+frame*.3,14500,90);
    if (frame===35) camera.rotateY(.6);
    if (frame===57) {camera.zoom=.72;camera.updateProjectionMatrix();}
    camera.updateMatrixWorld();
    const next=changed(camera);
    if (next) {window=next;refreshed++;}
    assert(window);
    for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,0,.998,.9999]) {
      p.set(x,y,z).unproject(camera);
      assert(window.containsPoint(p));
    }
  }
  assert(refreshed>=5 && refreshed<10);
});

test("doodads share a pose, preserve transforms and cull on camera movement",()=>{
  const item=(x:number,y:number):WorldDoodad=>({fileDataID:5,origin:[x,y,4],instance:x,index:0,
    source:"adt",color:0,matrix:[0,-2,0, 2,0,0, 0,0,2]});
  let reads=0;
  const group=doodadMeshes([item(105,20),item(106,20),item(900,20),item(105,50)],[100,20,4],
    key=>{ reads++; assert.equal(key,"model:id:5"); return worldModel(); },()=>new Texture());
  assert.equal(reads,1);
  assert.equal(group.children.length,1);
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  const camera=new PerspectiveCamera(65,1,0.2,1000);
  camera.up.set(0,0,1); camera.lookAt(1,0,0);
  updateDoodads(group,500,camera);
  const matrix=mesh.geometry.getAttribute("placement");
  assert.equal(mesh.geometry.instanceCount,3,"the 800-yard instance is still in view");
  assert.deepEqual([...matrix.array.slice(0,16)],[0,2,0,0,-2,0,0,0,0,0,2,0,5,0,0,1]);
  assert.equal(mesh.skeleton.bones[0].matrixWorld.elements[12],0.5);
  camera.lookAt(-1,0,0);
  updateDoodads(group,0,camera);
  assert.equal(mesh.geometry.instanceCount,2,"objects just behind the eye have a safety margin");
  camera.position.set(-20,0,0); camera.lookAt(-21,0,0);
  updateDoodads(group,0,camera);
  assert.equal(mesh.visible,false);
  camera.position.set(790,0,0); camera.lookAt(800,0,0);
  updateDoodads(group,250,camera);
  assert.equal(mesh.geometry.instanceCount,1);
  assert.equal(matrix.array[12],800);
  assert.equal(mesh.skeleton.bones[0].matrixWorld.elements[12],0.25);
});

test("vegetation stays visible at full zoom and retains precise root coordinates across camera movement",()=>{
  const model=worldModel();
  model.writeUInt16LE(1,model.readUInt32LE(0x88)+2);
  const root=14500.00013;
  const group=doodadMeshes([0,800,2300].map((x,i)=>({
    source:"clutter",patch:i*16,origin:[root+x,0,0],matrix:[1,0,0,0,1,0,0,0,1],
    fileDataID:5,instance:i,index:0,color:0,
  })),[0,0,0],()=>model,()=>new Texture(),new Set(),{msaa:true});
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  assert.equal(mesh.material[0].alphaToCoverage,true);
  const camera=new PerspectiveCamera(42,2,.95,65536);
  camera.up.set(0,0,1);
  for (const distance of [5,59,71,180,400,400,59]) {
    camera.position.set(root-distance,0,0);
    camera.lookAt(root,0,0);
    updateDoodads(group,500,camera);
    assert.equal(mesh.geometry.instanceCount,3);
    const data=mesh.geometry.getAttribute("placement").array;
    assert(Math.abs(mesh.position.x+data[12]-root)<.00003);
  }
  updateDoodads(group,250,camera);
  assert.equal(mesh.skeleton.bones[0].matrixWorld.elements[12],.25);
  try{
    for(const vegetation of [100,0,200,300]){
      setGraphics({...defaults,vegetation});
      updateDoodads(group,250,camera);
      assert.equal(mesh.geometry.instanceCount,vegetation/100);
    }
  }finally{setGraphics(defaults);}
});

test("cell packing matches individual sphere tests, order and sorting bounds through seeks and rebases",()=>{
  const root=14500.00013;
  const objects:WorldDoodad[]=Array.from({length:360},(_,i)=>({
    source:"clutter",origin:[root+2*i,0,0],matrix:[0,-1,0,1,0,0,0,0,1],
    fileDataID:5,instance:i,index:0,color:0,
  }));
  const group=doodadMeshes(objects,[0,0,0],()=>worldModel(),()=>new Texture(),new Set(),{msaa:true});
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  const camera=new PerspectiveCamera(42,1,.95,430);
  camera.up.set(0,0,1);
  const window=visibilityWindow();
  const model=new Sphere(new Vector3(),1).union(mesh.geometry.boundingSphere!);
  const actual=mesh.geometry.getAttribute("placement").array;
  assert(actual instanceof Float32Array);
  for (const [x,y,t] of [[-60,0,500],[-50,0,610],[5,30,800],[184,75,900],[212,0,150],[630,0,20],[-60,0,500]]) {
    camera.position.set(root+x,y,0);
    camera.lookAt(root+310,0,0);
    updateDoodads(group,t,camera);
    const frustum=window(camera);
    assert(frustum);
    const expected:number[]=[], ball=new Sphere();
    for (const {origin:[px]} of objects) {
      const pose=new Matrix4().set(0,-1,0,px, 1,0,0,0, 0,0,1,0, 0,0,0,1);
      const sphere=model.clone().applyMatrix4(pose);
      if (!frustum.intersectsSphere(sphere)) continue;
      ball.union(sphere);
      pose.setPosition(px-mesh.position.x,0-mesh.position.y,0-mesh.position.z);
      expected.push(...pose.elements);
    }
    ball.center.sub(mesh.position);
    assert.deepEqual(mesh.boundingSphere,ball);
    assert.equal(mesh.geometry.instanceCount,expected.length/16);
    assert.deepEqual(actual.slice(0,expected.length),Float32Array.from(expected));
  }
});

test("uploads cover changed transforms and preserve undrawn ranges without rewriting a stable prefix",()=>{
  const objects:WorldDoodad[]=[30,50,110,150].map((x,i)=>({
    source:"adt",origin:[x,0,0],matrix:[1,0,0,0,1,0,0,0,1],fileDataID:5,instance:i,index:0,color:0,
  }));
  const group=doodadMeshes(objects,[0,0,0],()=>worldModel(),()=>new Texture());
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  const camera=new PerspectiveCamera(42,1,.1,70);
  const geometry=mesh.geometry;
  camera.up.set(0,0,1);
  camera.lookAt(1,0,0);
  function draw(far:number,count:number) {
    camera.far=far;
    camera.updateProjectionMatrix();
    updateDoodads(group,50,camera);
    assert.equal(geometry.instanceCount,count);
  }
  const attr=mesh.geometry.getAttribute("placement");
  draw(70,2);
  attr.clearUpdateRanges();
  draw(100,3);
  assert.deepEqual(attr.updateRanges,[{start:32,count:16}]);
  draw(150,4);
  assert.deepEqual(attr.updateRanges,[{start:32,count:32}]);
  attr.clearUpdateRanges();
  draw(70,2);
  draw(150,4);
  assert.deepEqual(attr.updateRanges,[]);
});

test("the WebGPU candidate list respects ground cover without moving the camera",()=>{
  const objects:WorldDoodad[]=Array.from({length:96},(_,i)=>({
    source:"clutter",patch:i%48,origin:[0,0,0],matrix:[1,0,0,0,1,0,0,0,1],
    fileDataID:5,instance:i,index:0,color:0,
  }));
  const group=doodadMeshes(objects,[0,0,0],()=>worldModel(),()=>new Texture(),new Set(),{msaa:true},
    undefined,undefined,undefined,"compute");
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  const camera=new PerspectiveCamera(60,1,.1,120);
  camera.position.z=10;
  try{
    for(const vegetation of [300,100,0,200,300]){
      setGraphics({...defaults,vegetation});
      updateDoodads(group,50,camera);
      assert.equal(mesh.geometry.instanceCount,vegetation*.32);
    }
  }finally{setGraphics(defaults);}
});

test("large clutter keeps resident matrices across rotations and rebases them precisely",()=>{
  const root=14500.00013;
  const objects:WorldDoodad[]=Array.from({length:600},(_,i)=>({
    source:"clutter",origin:[root+i,0,0],matrix:[1,0,0,0,1,0,0,0,1],
    fileDataID:5,instance:i,index:0,color:0,
  }));
  const group=doodadMeshes(objects,[0,0,0],()=>worldModel(),()=>new Texture(),new Set(),{msaa:true});
  const mesh=group.children[0];
  assert(mesh instanceof SkinnedMesh);
  const camera=new PerspectiveCamera(60,1,.1,120);
  const ids=mesh.geometry.getAttribute("placementID");
  const table=mesh.material[0].uniforms.placementTable.value;
  assert.equal(ids.itemSize,1);
  let version=0;
  for(const [x,dir] of [[0,1],[0,-1],[350,1],[350,-1]]){
    camera.position.set(root+x,0,0);
    camera.lookAt(root+x+dir,0,0);
    updateDoodads(group,50,camera);
    if(dir===1)assert.ok(table.version>version);
    else assert.equal(table.version,version);
    version=table.version;
    assert.ok(mesh.geometry.instanceCount>0);
    for(let i=0;i<mesh.geometry.instanceCount;i++){
      const id=ids.getX(i);
      assert.ok(Math.abs(mesh.position.x+table.image.data[16*id+12]-root-id)<.00003);
    }
  }
});
