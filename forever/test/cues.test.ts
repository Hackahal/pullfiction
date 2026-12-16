import assert from "node:assert/strict";
import test from "node:test";
import { animationAt, readCues } from "../src/cues.ts";
import { readPull } from "../src/log.ts";

const spells = {
  source: { product: "wowf" },
  spells: { 10: { castMs: 1200, visuals: [{ id: 21, difficulty: 0, conditions: [0] }] } },
  visuals: { 21: { events: [
    { target: "Caster", start: "Precast Start", kit: 31 },
    { target: "Caster", start: "Cast", kit: 32 },
    { target: "Target", start: "Cast", kit: 31 },
    { target: "Caster", start: "Cast", delay: 500, kit: 31 },
  ] } },
  kits: {
    31: { animations: [{ InitialAnimID: -1, LoopAnimID: 52, AnimKitID: 0 }] },
    32: { animations: [{ InitialAnimID: -1, LoopAnimID: 54, AnimKitID: 0 }] },
  },
  animationFallbacks: { 54: 33, 33: 32, 32: 33 },
};
const sequence = (id: number, duration: number, variation = 0) => ({ id, duration, variation });
const clips = [sequence(52, 800), sequence(54, 300, 1), sequence(32, 500), sequence(16, 1100)];
const event = (type: string, t: number, spell = 10) =>
  ({ timestamp: 1000 + t, type, abilityGameID: spell, sourceID: 1, sourceInstance: 2, targetID: 2 });
function cues(...events: unknown[]) {
  const raw = {
    gameVersion: "forever", fight: { id: 7, startTime: 1000, endTime: 9000 },
    actors: [{ id: 1, type: "NPC", gameID: 90 }, { id: 2, type: "Player" }], events,
  };
  return readCues(raw, readPull(raw), spells);
}

test("a measured cast overrides nominal duration, loops and releases into a client fallback", () => {
  const list = cues(event("cast", 3100), event("begincast", 100), event("damage", 3550, 20));
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { id: 1, instance: 2, t: 100, kind: "begin", spell: 10,
    animations: [52], estimated: false, end: 3100 });
  assert.deepEqual(list[1].animations, [54, 33, 32]);
  assert.equal(animationAt(list, 99, clips), undefined);
  assert.equal(animationAt(list, 3600, clips), undefined);
  assert.deepEqual(animationAt(list, 3200, clips), { id: 32, elapsed: 100 });
  assert.deepEqual(animationAt(list, 3099, clips), { id: 52, elapsed: 599 });
  assert.deepEqual(animationAt(list, 3100, [...clips, sequence(54, 300)]), { id: 54, elapsed: 0 });
  assert.equal(animationAt(list, 3100, []), undefined);
});

test("interrupt ends the target's cast, preserving actor instance and interrupted spell", () => {
  const list = cues(event("begincast", 100), { ...event("interrupt", 750, 999),
    sourceID: 2, targetID: 1, targetInstance: 2, extraAbilityGameID: 10 });
  assert.deepEqual(list.map(c => [c.id, c.instance, c.spell, c.kind]),
    [[1, 2, 10, "begin"], [1, 2, 10, "interrupt"]]);
  assert.equal(list[0].end, 750);
  assert.deepEqual(animationAt(list, 749, clips), { id: 52, elapsed: 649 });
  assert.equal(animationAt(list, 750, clips), undefined);
});

test("only melee damage starts a swing, and real life changes cancel it", () => {
  const swing = { ...event("damage", 35, 1), sourceID: 2, targetID: 1 };
  const list = cues({ ...swing, type: "cast" }, swing, { ...swing, fight: 6 },
    { ...swing, timestamp: 999 }, { ...swing, timestamp: 9001 },
    { ...event("death", 100), isFeign: true }, event("instakill", 380));
  assert.deepEqual(list.map(c => [c.id, c.instance, c.kind]), [[2, 1, "melee"], [2, 1, "stop"]]);
  assert.equal(list[0].estimated, true);
  assert.deepEqual(animationAt(list, 200, clips), { id: 16, elapsed: 165 });
  assert.equal(animationAt(list, 380, clips), undefined);
});

test("missing success is an estimate, with no invented clip for an unknown spell", () => {
  const list = cues(event("begincast", 0), event("begincast", 5500, 500));
  assert.equal(list[0].estimated, true);
  assert.equal(list[0].end, 1200);
  assert.equal(animationAt(list, 1200, clips), undefined);
  assert.equal(animationAt(list, 5501, clips), undefined);
});
