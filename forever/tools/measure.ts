// node tools/measure.ts [--motion motion.json --pack DIR] [--fight ID] export.json ...
// Full runs are evaluated one chapter at a time. Output contains no player or report IDs.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readPull } from "../src/log.ts";
import { wrap, type Sample, type Track } from "../src/track.ts";
import { compilePlayer, type Motion } from "../src/driver.ts";
import { readMotionEvents, type MotionEvent } from "../src/motion-events.ts";
import { openPack } from "./pack.ts";

type Trial = {
  gap: number; moving: boolean; skipped?: string; mode?: string;
  error?: number; linear?: number; angle?: number;
};

// Classify only the prediction. Even a stopped prediction can miss a real movement.
function mode(motion: Motion | undefined) {
  if (!motion) return "unclassified";
  if (motion.mode === "idle") return "stopped";
  if (motion.mode !== "run" && motion.mode !== "backpedal") return motion.mode;
  if (motion.left) return motion.forward ? "diagonal" : "strafe";
  return motion.forward < 0 ? "backpedal" : "forward";
}

function measure(track: Track, events: readonly MotionEvent[]) {
  const { samples, breaks } = track;
  const at = compilePlayer(track, events);
  const duplicates = samples.map((s, i) =>
    samples[i-1]?.t === s.t || samples[i+1]?.t === s.t);
  for (const [i, s] of samples.entries()) {
    const pose = at(s.t);
    if (duplicates[i] && pose.kind === "unknown" && pose.reason === "conflict") continue;
    if (pose.kind !== "observed" || pose.x !== s.x || pose.y !== s.y ||
        pose.facing !== s.facing) throw Error("Observation changed");
  }
  const trials: Trial[] = [];
  // Hold out each unique interior time once, before computing any velocities.
  // Retain duplicate times together as hard boundaries in every fold.
  for (let fold = 0; fold < 3; fold++) {
    const hidden = (i: number) =>
      i > 0 && i < samples.length - 1 && !duplicates[i] && i % 3 === fold;
    const predict = compilePlayer({ breaks, samples: samples.filter((_, i) => !hidden(i)) }, events);
    for (let i = 1; i < samples.length - 1; i++) {
      if (!hidden(i)) continue;
      const a = samples[i-1], s = samples[i], b = samples[i+1];
      const gap = b.t - a.t;
      const u = (s.t - a.t) / gap;
      const distance = (p: Pick<Sample, "x" | "y">) => Math.hypot(s.x - p.x, s.y - p.y);
      // Include turns that end where they started. Classification uses the
      // withheld point only for scoring, never as input to reconstruction.
      const moving = distance(a) + distance(b) > 0.05;
      const pose = predict(s.t);
      if (pose.kind === "unknown") {
        if (!pose.reason) throw Error("Unclassified gap");
        trials.push({ gap, moving, skipped: pose.reason });
        continue;
      }
      if (pose.kind !== "interpolated") throw Error("Held-out sample leaked");
      trials.push({
        gap, moving, mode: mode(pose.motion), error: distance(pose),
        linear: distance({x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y)}),
        angle: s.facing === null || pose.facing === null ? undefined :
          Math.abs(wrap(s.facing - pose.facing)) * 180 / Math.PI,
      });
    }
  }
  return trials;
}

function stats(rows: Trial[], field: "error" | "linear" | "angle") {
  const values = rows.map(r => r[field]).filter(v => v !== undefined).sort((a,b) => a-b);
  if (!values.length) return null;
  const percentile = (q: number) => values[Math.ceil(q * values.length) - 1];
  return {
    n: values.length,
    mean: values.reduce((a,b) => a+b, 0) / values.length,
    median: percentile(0.5), p95: percentile(0.95),
  };
}

function summary(rows: Trial[]) {
  const skipped: Record<string, number> = {};
  for (const row of rows) if (row.skipped) skipped[row.skipped] = (skipped[row.skipped] ?? 0) + 1;
  return { trials: rows.length, skipped, yards: stats(rows, "error"),
    linearYards: stats(rows, "linear"), facingDegrees: stats(rows, "angle") };
}

const { values, positionals } = parseArgs({
  allowPositionals: true, options: {
    fight: { type: "string" }, motion: { type: "string" }, pack: { type: "string" },
  },
});
if (!positionals.length) throw Error("Supply one or more local combat exports");
if (values.motion && !values.pack) throw Error("--motion requires --pack to verify the client build");
const json = (path: string) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const catalog = values.motion ? json(values.motion) : undefined;
if (values.motion && catalog == null) throw Error("Empty motion catalog");
const buildKey = values.pack ? openPack(values.pack).build.buildKey : "";
const rows: Trial[] = [];
const motionEvents: Record<string, number> = {};
let pulls = 0, tracks = 0, samples = 0;
for (const path of positionals) {
  const input = json(path);
  const raw = input.replay ?? input;
  const chapters = raw.fight?.chapters;
  const ids = values.fight !== undefined ? [Number(values.fight)] :
    Array.isArray(chapters) && chapters.length ? chapters.map(c => c.id) : [undefined];
  // Avoid rescanning a million events per chapter. If any events lack a chapter,
  // leave the original ordering and time-based selection entirely to the readers.
  const grouped = new Map<number, unknown[]>();
  if (ids.length > 1 && Array.isArray(raw.events)) {
    for (const e of raw.events) {
      if (e?.fight == null) { grouped.clear(); break; }
      const list = grouped.get(e.fight);
      if (list) list.push(e);
      else grouped.set(e.fight, [e]);
    }
  }
  for (const id of ids) {
    const source = grouped.size ? { ...raw, events: grouped.get(id) ?? [] } : raw;
    const pull = readPull(source, id);
    const events = readMotionEvents(source, pull, catalog, buildKey);
    pulls++;
    for (const [actor, track] of pull.players) {
      tracks++;
      samples += track.samples.length;
      const effects = events.get(actor) ?? [];
      for (const { kind } of effects) motionEvents[kind] = (motionEvents[kind] ?? 0) + 1;
      for (const row of measure(track, effects)) rows.push(row);
    }
  }
}
const moving = rows.filter(r => r.moving);
const byGap = [250, 500, 1000, 2000, Infinity].map((ms,i,edges) => ({
  upToMs: Number.isFinite(ms) ? ms : "longer",
  ...summary(moving.filter(r => r.gap > (edges[i-1] ?? 0) && r.gap <= ms)),
}));
// Unknown poses have no predicted mode. Their reasons remain in the skipped counts.
const byMode = Object.fromEntries([...new Set(rows.map(r => r.mode).filter(m => m !== undefined))]
  .sort().map(key => {
    const group = rows.filter(r => r.mode === key);
    return [key, { ...summary(group), moving: summary(group.filter(r => r.moving)) }];
  }));
console.log(JSON.stringify({ pulls, tracks, samples, motionEvents,
  all: summary(rows), moving: summary(moving), movingByGap: byGap, byMode }, null, 2));
