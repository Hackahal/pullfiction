import assert from "node:assert/strict";
import test from "node:test";
import { Texture } from "three";
import {volumeShader} from "../src/atmosphere.ts";
import { lighting } from "../src/lighting.ts";
import { readSkin } from "../src/skin.ts";
import { worldModel } from "./world-model.ts";

function surface(flags=0, blend=0) {
  const data=worldModel(), table=data.readUInt32LE(0x88);
  data.writeUInt16LE(flags,table);
  data.writeUInt16LE(blend,table+2);
  const skin=readSkin(data);
  return (display:{displayID?:number;world?:boolean})=>
    skin.spawn({scale:1,...display},()=>new Texture())!.mesh.material[0];
}

test("actors, gear and world props share the live scene lighting uniforms",()=>{
  const spawn=surface();
  for(const display of [{displayID:1},{world:true}]) {
    const material=spawn(display);
    assert.ok(material.defines.M2_SURFACE);
    assert.equal(material.defines.M2_UNLIT,false);
    for (const [key,uniform] of Object.entries(lighting))
      assert.equal(material.uniforms[key],uniform);
    assert.equal(material.depthWrite,true);
    assert.equal(material.depthTest,true);
  }
  // A bare attachment is used by kit effects and sky meshes.
  assert.equal(spawn({}).defines.M2_SURFACE,false);
});

test("actor atmosphere follows the skinned normal on both renderers and WebGL multi-draw",()=>{
  const flags=surface()({displayID:1}).defines;
  for(const [gpu,defines] of [[true,flags],[false,flags],[false,{BATCH_ACTOR:true}]] as const){
    const code=volumeShader(gpu,defines,true);
    assert.ok(code.includes(gpu?"linear(u.view)*i.b.xyz":"mat3(viewMatrix)*m2Normal"));
    assert.ok(code.includes("dot(normalV,delta)"));
    assert.ok(code.includes("dot(normalV,volume[1].xyz)"));
    assert.ok(!code.includes("dot(face,ray)"));
  }
  assert.equal(volumeShader(false,{...flags,M2_UNLIT:true},true),"");
  for(const defines of [{...flags,DOODAD_INSTANCES:true},{BAKED_MASK:true},surface()({}).defines]){
    assert.ok(volumeShader(false,defines,true).includes("dot(face,ray)"));
  }
});

test("M2 unlit, Mod and Mod2x batches bypass the sun lobe, independently of alpha tests",()=>{
  for(const [flags,blend] of [[1,0],[1,1],[0,5],[0,6]])
    assert.equal(surface(flags,blend)({displayID:1}).defines.M2_UNLIT,true);
  const leaves=surface(4,1)({world:true});
  assert.equal(leaves.defines.M2_UNLIT,false);
  assert.equal(leaves.defines.BLEND,1);
});
