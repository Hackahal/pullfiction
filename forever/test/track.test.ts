import assert from "node:assert/strict";
import test from "node:test";
import { compileTrack, type Sample } from "../src/track.ts";

const point = (t: number, x: number, facing: number | null = 0, y = 0): Sample =>
  ({ t, x, y, facing });

test("the player can face north while strafing west", () => {
  const at = compileTrack({ samples: [point(0, 0), point(1000, 0, 0, 7)], breaks: [] });
  assert.deepEqual(at(250), {
    kind: "interpolated", t: 250, x: 0, y: 1.75, vx: 0, vy: 7, facing: 0,
  });
});

test("wrap yaw over the shorter arc and keep absent facing unknown", () => {
  const at = compileTrack({
    samples: [point(0, 0, 3.1), point(1000, 3, -3.1), point(1500, 4, null)],
    breaks: [],
  });
  const turn = at(500), missing = at(1200);
  assert.ok(turn.kind === "interpolated" && Math.abs(turn.facing!) === Math.PI);
  assert.ok(missing.kind === "interpolated" && missing.facing === null);
});

test("unobserved travel, jumps and conflicting timestamps do not produce paths", () => {
  const samples = [point(50, 0), point(3000, 1), point(3200, 20), point(3300, 21),
    point(3500, 22), point(3500, 23), point(3700, 24)];
  const at = compileTrack({ samples, breaks: [3300] });
  for (const [t, reason] of [[0, "outside"], [500, "sparse"], [3100, "displacement"],
      [3250, "boundary"], [3450, "conflict"], [3500, "conflict"], [3650, "conflict"],
      [3800, "outside"]] as const) {
    assert.deepEqual(at(t), { kind: "unknown", reason });
  }
  assert.equal(at(3200).kind, "observed");
  assert.equal(at(3300).kind, "observed");
});

test("breaks isolate velocity estimates on either side", () => {
  const samples = [point(0, 10), point(1000, 0), point(2000, 7)];
  const at = compileTrack({ samples, breaks: [500] });
  const isolated = compileTrack({ samples: samples.slice(1), breaks: [] });
  assert.deepEqual(at(1250), isolated(1250));
});

test("nonuniform intervals preserve stops, reversals, endpoints and seek order", () => {
  const samples = [point(0, 1), point(300, 3), point(511, 3), point(1200, 2), point(1600, 4)];
  const at = compileTrack({ samples, breaks: [] });
  for (const s of samples) {
    const pose = at(s.t);
    assert.ok(pose.kind === "observed" && pose.x === s.x && pose.facing === s.facing);
  }
  const forward = Array.from({ length: 1601 }, (_, t) => at(t));
  for (let t = 1600; t >= 0; t--) {
    const p = at(t);
    assert.deepEqual(p, forward[t]);
    assert.ok(p.kind !== "unknown");
    if (t >= 300 && t <= 511) assert.ok(p.x === 3 && p.vx === 0);
    if (t >= 511 && t <= 1200) assert.ok(p.x >= 2 && p.x <= 3 && p.vx <= 0);
  }
});
