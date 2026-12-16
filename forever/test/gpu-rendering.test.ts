import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {RenderItem} from "three/src/renderers/webgl/WebGLRenderLists.js";
import {gpuEffects} from "../src/gpu-effects.ts";
import {gpuVisibility} from "../src/gpu-visibility.ts";
import {gpuActors} from "../src/gpu-actors.ts";
import {sprites} from "../src/particle-sprites.ts";

function row(mesh:T.Mesh,material=mesh.material as T.Material):RenderItem{
  return {object:mesh,geometry:mesh.geometry,material,group:null,id:mesh.id,groupOrder:0,materialVariant:0,renderOrder:0,z:0};
}

test("GPU commands retain transparent order, texture limits, draw boundaries and emitter geometry",()=>{
  const sort=()=>{};
  const list={opaque:[],transparent:[] as RenderItem[],sort};
  const renderer={renderLists:{get:()=>list},capabilities:{maxTextureSize:16384}} as unknown as T.WebGLRenderer;
  const gpu=gpuEffects(renderer,new T.Scene(),new T.Camera());
  const barrier=row(new T.Mesh());
  const parts=Array.from({length:16},(_,i)=>{
    const part=sprites({keys:["a"],flags:0,modern:0,txac:0,blend:i===15?3:2,rows:1,columns:1,zoom:[1,1]},()=>new T.Texture(),2);
    part.data[0]=i+1;
    part.data[18]=i+20;
    part.finish(1);
    const original=part.mesh.geometry;
    gpu.collect(part.mesh);
    if(i===14)list.transparent.push(barrier);
    list.transparent.push(row(part.mesh));
    return {part,original};
  });
  const proxy=parts[0].part.mesh.geometry;
  let released=false;
  proxy.addEventListener("dispose",()=>{released=true;});
  list.sort();
  assert.equal(list.transparent[2],barrier);
  assert.deepEqual(list.transparent.map(r=>r.group),[
    {start:0,count:72},{start:72,count:12},null,{start:84,count:6},{start:90,count:6}
  ]);
  const commands=(list.transparent[0].material as T.ShaderMaterial).uniforms.commands.value.image.data;
  for(let i=0;i<16;i++){
    assert.equal(commands[i*16],i+1);
    assert.equal(commands[i*16+14],i+20);
    assert.equal(commands[commands[i*16+15]*4+16],i<12?i:i<14?i-12:0);
  }
  gpu.finish();
  for(const {part,original} of parts)assert.equal(part.mesh.geometry,original);
  gpu.dispose();
  assert.ok(released);
  assert.equal(list.sort,sort);
});

test("occlusion requires completed queries and resets on camera or geometry changes",()=>{
  let available=false,answer:number|boolean=0;
  const gl={ANY_SAMPLES_PASSED_CONSERVATIVE:1,QUERY_RESULT_AVAILABLE:2,QUERY_RESULT:3,
    createQuery:()=>({}),deleteQuery:()=>{},beginQuery:()=>{},endQuery:()=>{},
    getQueryParameter:(_:unknown,key:number)=>key===2?available:answer};
  const renderer={getContext:()=>gl,getRenderTarget:()=>null,getScissorTest:()=>false,
    getCurrentViewport:(v:T.Vector4)=>v.set(0,0,500,500)} as unknown as T.WebGLRenderer;
  const camera=new T.Camera(),gpu=gpuVisibility(renderer,camera);
  const terrain=new T.Mesh(),actor=new T.Mesh();
  terrain.geometry.setAttribute("uvw",new T.Float32BufferAttribute([1,1,1],3));
  terrain.geometry.setIndex([0,0,0]);
  function render(){
    const items=[row(terrain),row(actor)];
    gpu.compact(items);
    assert.equal(items.at(-1)?.object,actor);
    return items.length;
  }
  assert.deepEqual(Array.from({length:5},render),[2,2,2,3,2]);
  available=true;
  assert.equal(render(),1);
  camera.matrixWorldInverse.makeTranslation(0,0,1);
  assert.equal(render(),2);
  answer=false;
  assert.deepEqual(Array.from({length:4},render),[2,2,3,1]);
  terrain.geometry.index!.needsUpdate=true;
  assert.equal(render(),2);
  answer=1;
  assert.deepEqual(Array.from({length:4},render),[2,2,3,2]);
  gpu.dispose();
});

test("actor multi-draw uses bank offsets and preserves unsupported surface order",()=>{
  const renderer={extensions:{has:()=>true}} as unknown as T.WebGLRenderer;
  const scene=new T.Scene(),actor=gpuActors(renderer,scene,new T.Camera())!;
  const image=new T.Texture();
  const surface=new T.ShaderMaterial({
    defines:{OP:0,SECOND_UV:-1,M2_SURFACE:true,BLEND:0},
    uniforms:{primary:{value:image},jointOffset:{value:12},tint:{value:new T.Vector3(1,.5,.75)},
      opacity:{value:1},effectAlpha:{value:1},objectOpacity:{value:1}}
  });
  const skeleton=new T.Skeleton([new T.Bone()]);
  skeleton.computeBoneTexture();
  const part=()=>{
    const g=new T.PlaneGeometry();
    g.setAttribute("altUV",g.attributes.uv.clone());
    for(const a of ["skinIndex","skinWeight"])g.setAttribute(a,new T.Float32BufferAttribute(new Float32Array(16),4));
    const mesh=new T.SkinnedMesh(g,surface);
    mesh.skeleton=skeleton;
    actor.collect(mesh);
    const item=row(mesh);
    item.group={start:0,count:6} as unknown as T.Group;
    return item;
  };
  const separator=row(new T.Mesh());
  const rows=[part(),part(),separator,part()];
  actor.compact(rows);
  assert.equal(rows.length,3);
  assert.equal(rows[1],separator);
  const batch=rows[0].object as T.Object3D&{_multiDrawCount:number;_multiDrawStarts:Int32Array};
  assert.equal(batch._multiDrawCount,2);
  assert.equal(batch._multiDrawStarts[1],6*rows[0].geometry!.index!.array.BYTES_PER_ELEMENT);
  const data=(rows[0].material as T.ShaderMaterial).uniforms.draws.value.image.data;
  const tail=(rows[2].material as T.ShaderMaterial).uniforms;
  assert.equal(tail.draws.value.image.data,data);
  assert.equal(tail.drawBase.value,2);
  assert.equal(data[2*36+28],12);
  assert.equal(data[28],12);
  assert.equal(data[36+33],.5);
  actor.dispose();
  assert.equal(scene.children.length,0);
  skeleton.dispose();
});

test("no multi-draw extension leaves standard actor submission intact",()=>{
  const renderer={extensions:{has:()=>false}} as unknown as T.WebGLRenderer;
  assert.equal(gpuActors(renderer,new T.Scene(),new T.Camera()),undefined);
});

test("packed ribbon commands preserve both edges, atlas UVs and tint",()=>{
  const list={opaque:[],transparent:[] as RenderItem[],sort(){}};
  const renderer={renderLists:{get:()=>list},capabilities:{maxTextureSize:16384}} as unknown as T.WebGLRenderer;
  const gpu=gpuEffects(renderer,new T.Scene(),new T.Camera());
  const geometry=new T.BufferGeometry();
  const data=new T.InterleavedBuffer(new Float32Array([
    1,2,3,.75,.25, 4,5,6,.75,.5,
    7,8,9,.875,.25, 10,11,12,.875,.5,
  ]),5);
  geometry.setAttribute("position",new T.InterleavedBufferAttribute(data,3,0));
  geometry.setDrawRange(0,6);
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({transparent:true,defines:{BLEND:2},
    uniforms:{image:{value:new T.Texture()},effectAlpha:{value:.75},tint:{value:new T.Vector4(1,.5,.5,.25)}}}));
  mesh.userData.effectStream="ribbon";
  gpu.collect(mesh);list.transparent.push(row(mesh));list.sort();
  const words=(list.transparent[0].material as T.ShaderMaterial).uniforms.commands.value.image.data;
  assert.deepEqual([...words.slice(0,15)],[1,2,3,.75,4,5,6,.875,7,8,9,.25,10,11,12]);
  const header=words[15]*4;
  assert.deepEqual([...words.slice(header+16,header+24)],[0,.75,-1,.5,1,.5,.5,.25]);
  gpu.dispose();
});
