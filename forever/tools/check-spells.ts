// node tools/check-spells.ts --pack DIR --log REPORT.json [--fight ID] [--map ID] [--output audit.json]
// Counts log records, stage decisions and scheduled model intervals separately.
// This is an offline inventory, not proof of visibility, rig sockets or GPU output.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openPack } from "./pack.ts";
import { withSupplement } from "./spell-supplement.ts";
import { readPull } from "../src/log.ts";
import { indexRaid } from "../src/raid.ts";
import { readTimeline } from "../src/animation.ts";
import { readModel } from "../src/model.ts";
import { modelDraws } from "../src/model-assets.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { supportsBatch } from "../src/skin.ts";
import { readParticles } from "../src/particles.ts";
import { readRibbons } from "../src/ribbons.ts";
import { worldGeometry } from "../src/stage.ts";

const { values } = parseArgs({options: {
  pack:{type:"string"}, log:{type:"string"}, fight:{type:"string"}, output:{type:"string"},
  motion:{type:"string"},supplement:{type:"string"}, map:{type:"string"},
}});
if (!values.pack || !values.log) throw Error("Supply --pack DIR --log REPORT.json [--fight ID] [--output FILE]");
const pack = withSupplement(openPack(values.pack), values.supplement);
const input = JSON.parse(readFileSync(values.log,"utf8").replace(/^\uFEFF/, ""));
const raw = input.replay ?? input;
const motion=values.motion ? JSON.parse(readFileSync(values.motion,"utf8")) : undefined;
const catalog = (name:string) => JSON.parse(pack.read("catalog:" + name).toString("utf8"));
const spells = catalog("spells"), items = catalog("items");
if (spells.source.buildKey !== pack.build.buildKey) throw Error("Wrong spell catalog");

type Counts = Record<string,number>;
const add = (counts:Counts, name:string) => counts[name] = (counts[name] ?? 0) + 1;
const top = (counts:Counts) => Object.entries(counts).sort((a,b) => b[1]-a[1]);
type Audit = { name:string; events:Counts; stages:Record<string,Counts>; intervals:Counts; files:Counts };
const bySpell: Record<number,Audit> = {};
function spell(id:number): Audit {
  return bySpell[id] ??= {name:spells.spells[id]?.name ?? "", events:{}, stages:{}, intervals:{}, files:{}};
}
function inspect(file:number) {
  const key = "model:id:" + file;
  if (!pack.has(key)) return {status:"missing", clips:{} as Record<number,number>,
    particles:0,ribbons:0,ready:0,trails:0,particleClips:[] as number[],ribbonClips:[] as number[]};
  const bytes = pack.read(key);
  const particles = bytes.readUInt32LE(0x13c), ribbons = bytes.readUInt32LE(0x134);
  const fx = particles ? readParticles(bytes) : undefined;
  const ready = fx?.keys.every(k=>pack.has(k)) ? fx.count : 0;
  const strips = ribbons ? readRibbons(bytes) : undefined;
  const trails = strips?.keys.every(k=>pack.has(k)) ? strips.count : 0;
  const clips = Object.fromEntries(readTimeline(bytes).sequences.filter(s=>!s.variation).map(s=>[s.id,s.duration]));
  const active=(effect:typeof fx|typeof strips)=>Object.keys(clips).map(Number).filter(id=>effect?.supports(id));
  const features={clips,particles,ribbons,ready,trails,particleClips:active(fx),ribbonClips:active(strips)};
  try {
    const model = readModel(bytes), draws = modelDraws(model,{});
    const status = !draws.length ? particles || ribbons ? "emitters only" : "no draws" :
      draws.length !== model.batches.length ? "unresolved texture" :
      draws.some(d=>d.keys.some(k=>!pack.has(k))) ? "missing texture" :
      draws.some(d=>!supportsBatch(d.batch)) ? "unsupported shader" : "mesh";
    return { status, ...features };
  } catch {
    return {status:"unsupported mesh", ...features};
  }
}
const files: Record<number,ReturnType<typeof inspect>> = {};
const asset = (file:number) => files[file] ??= inspect(file);
const stages: Record<string,Counts> = {}, intervals: Counts = {}, events: Counts = {};
function decision(id:number, stage:string, reason:string, file?:number) {
  const entry = spell(id);
  add(entry.stages[stage] ??= {}, reason);
  add(stages[stage] ??= {}, reason);
  if (file) { asset(file); add(entry.files, String(file)); }
}
const raid = indexRaid(raw);
const chapters = values.fight ? [Number(values.fight)] : raid.chapters.map(c=>c.id);
const segments = [];
for (const fight of chapters) {
  const input = raid.source(fight);
  const pull = readPull(input, fight);
  const counts: Counts = {}, results: Counts = {};
  for (const e of input.events) {
    if (typeof e.timestamp!=="number" || e.timestamp < pull.startTime || e.timestamp > pull.startTime+pull.duration) continue;
    const id = e.abilityGameID ?? (e.ability as {guid?:number}|null)?.guid;
    if (typeof id!=="number" || !Number.isSafeInteger(id) || id<=0) continue;
    const event = e.type + (e.tick ? " tick" : "");
    add(spell(id).events, event); add(events, event); add(counts, event);
  }
  const list = readVisuals(input, pull, spells, (file,anim=0)=>asset(file).clips?.[anim], {items, motion, decision});
  for (const v of list) {
    const a = asset(v.fileDataID);
    const status = (a.particles || a.ribbons) && a.status==="mesh" ? "mesh + emitters" : a.status;
    for (const summary of [spell(v.spell).intervals, intervals, results]) {
      add(summary,status);
      const particles = a.ready && a.particleClips?.includes(v.animation ?? 0);
      const ribbons = a.trails && a.ribbonClips?.includes(v.animation ?? 0);
      if (a.status==="mesh" || particles || ribbons) add(summary,"available model component");
      if (particles) add(summary,"active particle clip");
      if (ribbons) add(summary,"active ribbon clip");
      if (a.particles && (a.ready ?? 0)<a.particles) add(summary,"partial or absent particle support");
      if (a.ribbons && (a.trails ?? 0)<a.ribbons) add(summary,"partial or absent ribbon support");
      if (v.missile) add(summary,"missiles");
    }
  }
  segments.push({fight, events:counts, intervals:results});
}
// Include unresolved scenery in the same source-file queue. Keep counts
// separate so a missing world emitter never inflates spell intervals.
let world;
if (values.map!==undefined) {
  const map=Number(values.map);
  if (!Number.isSafeInteger(map) || map<0) throw Error("Invalid --map ID");
  const {doodads}=worldGeometry(pack.read,map);
  const missing:Counts={};
  for (const {fileDataID} of doodads) if (!pack.has("model:id:"+fileDataID)) {
    asset(fileDataID);
    add(missing,String(fileDataID));
  }
  world={map,placements:doodads.length,missing};
}
const summary = {build:pack.build.version, segments:segments.length, abilities:Object.keys(bySpell).length, events, world,
  files:Object.keys(files).length, assetTypes:Object.values(files).reduce((out:Counts,a)=>{ add(out,a.status); return out; },{}),
  stages, intervals};
console.log(JSON.stringify(summary,null,2));
for (const [stage,counts] of Object.entries(stages)) {
  for (const [reason,n] of top(counts)) {
    if (reason==="scheduled" || n<50) continue;
    const worst = top(Object.fromEntries(Object.entries(bySpell).map(([k,s])=>[k,s.stages[stage]?.[reason]??0])));
    console.log(stage,reason,n,worst.slice(0,5).filter(([,n])=>n).map(([k,n])=>k+" "+bySpell[+k].name+" ×"+n).join(", "));
  }
}
if (values.output) writeFileSync(values.output, JSON.stringify({summary,segments,bySpell,files},null,2)+"\n");
