import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { terrainCover } from "../src/terrain-cover.ts";
import { alignTerrain } from "../src/arena.ts";
import type { TerrainChunk } from "../src/stage.ts";
import { visibilityWindow } from "../src/visibility.ts";

function plateau(hole?:number) {
  const cover=terrainCover();
  for (let x=-4;x<5;x++) for (let y=-4;y<5;y++) {
    cover.add({indices:new Array(x===hole && !y?63*12:64*12),
      vertices:[[(x+1)*100/3,(y+1)*100/3,500],[x*100/3,y*100/3,490]]} as TerrainChunk);
  }
  cover.update(new T.Vector3(10,10,560));
  return cover;
}

test("terrain cover requires the entire projected box to cross solid rendered terrain",()=>{
  const cover=plateau();
  assert(cover.hidden(90,5,110,15,440));
  assert(!cover.hidden(90,5,110,15,489),"straddles the floor guard");
  assert(!cover.hidden(90,5,500,15,440),"overhangs the plateau");
  assert(!cover.hidden(2000,5,2010,15,510),"distant objects on the surface stay visible");
  assert(!plateau(1).hidden(90,5,110,15,440),"a hole breaks the proof");
  assert(!plateau(0).hidden(90,5,110,15,440),"camera over a hole");
  cover.update(new T.Vector3(10,10,498));
  assert(!cover.hidden(90,5,110,15,440),"camera below the surface");
});

test("a cliff on one side leaves a solid cover proof on the other",()=>{
  const cover=terrainCover();
  for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++){
    cover.add({indices:new Array(64*12),vertices:[[(x+1)*100/3,(y+1)*100/3,x<0?415:500]]} as TerrainChunk);
  }
  cover.update(new T.Vector3(16,16,545));
  assert(cover.hidden(75,25,90,30,440));
  assert(!cover.hidden(-90,25,-75,30,440));
});

test("visibility invalidates a cover decision when crossing the eye guard",()=>{
  const cover=plateau(), changed=visibilityWindow(cover);
  const camera=new T.PerspectiveCamera(42,1,.7,65536);
  camera.position.set(10,10,560);
  camera.updateMatrixWorld();
  const box=new T.Box3(new T.Vector3(8,8,400),new T.Vector3(12,12,410));
  assert.equal(changed(camera)?.intersectsBox(box),false);
  camera.position.x+=4;
  camera.updateMatrixWorld();
  assert.equal(changed(camera),undefined);
  camera.position.x+=1;
  camera.updateMatrixWorld();
  assert(changed(camera));
  cover.enabled=false;
  assert.equal(changed(camera)?.intersectsBox(box),true);
});

test("switching to 2D exposes the floor below a plateau without disabling 3D terrain cover",()=>{
  const changed=visibilityWindow(plateau());
  const view=new T.PerspectiveCamera(42,1,.7,65536);
  const map=new T.OrthographicCamera(-50,50,50,-50,.1,1400);
  for(const camera of [view,map]){
    camera.position.set(10,10,560);
    camera.updateMatrixWorld();
  }
  const floor=new T.Box3(new T.Vector3(8,8,400),new T.Vector3(12,12,410));
  assert.equal(changed(view)?.intersectsBox(floor),false);
  assert.equal(changed(map)?.intersectsBox(floor),true);
  assert.equal(changed(view)?.intersectsBox(floor),false);
});

test("shared terrain vertices round identically without flattening authored cliffs",()=>{
  const a={vertices:[[100.00003,-100,1300]]} as TerrainChunk;
  const b={vertices:[[99.99998,-100.00001,1300.00012],[100,-100,1301],[100.03,-100,1300]]} as TerrainChunk;
  const edges=new Map<number,number>();
  alignTerrain(a,edges);
  alignTerrain(b,edges);
  assert.deepEqual(a.vertices[0],b.vertices[0]);
  assert.equal(b.vertices[1][2],1301);
  assert.equal(b.vertices[2][0],100.03);
});
