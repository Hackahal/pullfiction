import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { compileTrack } from "../src/track.ts";

const fight = { id: 4, startTime: 1000, endTime: 3000, friendlyPlayers: [1, 2] };
const log = (events: unknown[]) => ({
  gameVersion: "forever", fight, events,
  actors: [
    { id: 1, type: "Player" }, { id: 2, type: "Player" },
    { id: 3, type: "NPC" }, { id: 4, type: "Pet" }, { id: 5, type: "Player" },
  ],
});
const at = (timestamp: number, x: number, y = 100) =>
  ({ timestamp, sourceID: 1, resourceActor: 1, x, y });

test("decodes both resource layouts and rotates coordinates and facing into world axes", () => {
  const input = log([
    { timestamp: 3000, sourceID: 1, targetID: 2, resourceActor: 2, x: 0, y: -350 },
    { timestamp: 1000, sourceID: 1, targetID: 2,
      sourceResources: { x: -250, y: 120, facing: 0 }, targetResources: { x: 700, y: 0 } },
    { ...at(1250, 100), facing: -628 },
    at(1400, 0, 0), at(1600, NaN), at(1800, Infinity),
    { ...at(1900, 25), resourceActor: undefined },
    { ...at(2400, 25), sourceID: 3, targetID: 4, targetResources: { x: 12, y: 13 } },
    at(999, 300), at(3001, 500),
  ]);
  const pull = readPull(input);
  assert.deepEqual([pull.id, pull.startTime, pull.duration], [4, 1000, 2000]);
  assert.deepEqual([...pull.players.keys()], [1, 2]);
  const first = pull.players.get(1)!.samples;
  assert.equal(first.length, 2);
  assert.deepEqual(first[0], { t: 0, x: 1.2, y: 2.5, facing: -Math.PI / 2 });
  assert.ok(Math.abs(first[1].facing! - (6.28 - 2.5 * Math.PI)) < 1e-10);
  assert.deepEqual(pull.players.get(2)!.samples, [
    { t: 0, x: 0, y: -7, facing: null }, { t: 2000, x: -3.5, y: 0, facing: null },
  ]);
});

test("duplicate evidence collapses without erasing contradictory observations", () => {
  const events = [at(1500, 200), at(1500, 100), at(1500, 200), at(1200, 110)];
  const track = readPull(log(events)).players.get(1)!;
  assert.deepEqual(track, readPull(log(events.toReversed())).players.get(1));
  assert.equal(track.samples.length, 3);
  assert.deepEqual(compileTrack(track)(500), { kind: "unknown", reason: "conflict" });
});

test("real life transitions and Blink split only the affected player, zone changes split everyone", () => {
  const death = { timestamp: 1300, type: "death", targetID: 2 };
  const { players } = readPull(log([
    { ...at(1600, 150), mapID: 99 },
    { ...at(1000, 100), mapID: 7 },
    { ...at(1200, 110), type: "cast", abilityGameID: 1953, targetID: 2 },
    at(1400, 120),
    { ...death, targetID: 1, isFeign: true },
    { ...death, targetID: 1, fake: true },
    death, death,
    { timestamp: 1500, type: "resurrect", sourceID: 1, targetID: 2 },
    { timestamp: 1900, type: "zonechange" },
  ]));
  assert.deepEqual(players.get(1)!.breaks, [200, 600, 900]);
  assert.deepEqual(players.get(2), { samples: [], breaks: [300, 500, 900] });
  const pose = compileTrack(players.get(1)!);
  assert.deepEqual(pose(100), { kind: "unknown", reason: "boundary" });
  assert.equal(pose(200).kind, "observed");
  assert.equal(pose(300).kind, "interpolated");
});

test("selects just the requested chapter and rejects missing coverage relative to the run", () => {
  const solo = log([{ ...at(1000, 123), fight: 4 }, { ...at(3000, 456), fight: 4 }]);
  const run = {
    ...solo,
    fight: { id: "run", startTime: 500, endTime: 3000,
      chapters: [{ id: 3, startTime: 500, endTime: 1000 }, fight] },
    events: [{ ...at(1000, 777), fight: 3 }, ...solo.events],
    stream: { full: [[1100, 2500], [500, 1100]] },
  };
  assert.throws(() => readPull(run), /unique fight ID/);
  assert.throws(() => readPull(run, 99), /not found/);
  assert.deepEqual(readPull(run, 4), readPull(solo));
  for (const full of [[], [[0, 2499]], [[500, 1200], [1300, 2500]]])
    assert.throws(() => readPull({ ...run, stream: { full, history: [[0, 2500]] } }, 4), /coverage/);
  assert.throws(() => readPull({ ...solo, gameVersion: "vanilla" }), /Forever/);
});
