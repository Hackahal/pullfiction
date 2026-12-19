import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import { emitterPose, readTimeline } from "./animation.ts";
import { effectTime, type EffectClock } from "./effect-clock.ts";
import { effectOpacity } from "./effect-opacity.ts";
import { textureKey } from "./scene.ts";
import type { Textures } from "./texture.ts";

/** Place the effect at an absolute replay time, in the current group's frame.
 * Return false across an unobserved gap instead of stretching a strip over it. */
export type RibbonHistory = (at: number, out: T.Matrix4) => boolean;

const vertexShader = `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;
const fragmentShader = `
  #define PREMULTIPLY_ADD
  ${effectOpacity}
  uniform sampler2D image;
  uniform vec4 tint;
  varying vec2 coord;
  void main() {
    vec4 c = texture2D(image,coord) * tint;
    #if BLEND == 1
      if (c.a < 224. / 255.) discard;
    #endif
    #if BLEND < 2
      c.a = 1.;
    #elif BLEND == 3 || BLEND == 4
      c = vec4(c.rgb * c.a, 0.);
    #endif
    gl_FragColor = fadeEffect(c);
  }
`;

const mod = (x: number, n: number) => (n ? ((x % n) + n) % n : 0);
const up = new T.Vector3(0, 0, 1);

/** PFM1 retains the original 220-byte MD20 ribbon records. A trail is
 * reconstructed from its bounded, clip-anchored edge times, not prior draws. */
export function readRibbons(bytes: Uint8Array) {
  const { byte, u, h, signed, f, table, track, select, sample, sequences } = readTimeline(bytes);
  const base = table(0x134, 220),
    count = u(0x134);
  if (count > 256) throw Error("Invalid PFM1 ribbon count");
  const textures = table(0x5c, 16),
    materials = table(0x84, 4),
    clips = table(0x1c, 68);
  const decoder = new TextDecoder();
  type Channel = ReturnType<typeof track>;
  // Older PFM1 packs expanded inline MD21 constants to one key per
  // sequence, padding widths with zero and tint with opaque white.
  // A zero alone is ambiguous. Require the paired, symmetric expansion
  // and a separate off -> on flight gate. Never infer visibility.
  function flightConstants(p: number, above: Channel, below: Channel, enabled: Channel, alpha: Channel, color: Channel) {
    function single(offset: number, c: Channel): c is NonNullable<Channel> {
      return !!c && c.period < 0 && (!c.interpolation || offset === 64) && u(p + offset + 12) === sequences.length &&
        sequences.every((_, j) => u(c.ranges + 8 * j) === j && u(c.ranges + 8 * j + 4) === j &&
          u(c.times + 4 * j) === u(clips + 68 * j + 4));
    }
    // Only the audited Stand / InFlight layout. PFM1 does not flag
    // inserted keys, so a less specific match could undo authored zeroes.
    const [stand, flight] = sequences;
    if (stand?.id !== 0 || stand.variation || stand.duration !== 167 ||
        flight?.id !== 144 || flight.variation || flight.duration !== 166 ||
        !single(192, enabled) || byte(enabled.values) !== 0 || byte(enabled.values + 1) !== 1 ||
        !single(92, above) || !single(120, below) || !single(64, alpha) || !single(36, color)) return;
    const width = f(above.values);
    if (width <= 0 || f(below.values) !== width) return;
    for (let j = 1; j < sequences.length; j++) {
      if (f(above.values + 4 * j) || f(below.values + 4 * j)) return;
      for (let k = 0; k < 3; k++) if (f(color.values + 12 * j + 4 * k) !== 1) return;
    }
    const opacity = signed(alpha.values);
    // Some companion strips key opacity in flight itself. Keep that key.
    const padded = !alpha.interpolation && opacity > 0 && opacity < 32767 &&
      sequences.every((_, j) => !j || signed(alpha.values + 2 * j) === 32767);
    const flightAlpha = signed(alpha.values + 2);
    const authored = sequences.length === 2 && alpha.interpolation && opacity === 32767 &&
      flightAlpha > 0 && flightAlpha < 32767;
    if (!padded && !authored) return;
    return {
      width, alpha: padded ? opacity / 32767 : undefined,
      color: new T.Vector3(f(color.values), f(color.values + 4), f(color.values + 8)),
    };
  }
  function width(channel: Channel) {
    if (!channel) return () => 0;
    const { period, ranges, times, values, interpolation } = channel;
    return (slot: number, t: number, global: number) => {
      const range = ranges + (period < 0 ? 8 * slot : 0);
      let a = u(range);
      const last = u(range + 4);
      const ms = period < 0 ? u(clips + 68 * slot + 4) + mod(t, sequences[slot].duration) : mod(global, period);
      while (a < last && u(times + 4 * a + 4) <= ms) a++;
      const value = f(values + 4 * a),
        start = u(times + 4 * a);
      if (!interpolation || a === last || ms <= start) return Math.max(value, 0);
      const mix = (ms - start) / (u(times + 4 * a + 4) - start);
      return Math.max(value + (f(values + 4 * a + 4) - value) * mix, 0);
    };
  }
  const parsed = [];
  for (let i = 0; i < count; i++) {
    const p = base + 220 * i,
      bone = h(p + 4);
    const rate = f(p + 148),
      life = 1000 * Math.max(0.25, f(p + 152));
    if (bone >= u(0x34) || !u(p + 20) || !u(p + 28) || rate <= 0 || (rate * life) / 1000 > 4096) continue;
    // As in Benilla, use the primary texture and the first M2 render flags.
    const texture = h(table(p + 20, 2)),
      material = h(table(p + 28, 2));
    if (texture >= u(0x5c) || material >= u(0x84)) continue;
    const tex = textures + texture * 16,
      at = table(tex + 8, 1);
    const path = decoder.decode(bytes.subarray(at, at + u(tex + 8))).replace(/\0+$/, "");
    const blend = h(materials + 4 * material + 2);
    if (u(tex) || blend > 7 || !/^__classic\/[1-9]\d*\.blp$/.test(path)) continue;
    const above = track(p + 92, 4), below = track(p + 120, 4),
      color = track(p + 36, 12), alpha = track(p + 64, 2), enabled = track(p + 192, 1);
    parsed.push({
      index: i,
      key: textureKey(path),
      wrap: u(tex + 4),
      blend,
      bone,
      rate,
      life,
      gravity: f(p + 156),
      origin: new T.Vector3(f(p + 8), f(p + 12), f(p + 16)),
      columns: h(p + 162) || 1,
      rows: h(p + 160) || 1,
      color, alpha, enabled,
      above: width(above),
      below: width(below),
      flight: flightConstants(p, above, below, enabled, alpha, color),
      tile: track(p + 164, 2),
    });
  }
  const records = parsed;
  const active = new Map<number, number[]>();
  function hasValues(slot: number, channel: ReturnType<typeof track>) {
    if (!channel) return true;
    const range = channel.ranges + (channel.period < 0 ? 8 * slot : 0);
    const end = channel.period < 0 ? u(clips + 68 * slot + 8) : channel.period;
    const first = u(range),
      last = u(range + 4);
    for (let i = first; i <= last; i++) {
      if (i !== first && !channel.interpolation && u(channel.times + 4 * i) >= end) break;
      if (channel.stride === 1 ? byte(channel.values + i) : h(channel.values + 2 * i)) return true;
    }
    return false;
  }
  for (const [slot, clip] of sequences.entries()) {
    if (clip.variation) continue;
    const indices = records.filter((r) => hasValues(slot, r.enabled) && hasValues(slot, r.alpha)).map((r) => r.index);
    if (indices.length) active.set(clip.id, indices);
  }
  const keys = [...new Set(records.map((r) => r.key))];
  const tailMs = Math.ceil(Math.max(0, ...records.map((r) => r.life)));
  let animation: ReturnType<typeof emitterPose> | undefined;
  function spawn(load: Textures, opacity=1, clock?:EffectClock) {
    const mesh = new T.Group();
    const axis = new T.Vector3(),
      origin = new T.Vector3(),
      rgb = new T.Vector3();
    const host = new T.Matrix4();
    // Sibling strips share history calls, which can involve a complete host
    // pose. Never cache host placements between frames or camera changes.
    const path = new Map<number, T.Matrix4 | null>(),
      transforms: T.Matrix4[] = [];
    const strips = records.map((d) => {
      const n = Math.ceil((d.rate * d.life) / 1000) + 2;
      const geometry = new T.BufferGeometry();
      const buffer = new T.InterleavedBuffer(new Float32Array(2 * n * 5), 5).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute("position", new T.InterleavedBufferAttribute(buffer, 3, 0));
      geometry.setAttribute("uv", new T.InterleavedBufferAttribute(buffer, 2, 3));
      const indices = [];
      for (let i = 0; i + 1 < n; i++) {
        const k = 2 * i;
        indices.push(k + 1, k + 3, k + 2, k + 1, k + 2, k);
      }
      geometry.setIndex(indices);
      const tint = new T.Vector4(),
        blend = d.blend;
      const material = new WorldMaterial({
        vertexShader,
        fragmentShader,
        defines: { BLEND: blend },
        uniforms: { image: { value: load(d.key, d.wrap) }, tint: { value: tint }, effectAlpha:{value:opacity} },
        side: T.DoubleSide,
        forceSinglePass: true,
        transparent: blend >= 2 || opacity<1,
        depthWrite: blend < 2,
        blending: blend < 3 ? T.NormalBlending : T.CustomBlending,
        blendSrc: blend === 5 || blend === 6 ? T.DstColorFactor : T.OneFactor,
        blendDst: blend === 5 ? T.ZeroFactor : blend === 6 ? T.SrcColorFactor : T.OneMinusSrcAlphaFactor,
      });
      const draw = new T.Mesh(geometry, material);
      mesh.add(draw);
      draw.userData.effectStream="ribbon";
      draw.frustumCulled = false;
      const edges = Array.from({ length: n }, () => ({
        tick: -1,
        top: new T.Vector3(),
        bottom: new T.Vector3(),
        on: false,
      }));
      const live = edges.pop()!;
      let epoch = NaN,
        sequence = -1;
      function update(
        elapsed: number,
        now: number,
        duration: number,
        slot: number,
        history?: RibbonHistory,
        worldUp = up
      ) {
        draw.visible = false;
        const id = sequences[slot].id;
        if (epoch !== now - elapsed || sequence !== id) {
          epoch = now - elapsed;
          sequence = id;
          for (const edge of edges) edge.tick = -1;
        }
        const end = Math.min(elapsed, duration - 1e-6);
        if (elapsed >= duration + d.life || !select(id, effectTime(clock,end), epoch + end, 0) || (d.enabled && !sample(d.enabled)))
          return;
        const flight = slot === 1 ? d.flight : undefined;
        const alpha = flight?.alpha ?? (d.alpha ? sample(d.alpha)! : 1);
        if (alpha <= 0) return;
        rgb.setScalar(1);
        if (flight) rgb.copy(flight.color);
        else if (d.color) sample(d.color, rgb);
        tint.set(rgb.x, rgb.y, rgb.z, alpha);
        const tile = d.tile ? Math.min(d.rows * d.columns - 1, Math.round(sample(d.tile)! * 32767) & 65535) : 0;
        const row = Math.floor(tile / d.columns),
          column = tile % d.columns;
        let emitted = 0;
        function put(time: number, tick?: number) {
          const age = elapsed - time;
          if (age >= d.life) return false;
          const edge = tick === undefined ? live : edges[tick % edges.length];
          if (tick === undefined || edge.tick !== tick) {
            edge.tick = tick ?? -1;
            const clipMs=effectTime(clock,time);
            select(id, clipMs, epoch + time, 0);
            edge.on = !d.enabled || !!sample(d.enabled);
            if (edge.on) {
              animation ??= emitterPose(bytes,records.map(r=>r.bone));
              const bone = animation(d.bone,id,clipMs,epoch+time);
              if (!bone) return false;
              origin.copy(d.origin).applyMatrix4(bone);
              // Flight bones can map local Y straight down the missile's
              // X axis. Extrude recovered heights along bone-local Z.
              if (flight) axis.copy(up).transformDirection(bone);
              else axis.set(0, 1, 0).transformDirection(bone);
              edge.top.copy(origin).addScaledVector(axis, flight?.width ?? d.above(slot, clipMs, epoch + time));
              edge.bottom.copy(origin).addScaledVector(axis, -(flight?.width ?? d.below(slot, clipMs, epoch + time)));
            }
          }
          if (!edge.on) return false;
          if (history && age > 0) {
            let m = path.get(time);
            if (m === undefined) {
              m = transforms[path.size] ??= new T.Matrix4();
              if (!history(epoch + time, m.identity())) m = null;
              path.set(time, m);
            }
            if (!m) return false;
            host.copy(m);
          } else host.identity();
          // The client accumulates gravity * ((age + dt)^2 - age^2).
          const rise = d.gravity * (age / 1000) ** 2,
            at = 10 * emitted++;
          const data=buffer.array;
          origin.copy(edge.top).applyMatrix4(host).addScaledVector(worldUp,rise);
          data[at]=origin.x;data[at+1]=origin.y;data[at+2]=origin.z;
          origin.copy(edge.bottom).applyMatrix4(host).addScaledVector(worldUp,rise);
          data[at+5]=origin.x;data[at+6]=origin.y;data[at+7]=origin.z;
          buffer.array[at + 3] = buffer.array[at + 8] = (column + age / d.life) / d.columns;
          buffer.array[at + 4] = row / d.rows;
          buffer.array[at + 9] = (row + 1) / d.rows;
          return true;
        }
        if (elapsed < duration) put(elapsed);
        // The current head is not a committed edge. Never duplicate its
        // vertices when the current sample lands exactly on a commit tick.
        for (let tick = Math.ceil((end * d.rate) / 1000) - 1; tick >= 1 && emitted < n; tick--) {
          if (!put((tick * 1000) / d.rate, tick)) break;
        }
        if (emitted < 2) return;
        geometry.setDrawRange(0, (emitted - 1) * 6);
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, 10 * emitted);
        buffer.needsUpdate = true;
        draw.visible = true;
      }
      return { draw, update, index: d.index };
    });
    function render(
      elapsedMs: number,
      nowMs: number,
      durationMs: number,
      sequence = 0,
      history?: RibbonHistory,
      worldUp = up,
      contributed?: (index: number) => void
    ) {
      const slot = sequences.findIndex((s) => s.id === sequence && !s.variation);
      if (
        slot < 0 ||
        !Number.isFinite(elapsedMs) ||
        !Number.isFinite(nowMs) ||
        elapsedMs < 0 ||
        !(durationMs > 0) ||
        elapsedMs >= durationMs + tailMs
      )
        return (mesh.visible = false);
      path.clear();
      let visible = false;
      for (const strip of strips) {
        strip.update(elapsedMs, nowMs, durationMs, slot, history, worldUp);
        if (strip.draw.visible) {
          visible = true;
          contributed?.(strip.index);
        }
      }
      return (mesh.visible = visible);
    }
    return { mesh, sample: render };
  }
  return {
    keys,
    count: records.length,
    skipped: count - records.length,
    tailMs,
    supports: (sequence = 0) => active.has(sequence),
    indices: (sequence = 0) => active.get(sequence)?.slice() ?? [],
    spawn,
  };
}
