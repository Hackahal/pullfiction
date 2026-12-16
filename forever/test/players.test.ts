import test from "node:test";
import assert from "node:assert/strict";
import { characterSurfaces, players } from "../src/players.ts";
import type { RosterEntry } from "../src/roster.ts";
import { validateAtlas, type Rect } from "../src/atlas.ts";
import { layerKey } from "../src/model-assets.ts";

const source = {product:"wowf", buildKey:"b".repeat(32)};
const rect: Rect = [0,0,4,4];
const bodies = {...source, bodies: {"2:0": {
  race: 2, sex: 0, displayID: 31, fileDataID: 700, geosets: {3:[302]}, sections: {3:rect},
  textures: [{type:1, width:4, height:4, layers:[{fileDataID:800,rect,blend:1}]}],
}}};
const creatures = {source, displays: {31: {modelID:32, scale:1, alpha:255}},
  models: {32: {fileDataID:700, scale:1}}};
const items = {source, items:{2:{inventory:5,display:81}},
  displays:{81:{regions:{3:[{file:900, race:0, sex:3}]}, geosets:[0,0,0]}}};
const entry = {race:2, sex:null, unknownRace:false, unknownSex:true,
  spells:[66], gear:[{slot:4,id:2}], conflict:false};

test("an NPC on a unique player rig gets the matching skin while retaining its display",()=>{
  const people=players(new Map([[8,entry]]),bodies,creatures,items,{source});
  const npc=people.appearances[0].base!;
  delete npc.atlasKeys;
  npc.entry=256819;
  npc.displayID=42;
  characterSurfaces(people.appearances,bodies,people.atlases);
  assert.equal(npc.displayID,42);
  assert.equal(npc.source,"estimate");
  assert.equal(people.atlases[npc.atlasKeys![1]].layers[0].fileDataID,800);
});

test("gear layers follow client skin, with independent atlases for different gear", () => {
  const people = players(new Map([[8,entry],[9,{...entry,gear:[]}]]), bodies, creatures, items, {source});
  assert.equal(people.appearances.length, 2);
  assert.equal(people.appearances[0].base?.source, "estimate");
  assert.deepEqual(people.appearances[0].base?.geosets, {3:2});
  const layer = {slot:0, type:1, flags:0, path:"", uv:0};
  const ids = people.appearances.map(a => people.atlases[layerKey(a.base!, layer)!].layers.map(l => l.fileDataID));
  assert.deepEqual(ids, [[800,900],[800]]);
  assert.equal(entry.sex, null);
  assert.equal(bodies.bodies["2:0"].textures[0].layers.length, 1);
});

test("a class-compatible default retains the logged equipment and never writes an observed race", () => {
  const missing = {...entry, race:null, unknownRace:true, compatibleRaces:[1,2]};
  const result = players(new Map([[8,missing]]), bodies, creatures, items, {source});
  const base = result.appearances[0].base!;
  assert.equal(base.fallbackRace,2);
  assert.equal(base.source,"estimate");
  assert.equal(result.atlases[base.atlasKeys![1]].layers.at(-1)?.fileDataID,900);
  assert.equal(missing.race,null);
  assert.equal(missing.unknownRace,true);
});

test("the observed sex selects both body and gear even if the race is a preview",()=>{
  const recipes={...source,bodies:{...bodies.bodies,"2:1":{...bodies.bodies["2:0"],sex:1,displayID:41,fileDataID:701}}};
  const models={source,displays:{...creatures.displays,41:{modelID:42,scale:1,alpha:255}},
    models:{...creatures.models,42:{fileDataID:701,scale:1}}};
  const clothing={...items,displays:{81:{regions:{3:[{file:901,race:2,sex:0},{file:902,race:2,sex:1}]}}}};
  const sample={...entry,sex:1 as const,unknownSex:false};
  const result=players(new Map<number,RosterEntry>([[8,sample],[9,{...sample,race:null,unknownRace:true,compatibleRaces:[1,2]}],
    [10,{...sample,sex:0 as const}]]),recipes,models,clothing,{source});
  assert.deepEqual(result.appearances.map(a=>{
    const b=a.base!;
    return [b.displayID,b.fileDataID,b.fallbackRace,result.atlases[b.atlasKeys![1]].layers.at(-1)?.fileDataID];
  }),[[41,701,undefined,902],[41,701,2,902],[31,700,undefined,901]]);
  const missing=players(new Map([[8,sample]]),bodies,creatures,items,{source});
  assert.equal(missing.gaps.body,1);
  assert.deepEqual(missing.appearances,[]);
});

test("an unknown race with no compatible defaults stays unresolved", () => {
  const people = players(new Map([[8,{...entry, conflict:true}],[9,{...entry,race:null}]]),
    bodies, creatures, items, {source});
  assert.deepEqual(people.appearances, []);
  assert.equal(people.gaps.race, 2);
  assert.throws(() => players(new Map(), {...bodies, buildKey:"x"}, creatures, items, {source}), /mismatch/);
});

test("refuse atlas rectangles outside the client texture and unsupported blends", () => {
  const texture = bodies.bodies["2:0"].textures[0];
  assert.throws(() => validateAtlas({...texture, width:3}), /texture layer/);
  assert.throws(() => validateAtlas({...texture, layers:[{fileDataID:99, blend:2, rect}]}), /texture layer/);
});
