import { test } from "node:test";
import assert from "node:assert/strict";
import { ground, type Floor } from "../src/ground.ts";

test("ground follows slopes, shared edges and negative grid coordinates", () => {
  const ramp: Floor = {
    area: "test", vertices: [[-16,-16,1], [16,-16,5], [16,16,5], [-16,16,1]],
    indices: [0,1,2, 0,2,3],
  };
  const height = ground(ramp);
  assert.equal(height(-8, 8), 2);
  assert.equal(height(0, 0), 3);
  assert.equal(height(16, 16), 5);
  assert.equal(height(17, 0), undefined);
  const overlapping = ground({
    area: ramp.area, vertices: [...ramp.vertices, [16,16,16]],
    indices: [...ramp.indices, 0,1,4],
  });
  assert.equal(overlapping(3, -2), undefined);
});
