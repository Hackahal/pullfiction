import test from "node:test";
import assert from "node:assert/strict";
import {castClips,castOrigin,clipLayout,filterRows,preroll,splitSpells} from "../src/cast-lanes.ts";

test("one cast can have a windup, release and channel alongside a simultaneous proc",()=>{
  const clips=castClips({
    auras:[],casts:[{start:100,end:1600,outcome:"cast",spell:42}],
    releases:[[1600,42,12],[1600,42,15],[1600,1,12]],
    channels:[{start:1600,end:3200,outcome:"interrupt",spell:42,by:5}]
  });
  assert.deepEqual(clips.map(c=>[c.start,c.end,c.target]),[[100,3200,12],[1600,1600,15]]);
  assert.equal(clips[0].channel?.by,5);
  assert.equal(clips[1].channel,undefined);
  assert.deepEqual(clipLayout(clips,.08).map(box=>box.slot),[0,1]);
});

test("clearing a target restores the roster and preserves active filters",()=>{
  const spells={5:{name:"Heal"},6:{name:"Flash Heal"}};
  const rows=["Kyn","Bas","Solgan"].map((name,i)=>({name,id:i+1,role:"Priest",
    clips:i===2?[]:[{spell:5+i,start:2000,end:2000,release:2000}]}));
  assert.equal(filterRows(rows,spells,0,"","").length,3);
  assert.deepEqual(filterRows(rows,spells,2,"heal","instant"),[rows[1]]);
  assert.equal(filterRows(rows,spells,0,"heal","instant").length,2);
  assert.equal(filterRows(rows,spells,2,"heal","channel").length,0);
  assert.equal(preroll(21891),20891);
  assert.equal(preroll(300),0);
});

test("targeting one player groups every cast by spell and keeps each row chronological",()=>{
  const clips=[6,5,5,6,5].map((spell,start)=>({spell,start,end:start}));
  const rows=[{id:7,name:"Bas",role:"Mage",clips},{id:8,name:"Kyn",role:"Paladin",clips:[]}];
  assert.equal(splitSpells(rows,0),rows);
  const lanes=splitSpells(rows,7);
  assert.deepEqual(lanes.map(l=>[l.spell,l.clips.map(c=>c.start)]),[[5,[1,2,4]],[6,[0,3]]]);
  assert.deepEqual(splitSpells(rows,8),[]);
});

test("a visible seek leaves the viewport fixed and playback resumes without a jump",()=>{
  const start=20000,span=10000;
  for(const ms of [20000,21993,29300,30000]){
    assert.equal(castOrigin(start,ms,span,120000,false),start);
    assert.ok(Math.abs(castOrigin(start,ms+16,span,120000,true,16)-start)<=16);
  }
});
