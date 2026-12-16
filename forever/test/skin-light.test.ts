import assert from "node:assert/strict";
import test from "node:test";
import { Texture } from "three";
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

test("M2 unlit, Mod and Mod2x batches bypass the sun lobe, independently of alpha tests",()=>{
  for(const [flags,blend] of [[1,0],[1,1],[0,5],[0,6]])
    assert.equal(surface(flags,blend)({displayID:1}).defines.M2_UNLIT,true);
  const leaves=surface(4,1)({world:true});
  assert.equal(leaves.defines.M2_UNLIT,false);
  assert.equal(leaves.defines.BLEND,1);
});
