import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

test("global spell bones share only within one frame and camera, with independent material clocks",()=>{
  const scene=new T.Scene(), camera=new T.Camera();
  const visuals:Visual[]=[1,2,3,4].map(id=>({
    id,instance:1,kit:1,spell:1,fileDataID:id<=2?5:6,attachment:-1,scale:1,
    start:id*20,end:3000,loop:true,
  }));
  const data={visuals,ribbonModels:[],particleModels:[],effectMeshes:[5,6]} as unknown as Scene;
  const meshes:T.SkinnedMesh[]=[];
  const poses:number[]=[], clocks:number[]=[];
  function skin(key:string) {
    return {spawn() {
      const mesh=new T.SkinnedMesh();
      const skeleton=new T.Skeleton([new T.Bone()]);
      mesh.skeleton=skeleton;
      meshes.push(mesh);
      function animateMaterials(_id:number,elapsed:number) { clocks.push(elapsed); return true; }
      function animate(id:number,elapsed:number,now:number) {
        assert.equal(mesh.skeleton,skeleton);
        poses.push(now);
        return animateMaterials(id,elapsed);
      }
      return {mesh,animateVisual:animate,animateMaterials,globalBones:key==="model:id:5"};
    }};
  }
  const fx=spells(scene,data,()=>new Uint8Array(),()=>new T.Texture(),
    skin as unknown as Parameters<typeof spells>[4],()=>false);
  const hosts=visuals.map(()=>({mesh:new T.Group()}) as unknown as Parameters<typeof fx.show>[1]);
  function frame(t:number,turn:boolean) {
    poses.length=0;
    clocks.length=0;
    fx.begin();
    for (const [i,host] of hosts.entries()) {
      camera.rotation.z=i===1 && turn ? .01 : 0;
      fx.show((i+1)+":1",host,t,camera.quaternion,false);
    }
    fx.finish(t,camera);
  }
  frame(400,false);
  assert.deepEqual(poses,[400,400,400]);
  assert.deepEqual(clocks,[380,360,340,320]);
  assert.equal(meshes[0].skeleton,meshes[1].skeleton);
  assert.notEqual(meshes[2].skeleton,meshes[3].skeleton);
  // Spell children follow the entire socket transform, even if the body
  // is moved between frames with a shared animation palette.
  const body=hosts[0].mesh;
  body.position.set(1,2,3);
  body.updateMatrixWorld(true);
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(meshes[0].matrixWorld).toArray(),[1,2,3]);
  body.position.set(-5,4,0);
  frame(400,true);
  body.updateMatrixWorld(true);
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(meshes[0].matrixWorld).toArray(),[-5,4,0]);
  assert.deepEqual(poses,[400,400,400,400]);
  assert.notEqual(meshes[0].skeleton,meshes[1].skeleton);
  frame(100,false);
  assert.deepEqual(poses,[100,100,100]);
  assert.equal(meshes[0].skeleton,meshes[1].skeleton);
});
