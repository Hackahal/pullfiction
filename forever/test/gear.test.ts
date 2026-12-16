import assert from "node:assert/strict";
import test from "node:test";
import { gearFor } from "../src/gear.ts";

const source = { product: "wowf", version: "1.60.1.71346", buildKey: "a".repeat(32) };
const file = (file: number, race = 0, sex = -1, position = -1) => ({file, race, sex, position});
const shoulders = [file(21, 0, 2, 1), file(20, 0, 2, 0)];
const display = {
  1: { models: [[file(10, 10, 0), file(11, 10, 1), file(12, 2, 0)]],
    textures: [[file(101)]], helmet: [111, 112] },
  3: { models: [shoulders, shoulders], textures: [[file(103)], [file(104)]] },
  4: { regions: { 1: [file(41)], 3: [file(43)] }, geosets: [1, 0, 0] },
  6: { regions: { 5: [file(65)] } },
  7: { regions: { 5: [file(75)], 6: [file(76)] }, geosets: [0, 1, 0] },
  8: { regions: { 6: [file(86)] }, geosets: [3, 0, 0] },
  9: { regions: { 1: [file(91)] } },
  10: { regions: { 1: [file(101)] }, geosets: [2, 0, 0] },
  13: { models: [[file(130)]] },
  14: { models: [[file(140)]] },
  15: { models: [[file(150)]] },
  16: { textures: [[file(160)]], geosets: [2, 0, 0] },
  19: { regions: { 3: [file(193)] }, geosets: [1, 0, 0] },
  20: { regions: { 1: [file(201)], 3: [file(273, 0, 3), file(203, 0, 1)], 5: [file(205)], 6: [file(206)] },
    geosets: [1, 0, 1] },
};
const items = { source, displays: display, items: Object.fromEntries(Object.keys(display).map(key =>
  [key, { inventory: Number(key), display: Number(key), class: 2, subclass: 2 }])) };
const characters = { source, helmetMasks: [{id: 111, masks: [4, 0, 0, 0, 4]}],
  additionalHelmetRules: [{HelmetGeosetVisDataID: 112, RaceID: 96, HideGeosetGroup: 2, RaceBitSelection: 0}] };
const piece = (slot: number, id: number) => ({ slot, id });

test("helm uses the rig sex and verified model fallback while visibility uses the actual race", () => {
  const gear = [piece(0, 1)];
  const elf = gearFor(gear, 96, 1, items, characters);
  assert.deepEqual(elf.equipment, [{displayID: 1, fileDataID: 11, attachment: 11, objectTexture: 101}]);
  assert.deepEqual(elf.geosets, {2: 1});
  const orc = gearFor(gear, 2, 0, items, characters);
  assert.equal(orc.equipment[0].fileDataID, 12);
  assert.deepEqual(orc.geosets, {0: 1, 7: 1});
  const other = gearFor(gear, 2, 1, items, characters);
  assert.deepEqual(other.equipment, []);
  assert.deepEqual(other.geosets, {});
  assert.equal(other.unresolved[0].slot, 0);
});

test("robe, tabard and gauntlets composite over inner layers regardless of input order", () => {
  const worn = [piece(18, 19), piece(9, 10), piece(5, 6), piece(8, 9), piece(6, 7), piece(7, 8),
    piece(3, 4), piece(4, 20), piece(14, 16)];
  const recipe = gearFor(worn, 2, 1, items);
  const stack = (section: number) => recipe.regions.filter(r => r.section === section).map(r => r.fileDataID);
  assert.deepEqual(stack(1), [41, 91, 201, 101]);
  assert.deepEqual(stack(3), [43, 203, 193]);
  assert.deepEqual(stack(5), [75, 205, 65]);
  assert.deepEqual(stack(6), [76, 86, 206]);
  assert.deepEqual(recipe.geosets, {4: 3, 5: 0, 11: 0, 13: 2, 15: 3});
  assert.equal(recipe.objectTexture, 160);
  assert.deepEqual(recipe.unresolved, []);
  assert.deepEqual(gearFor(worn.filter(g => g.slot !== 4), 2, 1, items).geosets, {4: 3, 5: 4, 12: 2, 15: 3});
});

test("shoulders follow authored side, shield uses point zero and melee displaces the bow", () => {
  const bow = piece(17, 15);
  const recipe = gearFor([piece(2, 3), piece(15, 13), piece(16, 14), bow], 8, 0, items);
  assert.deepEqual(recipe.equipment.map(e => [e.fileDataID, e.attachment, e.objectTexture]),
    [[20, 6, 103], [21, 5, 104], [130, 1, 0], [140, 0, 0]]);
  assert.equal(gearFor([bow], 8, 0, items).equipment[0].attachment, 2);
  assert.equal(gearFor([piece(16, 13)], 8, 0, items).equipment[0].attachment, 2);
});

test("ambiguous, misplaced and missing items stay unresolved and jewelry is ignored", () => {
  const catalog = { ...items, displays: {...display, 13: { models: [[file(131), file(132)]] }} };
  const worn = [piece(1, 999), piece(15, 13), piece(16, 3), piece(14, 999)];
  const recipe = gearFor(worn, 8, 0, catalog);
  assert.deepEqual(recipe.equipment, []);
  assert.deepEqual(recipe.unresolved.map(r => r.slot), [14, 15, 16]);
  assert.throws(() => gearFor([], 8, 0, items, {source: {...source, buildKey: "mismatch"}}), /matching/);
  assert.throws(() => gearFor([], 8, 2, items), /body sex/);
});
