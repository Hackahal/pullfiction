import test from "node:test";
import assert from "node:assert/strict";
import {trackHeight,trackPitch,trackViewport} from "../src/track-layout.ts";
import {expandedTracks,keyFor,trackGroups,type Channel} from "../src/hud-channels.ts";
import type {HudData} from "../src/hud-data.ts";

test("the viewport admits whole rows without stretching the last track",()=>{
  assert.equal(trackHeight,46);
  assert.equal(trackViewport(236),4*trackPitch);
  assert.equal(trackViewport(250),5*trackPitch);
  assert.equal(trackViewport(96),trackPitch);
  assert.equal(trackViewport(600),12*trackPitch);
});

const data={
  bosses:[],enemies:[{id:7,boss:true},{id:8,boss:false}],
  combat:{
    spells:{10:{name:"Wrath"},11:{name:"Barkskin"}},
    units:{
      7:{casts:[{spell:10},{spell:10}],releases:[[3,1],[5,11],[8,10]],channels:[{spell:12}],
        auras:[{spell:11,harmful:false},{spell:13,harmful:true}]},
      8:{casts:[{spell:1}],releases:[],auras:[]}
    }
  }
} as unknown as HudData;
const boss:Channel={mode:"boss",expanded:true},trash:Channel={mode:"trash",expanded:true};
const casts:Channel={mode:"cast",actor:7,expanded:true};
const enemies:Channel[]=[{mode:"boss",enemy:"A"},{mode:"boss",enemy:"B"},{mode:"trash",enemy:"C"}];
const groups=trackGroups(data,enemies.map(ch=>({ch,count:1,here:1})));

test("collapse only affects the chosen group and enemy rows follow the visible window",()=>{
  const rows=expandedTracks([boss,trash,casts],groups,new Set(enemies.slice(1).map(keyFor)));
  assert.deepEqual(rows.map(ch=>ch.enemy??ch.spell??ch.mode),["boss","B","trash","C","cast",11,10]);
  assert.equal(rows[1].parent,keyFor(boss));
  assert.equal(rows[5].parent,keyFor(casts));
  const folded=expandedTracks([boss,{mode:"trash"},casts],groups);
  assert.deepEqual(folded.map(ch=>ch.enemy??ch.spell??ch.mode),["boss","A","B","trash","cast",11,10]);
});

test("separately added abilities and enemies appear exactly once and survive collapse",()=>{
  const wrath:Channel={mode:"cast",actor:7,spell:10};
  const rows=expandedTracks([boss,casts,wrath,enemies[0]],groups);
  assert.deepEqual(rows.filter(ch=>ch.parent).map(ch=>ch.enemy??ch.spell),["B",11]);
  const folded=expandedTracks([{mode:"boss"},{...casts,expanded:false},wrath,enemies[0]],groups);
  assert.deepEqual(folded.map(keyFor),rows.filter(ch=>!ch.parent).map(keyFor));
});

test("each boss ability has one row per category even without health samples",()=>{
  const spells=(mode:Channel["mode"],actor=7)=>groups.get(keyFor({mode,actor}))?.map(ch=>ch.spell);
  assert.deepEqual(spells("cast"),[11,10]);
  assert.deepEqual(spells("channel"),[12]);
  assert.deepEqual(spells("buff"),[11]);
  assert.deepEqual(spells("debuff"),[13]);
  assert.equal(spells("cast",8),undefined);
});
