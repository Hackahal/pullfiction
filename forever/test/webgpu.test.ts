import test from "node:test";
import assert from "node:assert/strict";
import {BufferGeometry,Float32BufferAttribute,Frustum,Matrix4,Mesh,PerspectiveCamera,ShaderMaterial} from "three";
import {guides} from "../src/visibility-inspector.ts";
import {useWebGPU} from "../src/game-bridge.ts";
import {clipBuilding,clipIndices,residentIndices,worldRange,worldRanges} from "../src/visibility.ts";
import {comparePixels} from "../src/webgpu-compare.ts";
import {program} from "../src/webgpu-shaders.ts";

test("renderer selection prefers capable WebGPU workers and respects explicit diagnostics",()=>{
  assert.equal(useWebGPU(new URLSearchParams(),true),true);
  assert.equal(useWebGPU(new URLSearchParams(),false),false);
  assert.equal(useWebGPU(new URLSearchParams("webgpu=0"),true),false);
  assert.equal(useWebGPU(new URLSearchParams("gpu=1"),true),false);
  assert.equal(useWebGPU(new URLSearchParams("gpu=1&webgpu=1"),true),true);
});

test("inspector guide lines stay finite through the lens and behind the source camera",()=>{
  const fixed=new PerspectiveCamera(42,2,.12,65536),eye=fixed.clone();
  for(const z of [-50,-30,0,45]){
    eye.position.z=z;eye.updateMatrixWorld();
    const lines=guides(fixed,eye,40);
    assert.ok(lines.length);
    for(const [a,b] of lines)for(const p of [a,b]){
      assert.ok(p.toArray().every(Number.isFinite));
      assert.ok(p.z>=-1.00001);
    }
  }
  eye.rotation.y=Math.PI;eye.updateMatrixWorld();
  assert.equal(guides(fixed,eye,40).length,0);
});

test("terrain sections keep short cells, omitted cells and world offsets",()=>{
  const g=new BufferGeometry(),pos=new Float32Array(435*3);
  for(let i=0;i<435;i++)pos[3*i]=Math.floor(i/145)*10;
  g.setAttribute("position",new Float32BufferAttribute(pos,3));
  g.setAttribute("uvw",new Float32BufferAttribute(pos,3));
  g.setIndex([0,2,1,1,2,3,290,291,292]);
  const m=new Mesh(g);
  m.position.x=30;m.updateMatrix();
  clipIndices(m,1,"compute");
  const range=worldRanges.get(g)!.get(0)!;
  assert.equal(range.index,g.index);
  assert.deepEqual(range.parts.map(p=>[p.start,p.count,p.box.min.x]),[[0,6,30],[6,3,50]]);
});

test("building sections preserve material boundaries and independent placement transforms",()=>{
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
  g.setIndex(Array.from({length:390},(_,i)=>i%3));
  g.addGroup(0,3,0);g.addGroup(3,387,1);
  for(const x of [-10,20]){
    const m=new Mesh(g);
    m.position.x=x;m.updateMatrix();clipBuilding(m,true);
    const runs=worldRanges.get(m.geometry)!;
    assert.deepEqual(runs.get(0)!.parts.map(p=>[p.start,p.count,p.box.min.x]),[[0,3,x]]);
    assert.deepEqual(runs.get(3)!.parts.map(p=>[p.start,p.count,p.box.min.x]),[[3,192,x],[195,192,x],[387,3,x]]);
    const cut=worldRange(m.geometry,6,195)!;
    assert.equal(cut.parent,runs.get(3));
    assert.deepEqual(cut.parts.map(p=>[p.start,p.count]),[[6,189],[195,6]]);
    assert.equal(worldRange(m.geometry,0,9),undefined);
  }
});

test("GPU terrain holds original indices while comparison WebGL changes its draw range",()=>{
  for(const mode of ["compute","compare"] as const){
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute([0,0,0,0,1,0,1,0,0,5,0,0,6,0,0,5,1,0],3));
    g.setIndex([0,1,2,3,4,5]);
    const mesh=new Mesh(g),original=g.index,clip=clipIndices(mesh,1,mode);
    for(const x of [0,-5,0]){
      assert.ok(clip(new Frustum().setFromProjectionMatrix(new Matrix4().makeTranslation(x,0,0))));
      assert.equal(residentIndices.get(g),original);
      assert.deepEqual([...original!.array],[0,1,2,3,4,5]);
      if(mode==="compare"){
        assert.equal(g.drawRange.count,3);
        assert.equal(g.index!.getX(0),x===0?0:3);
      }else assert.equal(g.index,original);
    }
    assert.equal(clip(new Frustum().setFromProjectionMatrix(new Matrix4().makeTranslation(15,0,0))),false);
  }
});

test("GPU readback compares RGB with WebGL origin, BGRA swizzle and row padding",()=>{
  const gl=Uint8Array.of(10,20,30,255,1,2,3,255);
  const gpu=new Uint8Array(512).fill(200);
  gpu.set([3,2,1],0);
  gpu.set([30,20,10],256);
  assert.deepEqual(comparePixels(gl,gpu,1,2,256,true),{changed:0,large:0,mean:0,peak:0,pixels:2});
  gpu[0]+=25;gpu[256]+=5;
  assert.deepEqual(comparePixels(gl,gpu,1,2,256,true),{changed:2,large:1,mean:5,peak:25,pixels:2});
  assert.throws(()=>comparePixels(gl,gpu,1,2,4,true),/shape/);
});

test("same-backend readback ignores padding and includes the final camera row",()=>{
  const a=new Uint8Array(512),b=a.slice();
  b[254]=255;b[256]=31;b[258]=2;
  const diff=comparePixels(a,b,1,2,256,false,true);
  assert.equal(diff.changed,1);assert.equal(diff.large,1);
  assert.equal(diff.mean,5.5);assert.equal(diff.peak,31);
});

test("water binds the ripple map while lava and slime keep a single texture",()=>{
  for(const PATH of [0,1,2,3]){
    const material=new ShaderMaterial({defines:{PATH},uniforms:{shallow:{value:null}}});
    const {images}=program(material);
    assert.deepEqual(images,PATH===3?["sheet"]:["sheet","ripples","shore","spectrum"]);
  }
});

test("multi-layer ground skins bind every source, unknown shader families fail loudly",()=>{
  const m=new ShaderMaterial({defines:{OP:27,SECOND_UV:1,GROUND_CONFORM:1,BLEND:0}});
  const p=program(m);
  assert.deepEqual(p.images,["primary","secondary","tertiary","groundOffsets"]);
  assert.match(p.code,/textureSampleLevel\(t3/);
  assert.match(p.code,/textureSample\(t2/);
  assert.throws(()=>program(new ShaderMaterial()),/No WebGPU material/);
});
