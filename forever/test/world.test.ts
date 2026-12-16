import assert from "node:assert/strict";
import test from "node:test";
import { readWorld } from "../src/world.ts";

const root = "world:__classic/123.wmo";
function chunk(tag: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.write([...tag].reverse().join(""));
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
}

function fixture(flags=0, draw=true) {
  const header = Buffer.alloc(64);
  header.writeUInt32LE(1);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(0xff223344, 28);
  header.writeUInt16LE(0x41f, 60);
  const material = Buffer.alloc(64);
  material.writeUInt32LE(197);
  material.writeUInt32LE(13, 4);
  material.writeUInt32LE(3, 8);
  material.writeUInt32LE(6, 24);
  material.writeUInt32LE(12, 36);
  material.writeUInt32LE(0xfedcba98, 60);
  const group = Buffer.alloc(68);
  group.writeUInt32LE(0x8300020d, 8);
  const positions = Buffer.alloc(36);
  const normals = Buffer.alloc(36);
  const lights:Buffer[] = [],refs:Buffer[] = [];
  positions.writeFloatLE(-42.25, 4);
  const uv = Buffer.alloc(24);
  uv.writeFloatLE(0.75, 4);
  const colors = Buffer.alloc(12);
  colors.set([11, 22, 33, 44]);
  const batch = Buffer.alloc(24);
  batch.writeUInt16LE(3, 16);
  batch[22] = 2; // The uint16 material is at offset 10 for this batch.
  batch[23] = 255;
  const indices = Buffer.from([0, 0, 1, 0, 2, 0]);
  function read(key: string) {
    if (key === root) return Buffer.concat([
      chunk("PFW1", Buffer.from([1, 0, 0, 0])), chunk("MOHD", header),
      chunk("MOMT", material), chunk("MOTX", Buffer.from("a.blp\0b.blp\0\0")), ...lights,
    ]);
    assert.equal(key, "world:__classic/123_001.wmo");
    // Include an unknown odd-sized chunk and a nonzero backing-buffer offset.
    const body = Buffer.concat([
      group, chunk("MOGX", Buffer.alloc(3)), chunk("MOVT", positions),
      chunk("MONR", normals), chunk("MOTV", Buffer.alloc(24)), ...refs,
      chunk("MOVI", indices), chunk("MOPY",Buffer.from([flags,0])),
      ...(draw ? [chunk("MOBA", batch)] : []), chunk("MOTV", uv),
      chunk("MOCV", colors), chunk("MOCV", Buffer.alloc(12, 255)),
    ]);
    return Buffer.concat([Buffer.alloc(2), chunk("MOGP", body)]).subarray(2);
  }
  return { read, material, batch, indices, positions, normals, lights, refs };
}

test("linked room lights use local coordinates, direction, radius and power independently of bake and texture masks",()=>{
  const {read,positions,normals,lights,refs}=fixture();
  for(const i of [8,20,32])normals.writeFloatLE(1,i);
  positions.writeFloatLE(-2,32);
  const light=Buffer.alloc(184);
  light.writeUInt32LE(0xff804020,16);
  light.writeFloatLE(2,28);
  light.writeFloatLE(4,48);
  light.writeFloatLE(.5,52);
  lights.push(chunk("MNLD",Buffer.concat([Buffer.alloc(184),light])));
  refs.push(chunk("MNLR",Buffer.from([1,0])));
  const room=()=>readWorld(read,root,1);
  assert.deepEqual([...room().localLight!],[0,0,0,32,16,8,0,0,0]);
  light.writeUInt32LE(1);
  light.writeFloatLE(Math.PI,32);
  light.writeFloatLE(1,132);
  lights[0]=chunk("MNLD",Buffer.concat([Buffer.alloc(184),light]));
  assert.equal(room().localLight![3],32);
  light.writeFloatLE(0,32);
  lights[0]=chunk("MNLD",Buffer.concat([Buffer.alloc(184),light]));
  assert.equal(room().localLight![3],0);
  refs[0]=chunk("MNLR",Buffer.from([2,0]));
  assert.throws(room,/light index/);
});

test("keeps local WMO positions, independent UVs, BGRA lighting, masks and material slots", () => {
  const world = readWorld(fixture().read, root, 1);
  assert.equal(world.rootFlags, 0x41f);
  assert.equal(world.groupFlags, 0x8300020d);
  assert.equal(world.ambient, 0xff223344);
  assert.equal(world.positions[1], -42.25);
  assert.equal(world.normals.length, 9);
  assert.deepEqual(world.uvs.map(uv => uv[1]), [0, 0.75]);
  assert.deepEqual([...world.colors[0].subarray(0, 4)], [11, 22, 33, 44]);
  assert.equal(world.colors[1][0], 255);
  assert.deepEqual(world.indices, new Uint16Array([0, 1, 2]));
  assert.deepEqual(world.batches, [{ start: 0, count: 3, material: 0, flags: 2 }]);
  const { flags, shader, blend, textures, raw } = world.materials[0];
  assert.deepEqual([flags, shader, blend, raw[15]], [197, 13, 3, 0xfedcba98]);
  assert.deepEqual(textures, ["a.blp", "b.blp", ""]);
});

test("camera respects non-walkable detail, invisible blockers and no-camera faces",()=>{
  const invisible=readWorld(fixture(4,false).read,root,1);
  assert.equal(invisible.batches.length,0);
  assert.deepEqual([...invisible.cameraIndices],[0,1,2]);
  assert.equal(readWorld(fixture(2).read,root,1).cameraIndices.length,0);
});

test("rejects invalid groups, truncated chunks, bad texture offsets and unsafe geometry", () => {
  const { read, material, batch, indices, positions } = fixture();
  const load = () => readWorld(read, root, 1);
  assert.throws(() => readWorld(read, root, 2), /group index/);
  assert.throws(() => readWorld(key => read(key).subarray(0, -1), root, 1), /MOTX/);
  batch[22] = 0;
  assert.throws(load, /batch/);
  batch[23] = 0;
  assert.equal(load().batches[0].material, 0);
  batch.writeUInt16LE(6, 16);
  assert.throws(load, /batch/);
  indices[0] = 3;
  assert.throws(load, /vertex index/);
  positions.writeFloatLE(NaN);
  assert.throws(load, /vertex attribute/);
  material.writeUInt32LE(99, 12);
  assert.throws(load, /MOTX/);
});
