import test from "node:test";
import assert from "node:assert/strict";
import {groupAttempts} from "../src/timeline-encounters.ts";
import {nextSection,mergeIndex} from "../src/run-stream.ts";
import {mergeSections} from "../tools/run-import.ts";
import type {Raid,Chapter} from "../src/raid.ts";
import type {Fight} from "../src/library-wcl.mjs";

const pulls:Chapter[]=[
  {id:1,title:"First",start:0,duration:45000,kind:"Wipe",encounterID:1},
  {id:3,title:"Patrol",start:48000,duration:4000,kind:"Trash"},
  {id:4,title:"First",start:60000,duration:30000,kind:"Kill",encounterID:1},
  {id:8,title:"Second",start:130000,duration:70000,kind:"Kill",encounterID:2},
  {id:9,title:"First",start:900000,duration:50000,kind:"Wipe",encounterID:1}
];
const fights=pulls.map(c=>({id:c.id,startTime:c.start,endTime:c.start+c.duration} as Fight));
function part(...ids:number[]):Raid{
  return {recording:"one",initial:ids[0],chapters:pulls.map(c=>ids.includes(c.id)?{...c}:{...c,pending:true})};
}
test("initial and priority requests don't wait for unrelated pulls or span long downtime",()=>{
  const choose=(ids:number[],id=0)=>nextSection(fights,new Set(ids),id).map(c=>c.id);
  assert.deepEqual(choose([]),[1]);
  assert.deepEqual(choose([1],8),[8]);
  assert.deepEqual(choose([1,8]),[3,4]);
  assert.deepEqual(choose([1,3]),[4,8]);
  assert.deepEqual(choose([1,3,4,8,9]),[]);
});

test("timeline groups consecutive attempts without counting trash or conflating later returns",()=>{
  const groups=groupAttempts(part(1).chapters);
  assert.deepEqual(groups.map(g=>g.pulls.map(c=>c.id)),[[1,4],[8],[9]]);
  assert.equal(groups[0].pulls[1].kind,"Kill");
  assert.equal(groups[0].pulls[1].start,60000);
});

test("out-of-order arrivals update the mounted chapter references, preserve skips and merge portraits",()=>{
  const initial={...part(1),portraits:{"1":"first"}};
  const late={...part(8),portraits:{"8":"second"}};
  const group=groupAttempts(initial.chapters);
  const updated=mergeSections(initial,late);
  const middle=part(3,4);
  middle.chapters[1].reason="No continuous player track";
  const combined=mergeSections(updated,middle);
  mergeIndex(initial,combined);
  assert.equal(combined.initial,1);
  assert.equal(group[1].pulls[0].pending,false);
  assert.deepEqual(initial.chapters.filter(c=>c.pending).map(c=>c.id),[9]);
  assert.equal(initial.chapters[1].reason,"No continuous player track");
  assert.deepEqual(initial.portraits,{"1":"first","8":"second"});
});
test("reject mismatched, overlapping or reordered sections instead of mixing reports",()=>{
  assert.throws(()=>mergeSections(part(1),part(1)),/overlap/);
  assert.throws(()=>mergeSections(part(1),{...part(3),recording:"other"}),/recording/);
  const reordered=part(3);
  reordered.chapters.reverse();
  assert.throws(()=>mergeSections(part(1),reordered),/overlap/);
  assert.throws(()=>mergeIndex(part(1),reordered),/raid changed/);
});
