import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import { localToWorld, type Placement } from "./placements.ts";
import { chunks, type WorldGeometry } from "./stage.ts";
import type { Reader } from "./scene.ts";
import type { Textures } from "./texture.ts";

const step = 1600 / 3 / 128;
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
type Grid = {
  bytes: Uint8Array; start: number; columns: number; rows: number; x: number; y: number;
  flags: number; placement?: Placement; interior?: number; room?:string;
};

/** Packed MCLQ blocks keep the original small liquid tile masks. Do not
 * expand the enclosing ADT rectangle or infer a plane from terrain heights. */
function* grids(world: WorldGeometry, read: Reader): Generator<Grid> {
  for (const tile of world.terrain) {
    if (!tile.wet) continue;
    for (const {tag,body} of chunks(read(tile.key))) {
      if (tag !== "MCNK") continue;
      const header = view(body);
      if (!header.getUint32(96,true)) continue;
      const data = [...chunks(body,128)].find(part => part.tag === "MCLQ")?.body;
      if (!data || data.length % 0x324) throw Error("Invalid ADT liquid blocks");
      for (let p = 0; p < data.length; p += 0x324)
        yield { bytes:data, start:p+8, columns:8, rows:8, flags:p+656,
          x:header.getFloat32(104,true), y:header.getFloat32(108,true) };
    }
  }
  for (const { wet, placement, group } of world.groups) {
    if (!wet) continue;
    const root = placement.root;
    const key = root.slice(0,-4) + "_" + String(group).padStart(3,"0") + ".wmo";
    const body = [...chunks(read(key))].find(c => c.tag === "MOGP")?.body;
    const bytes = body && [...chunks(body,68)].find(c => c.tag === "MLIQ")?.body;
    if (!body || !bytes || bytes.length < 30) throw Error("Missing WMO liquid grid");
    const data = view(bytes), columns = data.getUint32(8,true), rows = data.getUint32(12,true);
    const flags = 30 + 8*(columns+1)*(rows+1);
    if (columns+1 !== data.getUint32(0,true) || rows+1 !== data.getUint32(4,true) ||
        flags + columns*rows > bytes.length) throw Error("Invalid WMO liquid dimensions");
    let interior: number | undefined;
    if (!(view(body).getUint32(8,true) & 0x48)) {
      const table = [...chunks(read(root))].find(c => c.tag === "MOMT")?.body;
      const offset = data.getUint16(28,true) * 64;
      if (!table || offset + 64 > table.length) throw Error("Invalid WMO liquid material");
      interior = view(table).getUint32(offset+28,true);
    }
    yield { bytes, start:30, columns, rows, flags, placement, interior,room:placement.instance+":"+group,
      x:data.getFloat32(16,true), y:data.getFloat32(20,true) };
  }
}

// Benilla liquid/surface.rs. The ADT class merges river variants; WMO uses
// the raw tile nibble. A 15 is a hole, not a shallow piece of the surface.
const paths = ["river/lake_a", "ocean/ocean_h", "lava/lava", "slime/slime", "river/fast_a"];
function kind(grid: Grid, i: number) {
  const flag = grid.bytes[grid.flags+i] & 15;
  if (flag === 15) return;
  if (!grid.placement && (flag & 3) === 3) return;
  if (grid.placement && flag === 8) return 4;
  if (grid.placement && (flag === 5 || flag > 8)) return;
  return flag & 3;
}
const frames = (id: number) => Array.from({length:id === 4 ? 16 : 30},
  (_,i) => "read:xtextures/" + paths[id] + "." + (i+1) + ".blp");

export function liquidResources(world: WorldGeometry, read: Reader) {
  const used = new Set<number>();
  for (const grid of grids(world,read)) for (let i=0; i<grid.columns*grid.rows; i++) {
    const id = kind(grid,i);
    if (id !== undefined) used.add(id);
  }
  return used.size ? ["catalog:lighting", ...[...used].flatMap(frames)] : [];
}

type Lighting = {
  lights: { map:number; position:number[]; params:number[] }[];
  params: { id:number; waterAlpha:number[] }[];
  samples: { param:number; time:number; colors:number[] }[];
};
function palette(world: WorldGeometry, read: Reader) {
  const data: Lighting = JSON.parse(new TextDecoder().decode(read("catalog:lighting")));
  const clear = data.lights.find(l => l.map === world.map && l.position.every(n=>n===0))?.params[0];
  const alphas = data.params.find(p => p.id === clear)?.waterAlpha;
  // The replay export contains no game clock. Use the clear profile's
  // authored sample closest to midday, with no synthetic replacement tint.
  const sample = data.samples.filter(s=>s.param===clear)
    .sort((a,b)=>Math.abs(a.time-1440)-Math.abs(b.time-1440))[0];
  if (!sample || !alphas || alphas.length !== 4 || sample.colors.length < 18)
    throw Error("Missing client water palette");
  return { colors:sample.colors, alphas };
}
const rgba = (word: number, a: number) =>
  new T.Vector4(((word>>16)&255)/255, ((word>>8)&255)/255, (word&255)/255, a);
type Stream = { material:T.ShaderMaterial; frames:T.Texture[] };
const animations = new WeakMap<T.Group,Stream[]>();

function shader(id: number, grid: Grid, light: ReturnType<typeof palette>, textures: T.Texture[]) {
  const offset = id === 1 ? 14 : 16, alpha = id === 1 ? 2 : 0;
  const hot = id === 2 || id === 3;
  return new WorldMaterial({
    side:T.DoubleSide, transparent:!hot, depthWrite:hot, forceSinglePass:true,
    // Break ties with coplanar shore triangles in depth-buffer units.
    // No slope term: grazing views must not pull water through a bank.
    polygonOffset:true, polygonOffsetFactor:0, polygonOffsetUnits:-2,
    defines:{ PATH:hot ? 3 : grid.interior !== undefined ? 2 : grid.placement ? 1 : 0 },
    uniforms:{
      sheet:{value:textures[0]},
      shallow:{value:rgba(light.colors[offset],light.alphas[alpha])},
      deep:{value:rgba(grid.interior ?? light.colors[offset+1],light.alphas[alpha+1])},
    },
    vertexShader:`
      attribute float depth;
      varying vec2 coord;
      varying float level;
      void main() {
        coord = uv;
        level = depth;
        gl_Position = projectionMatrix * (modelViewMatrix * vec4(position,1.));
      }`,
    fragmentShader:`
      uniform sampler2D sheet;
      uniform vec4 shallow, deep;
      varying vec2 coord;
      varying float level;
      void main() {
        vec4 detail = texture2D(sheet,coord);
        vec4 swatch = mix(shallow,deep,level);
        #if PATH == 3
          gl_FragColor = vec4(detail.rgb,1.);
        #elif PATH == 2
          gl_FragColor = min(vec4(deep.rgb,swatch.a) + detail,vec4(1.));
        #elif PATH == 1
          gl_FragColor = vec4(deep.rgb + detail.rgb,swatch.a);
        #else
          gl_FragColor = vec4(swatch.rgb + detail.rgb + .25*detail.a,swatch.a);
        #endif
      }`,
  });
}

/** Batch nearby wet cells, keeping terrain, WMO exteriors and interiors on
 * their own materials. Rebase XY before casting to float32 so camera
 * motion at large world coordinates does not perturb shared edges. */
export function liquid(world: WorldGeometry, read: Reader, load: Textures,register?:(surface:T.Mesh,room?:string)=>void): T.Group {
  const result = new T.Group(), streams = new Map<string,Stream>();
  const pools = new Map<string,{room?:string;material:T.ShaderMaterial; positions:number[]; uv:number[]; depth:number[]; indices:number[]}>();
  let light: ReturnType<typeof palette> | undefined;
  for (const grid of grids(world,read)) {
    const data = view(grid.bytes);
    for (let i=0; i<grid.rows*grid.columns; i++) {
      const id = kind(grid,i);
      if (id === undefined) continue;
      const key = id + ":" + (grid.interior ?? (grid.placement ? "wmo" : "adt"));
      let stream = streams.get(key);
      if (!stream) {
        const textures = frames(id).map(path=>load(path,3));
        stream = { material:shader(id,grid,light ??= palette(world,read),textures), frames:textures };
        streams.set(key,stream);
      }
      // Share animation frames across floors but allow the map to hide
      // an upstairs pool independently of water in the active room.
      const region = key + ":" + (grid.room ?? [Math.floor(grid.x/256),Math.floor(grid.y/256)].join("/"));
      let batch = pools.get(region);
      if (!batch) {
        batch = {room:grid.room,material:stream.material,positions:[],uv:[],depth:[],indices:[]};
        pools.set(region,batch);
      }
      const first = batch.depth.length, cell = i + Math.floor(i/grid.columns);
      const corners = [cell,cell+1,cell+grid.columns+1,cell+grid.columns+2];
      for (const n of corners) {
        const p = grid.start + n*8, z = data.getFloat32(p+4,true);
        if (!Number.isFinite(z)) throw Error("Invalid liquid vertex");
        const c = n%(grid.columns+1), r = Math.floor(n/(grid.columns+1));
        if (grid.placement) {
          const x = grid.x+c*step, y = grid.y+r*step;
          batch.positions.push(...localToWorld(grid.placement,[x,y,z]));
          batch.uv.push(x/step,y/step);
        } else {
          batch.positions.push(grid.x-r*step,grid.y-c*step,z);
          if (id === 2) batch.uv.push(data.getUint16(p,true)*3/256,data.getUint16(p+2,true)*3/256);
          else batch.uv.push(c/4,r/4);
        }
        batch.depth.push(Math.min(1,grid.bytes[p]/(grid.placement || id===1 ? 255 : 42)));
      }
      batch.indices.push(first,first+2,first+3,first,first+3,first+1);
    }
  }
  for (const batch of pools.values()) {
    const mesh = new T.BufferGeometry();
    const x0=batch.positions[0], y0=batch.positions[1];
    for (let i=0;i<batch.positions.length;i+=3) {
      batch.positions[i]-=x0;
      batch.positions[i+1]-=y0;
    }
    mesh.setAttribute("position",new T.Float32BufferAttribute(batch.positions,3));
    mesh.setAttribute("uv",new T.Float32BufferAttribute(batch.uv,2));
    mesh.setAttribute("depth",new T.Float32BufferAttribute(batch.depth,1));
    mesh.setIndex(batch.indices);
    const surface=new T.Mesh(mesh,batch.material);
    register?.(surface,batch.room);
    surface.position.set(x0,y0,0);
    surface.updateMatrix();
    // A broad transparent lake's centre can be on either side of an
    // actor as the camera orbits. Composite water before spell particles.
    if (batch.material.transparent) surface.renderOrder=-1;
    result.add(surface);
  }
  animations.set(result,[...streams.values()]);
  return result;
}

export function updateLiquid(group: T.Group, t: number) {
  const frame = Math.floor(Math.max(0,t)*24/1000);
  for (const stream of animations.get(group) ?? [])
    stream.material.uniforms.sheet.value = stream.frames[frame%stream.frames.length];
}
