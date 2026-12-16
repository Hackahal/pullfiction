import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readMotionEvents } from "../src/motion-events.ts";

const catalog = {
  product: "wowf", buildKey: "client-a",
  spells: {
    10: [{ on: "aura", kind: "speed", multiplier: 1.7 }],
    11: [{ on: "aura", kind: "slow", multiplier: 0.7 }],
    12: [{ on: "aura", kind: "stun" }],
    13: [{ on: "aura", kind: "root" }],
    14: [{ on: "aura", kind: "forced" }],
    20: [{ on: "cast", kind: "teleport" }],
    21: [{ on: "cast", kind: "charge" }],
    22: [{ on: "target", kind: "teleport" }],
    23: [{ on: "impact", kind: "forced" }],
    30: [{ on: "aura", kind: "speed", multiplier: 0.4 }],
  },
};

const event = (type: string, t: number, spell: number, sourceID = 1, targetID = 2) =>
  ({ timestamp: 1000 + t, type, abilityGameID: spell, sourceID, targetID });
function read(events: unknown[], source: unknown = catalog) {
  const raw = {
    gameVersion: "forever", fight: { id: 7, startTime: 1000, endTime: 9000, friendlyPlayers: [1, 2] },
    actors: [{ id: 1, type: "Player" }, { id: 2, type: "Player" }, { id: 3, type: "NPC" }], events,
  };
  return readMotionEvents(raw, readPull(raw), source, "client-a");
}

test("paired auras preserve independent modifiers, order and exact observed times", () => {
  const map = read([
    event("removebuff", 700, 10), event("refreshbuff", 300, 10),
    event("applybuff", 100, 10), event("applydebuff", 220, 11, 3),
    event("removedebuff", 420, 11, 3), event("removebuff", 750, 10),
    event("applybuff", 160, 10, 2, 3), event("removebuff", 410, 10, 2, 3),
  ]);
  assert.deepEqual(map.get(2), [
    { start: 100, end: 700, spell: 10, kind: "speed", multiplier: 1.7 },
    { start: 220, end: 420, spell: 11, kind: "slow", multiplier: 0.7 },
  ]);
  assert.deepEqual(map.get(1), []);
  assert.equal(map.has(3), false);
});

test("snapshot, refresh and application bound controls by identity of the source", () => {
  const map = read([
    { timestamp: 1000, type: "combatantinfo", sourceID: 2, auras: [{ source: 3, ability: 12 }] },
    event("removebuff", 90, 12, 3),
    { ...event("applydebuff", 100, 13, 3), sourceInstance: 2 },
    event("removedebuff", 150, 13, 3),
    { ...event("removedebuff", 310, 13, 3), sourceInstance: 2 },
    event("refreshdebuff", 210, 14), event("removedebuff", 490, 14),
  ]);
  assert.deepEqual(map.get(2), [
    { start: 0, end: 90, spell: 12, kind: "stun" },
    { start: 100, end: 310, spell: 13, kind: "root" },
    { start: 210, end: 490, spell: 14, kind: "forced" },
  ]);
});

test("successful casts and direct impacts identify the mover without inventing time in flight", () => {
  const map = read([
    event("begincast", 2, 20), event("cast", 30, 20), event("cast", 30, 20),
    { ...event("cast", 90, 21, 1, 3), abilityGameID: undefined, ability: { guid: 21 } },
    event("cast", 120, 22, 3), event("cast", 145, 23, 3),
    { ...event("damage", 160, 23, 3), amount: 0 },
    { ...event("damage", 190, 23, 3), amount: 45, tick: true },
    { ...event("damage", 210, 23, 3), amount: 45 },
  ]);
  assert.deepEqual(map.get(1), [
    { start: 30, end: 30, spell: 20, kind: "teleport" },
    { start: 90, end: 90, spell: 21, kind: "charge" },
  ]);
  assert.deepEqual(map.get(2), [
    { start: 120, end: 120, spell: 22, kind: "teleport" },
    { start: 210, end: 210, spell: 23, kind: "forced" },
  ]);
});

test("no carry across death, pull boundaries, fake events or missing endpoints", () => {
  const map = read([
    event("removebuff", 5, 10), event("applydebuff", 10, 13), event("death", 25, 0),
    event("removedebuff", 40, 13), event("applydebuff", 100, 14),
    { ...event("death", 150, 0), isFeign: true }, event("removedebuff", 200, 14),
    event("applybuff", 260, 10), { ...event("removebuff", 700, 10), fight: 6 },
    event("removebuff", 8001, 10), { ...event("cast", 420, 21), isFake: true },
    event("applybuff", 500, 30), event("removebuff", 700, 30), event("cast", -1, 20),
  ]);
  assert.deepEqual(map.get(2), [{ start: 100, end: 200, spell: 14, kind: "forced" }]);
  assert.deepEqual(map.get(1), []);
});

test("only an optional, build-matched Forever catalog supplies motion rules", () => {
  assert.deepEqual(read([event("cast", 200, 20)], null).get(1), []);
  assert.throws(() => read([], { ...catalog, buildKey: "client-b" }), /build/);
  assert.throws(() => read([], { ...catalog, product: "wow_classic_era" }), /Forever/);
});
