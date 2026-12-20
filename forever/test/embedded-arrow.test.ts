import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { embeddedArrowMeshes } from "../src/embedded-arrow.ts";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

const target = {id:2,instance:1,speed:40,ranged:true,attachment:34};
const complete: Visual = {
  id:1, instance:1, spell:20904, kit:11618, fileDataID:165592, attachment:-1, scale:1,
  missile:target, animation:144, loop:true, start:100, end:600
};
const plain = {...complete, kit:30183, fileDataID:137240};
const scene = {version:"1.60.1.71346", visuals:[plain,complete], effectMeshes:[137240,165592], ribbonModels:[137240]};

test("only the plain shaft of a complete paired flight is redundant, in either row order",()=>{
  const concussive = scene.visuals.map(v=>({...v,spell:5116}));
  const visuals = [plain, ...concussive.slice().reverse(), complete, {...plain,kit:12572,spell:75}];
  assert.deepEqual([...embeddedArrowMeshes({...scene,visuals})],[plain,concussive[0]]);
  for (const change of [
    {start:101}, {end:599}, {id:3}, {instance:2}, {spell:5116}, {kit:11808},
    {attachment:2}, {scale:2}, {animation:0}, {fileDataID:166158}, {alpha:.5},
    ...[{id:3},{instance:2},{attachment:15},{motion:13},{index:0},{ranged:false},{speed:20}]
      .map(m=>({missile:{...target,...m}}))
  ]) {
    assert.equal(embeddedArrowMeshes({...scene,visuals:[plain,{...complete,...change}]}).size,0);
  }
  for (const change of [{version:"unknown"},{effectMeshes:[137240]},{ribbonModels:[]},{visuals:[plain]}])
    assert.equal(embeddedArrowMeshes({...scene,...change}).size,0);
});

// A synthetic InFlight ribbon with one stationary bone.
function trail() {
  const b = Buffer.alloc(1024);
  b.write("MD20"); b.writeUInt32LE(256,4); b.write("PFM1",0x144); b.writeUInt32LE(1,0x148);
  let end = 0x14c;
  function table(p:number, stride:number, count=1) {
    const offset=end;
    end+=stride*count;
    b.writeUInt32LE(count,p); b.writeUInt32LE(offset,p+4);
    return offset;
  }
  const clip = table(0x1c,68);
  b.writeUInt16LE(144,clip); b.writeUInt32LE(500,clip+8);
  b.writeInt16LE(-1,table(0x34,108)+8);
  const texture = table(0x5c,16), path = "__classic/10.blp";
  b.write(path,table(texture+8,1,path.length));
  table(0x84,4);
  const ribbon = table(0x134,220);
  table(ribbon+20,2); table(ribbon+28,2);
  b.writeFloatLE(20,ribbon+148); b.writeFloatLE(.25,ribbon+152);
  return b;
}

test("seeking between Auto Shot and paired missiles keeps pooled meshes and trails independent",()=>{
  const auto = {...plain,spell:75,kit:12572,start:1100,end:1600};
  const data = {...scene,visuals:[...scene.visuals,auto],particleModels:[],strict:true} as unknown as Scene;
  const world = new T.Scene(), camera = new T.Camera();
  const skin = ()=>({spawn(){
    const mesh = new T.SkinnedMesh();
    mesh.skeleton = new T.Skeleton([]);
    return {mesh,animateVisual:()=>true,animateMaterials:()=>true};
  }});
  const fx = spells(world,data,trail,()=>new T.Texture(),skin as unknown as Parameters<typeof spells>[4],
    (key,slot,t,out)=>{out.makeTranslation(key==="1:1"?0:20,0,0);return true;});
  function frame(t:number) {
    fx.begin();
    fx.finish(t,camera);
    const draws:string[] = [];
    world.traverseVisible(node=>{
      if (node instanceof T.Mesh)
        draws.push(node instanceof T.SkinnedMesh ? node.parent!.userData.kit+"/mesh" :
          node.parent!.parent!.userData.kit+"/trail");
    });
    return draws.sort();
  }
  for (const t of [1300,300,1300,300]) {
    assert.deepEqual(frame(t),t===300 ? ["11618/mesh","30183/trail"] : ["12572/mesh","12572/trail"]);
  }
  assert.deepEqual(frame(680),["30183/trail"]);
  assert.deepEqual(frame(900),[]);
});
