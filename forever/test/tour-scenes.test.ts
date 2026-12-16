import test from "node:test";
import assert from "node:assert/strict";
import {shots,shotTime,tourFiles,poseInterval} from "../src/tour-scenes.ts";
import {highlights,selectedKills,showcaseRun} from "../src/guide-examples.ts";

test("every showcase is addressable independently, even kills in the same report",()=>{
  const keys=new Set<string>();
  for(const id of highlights.keys()){
    const key=showcaseRun(id);
    assert.match(key,/^[a-f0-9]{32}$/);
    keys.add(key);
  }
  assert.equal(keys.size,highlights.size);
  assert.throws(()=>showcaseRun(-1));
});

test("camera playback can only select poses traced in the offline export",()=>{
  for(const {id,from,to} of shots){
    assert(selectedKills.has(id));
    for(let i=0;i<=2000;i++){
      const t=shotTime(id,i/2000,Math.max(0,1-i/400));
      assert(t>=from&&t<=to);
      assert(t===to||(t-from)%poseInterval===0);
    }
    assert.equal(shotTime(id,0,1),from);
    assert.equal(shotTime(id,1,0),to);
  }
});

test("restore sparse joint tracks without shifting adjacent resources",()=>{
  const packed=Uint8Array.of(1,2,3,4,5,6);
  const blocks:[string,number][]=[["a",2],["model",8],["z",1]];
  const spans={model:[1,1,4,2]};
  const files=tourFiles(packed,blocks,spans);
  assert.deepEqual([...files.get("model")!],[0,3,0,0,4,5,0,0]);
  assert.deepEqual([...files.get("a")!],[1,2]);
  assert.deepEqual([...files.get("z")!],[6]);
  assert.throws(()=>tourFiles(packed.slice(1),blocks,spans));
});
