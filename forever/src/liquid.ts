import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import {shoreline} from "./shoreline.ts";
import {lighting} from "./lighting.ts";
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

export const oceanBump="read:xtextures/ocean/oceanbump.blp";
// Bake a tileable field of short waves once. Integer spatial frequencies
// meet at the texture seams. A local seed keeps captures and seeks stable.
let slopes:T.DataTexture | undefined;
function rippleMap() {
  if (slopes) return slopes;
  const size=128, pixels=new Uint8ClampedArray(size*size*4);
  const sine=Array.from({length:size},(_,i)=>Math.sin(i*2*Math.PI/size));
  const field=new Float32Array(pixels.length);
  let seed=98761;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(let i=0;i<64;i++){
    const angle=random()*Math.PI,frequency=6+random()*8;
    const k=Math.round(frequency*Math.cos(angle)),l=Math.round(frequency*Math.sin(angle));
    const offset=Math.floor(random()*size);
    for(let y=0,p=0;y<size;y++)for(let x=0;x<size;x++,p+=4){
      const phase=(k*x+l*y+offset)&(size-1);
      const slope=-sine[(phase+size/4)&(size-1)]/frequency;
      field[p]+=k*slope;
      field[p+1]+=l*slope;
      field[p+2]+=sine[phase];
      if(i<12)field[p+3]+=sine[phase];
    }
  }
  // RG stores slopes, B height, A a separate modulation for patchy chop.
  for(let p=0;p<field.length;p+=4){
    pixels[p]=128+field[p]*9;
    pixels[p+1]=128+field[p+1]*9;
    pixels[p+2]=128+field[p+2]*6;
    pixels[p+3]=128+field[p+3]*16;
  }
  slopes=new T.DataTexture(new Uint8Array(pixels.buffer),size,size);
  slopes.wrapS=slopes.wrapT=T.RepeatWrapping;
  slopes.generateMipmaps=true;
  slopes.minFilter=T.LinearMipmapLinearFilter;
  slopes.magFilter=T.LinearFilter;
  slopes.needsUpdate=true;
  return slopes;
}

function shader(id: number, grid: Grid, light: ReturnType<typeof palette>, textures: T.Texture[],bump?:T.Texture) {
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
      ...(hot ? {} : {spectrum:{value:rippleMap()},ripples:{value:bump??rippleMap()},drift:{value:0},sunDirection:lighting.sunDirection,
        shore:{value:bump??rippleMap()},region:{value:new T.Vector4()}}),
      shallow:{value:rgba(light.colors[offset],light.alphas[alpha])},
      deep:{value:rgba(grid.interior ?? light.colors[offset+1],light.alphas[alpha+1])},
    },
    vertexShader:`
      attribute float depth;
      varying vec2 coord;
      varying float level;
      #if PATH != 3
        attribute float swell;
        uniform sampler2D spectrum;
        uniform float drift;
        varying vec3 waveShape;
        varying float chop;
        varying vec3 eye;
        varying vec3 waterPoint;
      #endif
      void main() {
        coord = uv;
        level = depth;
        vec3 p = position;
        #if PATH != 3
          vec3 world = (modelMatrix * vec4(position,1.)).xyz;
          waterPoint = world;
          eye = cameraPosition - world;
          vec4 sea = textureLod(spectrum,world.xy/67.+vec2(-2.,1.)*drift,0.)-.5;
          vec4 wind = textureLod(spectrum,world.yx/83.+vec2(1.,-1.)*drift,0.)-.5;
          vec4 roll = textureLod(spectrum,world.xy/184.+vec2(0.,-1.)*drift,0.)-.5;
          chop = clamp(.4+roll.a+.65*wind.a,.1,.8);
          waveShape = swell*vec3(.46*sea.rg+.27*wind.gr+.13*roll.rg,
                                 .68*sea.b+.43*wind.b+.35*roll.b);
          p.z += waveShape.z;
          eye.z -= waveShape.z;
        #endif
        gl_Position = projectionMatrix * (modelViewMatrix * vec4(p,1.));
      }`,
    fragmentShader:`
      uniform sampler2D sheet;
      uniform vec4 shallow, deep;
      #if PATH != 3
        uniform sampler2D ripples;
        uniform sampler2D spectrum;
        uniform float drift;
        uniform vec3 sunDirection;
        varying vec3 waveShape;
        varying float chop;
        varying vec3 eye;
        varying vec3 waterPoint;
        uniform sampler2D shore;
        uniform vec4 region;
      #endif
      varying vec2 coord;
      varying float level;
      void main() {
        vec4 detail = texture2D(sheet,coord);
        vec4 swatch = mix(shallow,deep,level);
        #if PATH == 3
          gl_FragColor = vec4(detail.rgb,1.);
        #else
          vec2 wave = waterPoint.xy/10.;
          vec2 a = texture2D(spectrum,wave+vec2(drift,2.*drift)).rg-.5;
          vec2 b = texture2D(spectrum,wave.yx*2.37+vec2(-3.*drift,drift)).gr-.5;
          mat2 turn = mat2(.8,.6,-.6,.8);
          vec2 fine = texture2D(ripples,turn*wave*1.35+vec2(4.*drift,-2.*drift)).rg-.5;
          vec2 ripplesXY = (.28+.44*chop)*a+.27*b+.22*(fine*turn);
          vec3 n = normalize(vec3(waveShape.xy+ripplesXY,1.));
          vec3 v = normalize(eye);
          vec3 ray = reflect(-v,n);
          float edge = 1.-min(1.,abs(dot(n,v)));
          float fresnel = .12+.80*edge*edge*edge;
          vec2 origin = (waterPoint.xy-region.xy)*region.w;
          float height = waterPoint.z-region.z;
          float bank = 0.;
          // Widen the footprint with distance. Skip the height field on
          // open terrain and overhead views, where reflections fade out.
          if (region.w>0. && v.z>0. && v.z<.82) {
            float dist = .6;
            for(int j=0;j<11;j++){
              vec2 uv = origin+ray.xy*(dist*region.w);
              float z = textureLod(shore,uv,0.).r*31.875;
              float gap = z-height-dist*max(.025,ray.z);
              bank = max(bank,smoothstep(-.05,.35+.085*dist,gap)*(1.-smoothstep(25.,60.,dist)));
              dist *= 1.51;
            }
          }
          #if PATH == 2
            vec3 base = deep.rgb;
            float alpha = min(1.,swatch.a+detail.a);
          #else
            vec3 base = swatch.rgb;
            float alpha = swatch.a;
          #endif
          bank *= 1.-smoothstep(.58,.82,v.z);
          vec3 body = mix(base,vec3(.025,.29,.30),.58)+.26*detail.rgb;
          body *= 1.+.65*waveShape.z+dot(waveShape.xy,sunDirection.xy);
          vec3 horizon = mix(vec3(.64,.86,.92),zoneFog.rgb,.38);
          vec3 sky = mix(horizon,vec3(.24,.51,.66),smoothstep(.0,.68,ray.z));
          vec3 reflected = mix(sky,body*.74,bank*.86);
          float sun = max(0.,dot(ray,sunDirection));
          vec3 glint = (1.-bank)*vec3(1.,.91,.73)*(.2*pow(sun,48.)+1.6*pow(sun,680.));
          gl_FragColor = vec4(mix(body,reflected,fresnel)+glint,mix(alpha,1.,fresnel));
        #endif
      }`,
  });
}

/** Batch nearby wet cells, keeping terrain, WMO exteriors and interiors on
 * their own materials. Rebase XY before casting to float32 so camera
 * motion at large world coordinates does not perturb shared edges. */
export function liquid(world: WorldGeometry, read: Reader, load: Textures,register?:(surface:T.Mesh,room?:string)=>void,
  banks?:Map<string,T.Mesh>,bump?:T.Texture): T.Group {
  const result = new T.Group(), streams = new Map<string,Stream>();
  const pools = new Map<string,{room?:string;material:T.ShaderMaterial; positions:number[]; uv:number[]; depth:number[]; swell:number[]; indices:number[]}>();
  let light: ReturnType<typeof palette> | undefined;
  for (const grid of grids(world,read)) {
    const data = view(grid.bytes);
    for (let i=0; i<grid.rows*grid.columns; i++) {
      const id = kind(grid,i);
      if (id === undefined) continue;
      const key = id + ":" + (grid.room ?? "adt");
      let stream = streams.get(key);
      if (!stream) {
        const textures = frames(id).map(path=>load(path,3));
        stream = { material:shader(id,grid,light ??= palette(world,read),textures,bump), frames:textures };
        streams.set(key,stream);
      }
      // Each room has its own shoreline. Outdoor batches share a material.
      const region = grid.room ? key : key + ":" + [Math.floor(grid.x/256),Math.floor(grid.y/256)].join("/");
      let batch = pools.get(region);
      if (!batch) {
        batch = {room:grid.room,material:stream.material,positions:[],uv:[],depth:[],swell:[],indices:[]};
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
        const depth=Math.min(1,grid.bytes[p]/(grid.placement || id===1 ? 255 : 42));
        batch.depth.push(depth);
        if(batch.material.uniforms.ripples){
          // Pin room edges and holes. Outdoor grids share depth values
          // across chunk boundaries, so adjacent patches move in sync.
          const j=r*grid.columns+c;
          batch.swell.push(!grid.placement ? T.MathUtils.smoothstep(depth,0,.7) :
            +(c>0 && r>0 && c<grid.columns && r<grid.rows && kind(grid,j)===id &&
              kind(grid,j-1)===id && kind(grid,j-grid.columns)===id && kind(grid,j-grid.columns-1)===id));
        }
      }
      if(!batch.material.uniforms.ripples){
        batch.indices.push(first,first+2,first+3,first,first+3,first+1);
        continue;
      }
      // The 4.17-yard grid undersamples short crests. Split each triangle
      // once, sharing the diagonal midpoint and preserving the tile mask.
      for(const [a,b] of [[0,1],[0,2],[0,3],[1,3],[2,3]]){
        const x=first+a,y=first+b;
        for(let j=0;j<3;j++)batch.positions.push((batch.positions[3*x+j]+batch.positions[3*y+j])*.5);
        for(let j=0;j<2;j++)batch.uv.push((batch.uv[2*x+j]+batch.uv[2*y+j])*.5);
        batch.depth.push((batch.depth[x]+batch.depth[y])*.5);
        batch.swell.push((batch.swell[x]+batch.swell[y])*.5);
      }
      for(const j of [0,5,6,0,6,4, 5,2,8,5,8,6, 6,8,3,6,3,7, 4,6,7,4,7,1])
        batch.indices.push(first+j);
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
    if(batch.swell.length)mesh.setAttribute("swell",new T.Float32BufferAttribute(batch.swell,1));
    mesh.setIndex(batch.indices);
    const surface=new T.Mesh(mesh,batch.material);
    register?.(surface,batch.room);
    surface.position.set(x0,y0,0);
    surface.updateMatrix();
    const bank=batch.room && banks?.get(batch.room);
    if(bank && batch.material.uniforms.ripples){
      const {map,region}=shoreline(bank,surface);
      batch.material.uniforms.shore.value=map;
      batch.material.uniforms.region.value=region;
    }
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
  for (const stream of animations.get(group) ?? []) {
    stream.material.uniforms.sheet.value = stream.frames[frame%stream.frames.length];
    const drift=stream.material.uniforms.drift;
    if (drift) drift.value=(Math.max(0,t)%60000)/60000;
  }
}
