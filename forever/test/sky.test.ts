import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { sky, skyResources, updateSky } from "../src/sky.ts";
import { worldModel } from "./world-model.ts";

const sample=(param:number,time:number,value:number)=>({param,time,colors:Array(18).fill(value)});
const light=(x:number,param:number,end:number)=>({map:7,params:[param,null,null,null,4],
  position:[x,0,0],falloffStart:end/2,falloffEnd:end});
const catalog={
  lights:[light(0,1,100),light(100,2,20),light(100,3,2)],
  params:[{id:1,skybox:0},{id:2,skybox:1},{id:3,skybox:0},{id:4,skybox:2}],
  samples:[sample(1,1800,0xff0000),sample(1,0,0),sample(2,1800,0x0000ff),sample(3,1800,0xffffff)],
  skyboxes:[{id:1,fileDataID:5},{id:2,fileDataID:6}],
};
const read=(key:string)=>{
  if(key==="catalog:lighting") return Buffer.from(JSON.stringify(catalog));
  assert.equal(key,"model:id:5");
  return worldModel(true);
};

test("skybox resolves clear profiles, camera coordinates and independent global UV clock",()=>{
  assert.deepEqual(skyResources(7,read),["catalog:lighting","model:id:5","read:id:3"]);
  const group=sky(7,read,k=>{assert.equal(k,"read:id:3");return new T.Texture();});
  const [dome,box]=group.children;
  assert(dome instanceof T.Mesh && box instanceof T.SkinnedMesh);
  const camera=new T.PerspectiveCamera();
  camera.position.x=115;
  updateSky(group,1500,camera);
  assert(group.position.equals(camera.position));
  assert.equal(box.visible,true);
  assert.equal(box.material[0].uniforms.skyUV.value.elements[6],.75);
  assert.equal(box.material[0].transparent,false);
  assert.equal(box.material[0].blending,T.AdditiveBlending);
  assert.equal(box.material[0].depthWrite,false);
  assert.equal(dome.material.uniforms.boxed.value,true);
  const fog=dome.material.uniforms.stops.value[5];
  assert.deepEqual(fog.toArray(),[.5,0,.5]);
  // The tighter sphere has no skybox. It replaces the larger sphere's model.
  camera.position.x=100;
  updateSky(group,2000,camera);
  assert.equal(box.visible,false);
  assert.equal(dome.material.uniforms.boxed.value,false);
  assert.deepEqual(fog.toArray(),[1,1,1]);
  camera.position.x=1024;
  updateSky(group,2500,camera);
  assert.deepEqual(fog.toArray(),[1,0,0]);
  camera.position.x=115;
  updateSky(group,2500,camera);
  assert.equal(box.material[0].uniforms.skyUV.value.elements[6],.25);
});
