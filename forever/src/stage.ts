import { ground, type Floor } from "./ground.ts";
import type { readPull } from "./log.ts";
import { globalPlacement, localToWorld, matrix, placements, type Placement } from "./placements.ts";
import type { Reader } from "./scene.ts";

type Point = [number, number, number];
const width = 1600 / 3;
export type TerrainChunk = {
  index: number; column: number; row: number;
  vertices: Point[]; uv: number[]; indices: number[];
  data: Uint8Array;
};

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export function* chunks(bytes: Uint8Array, start = 0) {
  const data = view(bytes);
  while (start < bytes.length) {
    if (start + 8 > bytes.length) throw Error("Truncated ADT chunk header");
    const tag = String.fromCharCode(bytes[start+3], bytes[start+2], bytes[start+1], bytes[start]);
    const end = start + 8 + data.getUint32(start + 4, true);
    if (end > bytes.length) throw Error("Truncated ADT chunk");
    yield { tag, body: bytes.subarray(start + 8, end) };
    start = end;
  }
}

/** Unmodified world heights, including each cell's center and the exact packed hole mask. */
export function terrainChunks(bytes: Uint8Array): TerrainChunk[] {
  // All cells share UV coordinates and most share a complete triangle fan.
  let grid:number[]|undefined,solid:number[]|undefined;
  const result: TerrainChunk[] = [];
  const seen = new Set<number>();
  for (const { tag, body: data } of chunks(bytes)) {
    if (tag !== "MCNK") continue;
    if (data.length < 128) throw Error("Truncated MCNK header");
    const header = view(data);
    const column = header.getUint32(4, true), row = header.getUint32(8, true);
    const key = row * 16 + column;
    if (column > 15 || row > 15 || seen.has(key)) throw Error("Invalid MCNK grid position");
    seen.add(key);
    const x = header.getFloat32(104, true), y = header.getFloat32(108, true), z = header.getFloat32(112, true);
    const low = header.getUint16(60, true);
    let heights: DataView | undefined, holes: Uint8Array | undefined;
    for (const { tag, body } of chunks(data, 128)) {
      if (tag === "MCVT") {
        if (heights || body.length !== 145 * 4) throw Error("Invalid MCNK heights");
        heights = view(body);
      }
      if (tag === "PFH1") {
        if (holes || body.length !== 8) throw Error("Invalid MCNK hole mask");
        holes = body;
      }
    }
    if (!heights) throw Error("Missing MCNK heights");
    const vertices: Point[] = [], uv: number[] = [], indices: number[] = [];
    for (let r = 0; r <= 16; r++) for (let c = 0; c <= 8 - (r & 1); c++) {
      const u = (2 * c + (r & 1)) / 16, v = r / 16;
      const h = z + heights.getFloat32(vertices.length * 4, true);
      if (!Number.isFinite(x + y + h)) throw Error("Invalid MCNK coordinates");
      vertices.push([x - v * width / 16, y - u * width / 16, h]);
      if(!grid)uv.push(u, v);
    }
    grid??=uv;
    const complete=holes?!holes.some(Boolean):!low;
    if(!complete||!solid)for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (holes ? holes[r] & (1 << c) : low & (1 << ((r >> 1) * 4 + (c >> 1)))) continue;
      const a = r * 17 + c, m = a + 9;
      indices.push(a, a+17, m, a+17, a+18, m, a+18, a+1, m, a+1, a, m);
    }
    if(complete)solid??=indices;
    result.push({ index: result.length, column, row, vertices, indices:complete?solid!:indices, uv:grid, data });
  }
  return result;
}

type Surface = Floor & { level?: number; water?: Floor };
type Combined = Surface & { fallback?: Surface[] };
export type Tile = { column: number; row: number; key: string };
export type Group = { placement: Placement; group: number };
export type WorldDoodad = {
  fileDataID: number; origin: Point; matrix: number[]; instance: number;
  source: "adt" | "wmo" | "clutter"; index: number; color: number; groups?: number[]; patch?:number;
};
export type WorldGeometry = {
  map: number;
  terrain: (Tile & { textured: boolean; wet: boolean })[];
  environment?:import("./environment.ts").Environment;
  clutter?: import("./clutter.ts").GroundEffects;
  groups: (Group & { wet?: boolean })[];
  doodads: WorldDoodad[];
  diagnostics: {
    missingTiles: string[]; missingRoots: string[]; missingGroups: string[];
    terrainChunks: number; holes: number; wetChunks: number; wetGroups: number;
    buildings: number; roots: number;
  };
};
type ObjectPlacement = { fileDataID: number; placement: Placement; estimated: true };
export type Stage = {
  floor: Combined; floors: Surface[]; groups: Group[]; terrain: Tile[]; objects: ObjectPlacement[];
  supported: number; samples: number; ambiguous: number;
};
type XY = { x: number; y: number };
type Bounds = { x0: number; x1: number; y0: number; y1: number };
type Pull = Pick<ReturnType<typeof readPull>, "map" | "players">;

const decoder = new TextDecoder();
function modelID(names: Uint8Array, start: number) {
  const end = names.indexOf(0,start);
  if (end < 0 || (start && names[start-1] !== 0)) throw Error("Invalid doodad name offset");
  const match = /^__classic\/([1-9]\d*)\.m2$/i.exec(decoder.decode(names.subarray(start,end)));
  if (!match || Number(match[1]) > 0xffffffff) throw Error("Invalid pack doodad alias");
  return Number(match[1]);
}

function vector(data: DataView, at: number): Point {
  const v: Point = [data.getFloat32(at,true), data.getFloat32(at+4,true), data.getFloat32(at+8,true)];
  if (!v.every(Number.isFinite)) throw Error("Invalid doodad coordinates");
  return v;
}

function tileObjects(fields: Map<string, Uint8Array>, objects: Map<number, WorldDoodad>) {
  const data = fields.get("MDDF"), names = fields.get("MMDX"), offsets = fields.get("MMID");
  if (!data?.length) return;
  if (!names || !offsets || offsets.length % 4 || data.length % 36) throw Error("Invalid MDDF tables");
  const table = view(offsets), rows = view(data);
  for (let p = 0; p < data.length; p += 36) {
    const instance = rows.getUint32(p+4,true), index = rows.getUint32(p,true);
    if (objects.has(instance)) continue; // An MDDF spanning a seam belongs to both ADTs.
    if (index >= offsets.length / 4) throw Error("Invalid MDDF index");
    const fileDataID = modelID(names, table.getUint32(index*4,true));
    const [u,h,v] = vector(rows,p+8);
    const scale = rows.getUint16(p+32,true) / 1024;
    if (!scale) throw Error("Invalid MDDF scale");
    objects.set(instance,{ source:"adt", instance, index:p/36, fileDataID,
      origin:[32*width-v,32*width-u,h], matrix:matrix(vector(rows,p+20),scale), color:0xffffffff });
  }
}

// Benilla's wmo_doodad_local: a normalized (x,y,z,w) quaternion in the
// building's axes, with no second ADT reorientation. Compose both scales.
function propMatrix(host: readonly number[], data: DataView, p: number) {
  const [x,y,z] = vector(data,p), w = data.getFloat32(p+12,true), scale = data.getFloat32(p+16,true);
  const n = x*x+y*y+z*z+w*w;
  if (!(n > 0 && scale > 0 && Number.isFinite(n+scale))) throw Error("Invalid MODD orientation or scale");
  const k = 2/n;
  const m = [
    1-k*(y*y+z*z), k*(x*y-z*w), k*(x*z+y*w),
    k*(x*y+z*w), 1-k*(x*x+z*z), k*(y*z-x*w),
    k*(x*z-y*w), k*(y*z+x*w), 1-k*(x*x+y*y),
  ];
  return m.map((_,i) => {
    const r = i-i%3, c = i%3;
    return scale * (host[r]*m[c] + host[r+1]*m[c+3] + host[r+2]*m[c+6]);
  });
}

function props(fields: Map<string, Uint8Array>, placement: Placement, owners: Map<number,number[]>) {
  const names = fields.get("MODN"), records = fields.get("MODD"), sets = fields.get("MODS");
  const result: WorldDoodad[] = [];
  if (!records?.length) return result;
  if (!names || !sets || records.length % 40 || sets.length % 32) throw Error("Invalid MODD tables");
  const rows = view(records), table = view(sets);
  const used = new Set<number>();
  for (const set of new Set([0,placement.doodadSet ?? 0])) {
    if (set >= sets.length/32) throw Error("Invalid MODS index");
    const first = table.getUint32(set*32+20,true), count = table.getUint32(set*32+24,true);
    if (first+count > records.length/40) throw Error("Invalid MODS range");
    for (let i=first; i<first+count; i++) {
      if (used.has(i)) continue;
      used.add(i);
      const p = i*40, fileDataID = modelID(names,rows.getUint32(p,true)&0xffffff);
      result.push({ source:"wmo", instance:placement.instance, index:i, fileDataID,
        origin:localToWorld(placement,vector(rows,p+4)), matrix:propMatrix(placement.matrix,rows,p+16),
        color:rows.getUint32(p+36,true), groups:owners.get(i) ?? [] });
    }
  }
  return result;
}

function optional(read: Reader, key: string, missing?: string[]) {
  try { return read(key); }
  catch (error) {
    if (!(error instanceof Error && error.message.startsWith("Missing pack resource:"))) throw error;
    missing?.push(key);
  }
}

const mapPath = (name:string) => `world:world/maps/${name}/${name}`;
function worldIndex(read: Reader, map: number) {
  let directory = String(map);
  let bytes = optional(read,mapPath(directory)+".wdt");
  if (!bytes) {
    // Older maps retain their Map.db2 directory in this pack.
    const catalog: {maps:{id:number;directory:string}[]} = JSON.parse(decoder.decode(read("catalog:world")));
    const name = catalog.maps.find(row=>row.id===map)?.directory;
    if (!name || !/^[a-z0-9_]+$/i.test(name)) throw Error("Unknown map directory");
    directory = name.toLowerCase();
    bytes = read(mapPath(directory)+".wdt");
  }
  const fields = new Map([...chunks(bytes)].map(c=>[c.tag,c.body]));
  const main = fields.get("MAIN");
  if (!main || main.length !== 4096*8) throw Error("Invalid WDT MAIN");
  return {directory,main,global:globalPlacement(fields)};
}

/** Once per map. Visual coverage is the client's WDT, including unvisited
 * terrain, buildings with no walkable floor, and each placement's active sets. */
export function worldGeometry(read: Reader, map: number): WorldGeometry {
  if (!Number.isSafeInteger(map) || map < 1) throw Error("Invalid world map ID");
  const {directory,main,global} = worldIndex(read,map);
  const path = mapPath(directory);
  const world: WorldGeometry = { map, terrain:[], groups:[], doodads:[], diagnostics:{
    missingTiles:[], missingRoots:[], missingGroups:[], buildings:0, roots:0,
    terrainChunks:0, holes:0, wetChunks:0, wetGroups:0,
  } };
  const { diagnostics } = world, table = view(main);
  const objects = new Map<number, WorldDoodad>(), hosts = new Map<number,Placement>();
  if (global) hosts.set(global.instance,global);
  for (let i=0; i<4096; i++) {
    if (!(table.getUint32(i*8,true)&1)) continue;
    const column = i%64, row = i>>6, key = `${path}_${column}_${row}.adt`;
    const bytes = optional(read,key,diagnostics.missingTiles);
    if (!bytes) continue;
    const fields = new Map<string,Uint8Array>();
    let wet = false;
    for (const {tag,body} of chunks(bytes)) {
      if (tag !== "MCNK") { fields.set(tag,body); continue; }
      if (body.length < 128) throw Error("Truncated MCNK header");
      diagnostics.terrainChunks++;
      const head = view(body), low = head.getUint16(60,true);
      if (head.getUint32(96,true)) { diagnostics.wetChunks++; wet = true; }
      if (low) {
        const exact = [...chunks(body,128)].find(c=>c.tag==="PFH1")?.body;
        if (exact && exact.length !== 8) throw Error("Invalid MCNK hole mask");
        for (let y=0; y<8; y++) for (let x=0; x<8; x++)
          if (exact ? exact[y] & (1<<x) : low & (1<<((y>>1)*4+(x>>1)))) diagnostics.holes++;
      }
    }
    world.terrain.push({column,row,key,textured:!!fields.get("MTEX")?.length,wet});
    tileObjects(fields,objects);
    for (const p of placements(()=>bytes,directory,(31.5-row)*width,(31.5-column)*width))
      if (!hosts.has(p.instance)) hosts.set(p.instance,p);
  }
  world.doodads = [...objects.values()];
  diagnostics.buildings = hosts.size;
  const roots = new Map<string, Placement[]>();
  for (const p of hosts.values()) {
    const instances = roots.get(p.root) ?? [];
    instances.push(p);
    roots.set(p.root,instances);
  }
  diagnostics.roots = roots.size;
  for (const [root, instances] of roots) {
    const bytes = optional(read,root,diagnostics.missingRoots);
    if (!bytes) continue;
    const fields = new Map([...chunks(bytes)].map(c=>[c.tag,c.body]));
    const head = fields.get("MOHD");
    if (!head || head.length < 8) throw Error("Missing WMO root header");
    const count = view(head).getUint32(4,true);
    if (count > 4096) throw Error("Invalid WMO group count");
    const owners = new Map<number,number[]>();
    for (let group=0; group<count; group++) {
      const key = root.slice(0,-4)+"_"+String(group).padStart(3,"0")+".wmo";
      const groupFile = optional(read,key,diagnostics.missingGroups);
      if (!groupFile) continue;
      const body = [...chunks(groupFile)].find(c=>c.tag==="MOGP")?.body;
      if (!body || body.length < 68) throw Error("Invalid WMO group header");
      let wet = false;
      for (const child of chunks(body,68)) {
        if (child.tag === "MLIQ") { diagnostics.wetGroups++; wet = true; }
        if (child.tag !== "MODR") continue;
        if (child.body.length%2) throw Error("Invalid MODR indices");
        const refs = view(child.body);
        for (let j=0; j<child.body.length; j+=2) {
          const index = refs.getUint16(j,true), visible = owners.get(index) ?? [];
          if (visible.at(-1)!==group) visible.push(group);
          owners.set(index,visible);
        }
      }
      for (const placement of instances) world.groups.push({placement,group,...(wet && { wet })});
    }
    for (const placement of instances) world.doodads.push(...props(fields,placement,owners));
  }
  return world;
}

// Keep the full resolution inside and around observed play, without embedding
// entire 533-yard tiles or the collision mesh of the whole raid in each scene.
function crop(source: Floor, bounds: Bounds, target: Floor) {
  const { vertices, indices } = source;
  const lookup = new Map<number, number>();
  const { x0, x1, y0, y1 } = bounds;
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]], b = vertices[indices[i+1]], c = vertices[indices[i+2]];
    if (Math.max(a[0], b[0], c[0]) < x0 || Math.min(a[0], b[0], c[0]) > x1 ||
        Math.max(a[1], b[1], c[1]) < y0 || Math.min(a[1], b[1], c[1]) > y1) continue;
    for (let j = i; j < i + 3; j++) {
      const index = indices[j];
      let out = lookup.get(index);
      if (out === undefined) {
        out = target.vertices.length;
        lookup.set(index, out);
        target.vertices.push(vertices[index]);
      }
      target.indices.push(out);
    }
  }
}

const empty = (area: string): Surface => ({ area, vertices: [], indices: [] });
const median = (values: number[]) => values.sort((a,b) => a-b)[values.length >> 1];
const heights = (floor: Floor, points: XY[]) => {
  const at = ground(floor);
  return points.map(p => at(p.x,p.y)).filter(h => h !== undefined);
};

/** Project overlapping collision faces onto the level best supported by
 * unambiguous XY samples. Never bridge a hole between triangles. */
function onLevel({vertices, indices}: Floor, level: number) {
  const cells = new Map<number, number[]>();
  const cell = (x: number) => Math.floor(x / 8);
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]], b = vertices[indices[i+1]], c = vertices[indices[i+2]];
    const x0 = cell(Math.min(a[0],b[0],c[0])), x1 = cell(Math.max(a[0],b[0],c[0]));
    const y0 = cell(Math.min(a[1],b[1],c[1])), y1 = cell(Math.max(a[1],b[1],c[1]));
    if ((x1-x0+1)*(y1-y0+1) > 65536) throw Error("Oversized floor triangle");
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = x * 65536 + y, bin = cells.get(key);
      if (bin) bin.push(i);
      else cells.set(key, [i]);
    }
  }
  return (x: number, y: number, visit?: (z: number) => void) => {
    const bin = cells.get(cell(x) * 65536 + cell(y));
    if (!bin) return;
    let best: number | undefined;
    for (const i of bin) {
      const a = vertices[indices[i]], b = vertices[indices[i+1]], c = vertices[indices[i+2]];
      const bx = b[0]-a[0], by = b[1]-a[1], cx = c[0]-a[0], cy = c[1]-a[1];
      const d = bx*cy - by*cx;
      if (Math.abs(d) < 1e-8) continue;
      const u = ((x-a[0])*cy - (y-a[1])*cx)/d, v = ((y-a[1])*bx - (x-a[0])*by)/d;
      if (u < -1e-7 || v < -1e-7 || u + v > 1+1e-7) continue;
      const z = a[2] + u*(b[2]-a[2]) + v*(c[2]-a[2]);
      visit?.(z);
      if (best === undefined || Math.abs(z-level) < Math.abs(best-level)) best = z;
    }
    return best;
  };
}

// Nythus occupies the non-walkable recess at the edge of the summit.
// The collision ray at his fixed spawn hits the lower floor ~19 yd below
// the raid. Use this room's measured combat level only at that socket.
// Leave the actual collision mesh, players, and other encounters alone.
export function actorGround(floor:Combined,entry:number|undefined,at:(x:number,y:number)=>number|undefined){
  const level=floor.level;
  if(entry!==250078||floor.area!=="66798487:0"||level===undefined||Math.abs(level-1042)>2)return at;
  return (x:number,y:number)=>{
    const z=at(x,y);
    if(z===undefined||Math.abs(x+5047.06)>1||Math.abs(y-5065.35)>1)return z;
    return level-z>15&&level-z<23?level:z;
  };
}

/** Resolve only the selected scene's collision in priority order, including after JSON transport. */
export function stageGround(floor: Combined) {
  const layers = [floor, ...(floor.fallback ?? [])].map(f => {
    const solid = f.level === undefined ? ground(f) : onLevel(f, f.level);
    if (!f.water) return solid;
    const surface = ground(f.water);
    return (x: number,y: number) => {
      const z = solid(x,y), water = surface(x,y);
      return z === undefined ? water : water === undefined ? z : Math.max(z, water);
    };
  });
  return (x: number, y: number) => {
    for (const layer of layers) {
      const z = layer(x, y);
      if (z !== undefined) return z;
    }
  };
}

// WMO MLIQ is separate from walkable collision. Use only its wet cells; logged
// XY cannot distinguish a swimmer from a player diving below this surface.
function pool(read: Reader, room: Group, bounds: Bounds) {
  const { placement, group } = room;
  const key = placement.root.slice(0,-4) + "_" + String(group).padStart(3,"0") + ".wmo";
  const body = [...chunks(read(key))].find(c => c.tag === "MOGP")?.body;
  if (!body) return;
  const liquid = [...chunks(body,68)].find(c => c.tag === "MLIQ")?.body;
  if (!liquid) return;
  if (liquid.length < 30) throw Error("Truncated WMO liquid");
  const data = view(liquid), w = data.getUint32(0,true), h = data.getUint32(4,true);
  const cols = data.getUint32(8,true), rows = data.getUint32(12,true), flags = 30 + w*h*8;
  if (cols+1 !== w || rows+1 !== h || flags + rows*cols > liquid.length) throw Error("Invalid WMO liquid grid");
  const x = data.getFloat32(16,true), y = data.getFloat32(20,true);
  const source = empty(placement.instance + ":" + group + ":water");
  for (let r=0; r<h; r++) for (let c=0; c<w; c++) {
    const i = r*w+c, z = data.getFloat32(34+i*8,true);
    const p = localToWorld(placement,[x+c*width/128, y+r*width/128, z]);
    if (!p.every(Number.isFinite)) throw Error("Invalid WMO liquid height");
    source.vertices.push(p);
    if (r<rows && c<cols && (liquid[flags+r*cols+c] & 15) !== 15)
      source.indices.push(i,i+1,i+w, i+1,i+w+1,i+w);
  }
  const water = empty(source.area);
  crop(source,bounds,water);
  if (water.indices.length) return water;
}

// Packed WMO names are file aliases. An entry absent from MODD may be a
// separately controlled object. Its closed transform is only a hypothesis.
function unplaced(bytes: Uint8Array) {
  const fields = new Map([...chunks(bytes)].map(c => [c.tag, c.body]));
  const names = fields.get("MODN"), rows = fields.get("MODD"), ids = fields.get("MODI");
  if (!names || !ids || !rows || rows.length % 40 || ids.length % 4) return [];
  const used = new Set<number>();
  const links = view(rows), files = view(ids);
  for (let i = 0; i < rows.length; i += 40) used.add(links.getUint32(i,true) & 0xffffff);
  const decoder = new TextDecoder(), unused = new Set<number>();
  for (let offset = 0, index = 0; offset < names.length && index < ids.length; index += 4) {
    const end = names.indexOf(0, offset);
    if (end < 0) break;
    const file = files.getUint32(index, true);
    if (file && !used.has(offset) && decoder.decode(names.subarray(offset, end)) === "__classic/" + file + ".m2")
      unused.add(file);
    offset = end + 1;
  }
  return [...unused];
}

function platform(bytes: Uint8Array, placement: Placement, file: number) {
  const model = view(bytes);
  if (bytes.length < 0x14c || model.getUint32(0, true) !== 0x3032444d ||
      model.getUint32(0x144, true) !== 0x314d4650) return;
  const count = model.getUint32(236,true), triangles = model.getUint32(240,true);
  const size = model.getUint32(244,true), verts = model.getUint32(248,true);
  if (!size || !count || count % 3 || triangles+count*2 > bytes.length || verts+size*12 > bytes.length) return;
  const floor = empty(placement.instance + ":object:" + file);
  for (let i = 0; i < size; i++) {
    const start = verts + i*12;
    const vertex = localToWorld(placement, [0,4,8].map(n => model.getFloat32(start+n,true)));
    if (!vertex.every(Number.isFinite)) return;
    floor.vertices.push(vertex);
  }
  for (let i = 0; i < count; i += 3) {
    const tri = [0,2,4].map(n => model.getUint16(triangles + i*2+n, true));
    const [a,b,c] = tri.map(key => floor.vertices[key]);
    if (!a || !b || !c) return;
    const nx = (b[1]-a[1])*(c[2]-a[2]) - (c[1]-a[1])*(b[2]-a[2]);
    const ny = (b[2]-a[2])*(c[0]-a[0]) - (c[2]-a[2])*(b[0]-a[0]);
    const nz = (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]);
    if (nz > 0 && nz >= 0.45 * Math.hypot(nx,ny,nz)) floor.indices.push(...tri);
  }
  return floor;
}

type Room = Group & { floor: Surface; level: number; count: number; flat: number };
// Multiple walking surfaces can overlap completely, e.g. a ramp over a room.
// Each observation votes once per two-yard height band, independent of the
// number of co-located triangles. Use unambiguous heights to break ties.
function roomLevel(floor: Floor, points: XY[], previousLevel?: number) {
  const at = onLevel(floor, 0), bands = new Map<number, number[]>();
  const seen = new Set<number>();
  const visit = (z: number) => {
    const band = Math.round(z / 2);
    if (seen.has(band)) return;
    seen.add(band);
    const hits = bands.get(band);
    if (hits) hits.push(z);
    else bands.set(band, [z]);
  };
  for (const {x,y} of points) {
    seen.clear();
    at(x,y,visit);
  }
  const [first, second] = [...bands.values()].sort((a,b) => b.length-a.length);
  if (!first) return;
  if (second?.length === first.length) {
    const strict = heights(floor, points);
    if (strict.length) return median(strict);
    // At a threshold both the entrance ramp and a higher storey can cover
    // the only observed point. Require a unique continuation of the last floor.
    if (previousLevel === undefined) return;
    const near = [...bands.values()].filter(b => b.length === first.length)
      .map(median).filter(z => Math.abs(z - previousLevel) <= 3);
    return near.length === 1 ? near[0] : undefined;
  }
  return median(first);
}
function findPlatform(read: Reader, room: Room, points: XY[]) {
  const { placement, floor: ring } = room;
  const matched = [];
  for (const fileDataID of unplaced(read(placement.root))) {
    let bytes: Uint8Array;
    try { bytes = read("model:id:" + fileDataID); }
    catch (error) {
      if (error instanceof Error && error.message.startsWith("Missing pack resource:")) continue;
      throw error;
    }
    const floor = platform(bytes, placement, fileDataID);
    if (!floor) continue;
    const surface = ground(floor), rim = ground(ring);
    let aligned = 0, added = 0;
    for (const {x,y} of points) {
      const z = surface(x,y);
      if (z === undefined) continue;
      const h = rim(x,y);
      if (h === undefined) added++;
      else if (Math.abs(h-z) < 0.1) aligned++;
    }
    // On Bandalar the deck overlaps the outer ring. A raid standing mostly
    // on that overlap is just as strong evidence as one stacked in the middle.
    // Never count a sample supported only by a different storey.
    if (added + aligned <= points.length / 2) continue;
    // Sparse tracks can cross the seam between observations. In that case
    // require two separated points on the walkable mesh to meet the rim.
    if (!aligned || !added) {
      let seam: Point | undefined, joined = false, extendsRim = added > 0;
      for (const i of floor.indices) {
        const p = floor.vertices[i], h = rim(p[0],p[1]);
        if (h === undefined) extendsRim = true;
        else if (Math.abs(h-p[2]) < 0.1) {
          seam ??= p;
          if (Math.hypot(p[0]-seam[0],p[1]-seam[1]) > 1) joined = true;
        }
      }
      if (!extendsRim || (!aligned && !joined)) continue;
    }
    matched.push({ floor, object: { fileDataID, placement, estimated: true as const } });
  }
  if (matched.length === 1) return matched[0];
}

/** Reuse the tile index across pulls. Only tiles containing actual player samples
 * participate. The coarse map terrain deliberately omits many cells near holes. */
export function stageSelector(read: Reader, map: unknown) {
  if (!map || typeof map !== "object" || !("map" in map) || typeof map.map !== "number" ||
      !Number.isSafeInteger(map.map) || map.map <= 0 || !("floors" in map) || !Array.isArray(map.floors))
    throw Error("Invalid stage geometry");
  const mapID = map.map;
  let directory = String(mapID), global: Placement | undefined;
  const buildings = new Map<number, { group: number; floor: Floor }[]>();
  for (const floor of map.floors as Floor[]) {
    if (floor.area === "terrain") continue;
    if (!/^\d+:\d+$/.test(floor.area)) throw Error("Invalid building floor identity");
    const [instance, group] = floor.area.split(":").map(Number);
    const list = buildings.get(instance) ?? [];
    list.push({ group, floor });
    buildings.set(instance, list);
  }
  type Cell = { tile: Tile; chunks: TerrainChunk[]; placements: Placement[] };
  const cache = new Map<string, Cell>();
  function cell({x,y}: XY) {
    if (global) return;
    const column = Math.floor(32 - y / width), row = Math.floor(32 - x / width);
    const suffix = `_${column}_${row}.adt`;
    let key = mapPath(directory)+suffix;
    let found = cache.get(key);
    if (!found) {
      let bytes = optional(read,key);
      if (!bytes) {
        ({directory,global} = worldIndex(read,mapID));
        if (global) return;
        key = mapPath(directory)+suffix;
        bytes = read(key);
      }
      found = { tile: { column, row, key }, chunks: terrainChunks(bytes),
        placements: placements(() => bytes, directory, x, y) };
      cache.set(key, found);
    }
    return found;
  }
  return (pull: Pull, previous?: Stage): Stage => {
    if (pull.map !== map.map) throw Error("Wrong map in pack");
    const points = [...pull.players.values()].flatMap(t => t.samples);
    const samples = points.length;
    const stage: Stage = { floor: empty(""), floors: [], groups: [], objects: [], terrain: [],
      supported: 0, samples, ambiguous: 0 };
    if (samples < 2) return stage;
    const cells = new Set<Cell>();
    const vicinity = new Set<number>();
    const grid = (x: number) => Math.floor(x * 16 / width);
    const bounds = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of points) {
      const tile = cell(p);
      if (tile) cells.add(tile);
      vicinity.add(grid(p.x) * 65536 + grid(p.y));
      bounds.x0 = Math.min(bounds.x0, p.x - 48);
      bounds.x1 = Math.max(bounds.x1, p.x + 48);
      bounds.y0 = Math.min(bounds.y0, p.y - 48);
      bounds.y1 = Math.max(bounds.y1, p.y + 48);
    }
    const nearby = new Set<number>();
    for (const cell of vicinity) for (let r=-2; r<=2; r++) for (let c=-2; c<=2; c++)
      nearby.add(cell + r*65536 + c);
    const terrain = empty("terrain");
    const placed = new Map<number, Placement>();
    if (global) placed.set(global.instance,global);
    for (const tile of cells) {
      for (const c of tile.chunks) {
        const [x,y] = c.vertices[0], [u,v] = c.vertices[144];
        if (x >= bounds.x0 && y >= bounds.y0 && u <= bounds.x1 && v <= bounds.y1 &&
            nearby.has(grid((x+u)/2)*65536 + grid((y+v)/2)))
          crop({ area: "terrain", ...c }, bounds, terrain);
      }
      for (const p of tile.placements) placed.set(p.instance, p);
    }
    const outdoors = heights(terrain, points);
    const elevation = median(outdoors);
    const flat = outdoors.filter(z => Math.abs(z-elevation) <= 2).length;
    const prior = previous?.terrain.length === 0 ? previous.groups[0] : undefined;
    const rooms: Room[] = [];
    for (const [instance, placement] of placed) for (const {group, floor: original} of buildings.get(instance) ?? []) {
      const floor = empty(original.area);
      crop(original, bounds, floor);
      if (!floor.indices.length) continue;
      const level = roomLevel(floor, points, prior?.placement.instance === instance ? previous?.floor.level : undefined);
      if (level === undefined) continue;
      // Stacked faces are ambiguous in isolation. Only use another level if
      // there is no walkable triangle at the median observed platform height.
      floor.level = level;
      const at = onLevel(floor, level);
      let count = 0, steady = 0;
      for (const {x,y} of points) {
        const z = at(x,y);
        if (z === undefined) continue;
        count++;
        if (Math.abs(z-level) <= 2) steady++;
      }
      rooms.push({ placement, group, floor, level, count, flat: steady });
    }
    rooms.sort((a,b) => b.count-a.count || b.flat-a.flat || b.level-a.level);
    // A closed dynamic platform can hide the entire shaft immediately below.
    // Test its seam before accepting that deeper room as the primary level.
    const platforms = outdoors.length < samples / 2 ? rooms.flatMap(room => {
      const match = findPlatform(read, room, points);
      return match ? [{room, ...match}] : [];
    }) : [];
    const platform = platforms.length === 1 ? platforms[0] : undefined;
    // Prefer a broad raised platform. Underground geometry in the same XY
    // footprint needs stronger evidence: an almost level observed arena where
    // the outdoor surface is much less coherent. A tie stays outdoors.
    // An immediately preceding interior is useful only when its placement
    // continues to cover this pull and the next group is near the same level.
    const continuation = prior && rooms.find(r => r.placement.instance === prior.placement.instance &&
      r.count > samples * 0.9 && Math.abs(r.level - (previous?.floor.level ?? Infinity)) < 48);
    let primary = platform?.room ?? continuation ?? rooms.find(r => r.count > samples / 2 && (
      outdoors.length < samples / 2 || r.level > elevation + 3 ||
      (r.level < elevation - 3 && r.flat > samples * 0.7 && r.flat > flat + samples * 0.1)
    ));
    // Separate the broad pool and its stone islands from unrelated stacked
    // floors of the same building. A projected dry surface alone can be misleading.
    if (primary && primary.level < elevation - 3) {
      for (const room of rooms) {
        if (room.placement !== primary.placement || room.count < samples * 0.9) continue;
        const water = pool(read, room, bounds);
        if (!water) continue;
        const wet = heights(water,points);
        if (wet.length < samples * 0.9) continue;
        room.floor.water = water;
        room.floor.level = room.level = median(wet);
        primary = room;
        break;
      }
    }
    const indoor = primary && (!outdoors.length || Math.abs(primary.level-elevation) > 3);
    const reference = indoor && primary ? primary.level : elevation;
    const selected = rooms.filter(r => r === primary || Math.abs(r.level-reference) <= 3);
    if (primary) selected.sort((a,b) => Number(b === primary)-Number(a === primary));
    // At seams, retain a neighboring group only where observations actually
    // leave the primary mesh. A disconnected room hundreds of yards away
    // must not pull the camera or the actors onto an unrelated storey.
    if (indoor && primary && primary.count < samples) {
      const byDistance = rooms.filter(r => !selected.includes(r) && r.placement === primary.placement &&
        Math.abs(r.level-reference) < 48).sort((a,b) => Math.abs(a.level-reference)-Math.abs(b.level-reference));
      const at = stageGround(primary.floor);
      let gaps = points.filter(({x,y}) => at(x,y) === undefined);
      for (const room of byDistance) {
        const height = stageGround(room.floor);
        const rest = gaps.filter(({x,y}) => height(x,y) === undefined);
        if (rest.length < gaps.length) selected.push(room);
        gaps = rest;
      }
    }
    if (platform) {
      stage.objects.push(platform.object);
      stage.floors.push(platform.floor);
    }
    for (const room of selected) {
      stage.groups.push({ placement: room.placement, group: room.group });
      stage.floors.push(room.floor);
    }
    if (!indoor && terrain.indices.length) {
      stage.terrain = [...cells].map(c => c.tile);
      stage.floors.push(terrain);
    }
    const [first, ...fallback] = stage.floors;
    if (first) stage.floor = fallback.length ? { ...first, fallback } : first;
    const height = stageGround(stage.floor);
    const all = [terrain, ...rooms.map(r => r.floor)].map(stageGround);
    for (const {x,y} of points) {
      if (height(x,y) !== undefined) stage.supported++;
      let z: number | undefined;
      for (const at of all) {
        const h = at(x,y);
        if (h === undefined) continue;
        if (z !== undefined && Math.abs(z-h) > 0.05) { stage.ambiguous++; break; }
        z = h;
      }
    }
    return stage;
  };
}
