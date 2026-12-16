import test from "node:test";
import assert from "node:assert/strict";
import {readAlpha} from "../src/terrain.ts";

test("ADT alpha handles repeated runs and literal values without reading the next layer",()=>{
  const stream=[2,10,20];
  for(let i=0;i<32;i++) stream.push(255,60);
  stream.push(158,240);
  const mask=readAlpha(Uint8Array.from(stream));
  assert.deepEqual([...mask.slice(0,4)],[10,20,60,60]);
  assert.equal(mask[4095],240);
  for(const row of [[0],[1],[128],stream.slice(0,-1),[...stream.slice(0,-2),159,0]])
    assert.throws(()=>readAlpha(Uint8Array.from(row)), /alpha run/);
});
