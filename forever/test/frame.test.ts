import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareFrame } from "../src/frame.ts";
import { readPull } from "../src/log.ts";

test("NPC instances stay independent on replay, rewind and a direct seek", () => {
  const events = [1, 2].flatMap(instance => [0, 1000].map(t => ({
    timestamp: t, targetID: 8, targetInstance: instance, resourceActor: 2,
    x: -instance*100, y: 100 + t / 10,
  })));
  const raw = { gameVersion: "forever", fight: { id: 1, startTime: 0, endTime: 1000 },
    actors: [{ id: 8, type: "NPC", gameID: 10 }], events };
  const { units } = readPull(raw);
  const scene = { units, floor: { area: "floor", indices: [0,1,2],
    vertices: [[0,0,10], [4,0,14], [0,4,10]] as [number, number, number][] } };
  const at = prepareFrame(scene);
  const direct = at(500);
  assert.deepEqual(direct.map(({ unit, pose }) =>
    pose.kind !== "unknown" && [unit.instance, pose.y, pose.z]), [[1,1,11.5], [2,2,11.5]]);
  for (let t = 0; t <= 1000; t += 50) at(t);
  assert.deepEqual(at(500), direct);
  assert.deepEqual(prepareFrame(structuredClone(scene))(500), direct);
  assert.equal(prepareFrame({ units, floor: { ...scene.floor, indices: [] } })(500)[0].pose.kind, "unknown");
});
