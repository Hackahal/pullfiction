import test from "node:test";
import assert from "node:assert/strict";
import {chapterBatches,receiveChapter} from "../src/chapter-batches.ts";
import type {Scene} from "../src/scene.ts";

function fixture(){
  const floor={area:"ground",vertices:[[0,0,1]],indices:[0]};
  return {fight:5,visuals:Array.from({length:513},(_,t)=>({t})),cues:[],appearances:[],beams:[],
    units:[{track:{samples:[]}},{track:{samples:[{x:2},{x:4}]}}],
    floor:{...floor,water:{...floor,area:"river"},fallback:[{...floor,area:"cave"}]}} as unknown as Scene;
}

test("worker transfer keeps empty collections, multiple chunks, surfaces and tracks",()=>{
  const original=fixture(),receive=receiveChapter(5);
  for(const batch of chapterBatches(original))assert.equal(receive(structuredClone(batch)),undefined);
  assert.deepEqual(receive({done:true}),fixture());
  assert.deepEqual(original,fixture());
});

test("incomplete or misdirected worker data cannot silently mount a partial replay",()=>{
  const [header,first,second]=[...chapterBatches(fixture())];
  const receive=receiveChapter(5);
  assert.throws(()=>receive(first),/Missing chapter header/);
  assert.throws(()=>receiveChapter(3)(header),/changed/);
  receive(header);
  assert.throws(()=>receive(second),/Unexpected/);
  receive(first);
  assert.throws(()=>receive(first),/Unexpected/);
  assert.throws(()=>receive({done:true}),/Incomplete/);
  assert.throws(()=>receive({error:"failed decode"}),/failed decode/);
});
