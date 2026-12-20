import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import type { Floor } from "../src/ground.ts";
import { readResource, type PackIndex } from "../src/static-pack.ts";
import { liquid, liquidResources, updateLiquid } from "../src/liquid.ts";
import { stageGround, stageSelector, terrainChunks, worldGeometry } from "../src/stage.ts";
import { tourArena } from "../src/home-worker.ts";
import { worldModel } from "./world-model.ts";

function chunk(name: string, ...parts: Buffer[]) {
  const header = Buffer.alloc(8);
  header.write([...name].reverse().join(""));
  header.writeUInt32LE(parts.reduce((n, b) => n + b.length, 0), 4);
  return Buffer.concat([header, ...parts]);
}
function terrain(mask = 0, exact?: number, center = 0) {
  const header = Buffer.alloc(128), heights = Buffer.alloc(580);
  header.writeUInt16LE(mask, 60);
  heights.writeFloatLE(center, 9*4);
  const holes = Buffer.alloc(8);
  if (exact !== undefined) holes[0] = exact;
  return chunk("MCNK", header, chunk("MCVT", heights), ...(exact === undefined ? [] : [chunk("PFH1", holes)]));
}
function tile(land: Buffer) {
  const row = Buffer.alloc(64);
  row.writeUInt32LE(42, 4);
  row.writeFloatLE(51200 / 3, 8);
  row.writeFloatLE(51200 / 3, 16);
  return Buffer.concat([land, chunk("MWMO", Buffer.from("__classic/7.wmo\0")),
    chunk("MWID", Buffer.alloc(4)), chunk("MODF", row)]);
}
function floor(group: number, z: number, width = 25): Floor {
  return { area: "42:" + group, vertices: [[0,0,z],[-width,0,z],[-width,-25,z],[0,-25,z]], indices: [0,1,2,0,2,3] };
}
function pull(...xs: number[]) {
  return { map: 9, players: new Map([[1, { breaks: [], samples: xs.map((x,t) => ({x, y:-1, t, facing:null})) }]]) };
}
function wdt(...tiles: number[]) {
  const main = Buffer.alloc(4096*8);
  for (const index of tiles) main.writeUInt32LE(1,index*8);
  return chunk("MAIN",main);
}

test("the homepage tour keeps dense ground cover with a compact set of models", () => {
  const header = Buffer.alloc(128), layers = Buffer.alloc(32);
  // On tile (0,0), only the extra vegetation picks reach the fourth square.
  header[64] = 1 << 6;
  layers.writeUInt32LE(77,12);
  layers.writeUInt32LE(78,28);
  const land = Buffer.concat([chunk("MTEX",Buffer.from("__classic/3.blp\0")),
    chunk("MCNK",header,chunk("MCVT",Buffer.alloc(580)),chunk("MCLY",layers))]);
  const world = worldGeometry(key=>key.endsWith(".wdt") ? wdt(0) : land,9);
  const effect = (file:number) => ({density:1,slots:Array(4).fill({file,weight:1,scale:[1,1],yaw:[0,0]})});
  world.clutter = {77:effect(5),78:effect(6)};
  const info = {world,emitters:[],blocks:[]};
  const pixel = Buffer.alloc(1176);
  pixel.write("BLP2"); pixel[4]=pixel[12]=pixel[16]=1; pixel[8]=3;
  pixel.writeUInt32LE(1172,20); pixel.writeUInt32LE(4,84);
  const files = new Map([
    [world.terrain[0].key,land], ["catalog:lighting",Buffer.from('{"lights":[]}')],
    ["read:id:3",pixel], ["model:id:5",worldModel()]
  ]);
  const plants = () => tourArena(info,files,true).stage.getObjectByName("Ground clutter")!.children;
  const compact = plants();
  assert.equal(compact.length,1);
  assert(compact[0] instanceof T.SkinnedMesh);
  assert.equal(compact[0].geometry.getAttribute("placement").count,47);
  files.set("model:id:6",worldModel());
  assert.equal(plants().length,2);
  files.delete("model:id:5");
  assert.throws(plants,/Missing tour resource model:id:5/);
});

test("the world includes unvisited tiles, shared buildings and props in the base and selected sets", () => {
  const adt = tile(terrain(1,1)), item = Buffer.alloc(36);
  adt.writeUInt16LE(1,adt.length-6);
  item.writeUInt32LE(101,4);
  item.writeFloatLE(10,12);
  item.writeUInt16LE(2048,32);
  const land = Buffer.concat([adt,chunk("MMDX",Buffer.from("__classic/42.m2\0")),
    chunk("MMID",Buffer.alloc(4)),chunk("MDDF",item)]);
  const sets = Buffer.alloc(3*32), props = Buffer.alloc(3*40), head = Buffer.alloc(64);
  head.writeUInt32LE(2,4);
  for (let i=0; i<3; i++) {
    sets.writeUInt32LE(i,32*i+20);
    sets.writeUInt32LE(1,32*i+24);
    [1,2,3,0,0,1,1,2].forEach((value,k)=>props.writeFloatLE(value,40*i+4+4*k));
  }
  const host = Buffer.concat([chunk("MOHD",head),chunk("MODN",Buffer.from("__classic/99.m2\0")),
    chunk("MODD",props),chunk("MODS",sets)]);
  const world = worldGeometry(key=>key.endsWith(".wdt") ? wdt(0,65) : key.endsWith(".adt") ? land :
    key.endsWith("/7.wmo") ? host : chunk("MOGP",Buffer.alloc(68),chunk("MODR",Buffer.from([0,0,1,0]))),9);
  assert.deepEqual(world.terrain.map(t=>[t.column,t.row]),[[0,0],[1,1]]);
  assert.equal(world.diagnostics.holes,2);
  assert.equal(world.diagnostics.buildings,1);
  assert.equal(world.groups.length,2);
  assert.deepEqual(world.doodads.map(d=>[d.fileDataID,d.index]),[[42,0],[99,0],[99,1]]);
  const [outside,inside] = world.doodads, [x,y,z] = world.groups[0].placement.origin;
  assert.equal(outside.origin[2],10);
  assert.equal(outside.matrix[0],-2);
  assert.deepEqual(inside.origin,[x-1,y-2,z+3]);
  assert.deepEqual(inside.groups,[0,1]);
  assert.deepEqual(inside.matrix.map(n=>n||0),[0,2,0,-2,0,0,0,0,2]);
});

test("absent groups are identified individually, and broken resources still fail", () => {
  const head = Buffer.alloc(64);
  head.writeUInt32LE(1,4);
  const read = (key: string) => {
    if (key.endsWith(".wdt")) return wdt(0);
    if (key.endsWith(".adt")) return tile(terrain());
    if (key.endsWith("/7.wmo")) return chunk("MOHD",head);
    throw Error("Missing pack resource: "+key);
  };
  assert.deepEqual(worldGeometry(read,9).diagnostics.missingGroups,["world:__classic/7_000.wmo"]);
  assert.throws(()=>worldGeometry(key=>{
    if (key.endsWith("_000.wmo")) throw Error("Bad resource digest");
    return read(key);
  },9), /digest/);
  assert.throws(()=>worldGeometry(()=>chunk("MAIN",Buffer.alloc(8)),9),/WDT MAIN/);
});

test("a named WDT-only map uses the same global WMO for drawing and player heights", () => {
  const modf = Buffer.alloc(64), head = Buffer.alloc(64);
  head.writeUInt32LE(1,4);
  modf.writeUInt32LE(42,4);
  [5,4,3].forEach((value,i)=>modf.writeFloatLE(value,8+4*i));
  const files = {
    "catalog:world": Buffer.from(JSON.stringify({maps:[{id:9,directory:"Cave"}]})),
    "world:world/maps/cave/cave.wdt": Buffer.concat([wdt(),
      chunk("MPHD",Buffer.from([1,0,0,0])),chunk("MODF",modf),chunk("MWMO",Buffer.from("__classic/7.wmo\0"))]),
    "world:__classic/7.wmo": chunk("MOHD",head),
    "world:__classic/7_000.wmo": chunk("MOGP",Buffer.alloc(68)),
  };
  const entries: PackIndex["entries"] = {};
  const chunks = Object.values(files);
  Object.keys(files).forEach((key,id)=>entries[key]=[[id,0,chunks[id].length]]);
  const read = (key: string) => readResource(entries,key,id=>chunks[id]);
  const world = worldGeometry(read,9);
  assert.deepEqual(world.terrain,[]);
  assert.equal(world.groups.length,1);
  assert.deepEqual(world.groups[0].placement.origin,[5,4,3]);
  const stage = stageSelector(read,{map:9,floors:[floor(0,3)]})(pull(-2,-5));
  assert.equal(stage.supported,2);
  assert.deepEqual(stage.groups,world.groups);
  assert.equal(stageGround(stage.floor)(-2,-1),3);
  assert.throws(()=>worldGeometry(()=>Buffer.concat([wdt(),chunk("MPHD",Buffer.from([1,0,0,0]))]),9),
    /WDT global placement/);
});

test("an untextured wet ADT draws only its wet cells and plays the client water frames", () => {
  const header = Buffer.alloc(128), water = Buffer.alloc(804);
  header.writeUInt32LE(136,96);
  water.fill(15,657,720);
  for (let i=0; i<81; i++) {
    water[8+i*8] = 42;
    water.writeFloatLE(7,12+i*8);
  }
  const wet = chunk("MCNK",header,chunk("MCLQ",water));
  const world = worldGeometry(key=>key.endsWith(".wdt") ? wdt(0,1) :
    key.endsWith("_0_0.adt") ? wet : terrain(),9);
  const read = (key:string) => {
    if (key.endsWith("_0_0.adt")) return wet;
    assert.equal(key,"catalog:lighting");
    return Buffer.from(JSON.stringify({lights:[{map:9,position:[0,0,0],params:[7]}],
      params:[{id:7,waterAlpha:[.5,1,.75,1]}],samples:[{param:7,time:1440,colors:Array(18).fill(0)}]}));
  };
  assert.equal(world.diagnostics.wetChunks,1);
  assert.equal(liquidResources(world,read).length,31);
  const group = liquid(world,read,key=>Object.assign(new T.Texture(),{name:key}));
  assert.equal(group.children.length,1);
  const {geometry, material} = group.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  // Subdivision must cover exactly one wet cell and preserve its winding.
  const index=geometry.index!,pos=geometry.getAttribute("position");
  assert.equal(index.count,24);
  assert.equal(geometry.getAttribute("swell").count,9);
  let area=0;
  for(let i=0;i<index.count;i+=3){
    const [a,b,c]=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(pos,index.getX(i+j)));
    const cross=b.sub(a).cross(c.sub(a));
    assert.ok(cross.z>0);
    area+=cross.z/2;
  }
  assert.ok(Math.abs(area-(25/6)**2)<1e-5);
  assert.equal(geometry.getAttribute("depth").getX(0),1);
  assert.equal(geometry.getAttribute("position").getZ(0),7);
  assert.equal(material.polygonOffset,true);
  assert.ok(material.polygonOffsetUnits<0);
  assert.equal(material.polygonOffsetFactor,0);
  assert.equal(material.depthWrite,false);
  assert.ok(group.children[0].renderOrder<0);
  updateLiquid(group,1249);
  assert.equal(material.uniforms.sheet.value.name,"read:xtextures/river/lake_a.30.blp");
  updateLiquid(group,1250);
  assert.equal(material.uniforms.sheet.value.name,"read:xtextures/river/lake_a.1.blp");
  updateLiquid(group,60000);
  assert.equal(material.uniforms.drift.value,0);
  const bump=new T.Texture();
  const client=liquid(world,read,()=>new T.Texture(),undefined,undefined,bump);
  assert.equal((client.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material.uniforms.ripples.value,bump);
});

test("terrain preserves the center of each ADT cell, UV axes, low and exact high-res masks", () => {
  const [c] = terrainChunks(terrain(0, undefined, 7));
  assert.equal(c.vertices.length, 145);
  assert.equal(c.indices.length, 64*12);
  assert.deepEqual(c.uv.slice(18,20), [1/16,1/16]);
  assert.deepEqual(c.vertices[9], [-25/12,-25/12,7]);
  const low = terrainChunks(terrain(1))[0], high = terrainChunks(terrain(1,1))[0];
  assert.equal(low.indices.length, 60*12);
  assert.equal(high.indices.length, 63*12);
  const at = stageGround({ ...high, area: "test" });
  assert.equal(at(-1,-1), undefined);
  assert.equal(at(-1,-5), 0);
  assert.throws(() => terrainChunks(terrain().subarray(0,-1)), /Truncated/);
  assert.throws(() => terrainChunks(Buffer.concat([terrain(),terrain()])), /grid/);
});

test("empty or isolated samples select no room, repeated terrain pulls reuse their tile", () => {
  const calls: string[] = [];
  const select = stageSelector(key => { calls.push(key); return terrain(); }, { map: 9, floors: [] });
  assert.equal(select(pull()).samples, 0);
  assert.equal(select(pull(-1)).supported, 0);
  assert.throws(() => select({ ...pull(), map: 8 }), /Wrong map/);
  assert.deepEqual(calls, []);
  const scene = select(pull(-1,-9));
  assert.equal(scene.supported, 2);
  assert.equal(scene.terrain.length, 1);
  assert.equal(select(pull(-2,-8)).supported, 2);
  assert.deepEqual(calls, ["world:world/maps/9/9_32_32.adt"]);
});

test("flat outdoor terrain wins a tie with a deep building, raised platforms suppress distant terrain", () => {
  const read = () => tile(terrain());
  const below = stageSelector(read, { map: 9, floors: [floor(0,-500)] })(pull(-2,-3));
  assert.equal(below.groups.length, 0);
  assert.equal(below.ambiguous, 2);
  const above = stageSelector(read, { map: 9, floors: [floor(0,500)] })(pull(-2,-3));
  assert.equal(above.terrain.length, 0);
  assert.equal(above.groups[0].placement.instance, 42);
  assert.equal(stageGround(above.floor)(-2,-1), 500);
});

test("Bandalar's deck stays above the shaft when most players fight on its rim", () => {
  const land = tile(terrain(0xffff));
  const root = Buffer.concat([chunk("MODN",Buffer.from("__classic/99.m2\0")),
    chunk("MODD"),chunk("MODI",Buffer.from([99,0,0,0]))]);
  // The unplaced collision mesh spans the inner edge of the rim and the hole.
  const model = Buffer.alloc(0x180 + 48);
  model.write("MD20");
  model.write("PFM1",0x144);
  [6,0x150,4,0x180].forEach((value,i)=>model.writeUInt32LE(value,236+i*4));
  [0,1,2,0,2,3].forEach((value,i)=>model.writeUInt16LE(value,0x150+i*2));
  [4,0.5,20, 20,0.5,20, 20,20,20, 4,20,20].forEach((value,i)=>model.writeFloatLE(value,0x180+i*4));
  const read = (key:string) => {
    if (key.endsWith(".adt")) return land;
    if (key.endsWith(".wmo")) return root;
    assert.equal(key,"model:id:99");
    return model;
  };
  const select = stageSelector(read,{map:9,floors:[floor(2,-88),floor(1,20,8)]});
  for (const xs of [[-5,-6,-7,-12],[-5,-6,-7],[-2,-10,-14],[-5,-10,-12,-14]]) {
    const stage = select(pull(...xs));
    assert.deepEqual(stage.objects.map(o=>o.fileDataID),[99],xs.join(","));
    assert.deepEqual(stage.groups.map(g=>g.group),[1]);
    assert.equal(stage.supported,xs.length);
    const height = stageGround(stage.floor);
    assert.equal(height(-2,-1),20);
    assert.equal(height(-12,-1),20);
  }
  // A similar footprint at a different height is not a shared seam.
  const detached = stageSelector(read,{map:9,floors:[floor(2,-88),floor(1,24,8)]});
  assert.deepEqual(detached(pull(-5,-10,-12,-14)).objects,[]);
  assert.deepEqual(select(pull(-2,-3,-5,-22)).objects,[]);
});

test("a supported level resolves stacked faces, and remaining points use the next authored surface", () => {
  const room = floor(0,1,8);
  room.vertices.push(...floor(0,-80,3).vertices);
  room.indices.push(4,5,6,4,6,7);
  const scene = stageSelector(() => tile(terrain()), {map:9, floors:[room]})(pull(-2,-5,-11));
  const height = stageGround(JSON.parse(JSON.stringify(scene.floor)));
  assert.equal(height(-2,-1), 1);
  assert.equal(height(-11,-1), 0);
  assert.equal(height(-48,-1), undefined);
  assert.equal(scene.supported, 3);
});

test("a fully stacked doorway needs a uniquely matching prior level in the same placement", () => {
  const read = () => tile(terrain(0xffff));
  const stacked = floor(1,22);
  stacked.vertices.push(...floor(1,72).vertices);
  stacked.indices.push(4,5,6,4,6,7);
  const start = stageSelector(read, {map:9, floors:[floor(0,20)]})(pull(-2,-3));
  const next = stageSelector(read, {map:9, floors:[stacked]});
  assert.equal(next(pull(-1,-2)).supported, 0);
  assert.equal(stageGround(next(pull(-1,-2), start).floor)(-1,-1), 22);
});

test("an unplaced model requires matching collision at the rim and coverage over the opening", () => {
  const root = Buffer.concat([chunk("MODN",Buffer.from("__classic/18.m2\0")),
    chunk("MODI",Buffer.from([18,0,0,0])), chunk("MODD")]);
  const model = Buffer.alloc(380);
  model.write("MD20");
  model.write("PFM1",0x144);
  [3,332,3,340].forEach((value,i) => model.writeUInt32LE(value,236+i*4));
  [0,1,2].forEach((value,i) => model.writeUInt16LE(value,332+i*2));
  [0,0,8, 20,0,8, 0,20,8].forEach((value,i) => model.writeFloatLE(value,340+i*4));
  const select = stageSelector(key => key.endsWith(".adt") ? tile(terrain(0xffff)) :
    key === "world:__classic/7.wmo" ? root : model, { map: 9, floors: [floor(0,8,2),floor(1,-200)] });
  const scene = select(pull(-1,-5,-10));
  assert.equal(scene.objects[0].fileDataID, 18);
  assert.equal(scene.objects[0].estimated, true);
  assert.equal(stageGround(scene.floor)(-5,-1), 8);
  assert.equal(scene.supported, 3);
  assert.equal(select(pull(-3,-5,-10)).objects.length, 0);
});

test("the selected WMO's liquid can support swimmers without filling dry cells", () => {
  const liquid = Buffer.alloc(30+6*8+2);
  [3,2,2,1].forEach((v,i) => liquid.writeUInt32LE(v,4*i));
  for (let i=0; i<6; i++) liquid.writeFloatLE(-45,34+i*8);
  liquid[liquid.length-1] = 15;
  const body = chunk("MOGP",Buffer.alloc(68),chunk("MLIQ",liquid));
  const select = stageSelector(key => key.endsWith(".adt") ? tile(terrain(0)) : body,
    {map:9, floors:[floor(0,-50)]});
  const previous = stageSelector(() => tile(terrain(0xffff)), {map:9,floors:[floor(0,-50)]})(pull(-1,-3));
  const scene = select(pull(-1,-2,-3),previous);
  const at = stageGround(scene.floor);
  assert.equal(at(-1,-1), -45);
  assert.equal(at(-6,-1), -50);
});
