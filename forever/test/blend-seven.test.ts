import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import { readSkin } from "../src/skin.ts";
import { program } from "../src/webgpu-shaders.ts";
import { worldModel } from "./world-model.ts";

// An animated triangle with independent coverage, secondary and tint tracks.
function layered({blend=7,shader=0x8004,first=0,second=32767,missing=false,shared=false}={}) {
  const base=worldModel(), b=Buffer.concat([base,Buffer.alloc(400)]);
  let end=base.length;
  function array(field:number,n:number,stride:number) {
    b.writeUInt32LE(n,field);
    b.writeUInt32LE(end,field+4);
    end+=n*stride;
    return end-n*stride;
  }
  function track(field:number,start:number,stop=start) {
    b.writeInt16LE(1,field);
    b.writeInt16LE(-1,field+2);
    b.writeUInt32LE(1,array(field+4,1,8)+4);
    b.writeUInt32LE(500,array(field+12,2,4)+4);
    const values=array(field+20,2,2);
    b.writeInt16LE(start,values);
    b.writeInt16LE(stop,values+2);
  }
  const draw=b.readUInt32LE(b.readUInt32LE(0x50)+36);
  b.writeUInt16LE(shader,draw+2);
  b.writeUInt16LE(0,draw+8);
  b.writeUInt16LE(2,draw+14);
  b.writeUInt16LE(0,draw+20);
  b.writeUInt16LE(blend,b.readUInt32LE(0x88)+2);
  array(0x94,2,2);
  b.writeUInt16LE(65535,array(0x9c,2,2)+2);
  const lookup=array(0xa4,shared?1:2,2);
  if (!shared) b.writeUInt16LE(missing?65535:1,lookup+2);
  const channels=array(0x64,2,28);
  track(channels,first);
  track(channels+28,second);
  track(array(0x54,1,56)+28,32767,0);
  return readSkin(b);
}

test("Mod_AddAlpha can add RGB without covering the destination, on both backends",()=>{
  for (const second of [32767,16384]) {
    const rig=layered({second}).spawn({scale:1,alpha:153},()=>new T.Texture())!;
    const m=rig.mesh.material[0], u=m.uniforms;
    assert.equal(m.blendSrc,T.OneFactor);
    assert.equal(m.blendDst,T.OneMinusSrcAlphaFactor);
    assert.equal(m.defines.OP,21);
    for(const t of [0,250,500,750,250,0]){
      assert.ok(rig.animateMaterials(0,t,t));
      assert.equal(m.visible,t<500);
      assert.equal(u.opacity.value,0);
      assert.equal(u.tintAlpha.value,Math.max(0,1-t/500));
    }
    rig.setVisibility(.5);
    assert.equal(u.effectAlpha.value,.3);
    const {code}=program(m);
    assert.match(code,/shine=s.rgb\*s.a;/);
    assert.match(code,/rgb\*=u.b.z\*u.b.y;/);
    assert.match(m.fragmentShader,/gl_FragColor.rgb \*= tintAlpha \* objectOpacity/);
  }
});

test("secondary fallback weights, other blends and multiply shaders cannot resurrect a hidden batch",()=>{
  for (const options of [{second:0},{missing:true},{shared:true},{first:-1},
      {blend:2},{blend:4},{shader:0x8015},{shader:0x4014}]) {
    const rig=layered(options).spawn({scale:1},()=>new T.Texture())!;
    assert.ok(rig.animateMaterials(0,0,0));
    assert.equal(rig.mesh.material[0].visible,false,JSON.stringify(options));
  }
  const rig=layered({first:32767,second:0}).spawn({scale:1},()=>new T.Texture())!;
  for(const t of [250,500,0]){
    rig.animateMaterials(0,t,t);
    const m=rig.mesh.material[0];
    assert.equal(m.visible,t<500);
    assert.equal(m.uniforms.opacity.value,1-t/500);
    assert.equal(m.uniforms.tintAlpha.value,1-t/500);
  }
});

test("the spell mesh observer counts the same passes after a reverse seek",()=>{
  const visuals=[{id:1,instance:1,kit:2,spell:3,fileDataID:4,attachment:-1,scale:1,start:0,end:1000}];
  const data={visuals,ribbonModels:[],particleModels:[],effectMeshes:[4]} as unknown as Scene;
  const skin=layered(), camera=new T.Camera(), batches:number[]=[];
  const fx=spells(new T.Scene(),data,()=>new Uint8Array(),()=>new T.Texture(),()=>skin,
    ()=>false,(_,kind,index)=>{if(kind==="mesh")batches.push(index);});
  const host={mesh:new T.Group()} as unknown as Parameters<typeof fx.show>[1];
  for(const t of [0,500,750,250,0]){
    batches.length=0;
    fx.begin();
    fx.show("1:1",host,t,camera.quaternion,false);
    fx.finish(t,camera);
    assert.deepEqual(batches,t<500?[0]:[]);
  }
});
