import type { Motion } from "./driver.ts";

// Pull-relative milliseconds, world yards and radians. Yaw describes which
// way the player looks. Velocity describes where the player is going.
export type Sample = Readonly<{ t: number; x: number; y: number; facing: number | null }>;
export type Track = Readonly<{
  samples: readonly Sample[]; breaks: readonly number[];
  blocked?: Readonly<Record<number,TravelGap>>;
  stationary?: { start: number; begin: number; cast: number; end: number; spell: number; summon: number };
}>;
export type TravelGap = "unsupported-floor" | "floor-step" | "building" | "prop";
export type Gap = "outside" | "conflict" | "boundary" | "sparse" | "displacement" | "teleport" | TravelGap;
export type Pose =
  | { kind: "unknown"; reason: Gap }
  | (Sample & { kind: "observed" | "interpolated"; vx: number; vy: number; motion?: Motion; burst?: true;
      stationary?: true; deadSince?:number });

export function wrap(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

// These are reconstruction limits, not claims about the client speed cap.
// Retain the endpoints even when ordinary locomotion cannot explain a span.
const maxGapMs = 2000;
const maxYardsPerSecond = 16;

function delta(a: Sample, b: Sample) {
  const dt = (b.t - a.t) / 1000;
  return { dt, x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
}
type Velocity = { x: number; y: number };
type Slope = Velocity & { dt: number };

// Monotone cubic Hermite derivatives for uneven observation times. Stops
// and direction reversals have zero slope on the affected axis. At a track
// boundary only the adjacent, uninterrupted interval supplies a slope.
function tangent(left: Slope | undefined, right: Slope | undefined, axis: "x" | "y") {
  if (!left || !right) return (left ?? right)?.[axis] ?? 0;
  if (left[axis] * right[axis] <= 0) return 0;
  const a = 2 * right.dt + left.dt;
  const b = 2 * left.dt + right.dt;
  return (a + b) / (a / left[axis] + b / right[axis]);
}

function between(a: Sample, b: Sample, va: Velocity, vb: Velocity, t: number): Pose {
  const u = (t - a.t) / (b.t - a.t);
  const dt = (b.t - a.t) / 1000;
  const h = u * u * (3 - 2 * u), dh = 6 * u * (1 - u) / dt;
  const h0 = u * (1 - u) ** 2 * dt, h1 = u * u * (u - 1) * dt;
  const dh0 = (1 - u) * (1 - 3 * u), dh1 = u * (3 * u - 2);
  return {
    kind: "interpolated", t,
    x: a.x + h * (b.x - a.x) + h0 * va.x + h1 * vb.x,
    y: a.y + h * (b.y - a.y) + h0 * va.y + h1 * vb.y,
    vx: dh * (b.x - a.x) + dh0 * va.x + dh1 * vb.x,
    vy: dh * (b.y - a.y) + dh0 * va.y + dh1 * vb.y,
    facing: a.facing === null || b.facing === null ? null :
      wrap(a.facing + u * wrap(b.facing - a.facing)),
  };
}

export function partition({samples, breaks}: Track) {
  const conflict = samples.map(({ t }, i) => samples[i-1]?.t === t || samples[i+1]?.t === t);
  const gaps: (Gap | undefined)[] = Array(Math.max(0, samples.length - 1)).fill(undefined);
  const slopes: (Slope | undefined)[] = [];
  let boundary = 0;
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i], b = samples[i+1];
    if (b.t < a.t) throw new Error("Unordered player samples");
    while (boundary < breaks.length && breaks[boundary] <= a.t) boundary++;
    if (conflict[i] || conflict[i+1]) gaps[i] = "conflict";
    else if (breaks[boundary] <= b.t) gaps[i] = "boundary";
    else if (b.t - a.t > maxGapMs) gaps[i] = "sparse";
    else {
      const step = delta(a, b);
      if (Math.hypot(step.x, step.y) > maxYardsPerSecond) gaps[i] = "displacement";
      else slopes[i] = step;
    }
  }
  return { conflict, gaps, slopes };
}

// NPCs can run much faster than players. A series of short aligned steps
// with corroborating yaw supports a burst. A single leap never suffices.
function npcBursts(samples: Track["samples"], gaps: (Gap | undefined)[], slopes: (Slope | undefined)[]) {
  const accepted = new Set<number>();
  const aligned = (a: number | null, b: number) => a !== null && Math.abs(wrap(a-b)) <= Math.PI / 12;
  for (let first = 0; first < gaps.length;) {
    let end = first, fast = 0, heading: number | undefined;
    while (end < gaps.length && (!gaps[end] || gaps[end] === "displacement")) {
      const a = samples[end], b = samples[end+1], step = delta(a,b);
      const speed = Math.hypot(step.x, step.y);
      const angle = Math.atan2(step.y, step.x);
      if (step.dt > .5 || speed < maxYardsPerSecond / 2 || speed > 3 * maxYardsPerSecond ||
          !(aligned(a.facing, angle) || aligned(b.facing, angle)) ||
          (heading !== undefined && !aligned(heading, angle))) break;
      heading ??= angle;
      if (gaps[end] === "displacement") fast++;
      end++;
    }
    if (end-first >= 3 && fast >= 2) for (let i = first; i < end; i++) {
      gaps[i] = undefined;
      slopes[i] = delta(samples[i], samples[i+1]);
      accepted.add(i);
    }
    first = Math.max(end, first+1);
  }
  return accepted;
}

// Non-player actors have no keyboard controller.
export function compileTrack(track: Track, npc = false): (t: number) => Pose {
  const {samples} = track;
  const {conflict, gaps, slopes} = partition(track);
  const bursts = npc && npcBursts(samples, gaps, slopes);
  const velocities = samples.map((_, i) => ({
    x: tangent(slopes[i-1], slopes[i], "x"),
    y: tangent(slopes[i-1], slopes[i], "y"),
  }));
  return t => {
    const held = npc && track.stationary;
    if (held && samples.length === 1 && samples[0].t === held.cast &&
        t !== held.cast && t >= held.start && t < held.end)
      return { ...samples[0], t, kind: "interpolated", stationary: true, vx: 0, vy: 0 };
    let lo = 0, hi = samples.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (samples[mid].t <= t) lo = mid + 1;
      else hi = mid;
    }
    const i = lo - 1;
    if (i < 0) return { kind: "unknown", reason: "outside" };
    if (samples[i].t === t) {
      if (conflict[i]) return { kind: "unknown", reason: "conflict" };
      return { kind: "observed", ...samples[i], vx: velocities[i].x, vy: velocities[i].y };
    }
    if (lo === samples.length) return { kind: "unknown", reason: "outside" };
    const reason = gaps[i];
    if (reason) return { kind: "unknown", reason };
    const result = between(samples[i], samples[lo], velocities[i], velocities[lo], t);
    if (bursts && bursts.has(i) && result.kind === "interpolated") result.burst = true;
    return result;
  };
}
