import { CubicBezierCurve3, CurvePath, Group, Matrix3, Matrix4, Quaternion, Vector3 } from "three";
import { emitterPose, readTimeline } from "./animation.ts";
import { effectTime, type EffectClock } from "./effect-clock.ts";
import { sprites,sameSpritePass,particleMode } from "./particle-sprites.ts";
import { textureKey } from "./scene.ts";
import type { Textures } from "./texture.ts";

type Clock = ReturnType<typeof readTimeline>;
type Scalar = (ms: number, global: number) => number;
const wrap = (ms: number, period: number) => (period ? ((ms % period) + period) % period : 0);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const step = 1000 / 60;

// Stable independent random streams per birth, also when jumping backwards.
function random(seed: number) {
  let x = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function definitions(bytes: Uint8Array, clock: Clock, slot: number) {
  const { byte, u, h, f, track, table, sequences } = clock;
  const count = u(0x13c),
    base = table(0x13c, 504),
    footer = bytes.length - 12;
  if (!count || new TextDecoder().decode(bytes.subarray(footer, footer + 4)) !== "PFP6") return [];
  const extension = u(footer + 4);
  if (u(footer + 8) !== count || extension + count * 248 !== footer) throw Error("Invalid PFP6 emitter directory");
  const clips = table(0x1c, 68), clip = clips + slot * 68;
  const start = u(clip + 4),
    duration = sequences[slot].duration;
  const textures = table(0x5c, 16);
  function texture(index: number) {
    const p = textures + 16 * index;
    if (index >= u(0x5c) || u(p)) return;
    const name = table(p + 8, 1);
    const path = new TextDecoder().decode(bytes.subarray(name, name + u(p + 8))).replace(/\0+$/, "");
    if (/^__classic\/[1-9]\d*\.blp$/.test(path)) return textureKey(path);
  }
  // PFM1 sequence ranges are inclusive. Global channels have their own clock.
  function channelAt(source: number, p: number, fallback = 0, gate = false) {
    const t = track(p, gate ? 1 : 4);
    if (!t) return { at: (() => fallback) as Scalar, peak: fallback };
    const range = t.ranges + (t.period < 0 ? source * 8 : 0);
    const first = u(range),
      last = u(range + 4);
    const value = (i: number) => (gate ? byte(t.values + i) : f(t.values + 4 * i));
    const time = (i: number) => u(t.times + 4 * i);
    if (first === last) {
      const constant = value(first);
      return { at: (() => constant) as Scalar, peak: Math.max(0, constant) };
    }
    let peak = 0;
    for (let i = first; i <= last; i++) {
      // An enable key at the last millisecond is unreachable on a looping
      // clip. It often sets the initial gate of a different animation.
      if (gate && i > first && t.period < 0 && !(u(clip + 16) & 1) && time(i) >= start + duration) break;
      peak = Math.max(peak, value(i));
    }
    const at: Scalar = (ms, global) => {
      const now =
        t.period < 0
          ? start + (u(clip + 16) & 1 ? Math.min(ms, duration) : wrap(ms, duration))
          : wrap(global, t.period);
      let i = first;
      while (i < last && time(i + 1) <= now) i++;
      if (gate || i === last || !t.interpolation || now <= time(i)) return value(i);
      return lerp(value(i), value(i + 1), (now - time(i)) / (time(i + 1) - time(i)));
    };
    return { at, peak };
  }
  // One non-global key per inclusive range, at that clip's own start.
  function clipScalars(p: number, interpolation: number) {
    if (h(p) !== interpolation || clock.signed(p + 2) !== -1 || u(p + 12) !== sequences.length) return;
    const t = track(p, 4);
    if (!t) return;
    for (let j = 0; j < sequences.length; j++) {
      if (u(t.ranges + 8*j) !== j || u(t.ranges + 8*j + 4) !== j ||
          u(t.times + 4*j) !== u(clips + 68*j + 4)) return;
    }
    return t.values;
  }
  // Older PFM1 packs expand a single inline MD21 key into the birth
  // value followed by bind defaults.
  function paddedScalar(p: number, fallback = 0) {
    const values = clipScalars(p, 0);
    if (!values || f(values) === fallback) return;
    for (let j = 1; j < sequences.length; j++) if (f(values + 4*j) !== fallback) return;
    return f(values);
  }
  // In these three-phase effects only rate has separate MD21 keys.
  // Require its linear plateau and stop AND all nine padded step tracks.
  // A single zero or one-second lifetime can be intentional.
  function staticHold(p: number, t: number) {
    if (slot !== 1 || sequences.length !== 3 || sequences[0].id !== 0 || sequences[1].id !== 158 ||
        sequences[2].id !== 159 || sequences.some(s => s.variation) || byte(p + 44) ||
        (u(p + 4) & 0x8000) || u(p + 476 + 12) || f(t + 4) || u(t + 156) || u(t + 160)) return false;
    const rate = clipScalars(p + 220, 1);
    if (!rate || f(rate) <= 0 || f(rate + 4) !== f(rate) || f(rate + 8) !== 0) return false;
    for (let offset = 52; offset <= 304; offset += 28) {
      if (offset === 220) continue;
      const values = clipScalars(p + offset, 0), bind = offset === 192 ? 1 : 0;
      if (!values || f(values + 4) !== bind || f(values + 8) !== bind) return false;
    }
    const first = (offset: number) => f(u(p + offset + 24));
    if (f(t) < 0 || first(192) <= f(t) || first(192) + f(t) >= 1 || first(164) || first(304)) return false;
    const local = !!(u(p + 4) & 0x10), multi = !!(u(t + 76) & 0x10000000);
    // World-space hemisphere wake and the local square additive glow.
    if (h(p + 42) === 2 && !local && multi)
      return f(t) > 0 && first(52) >= 0 && first(108) === Math.fround(Math.PI / 2) &&
        first(136) === first(108) && first(248) === 0 && first(276) > 0;
    return h(p + 42) === 1 && local && !multi && h(p + 40) === 4 && !f(t) &&
      first(52) === 0 && first(136) === Math.fround(2 * Math.PI) && first(248) > 0 && first(248) === first(276);
  }
  function curve(p: number, width: number, fallback = 0) {
    const n = u(p),
      stride = width * 4,
      offset = table(p, stride);
    if (n > 64 || (n && offset + n * stride > extension)) throw Error("Invalid PFP6 particle curve");
    // Keep each curve contiguous. Empty curves use one fallback key and
    // retain the same interpolation path as authored constant channels.
    const keys=new Float64Array(Math.max(n,1)*width);
    if(!n)keys.fill(fallback,1);
    for(let i=0;i<n*width;i++)keys[i]=f(offset+i*4);
    // Identical neighboring values do not need a curve walk, even if
    // the client serialized many duplicate keys at different times.
    let constant=true;
    for(let i=width;i<keys.length;i+=width)
      for(let j=1;j<width;j++)if(keys[i+j]!==keys[j])constant=false;
    return {keys,last:constant?0:keys.length-width};
  }
  // PFM1 pads missing sequence keys with bind values. A zero rate alone
  // can be an authored stop. Only accept the complete static layout of
  // the audited two-clip, world-space, multi-texture missile sprites.
  function staticFlight(p: number, t: number) {
    const [stand, flight] = sequences;
    if (slot !== 1 || sequences.length !== 2 || stand.id !== 0 || stand.variation || stand.duration !== 167 ||
        flight.id !== 144 || flight.variation || flight.duration !== 166 ||
        h(p + 42) !== 1 || h(p + 40) !== 4 || byte(p + 44) || (u(p + 4) & 0x8010) ||
        !(u(t + 76) & 0x10000000) || u(p + 476 + 12) || f(t) || f(t + 4) ||
        !u(t + 156) || f(t + 148) || u(t + 160)) return false;
    // All ten scalars have one step key at each clip start. The entire
    // flight band must be defaults, including lifetime (one, not zero).
    for (let offset = 52; offset <= 304; offset += 28) {
      const at = p + offset;
      if (h(at) || clock.signed(at + 2) !== -1 || u(at + 12) !== 2) return false;
      const c = track(at, 4);
      if (!c || u(c.ranges) || u(c.ranges + 4) || u(c.ranges + 8) !== 1 || u(c.ranges + 12) !== 1 ||
          u(c.times) !== u(clips + 4) || u(c.times + 4) !== start ||
          f(c.values + 4) !== (offset === 192 ? 1 : 0)) return false;
    }
    const first = (offset: number) => f(u(p + offset + 24));
    if (!(first(52) > 0 && first(136) === Math.fround(2 * Math.PI) &&
          first(192) > 0 && first(192) !== 1 && first(220) > 0)) return false;
    // Keep the full-sweep point profile separate from the narrow square
    // sprays. The latter emit multiple particles per moving flight step.
    const latitude = first(108), length = first(248), width = first(276);
    if (!length && !width) return latitude === Math.fround(Math.PI) && first(220) <= 60;
    return first(220) > 60 && length > 0 && length === width &&
      latitude >= 0 && latitude < Math.PI / 2 && first(164) === 0 && first(304) === 255;
  }
  // A spherical emitter with no angular sweep launches a ray along +Y
  // after the emitter quarter turn. Its direction is authored in the
  // billboard plane. Check the entire clip, including global tracks.
  function zero(at:number) {
    const channel=track(at,4);
    if(!channel)return true;
    const range=channel.ranges+(channel.period<0?slot*8:0);
    for(let i=u(range);i<=u(range+4);i++)if(f(channel.values+4*i)!==0)return false;
    return true;
  }
  function sphericalParent(bone:number) {
    const joints=table(0x34,108),count=u(0x34);
    for(let n=0;n<count&&bone>=0&&bone<count;n++){
      const p=joints+bone*108, flags=u(p+4)&0x78;
      if(flags)return !!(flags&8);
      bone=clock.signed(p+8);
    }
    return false;
  }
  const result = [];
  for (let i = 0; i < count; i++) {
    const p = base + 504 * i,
      t = extension + 248 * i;
    const physicalSlot = staticFlight(p, t) ? 0 : slot;
    const channel = (at: number, fallback = 0, gate = false) =>
      channelAt(gate ? slot : physicalSlot, at, fallback, gate);
    const shape = h(p + 42),
      flags = u(p + 4),
      modern = u(t + 76),
      bone = h(p + 20),
      blend = h(p + 40);
    const multi = !!(modern & 0x10000000), selectors = u(t + 152);
    // TXAC selects coordinates for textures 2 and 3 only. The single-texture
    // shader (2977199) still samples the primary atlas. Accept only the
    // observed pairs with repeated primary indices and idle layer parameters.
    const unusedSelectors = !multi && selectors !== 0;
    if (unusedSelectors) {
      if (selectors !== 0x101 && selectors !== 0x303) continue;
      if ([80, 84, 88].some(o => u(t + o) !== h(p + 22))) continue;
      const zoom = f(t + 92);
      const idleZoom = zoom === 0 || (selectors === 0x101 && zoom === 1);
      if (!idleZoom || f(t + 96) !== zoom) continue;
      if (bytes.subarray(t + 100, t + 132).some(Boolean)) continue;
    }
    const txac = multi ? selectors : 0;
    if (txac && (![0, 1, 3].includes(txac & 255) || ![0, 1, 3].includes(txac >>> 8))) continue;
    // Child models and instance-specific palettes are not sprite textures.
    if (u(p + 24) > 1 || u(p + 32) > 1 || byte(p + 45) || bone >= u(0x34) || blend > 7 || shape < 1 || shape > 3)
      continue;
    const slots = multi ? [u(t + 80), u(t + 84), u(t + 88)] : [h(p + 22)];
    const keys = slots.map(texture).filter((key): key is string => !!key);
    if (keys.length !== slots.length) continue;
    // A full spherical sweep collapses to a ray when the hold loses
    // longitude. Recover only the audited physical channels in this
    // layout. Rate, enable and speed can have intentional zero keys.
    const sphereHold = shape === 2 && slot === 1 && sequences[0].id === 0 &&
      sequences[slot].id === 158 && paddedScalar(p + 136) === Math.fround(Math.PI);
    const hold = staticHold(p, t);
    function physical(offset: number, fallback = 0) {
      if (hold) return channelAt(0, p + offset, fallback);
      const value = sphereHold && offset !== 52 ? paddedScalar(p + offset, fallback) : undefined;
      return value === undefined ? channel(p + offset, fallback) : { at: () => value, peak: Math.max(0, value) };
    }
    const life = physical(192, 1),
      rate = channel(p + 220),
      enabled = channel(p + 476, 1, true);
    const maxLife = life.peak + f(t),
      maxRate = rate.peak + f(t + 4);
    if (!enabled.peak || !(maxLife > 0 && maxLife <= 60 && maxRate > 0 && maxRate <= 4096)) continue;
    const vector = (o: number) => new Vector3(f(o), f(o + 4), f(o + 8));
    const spline = new CurvePath<Vector3>();
    if (shape === 3) {
      const points = table(p + 468, 12);
      for (let j = 0; j + 3 < u(p + 468); j += 3) {
        const q = points + 12 * j;
        spline.add(new CubicBezierCurve3(vector(q), vector(q + 12), vector(q + 24), vector(q + 36)));
      }
      if (!spline.curves.length) continue;
    }
    const head = byte(p + 44), rows = h(p + 48), columns = h(p + 50);
    // ChooseRandomTexture fills a missing head track. Test the raw count
    // before curve() makes an empty track indistinguishable from keyed zero.
    // Ordinary combined sprites scroll their other layers in quad UVs,
    // independent of the primary cell. Keep TXAC on its existing path.
    const randomCells = (modern & 0x10000) && !(modern & 0x300000) && !txac &&
      head !== 1 && !u(t + 8) && rows * columns > 1 ? rows * columns : 0;
    result.push({
      billboard:shape===2 && head===1 && !(flags&0x100) && !sphereHold && physicalSlot===slot &&
        zero(p+108) && zero(p+136) && !zero(p+52) && zero(p+248) && zero(p+276) &&
        (u(t+156) ? !f(t+148) : zero(p+304)) && sphericalParent(bone),
      curveOffset:0,
      positive:false,
      i,
      sequence: sequences[slot].id,
      shape,
      spline,
      bone,
      flags,
      modern,
      txac,
      unusedSelectors,
      blend,
      priorityPlane: clock.signed(p + 46),
      keys,
      maxLife,
      maxRate,
      head,
      origin: vector(p + 8),
      rows: rows || 1,
      columns: columns || 1,
      randomCells,
      zoom: [f(t + 92), f(t + 96)],
      speed: physical(52).at,
      speedVar: physical(80).at,
      latitude: physical(108).at,
      longitude: physical(136).at,
      length: physical(248).at,
      width: physical(276).at,
      z: u(t + 156) ? () => f(t + 148) : physical(304).at,
      rate: rate.at,
      life: life.at,
      enabled: enabled.at,
      gravity: physical(164).at,
      vectorGravity: u(t + 160) ? [164, 192, 220].map((d) => channel(t + d).at) : undefined,
      drag: f(p + 404),
      tail: f(p + 380),
      twinkle: [384, 388, 392, 396].map((d) => f(p + d)),
      lifeVar: f(t),
      rateVar: f(t + 4),
      headCell: curve(t + 8, 2),
      tailCell: curve(t + 16, 2),
      color: curve(t + 24, 4, 1),
      alpha: curve(t + 32, 2, 1),
      size: curve(t + 40, 3, 1),
      cutoff: curve(t + 140, 2),
      variation: Array.from({ length: 7 }, (_, j) => f(t + 48 + 4 * j)),
      uv: Array.from({ length: 8 }, (_, j) => f(t + 100 + 4 * j)),
      rgb: f(t + 132),
      opacity: f(t + 136),
    });
  }
  return result;
}

type Curve={keys:Float64Array;last:number};
function scalar({keys,last}:Curve,age:number){
  let i=0;
  while(i<last&&keys[i+2]<=age)i+=2;
  if(i===last||age<=keys[i])return keys[i+1];
  return lerp(keys[i+1],keys[i+3],(age-keys[i])/(keys[i+2]-keys[i]));
}
function vectorCurve({keys,last}:Curve,width:3|4,age:number,out:Vector3){
  let i=0;
  while(i<last&&keys[i+width]<=age)i+=width;
  if(i===last||age<=keys[i])return out.set(keys[i+1],keys[i+2],width===4?keys[i+3]:0);
  const j=i+width,mix=(age-keys[i])/(keys[j]-keys[i]);
  return out.set(lerp(keys[i+1],keys[j+1],mix),lerp(keys[i+2],keys[j+2],mix),
    width===4?lerp(keys[i+3],keys[j+3],mix):0);
}

type Emitter = ReturnType<typeof definitions>[number];
function birth(d: Emitter, seed: number, time: number, global: number, born: number,
               pos:Vector3,v:Vector3,placement:Matrix4|undefined,linear:Matrix3,tickTime = born) {
  const roll = (k: number) => 2 * random(seed + k) - 1;
  const length = d.length(time, global),
    width = d.width(time, global);
  const theta = roll(1) * d.latitude(time, global),
    phi = roll(2) * d.longitude(time, global);
  // Reuse cloud scratch, including the zero-tangent spline case.
  v.set(0,0,0);
  pos.set(0,0,0);
  if (d.shape === 1) {
    pos.set((roll(3) * length) / 2, (roll(4) * width) / 2, 0);
    v.set(Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta));
  } else if (d.shape === 2) {
    v.set(Math.cos(theta) * Math.cos(phi), Math.cos(theta) * Math.sin(phi), Math.sin(theta));
    pos.copy(v).multiplyScalar(lerp(length, Math.max(length, width), random(seed + 3)));
    if (d.flags & 0x100) v.set(0, 0, 1);
  } else {
    const t = clamp(lerp(length, width, random(seed + 3)));
    d.spline.getPointAt(t, pos);
    if (theta) {
      v.set(0, 0, 1).applyAxisAngle(d.spline.getTangentAt(t), theta);
      pos.addScaledVector(v, random(seed + 4) * d.longitude(time, global));
    }
  }
  const z = d.z(time, global);
  if (z) {
    v.copy(pos);
    v.z -= z;
    if (v.lengthSq()) v.normalize();
    else v.z = 1;
  }
  // The client's emitter basis adds a quarter turn around +Z.
  pos.set(-pos.y, pos.x, pos.z).add(d.origin);
  v.set(-v.y, v.x, v.z).multiplyScalar(d.speed(time, global) * (1 + roll(5) * d.speedVar(time, global)));
  if(placement){
    pos.applyMatrix4(placement);
    v.applyMatrix3(linear);
  }
  const variation = d.variation;
  // Texture starting phases and velocities are fixed at birth. Keep them
  // in double precision until writing the final instance attributes.
  const scroll = d.keys.length > 1 ? new Float64Array(8) : undefined;
  if (scroll)
    for (let j = 0; j < 4; j++) {
      scroll[j] = random(seed + 12 + j);
      scroll[j + 4] = d.uv[j] + roll(16 + (j >> 1)) * d.uv[4 + j];
    }
  return {
    time: born, tickTime,
    seed,
    // Independent of the age-dependent twinkle stream and draw order.
    cell: d.randomCells ? Math.floor(random(seed ^ 0x27d4eb2d) * d.randomCells) : 0,
    scroll,
    x:pos.x,y:pos.y,z:pos.z,
    vx:v.x,vy:v.y,vz:v.z,
    life: Math.max(0.001, d.life(time, global) + roll(6) * d.lifeVar),
    sx: Math.max(0, 1 + roll(7) * variation[0]),
    sy: Math.max(0, 1 + roll(variation[6] ? 8 : 7) * variation[1]),
    angle: variation[2] + roll(9) * variation[3],
    spin: variation[4] + roll(10) * variation[5],
  };
}

type Block = { next: number; fraction: number; active: boolean; since: number; first:number; lastMs:number; particles: ReturnType<typeof birth>[] };
// Emission history belongs to a timed effect, even when its visible mesh
// moves between draw slots. A standalone spawn keeps its own history.
export type ParticleHistory = { profile?: Emitter; epoch?: number; seed?: number; world?: boolean; lastMs?: number; blocks: Map<number, Block> }[];
export type ParticleSpace = {
  // World camera at presentation. Previously emitted world rays retain
  // their birth frame while playing or orbiting a paused scene.
  camera?: Quaternion;
  playing?: boolean;
  current: Matrix4;
  inverse: Matrix4;
  at: (time: number) => Matrix4 | undefined;
  // Only for resolved missile paths. Actor sockets can jump or disappear.
  flight?: (time: number) => Matrix4;
};
function budget(profiles:Map<number,Emitter>){
  const variants = [...profiles.values()];
  const d = variants[0];
  const peak = Math.max(...variants.map((e) => e.maxRate * Math.max(1, e.maxLife + step / 1000)));
  const limit = Math.min(4096, Math.ceil(peak + 4)) * (d.head === 2 ? 2 : 1);
  return {d,profiles,limit};
}
function cloud(emitter:ReturnType<typeof budget>,animation:ReturnType<typeof emitterPose>,
               batch:ReturnType<typeof sprites>,clock?:EffectClock){
  const {profiles,limit}=emitter;
  let d=emitter.d;
  const {data,stride}=batch;
  const pos = new Vector3(),
    vel = new Vector3(),
    size = new Vector3(),
    color = new Vector3(),
    gravity = new Vector3(),
    origin = new Vector3(),
    basis = new Matrix4(),
    linear = new Matrix3();
  const local = !!(d.flags & 0x10),
    burst = !!(d.flags & 0x8000);
  let relative:Quaternion|undefined;
  function cameraAt(pose?:Matrix4,camera?:Quaternion) {
    if(!d.billboard || !camera || !pose || !pose.determinant())return;
    return (relative ??= new Quaternion()).setFromRotationMatrix(basis.extractRotation(pose)).normalize().invert().multiply(camera);
  }
  let epoch = NaN,
    salt = 0;
  function rate(tick: number) {
    // Sample on integer milliseconds like M2 keys. A sub-ms interpolation
    // just above zero would consume a burst gate with zero whole particles.
    const t = Math.floor(tick * step);
    const clipMs=effectTime(clock,t);
    return tick < 0 || !d.enabled(clipMs, epoch + t)
      ? 0
      : Math.max(0, d.rate(clipMs, epoch + t) + (2 * random(salt + tick) - 1) * d.rateVar);
  }
  // Integer-second checkpoints bound the cost of random seeks independently
  // of encounter length. Only blocks overlapping the live window are retained.
  function fill(second: number, until: number, ms: number, blocks: Map<number, Block>, space?: ParticleSpace) {
    let block = blocks.get(second);
    if (!block || block.since > ms) {
      const next = second * 60;
      block = { next, fraction: random(salt + second), active: rate(next - 1) >= 1, since: 0, first:0,lastMs:0,particles: [] };
      blocks.set(second, block);
    }
    while (block.next < (second + 1) * 60 && block.next * step <= until) {
      const tick = block.next++,
        r = rate(tick);
      const total = burst ? (block.active ? 0 : r) : block.fraction + r / 60;
      const continuous = !burst && block.active && r > 60 && space?.flight;
      block.active = r >= 1;
      block.fraction = total % 1;
      const n = Math.floor(total);
      if (!n) continue;
      const t = tick * step;
      // Seek through the rate accumulator, but avoid reconstructing entire
      // actor poses for expired births. Refill on a seek behind that cutoff.
      // Use the same absolute expiry in both the replay cutoff and the
      // live-particle test. At 60 Hz ms - t can round below an exact lifetime.
      if (space && ms >= t + d.maxLife * 1000) {
        block.since = t + d.maxLife * 1000;
        continue;
      }
      // World-mode births use the historical wearer or projectile frame,
      // followed by the effect's own joint. Never substitute today's pose.
      const frame = space?.at(epoch + t);
      if (space && !frame) continue;
      const previous = continuous && space.at(epoch + (tick - 1) * step);
      const flight = previous && frame && !previous.equals(frame) ? continuous : undefined;
      // Count back from the accumulator remainder to the whole-particle
      // crossings. Only a moving, already active missile needs a new path
      // and joint sample per birth. Bursts and gate openings stay on tick.
      let born = t, clipMs = 0, placement: Matrix4 | undefined;
      for (let i = 0; i < n; i++) {
        if (!i || flight) {
          if (flight) born = t - (total - i - 1) * 1000 / r;
          const pose = flight ? flight(epoch + born) : frame;
          clipMs = effectTime(clock,born);
          const bone = local ? undefined : animation(d.bone,d.sequence,clipMs,epoch+born,cameraAt(pose,space?.camera));
          placement = pose && bone ? basis.multiplyMatrices(pose,bone) : pose ?? bone;
          if (placement) linear.setFromMatrix4(placement);
        }
        block.particles.push(birth(d,Math.imul(salt ^ tick, 0x9e3779b9)+41*i,clipMs,epoch+born,born,
          pos,vel,placement,linear,t));
      }
    }
  }
  function sample(
    ms: number,
    now: number,
    seed: number,
    duration: number,
    sequence: number,
    history: ParticleHistory[number],
    offset:number,
    world?: ParticleSpace
  ) {
    const profile = profiles.get(sequence);
    if (!profile || (!local && world && !world.inverse.elements[15])) {
      return 0;
    }
    const { blocks } = history;
    const space = local ? undefined : world;
    d = profile;
    epoch = now - ms;
    salt = seed;
    if (history.profile !== d || history.epoch !== epoch || history.seed !== seed || history.world !== !!space) {
      blocks.clear();
      history.profile = d;
      history.epoch = epoch;
      history.seed = seed;
      history.world = !!space;
    }
    if(d.billboard && space){
      // A seek has no recorded camera path. Reconstruct the visible window
      // from the requested view, including future ticks cached before rewind.
      if(history.lastMs!==undefined && (ms<history.lastMs || (space.playing===false && ms!==history.lastMs)))
        blocks.clear();
      history.lastMs=ms;
    }
    const oldest = Math.max(0, Math.floor(ms / 1000 - d.maxLife));
    const until = Math.min(ms, duration - 1e-6);
    const latest = Math.floor(until / 1000);
    for (const k of blocks.keys()) if (k < oldest || k > latest) blocks.delete(k);
    let hasBirths = false;
    for (let i = oldest; i <= latest; i++) {
      fill(i, until, ms, blocks, space);
      hasBirths ||= blocks.get(i)!.particles.length > 0;
    }
    if (!hasBirths) return 0;
    const killOutbound = d.shape === 2 && !!(d.flags & 0x80);
    const clipMs=effectTime(clock,ms);
    const bone = local || (killOutbound && space) ? animation(d.bone,d.sequence,clipMs,now,cameraAt(world?.current,world?.camera)) : undefined;
    if (space) {
      linear.setFromMatrix4(space.inverse);
      if (killOutbound) {
        origin.copy(d.origin);
        if (bone) origin.applyMatrix4(bone);
        origin.applyMatrix4(space.current);
      }
    } else if (bone) linear.setFromMatrix4(bone);
    const g = d.vectorGravity;
    if (g) {
      gravity.set(g[0](clipMs, now), g[1](clipMs, now), g[2](clipMs, now));
      if (space) gravity.multiplyScalar(pos.setFromMatrixColumn(space.current,0).length());
    } else gravity.set(0, 0, -d.gravity(clipMs, now));
    return streamParticles(d,blocks,oldest,latest,ms,duration,offset,limit,data,stride,gravity,
      space?space.inverse:bone,killOutbound,space?origin:d.origin,linear,vel,size,color);
  }
  return { sample, index: d.i };
}

/** Direct PFM1/PFP6 emitter sprites. Call sample with a stable event seed and
 * the true emission interval, retaining the group for tailMs after its end. */
export function readParticles(bytes: Uint8Array, resources?: ReadonlySet<string>) {
  const clock = readTimeline(bytes);
  // A persistent spell can have different rate and enable tracks for birth,
  // hold and decay. Share one draw buffer per emitter across those phases.
  const emitters = new Map<number, Map<number, Emitter>>();
  const keys = new Set<string>();
  const active = new Map<number, number[]>();
  const world = new Set<number>();
  const billboard = new Set<number>();
  const bones=new Set<number>();

  let tailMs = 0;
  for (const [slot, clip] of clock.sequences.entries()) {
    if (clip.variation) continue;
    const indices: number[] = [];
    for (const d of definitions(bytes, clock, slot)) {
      // Older chapters can omit the texture of a previously unsupported
      // single-texture layer. Only skip that layer, before assigning slots.
      // During import there is no manifest yet: collect every supported key.
      if (d.unusedSelectors && resources && !resources.has(d.keys[0])) continue;
      bones.add(d.bone);
      if(d.billboard)billboard.add(clip.id);
      const variants = emitters.get(d.i) ?? new Map<number, Emitter>();
      variants.set(clip.id, d);
      indices.push(d.i);
      if (!(d.flags & 0x10)) world.add(clip.id);
      emitters.set(d.i, variants);
      d.keys.forEach((key) => keys.add(key));
      tailMs = Math.max(tailMs, Math.ceil(d.maxLife * 1000));
    }
    if (indices.length) active.set(clip.id, indices);
  }
  let animation: ReturnType<typeof emitterPose> | undefined;
  const groups:{entries:ReturnType<typeof budget>[];limit:number}[]=[];
  const seedMasks: number[] = [];
  let stream = 0;
  for(const profiles of emitters.values()){
    const entry=budget(profiles);
    // Restored layers must not renumber the existing emitters' random
    // streams. Give them negative stream IDs based on the source slot.
    const id = entry.d.unusedSelectors ? -1 - entry.d.i : ++stream;
    seedMasks.push(Math.imul(id, 0x85ebca6b));
    let group=groups.at(-1);
    if(!group||!sameSpritePass(group.entries[0].d,entry.d)){
      group={entries:[],limit:0};groups.push(group);
    }
    group.entries.push(entry);group.limit+=entry.limit;
  }
  // Sibling quads share a transform and depth. Both Three and WebGPU break
  // transparent ties by mesh ID, so create those meshes in stable plane order.
  // Keep opaque slots and the scene's renderOrder untouched.
  const drawOrder=groups.map((_,i)=>i);
  const transparent=drawOrder.filter(i=>groups[i].entries[0].d.blend>=2);
  const plane=(i:number)=>groups[i].entries[0].d.priorityPlane;
  const sorted=transparent.toSorted((a,b)=>plane(a)-plane(b));
  transparent.forEach((slot,i)=>drawOrder[slot]=sorted[i]);
  // A draw can concatenate several PFP6 emitters. Give every profile a
  // stable offset, independent of activation, reuse, worker lane and seek.
  const tables=particleMode()==="cpu"?undefined:groups.map(group=>{
    const words:number[]=[];
    for(const entry of group.entries)for(const d of entry.profiles.values()){
      const base=words.length;
      d.curveOffset=base;
      const positive=(curve:Curve,width:number)=>curve.keys.every((v,i)=>i%width===0||v>0);
      d.positive=d.opacity>0&&positive(d.size,3)&&positive(d.alpha,2);
      words.push(0,0,0,0,0,0,d.rgb,d.opacity);
      const channels=[d.size,d.color,d.alpha,d.cutoff,d.headCell,d.tailCell];
      for(const [i,c] of channels.entries()){
        // A zero head offset tells compute to keep the cell supplied at birth.
        if(i===4 && d.randomCells)continue;
        words[base+i]=words.length-base;
        words.push(c.last,...c.keys);
      }
    }
    return new Float32Array(words);
  });
  function spawn(textures: Textures, opacity=1, clock?:EffectClock) {
    const mesh = new Group();
    const own: ParticleHistory = [];
    // Particle poses only address emitter sockets and their ancestors.
    function draw(index:number){
      const {entries,limit}=groups[index];
      const batch=sprites(entries[0].d,textures,limit,opacity);
      if(tables)batch.mesh.userData.curves=tables[index];
      mesh.add(batch.mesh);
      return {finish:batch.finish,clouds:entries.map(e=>cloud(e,animation??=emitterPose(bytes,[...bones]),batch,clock))};
    }
    // Sample in the original order: history slots and seed salts use it.
    const batches=new Array<ReturnType<typeof draw>>(groups.length);
    for(const index of drawOrder)batches[index]=draw(index);
    function sample(
      elapsedMs: number,
      nowMs: number,
      seed = 1,
      durationMs = Infinity,
      sequence = 0,
      history = own,
      space?: ParticleSpace,
      contributed?: (index: number) => void
    ) {
      if (
        !Number.isFinite(elapsedMs) ||
        !Number.isFinite(nowMs) ||
        !Number.isFinite(seed) ||
        elapsedMs < 0 ||
        durationMs <= 0 ||
        elapsedMs >= durationMs + tailMs
      )
        return (mesh.visible = false);
      let visible = false;
      // Birth seeds and histories belong to emitters, independent of how
      // many sprites the preceding emitters contributed on this frame.
      let i=0;
      for (const batch of batches) {
        let total=0;
        for(const c of batch.clouds){
          const state = (history[i] ??= { blocks: new Map() });
          const count=c.sample(elapsedMs,nowMs,seed ^ seedMasks[i++],durationMs,sequence,state,total,space);
          if(count)contributed?.(c.index);
          total+=count;
        }
        batch.finish(total);
        if(total)visible=true;
      }
      return (mesh.visible = visible);
    }
    return { mesh, sample, world: (sequence: number) => world.has(sequence) };
  }
  return {
    cameraDependent: (sequence:number)=>billboard.has(sequence),
    keys: [...keys],
    lightColor(sequence:number,texture:(key:string)=>Vector3){
      const glow=new Vector3(),color=new Vector3(),sampleTint=new Vector3();
      for(const variants of emitters.values()){
        const d=variants.get(sequence);
        if(!d||(d.blend!==3&&d.blend!==4)||d.rgb<=0)continue;
        // Match the sprite shader. The third scrolling layer may be alpha only.
        color.setScalar(0);
        for(const age of [.12,.35,.6])color.add(vectorCurve(d.color,4,age,sampleTint));
        color.multiply(texture(d.keys[0]));
        if(d.keys.length===3){
          color.multiply(texture(d.keys[1]));
          if(d.modern&0x40000000)color.multiply(texture(d.keys[2]));
        }
        glow.addScaledVector(color,d.rgb*Math.sqrt(Math.min(64,d.maxRate*d.maxLife)));
      }
      const peak=Math.max(glow.x,glow.y,glow.z);
      return peak>0?glow.divideScalar(peak):undefined;
    },
    count: emitters.size,
    skipped: clock.u(0x13c) - emitters.size,
    tailMs,
    supports: (sequence = 0) => active.has(sequence),
    indices: (sequence = 0) => active.get(sequence)?.slice() ?? [],
    spawn,
  };
}

// Keep simulation and history management outside the hot sprite loop. A
// single kernel handles every cloud, including stationary scenery emitters.
function streamParticles(d:Emitter,blocks:Map<number,Block>,oldest:number,latest:number,ms:number,duration:number,
  offset:number,limit:number,data:ReturnType<typeof sprites>["data"],stride:number,gravity:Vector3,transform:Matrix4|undefined,
  killOutbound:boolean,target:Vector3,linear:Matrix3,vel:Vector3,size:Vector3,color:Vector3){
  let count = 0;
  const freq=d.twinkle[0], chance=d.twinkle[1], lo=d.twinkle[2], hi=d.twinkle[3];
  const varies = chance < 1 || lo !== hi;
  // Equal endpoints still scale the lifetime curve. Preserve the existing
  // identity fallback for zero frequency and uninitialized ranges.
  const fixedScale = freq > 0 && lo > 0 ? lo : 1;
  const drag = Math.max(0, d.drag);
  const compute=stride>19,cpu=stride!==25||killOutbound;
  const m=transform?.elements;
  const {size:dimensions,color:tint,alpha:opacity,headCell,tailCell,cutoff:threshold}=d;
  if(!dimensions.last)vectorCurve(dimensions,3,0,size);
  if(!tint.last)vectorCurve(tint,4,0,color).multiplyScalar(d.rgb);
  const firstTail=d.head === 1 ? 1 : 0, lastTail=d.head ? 1 : 0;
  for (let k = oldest; k <= latest; k++){
    const block=blocks.get(k)!;
    // Lifetimes can vary independently. Only skip the expired prefix,
    // retaining the original births for arbitrary backward seeks.
    if(ms<block.lastMs)block.first=0;
    block.lastMs=ms;
    const particles=block.particles;
    for (let j=block.first;j<particles.length;j++) {
      const p=particles[j];
      // A rewind keeps future births. Gate the batch by the tick that
      // committed it, even when individual particles have earlier ages.
      if (p.tickTime>ms || p.tickTime>=duration || count>=limit) break;
      if (ms >= p.time + p.life * 1000) {
        if(j===block.first)block.first++;
        continue;
      }
      const age = (ms - p.time) / 1000;
      const u = age / p.life;
      const noise = varies ? random(p.seed + 11 + (Math.floor(freq * age) & 127)) : 0;
      if (noise > chance) continue;
      const twinkle = lo === hi ? fixedScale : lerp(lo, hi, noise);
      const check=stride!==25||!d.positive;
      if(check&&dimensions.last)vectorCurve(dimensions,3,u,size);
      const x = size.x * twinkle * p.sx,
        y = size.y * twinkle * p.sy;
      const alpha = check?(opacity.last?scalar(opacity,u):opacity.keys[1])*d.opacity:1;
      if (check?(!x||!y||alpha<=0):(!twinkle||!p.sx||!p.sy))continue;
      let px=0,py=0,pz=0;
      if(cpu){
        const speed = drag ? Math.exp(-age * drag) : 1;
        const travel = drag ? (1 - speed) / drag : age;
        const g=drag ? (age - travel) / drag : (age * age) / 2;
        px=p.x+p.vx*travel+gravity.x*g;
        py=p.y+p.vy*travel+gravity.y*g;
        pz=p.z+p.vz*travel+gravity.z*g;
        // A head-only sprite has no velocity attribute to transform unless
        // its emitter checks the direction of travel for expiry.
        if (lastTail || killOutbound) vel.set(p.vx,p.vy,p.vz).multiplyScalar(speed).addScaledVector(gravity, travel);
        if (killOutbound && (vel.x*px+vel.y*py+vel.z*pz) > vel.dot(target)) continue;
        // The draw slot remains a child of the live socket for size and flat
        // quad orientation. Undo its motion for world centers and streaks.
        if(m&&lastTail)vel.applyMatrix3(linear);
      }
      if(stride!==25&&tint.last)vectorCurve(tint,4,u,color).multiplyScalar(d.rgb);
      const cutoff = stride!==25&&threshold.last?scalar(threshold,u):threshold.keys[1];
      for (let tail = firstTail; tail <= lastTail && count < limit; tail++) {
        const at = (offset+count++) * stride;
        const factor = tail ? -(d.flags & 0x400 ? Math.min(age, d.tail) : d.tail) : 0;
        if(compute){
          // Rebase before conversion to f32. Affine transforms distribute over
          // velocity and gravity. Radial kill tests retain CPU precision.
          const q=at+(stride===39?25:0);
          const attrs=at+(stride===39?31:6);
          data[attrs]=p.sx*twinkle;data[attrs+1]=p.sy*twinkle;
          data[attrs+2]=p.angle;data[attrs+3]=p.spin;data[attrs+4]=u;
          data[attrs+5]=d.curveOffset;data[attrs+6]=tail;data[attrs+7]=age;
          data[at+22]=killOutbound?-1:age;
          data[at+23]=drag;data[at+24]=factor;
          if(!killOutbound){
            if(m){
              for(let k=0;k<3;k++){
                data[q+k]=m[k]*p.x+m[4+k]*p.y+m[8+k]*p.z+m[12+k];
                data[q+3+k]=m[k]*p.vx+m[4+k]*p.vy+m[8+k]*p.vz;
                data[at+19+k]=m[k]*gravity.x+m[4+k]*gravity.y+m[8+k]*gravity.z;
              }
            }else{
              data[q]=p.x;data[q+1]=p.y;data[q+2]=p.z;
              data[q+3]=p.vx;data[q+4]=p.vy;data[q+5]=p.vz;
              gravity.toArray(data,at+19);
            }
          }
        }
        if(cpu){
          if(m){
            const w=1/(m[3]*px+m[7]*py+m[11]*pz+m[15]);
            data[at]=(m[0]*px+m[4]*py+m[8]*pz+m[12])*w;
            data[at+1]=(m[1]*px+m[5]*py+m[9]*pz+m[13])*w;
            data[at+2]=(m[2]*px+m[6]*py+m[10]*pz+m[14])*w;
          }else{
            data[at]=px;data[at+1]=py;data[at+2]=pz;
          }
          data[at + 3] = tail ? vel.x * factor : 0;
          data[at + 4] = tail ? vel.y * factor : 0;
          data[at + 5] = tail ? vel.z * factor : 0;
        }
        if (p.scroll) for (let j = 0; j < 4; j++) data[at + 14 + j] = p.scroll[j] + age * p.scroll[j + 4];
        if (!tail && d.randomCells) data[at + 18] = p.cell;
        else if (stride !== 25) {
          const cell = tail ? tailCell : headCell;
          data[at + 18] = Math.floor(cell.last ? scalar(cell, u) : cell.keys[1]);
        }
        if(stride===25)continue;
        data[at + 6] = x;
        data[at + 7] = tail ? x : y;
        data[at + 8] = tail ? 0 : p.angle + age * p.spin;
        data[at + 9] = cutoff;
        data[at+10]=color.x;
        data[at+11]=color.y;
        data[at+12]=color.z;
        data[at + 13] = alpha;
      }
    }
  }
  return count;
}
