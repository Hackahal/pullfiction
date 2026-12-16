// node tools/check-ankles.ts --pack DIR --log REPORT.json --fight ID --races races.json --bodies body-recipes.json --motion motion.json [--seconds 60]
// Use the full report for race evidence. Only aggregate counts and world-yard
// distances are printed. Sample the larger of the two ankle or wrist motions.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Camera, Scene, SkinnedMesh, Texture, Vector3 } from "three";
import { openPack } from "./pack.ts";
import { actors } from "../src/actors.ts";
import { readTimeline } from "../src/animation.ts";
import { animationAt, readCues } from "../src/cues.ts";
import { compilePlayer } from "../src/driver.ts";
import { readPull } from "../src/log.ts";
import { modelKey } from "../src/model-assets.ts";
import { readMotionEvents } from "../src/motion-events.ts";
import { players } from "../src/players.ts";
import { readRoster } from "../src/roster.ts";
import { wrap } from "../src/track.ts";

const { values } = parseArgs({options: {
  pack:{type:"string"}, log:{type:"string"}, fight:{type:"string"}, races:{type:"string"},
  bodies:{type:"string"}, motion:{type:"string"}, seconds:{type:"string"},
}});
if (!values.pack || !values.log || !values.races || !values.bodies || !values.motion)
  throw Error("Supply --pack DIR --log REPORT.json [--fight ID] --races FILE --bodies FILE --motion FILE");
const { build, revision, read } = openPack(values.pack);
const json = (file:string) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const input = json(values.log), raw = input.replay ?? input;
const pull = readPull(raw, values.fight === undefined ? undefined : Number(values.fight));
const end = Math.min(pull.duration, Number(values.seconds ?? Infinity) * 1000);
if (!(end > 0)) throw Error("Expected positive duration");
const catalog = (name:string) => JSON.parse(read("catalog:" + name).toString("utf8"));
const roster = readRoster(raw, pull, json(values.races), build.buildKey);
const spells = catalog("spells"), items = catalog("items");
if (spells.source.buildKey !== build.buildKey) throw Error("Mismatched spell catalog");
const { appearances } = players(roster, json(values.bodies), catalog("creatures"), items, catalog("characters"));
const motion = readMotionEvents(raw, pull, json(values.motion), build.buildKey);
const actions = readCues(raw, pull, spells, items);
const camera = new Camera(), texture = new Texture();
let rigs = 0, pairs = 0, rootTurns45 = 0, aimTurns45 = 0;
const samples: Record<string, {ankles:number[], wrists:number[]}> = {};
for (const appearance of appearances) {
  const { id, base } = appearance;
  const unit = pull.units.find(u => u.type === "Player" && u.id === id);
  if (!unit?.track.samples.length || !base) continue;
  const at = compilePlayer(unit.track, motion.get(id));
  const cues = actions.filter(c => c.id === id && c.instance === unit.instance);
  const { table, u, h, f, sequences } = readTimeline(read(modelKey(base)));
  const bones = table(0x34, 108), keys = table(0x3c, 2);
  const joints = [59,60,65,66].map(key => {
    const index = key < u(0x3c) ? h(keys + 2*key) : -1;
    const p = bones + index*108;
    if (index < 0 || index >= u(0x34) || u(p) !== key) throw Error("Missing joint " + key);
    return {index, pivot:new Vector3(f(p+96), f(p+100), f(p+104))};
  });
  // Isolate base-body animation. A flat floor removes terrain steps, and
  // attachments, effects and alternate forms cannot move the sampled pivots.
  const stage = new Scene();
  const cast = actors(stage, {
    title:"", fight:pull.id, duration:pull.duration, units:[unit], version:build.version, revision,
    map:0, floor:{area:"", vertices:[], indices:[]}, resources:[],
    origin:[0,0,0], groups:[], terrain:[], objects:[], particleModels:[], ribbonModels:[], effectMeshes:[],
    appearances:[{...appearance, base:{...base, equipment:[]}}], cues, visuals:[], spellNames:{}, atlases:{},
  }, read, () => texture, (_, t) => {
    const p = at(t);
    return p.kind === "unknown" ? undefined : p.motion;
  });
  function sample(t:number) {
    const p = at(t);
    if (p.kind === "unknown" || !p.motion) return;
    const aim = p.facing ?? Math.atan2(p.vy,p.vx);
    return {pose:{...p,z:0}, aim, root:aim+p.motion.twist, moving:Math.hypot(p.vx,p.vy)>0,
      gait:p.motion.phase.gait, action:animationAt(cues,t,sequences)?.id};
  }
  function points(s:NonNullable<ReturnType<typeof sample>>) {
    cast.begin();
    if (!cast.show(unit!, s.pose, camera)) throw Error("Could not animate at " + s.pose.t);
    const mesh = stage.children[0];
    if (!(mesh instanceof SkinnedMesh)) throw Error("Missing skinned body");
    mesh.updateMatrix();
    return joints.map(({index,pivot}) =>
      pivot.clone().applyMatrix4(mesh.skeleton.bones[index].matrixWorld).applyMatrix4(mesh.matrix));
  }
  rigs++;
  let prev = sample(0);
  for (let frame=1; frame<Math.floor(end*60/1000); frame++) {
    const s = sample(frame*1000/60), before = prev;
    prev = s;
    if (!before || !s) continue;
    pairs++;
    if (Math.abs(wrap(s.aim-before.aim)) > Math.PI/4) aimTurns45++;
    if (Math.abs(wrap(s.root-before.root)) > Math.PI/4) rootTurns45++;
    // A route change takes the same action from full body to upper body or back.
    const kind = before.moving !== s.moving
      ? before.action && s.action === before.action ? "route" : "locomotion"
      : s.moving && before.gait !== s.gait ? "gait"
      : before.action !== s.action ? "action"
      : s.moving && frame%31 === 0 ? "baselineMoving" : undefined;
    if (!kind) continue;
    const a = points(before), b = points(s);
    const d = a.map((v,i) => v.distanceTo(b[i]));
    if (!d.every(Number.isFinite)) throw Error("Nonfinite pose at " + s.pose.t);
    const group = samples[kind] ??= {ankles:[], wrists:[]};
    group.ankles.push(Math.max(d[0],d[1]));
    group.wrists.push(Math.max(d[2],d[3]));
  }
}
if (!pairs) throw Error("No mapped player frame pairs");
function summarize(xs:number[]) {
  xs.sort((a,b) => a-b);
  const p = (q:number) => Number(xs[Math.floor(xs.length*q)].toFixed(3));
  return {p50:p(.5), p90:p(.9), p99:p(.99), overHalfYard:xs.filter(x=>x>.5).length};
}
console.log({rigs, pairs, fps:60, rootTurns45, aimTurns45});
for (const [kind,{ankles,wrists}] of Object.entries(samples))
  console.log(kind, ankles.length, {ankles:summarize(ankles), wrists:summarize(wrists)});
