import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { groundSurfaces } from "../src/ground-surface.ts";
import { spells } from "../src/effects.ts";
import { readSkin } from "../src/skin.ts";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { worldModel } from "./world-model.ts";

function value(texture:T.DataTexture,i:number,j:number) {
  return T.DataUtils.fromHalfFloat(texture.image.data![j*17+i]);
}

test("terrain offsets are relative to the center in rotated, scaled model coordinates",()=>{
  const geometry=new T.PlaneGeometry(16,8), material=new T.ShaderMaterial();
  let queries=0;
  const bind=groundSurfaces([100,200,30],(x,y)=>{
    queries++;
    if (x<103) return;
    return 40+(x-104)*.25+(y-205)*.5;
  });
  const conform=bind(geometry,[material])!;
  const m=new T.Matrix4().makeRotationZ(Math.PI/2).scale(new T.Vector3(.5,.5,.5)).setPosition(4,5,13);
  conform(m);
  const texture:T.DataTexture=material.uniforms.groundOffsets.value;
  assert.equal(queries,17*17);
  assert.equal(material.uniforms.groundDiameter.value,16);
  assert.equal(texture.type,T.HalfFloatType);
  assert.equal(texture.format,T.RedFormat);
  assert.equal(texture.minFilter,T.LinearFilter);
  assert.equal(texture.magFilter,T.LinearFilter);
  assert.equal(value(texture,8,8),0);
  assert.equal(value(texture,16,8),4); // local +X maps to world +Y
  assert.equal(value(texture,8,0),2);
  assert.equal(value(texture,8,16),0); // unsupported floor
  const version=texture.version;
  conform(m.clone());
  assert.equal(texture.version,version);
  const second=new T.ShaderMaterial();
  bind(geometry,[second])!(m);
  assert.notEqual(second.uniforms.groundOffsets.value,texture);
  assert.equal(queries,17*17);
  conform(new T.Matrix4().makeTranslation(-100,-200,0));
  assert.equal(value(texture,16,8),0);
  conform(m);
  assert.equal(value(texture,16,8),4);
  assert.equal(queries,17*17+1);
});

test("pooled patches refresh on seeks without sharing offsets with free effects or other ground assets",()=>{
  const bytes=worldModel(), skin=readSkin(bytes), stage=new T.Scene(), camera=new T.Camera();
  function patch(fileDataID:number,x:number,start:number):Visual {
    return {id:1,instance:1,fileDataID,kit:245423,spell:1258753,scale:1,attachment:-1,loop:true,
      ground:{source:"1:1",stage:"Area Trigger Start",part:0,witness:start,
        point:{x,y:2,at:start,method:"sample",estimated:false}},
      plantedAt:start,start,end:start+100};
  }
  const data={units:[],origin:[1,1,1],visuals:[patch(329520,2,0),patch(329520,12,100),
    patch(10,2,0),{...patch(329520,2,0),ground:undefined}],effectMeshes:[329520,10],ribbonModels:[],particleModels:[],
    floor:{area:"two slopes",vertices:[[0,0,0],[8,0,8],[0,8,0],[10,0,8],[18,0,0],[10,8,8]],
      indices:[0,1,2,3,4,5]}} as unknown as Scene;
  const runner=spells(stage,data,()=>bytes,()=>new T.Texture(),()=>skin,(_key,_slot,_t,out)=>{
    out.identity(); return true;
  });
  function draw(t:number) {
    runner.begin();
    runner.finish(t,camera);
    const list:T.ShaderMaterial[]=[];
    stage.traverseVisible(node=>{
      if (node instanceof T.SkinnedMesh) list.push(...node.material);
    });
    return list;
  }
  const first=draw(25);
  assert.equal(first.length,3);
  const [ground]=first.filter(m=>m.defines.GROUND_CONFORM);
  assert.deepEqual(first.filter(m=>m.polygonOffset),[ground]);
  assert.equal(ground.polygonOffsetUnits,-4);
  const texture=ground.uniforms.groundOffsets.value;
  assert.equal(value(texture,16,8),1);
  assert.equal(draw(125)[0].uniforms.groundOffsets.value,texture);
  assert.equal(value(texture,16,8),-1);
  draw(25);
  assert.equal(value(texture,16,8),1);
});
