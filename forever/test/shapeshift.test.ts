import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readShapeshifts } from "../src/shapeshift.ts";

const source = { product: "wowf", version: "1.60.1", buildKey: "a".repeat(32) };
const catalog = { ...source, spells: { 10: 1, 11: 2, 12: 3 }, forms: { 1: 51, 2: 52, 3: 0 } };
const display = { modelID: 31, scale: 0.75, alpha: 255, textures: [6, 7, 0, 0], extraDisplayID: 0 };
const creatures = { source, displays: { 51: display, 52: { ...display, modelID: 32 } },
  models: { 31: { fileDataID: 81, scale: 2 }, 32: { fileDataID: 82, scale: 1 } } };
const event = (type: string, t: number, spell = 10, targetID = 1) =>
  ({ timestamp: 1000 + t, type, abilityGameID: spell, sourceID: 1, targetID });
function read(events: unknown[], data: unknown = catalog, models: unknown = creatures) {
  const raw = { gameVersion: "forever", fight: { id: 7, startTime: 1000, endTime: 2000, friendlyPlayers: [1, 2] },
    actors: [{ id: 1, type: "Player" }, { id: 2, type: "Player" }, { id: 3, type: "NPC" }], events };
  return readShapeshifts(raw, readPull(raw), data, models);
}

test("forms resolve through the client display and model, independent of player body or gear", () => {
  const forms = read([event("removebuff", 850), event("applybuff", 100), event("refreshbuff", 660)]);
  assert.deepEqual(forms.get(1), [{ spell: 10, formID: 1, entry: 0, start: 100, end: 850, evidence: "application",
    display: { entry: 0, displayID: 51, modelID: 31, fileDataID: 81, textures: [6, 7, 0, 0],
      scale: 1.5, alpha: 255, extraDisplayID: 0, bakeFileDataID: 0, source: "estimate" } }]);
});

test("switches are exclusive and a late removal cannot cancel a different form", () => {
  const forms = read([
    { type: "combatantinfo", sourceID: 1, timestamp: 1000, auras: [{ ability: 10 }] },
    event("applybuff", 90, 11), event("applybuff", 90, 10), event("applybuff", 160, 11),
    event("removebuff", 161, 10), event("applybuff", 200, 12),
    { ...event("death", 220), isFeign: true }, event("death", 450), event("resurrect", 500),
    { ...event("refreshbuff", 690), abilityGameID: undefined, ability: { guid: 10 } },
  ]).get(1)!;
  assert.deepEqual(forms.map(f => [f.start, f.end, f.formID, f.evidence]), [
    [0, 90, 1, "snapshot"], [90, 160, 1, "application"],
    [160, 450, 2, "application"], [690, 1000, 1, "refresh"],
  ]);
});

test("only a witnessed encounter start permits an inferred pre-pull form", () => {
  const cancel = event("removebuff", 90);
  assert.equal(read([cancel]).size, 0);
  const forms = read([
    event("encounterstart", 0), cancel, event("removebuff", 100),
    event("death", 50, 0, 2), event("removebuff", 100, 11, 2),
  ]);
  assert.deepEqual(forms.get(1)!.map(f => [f.start, f.end, f.evidence]), [[0, 90, "openingRemoval"]]);
  assert.equal(forms.has(2), false);
});

test("casts, nonvisual stances, other pulls, NPCs and fake events do not change a player", () => {
  assert.equal(read([event("cast", 30), event("applybuff", 50, 12), event("applybuff", 90, 10, 3),
    { ...event("applybuff", 190), fight: 8 }, { ...event("applybuff", 390), fake: true },
    event("applybuff", -1), event("applybuff", 1001)]).size, 0);
});

test("requires matching Forever data and never substitutes another display for a missing asset", () => {
  assert.equal(read([], undefined, { ...creatures, models: {} }).size, 0);
  assert.equal(read([event("applybuff", 10)], null).size, 0);
  assert.throws(() => read([], { ...catalog, buildKey: "b".repeat(32) }), /build/);
  assert.throws(() => read([], { ...catalog, product: "wow" }), /build/);
  assert.throws(() => read([], { ...catalog, version: "1.60.2" }), /build/);
  const missing = read([event("applybuff", 10)], catalog, { ...creatures, models: {} });
  assert.equal(missing.get(1)?.[0].display, null);
});
