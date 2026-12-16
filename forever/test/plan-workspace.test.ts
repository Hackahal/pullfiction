import test from "node:test";
import assert from "node:assert/strict";
import {planBounds} from "../src/hud-floating.ts";
import {snapPanel} from "../src/hud-workspace.ts";

test("the Plan timeline clears both sizes of the vertical tool rail and leaves room to draw",()=>{
  for(const [w,h] of [[760,530],[1024,640],[1280,720],[1440,900],[1920,1080],[2560,1440]]){
    const box=planBounds(w,h);
    assert.ok(box.left >= (h<=650?105:70));
    assert.ok(box.left+box.w<=w-12);
    assert.ok(box.rows*47+116<h*.45);
    assert.ok(box.w>=580&&box.w<=1680);
  }
});
test("Plan panels snap to nearby edges with a gap and leave distant panels alone",()=>{
  const panel={x:212,y:94,w:160,h:38};
  assert.deepEqual(snapPanel(panel,[{x:80,y:100,w:120,h:240}],1280,720),{x:208,y:100});
  assert.deepEqual(snapPanel(panel,[{x:80,y:450,w:120,h:240}],1280,720),{x:212,y:94});
  assert.deepEqual(snapPanel({...panel,x:7,y:676},[],1280,720),{x:12,y:670});
  assert.deepEqual(snapPanel({...panel,x:560,y:-23},[],1280,720),{x:560,y:0});
});
