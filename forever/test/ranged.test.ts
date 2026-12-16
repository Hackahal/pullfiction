import assert from "node:assert/strict";
import test from "node:test";
import { animationAt, animationWindow, readCues } from "../src/cues.ts";
import { gearFor } from "../src/gear.ts";
import { readPull } from "../src/log.ts";

const source = { product: "wowf", buildKey: "a".repeat(32) };
const kit = (initial: number, loop: number) => ({
  animations: [{ InitialAnimID: initial, LoopAnimID: loop, AnimKitID: 0 }],
});
const stage = (start: string, kit: number, target = "Caster") => ({ start, kit, target });
const visual = (id: number) => ({ id, difficulty: 0, conditions: [0] });
const spells = {
  source,
  spells: {
    75: { attributes: [2], visuals: [] },
    76: { attributes: [0], visuals: [] },
    77: { attributes: [2], visuals: [visual(7)] },
    78: { attributes: [2], visuals: [visual(8)] },
    79: { attributes: [0], visuals: [visual(9)] },
    80: { attributes: [0, 0, 32], visuals: [visual(5)] },
  },
  visuals: {
    5: { events: [stage("Precast Start", 1), stage("Cast", 2)] },
    6: { events: [stage("Precast Start", 3), stage("Cast", 4)] },
    7: { events: [stage("Impact", 1), stage("Cast", 5)] },
    8: { events: [stage("Cast", 6), stage("Precast Start", 3, "Target")] },
    9: { events: [stage("Cast", 7)] },
  },
  kits: { 1: kit(105, 109), 2: kit(-1, 46), 3: kit(112, 111), 4: kit(-1, 107),
    5: kit(-1, 53), 6: { animations: [] }, 7: kit(105, -1) },
  animationFallbacks: { 105: 106, 106: 105 },
};
const items = {
  source,
  items: { 100: { class: 2, inventory: 15, display: 20 }, 101: { class: 2, inventory: 26, display: 21 } },
  displays: { 20: { rangedVisual: 5 }, 21: { rangedVisual: 6 } },
};
const shot = (type: string, timestamp: number, abilityGameID = 75, sourceID = 1) =>
  ({ type, timestamp, sourceID, abilityGameID });
const gear = (sourceID: number, id: number, fight = 1) => ({
  type: "combatantinfo", sourceID, timestamp: 0, fight, gear: [...Array(17).fill(null), { id }],
});
const raw = (...events: unknown[]) => ({
  gameVersion: "forever",
  fight: { id: 1, startTime: 0, endTime: 10000, friendlyPlayers: [1,2,3] },
  actors: [1,2,3].map(id => ({ id, type: "Player" })),
  events: [gear(1, 101, 2), gear(1, 100), gear(2, 101), ...events],
});
function cues(...events: unknown[]) {
  const input = raw(...events);
  return readCues(input, readPull(input), spells, items);
}
const clips = [105, 106, 109, 46, 112, 111, 107, 53].map(id => ({ id, variation: 0, duration: 300 }));

test("the same ranged spell resolves per actor from this pull's slot 17", () => {
  const list = cues(shot("cast", 30), shot("cast", 30, 75, 2), shot("cast", 30, 75, 3));
  assert.deepEqual(list.map(c => c.animations), [[46], [107], []]);
  const input = raw();
  assert.throws(() => readCues(input, readPull(input), spells, { ...items, source: { ...source, buildKey: "b" } }),
    /matching/);
});

test("only absent caster stages inherit weapon visuals and only on ranged spells", () => {
  const list = cues(shot("cast", 0, 76), shot("begincast", 100, 77), shot("cast", 500, 77),
    shot("begincast", 600, 78), shot("cast", 700, 78));
  assert.deepEqual(list.map(c => c.animations), [[], [109], [53], [109], []]);
  assert.deepEqual(list[1].initial, [105, 106]);
});

test("load once, loop the hold until the witnessed release, then expose its final frame for blending", () => {
  const list = cues(shot("begincast", 100), shot("cast", 900));
  assert.deepEqual(animationWindow(list, 399, clips), { id: 105, elapsed: 299, start: 100, end: 400, ranged: true });
  assert.deepEqual(animationWindow(list, 750, clips), { id: 109, elapsed: 50, start: 400, end: 900, ranged: true });
  assert.deepEqual(animationAt(list, 900, clips), { id: 46, elapsed: 0 });
  assert.equal(animationAt(list, 1200, clips), undefined);
  const last = animationWindow(list, 1400, clips)!;
  assert.equal(last.id, 46);
  assert.equal(last.ranged, true);
  assert.equal(last.end, 1200);
  assert.ok(last.elapsed > 299 && last.elapsed < 300);
  assert.equal(animationAt(list, 200, clips.slice(1))?.id, 106);
  assert.equal(animationAt(list, 200, clips.slice(2))?.id, 109);
});

test("a short draw releases immediately, and an initial-only cue does not repeat past its duration", () => {
  const list = cues(shot("begincast", 20), shot("cast", 160), shot("cast", 900, 79),
    { type: "death", timestamp: 1500, targetID: 1 });
  assert.deepEqual(animationWindow(list, 100, clips), { id: 105, elapsed: 80, start: 20, end: 160, ranged: true });
  assert.equal(animationAt(list, 160, clips)?.id, 46);
  assert.equal(animationAt(list, 900, clips)?.id, 105);
  assert.equal(animationAt(list, 1200, clips), undefined);
  assert.equal(animationWindow(list, 1500, clips), undefined);
});

test("the ranged draw persists between attacks until the next action, and auto-repeat requests only at START", () => {
  const list = cues(shot("cast", 30), shot("cast", 100, 76), shot("cast", 1000, 79),
    shot("begincast", 1600, 80), shot("cast", 1900, 80));
  assert.equal(animationAt(list, 960, clips), undefined);
  assert.equal(animationWindow(list, 960, clips)?.ranged, true);
  assert.equal(animationWindow(list, 1000, clips)?.ranged, undefined);
  assert.equal(list.at(-2)?.ranged, true);
  assert.equal(list.at(-1)?.ranged, undefined);
});

test("main hand, shield and alternate bow remain distinct from always-visible armor", () => {
  const model = (file: number) => ({ models: [[{ file, race: 0, sex: -1 }]] });
  const catalog = {
    source,
    items: { ...items.items, 100: { ...items.items[100], subclass: 2 },
      102: { inventory: 13, display: 22 }, 103: { inventory: 14, display: 23 }, 104: { inventory: 1, display: 24 } },
    displays: { 20: { ...model(30), rangedVisual: 5 }, 22: model(32), 23: model(33), 24: model(34) },
  };
  const worn = [{ slot: 15, id: 102 }, { slot: 16, id: 103 }, { slot: 17, id: 100 }, { slot: 0, id: 104 }];
  const { equipment } = gearFor(worn, 2, 0, catalog);
  assert.deepEqual(equipment.map(e => [e.fileDataID, e.attachment, e.weapon]),
    [[34,11,undefined], [32,1,"melee"], [33,0,"melee"], [30,2,"ranged"]]);
});
