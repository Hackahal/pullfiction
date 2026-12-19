// node tools/check-boss-spells.ts --pack PACK --log REPORT.json [--fight ID]
//   [--supplement PACK] [--references FILE] [--observations FILE] [--transforms FILE]
//   [--details FILE] [--output audit.json]
// Counts NPC-sourced events in encounter chapters. Raw events, scheduling
// decisions and resulting clips are separate denominators. No player names,
// report IDs, or external services. Position and socket checks sample clip
// onset, not full visibility, ground support, or occlusion.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openPack } from "./pack.ts";
import { withSupplement } from "./spell-supplement.ts";
import { indexRaid } from "../src/raid.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import type { Beam } from "../src/beam-events.ts";
import { readCues } from "../src/cues.ts";
import { displayAt, resolveAppearances } from "../src/appearance.ts";
import { compileTrack } from "../src/track.ts";
import { readTimeline } from "../src/animation.ts";
import { readModel } from "../src/model.ts";
import { modelDraws, modelKey } from "../src/model-assets.ts";
import { supportsBatch } from "../src/skin.ts";
import { readParticles } from "../src/particles.ts";
import { readRibbons } from "../src/ribbons.ts";

const {values}=parseArgs({options:{
  pack:{type:"string"},log:{type:"string"},supplement:{type:"string"},fight:{type:"string"},
  references:{type:"string"},observations:{type:"string"},details:{type:"string"},
  motion:{type:"string"},transforms:{type:"string"},output:{type:"string"},
}});
if (!values.pack || !values.log) throw Error("Supply --pack DIR --log REPORT.json");
const pack=withSupplement(openPack(values.pack),values.supplement);
const json=(path?:string)=>path ? JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,"")) : undefined;
const catalog=(name:string)=>JSON.parse(pack.read("catalog:"+name).toString("utf8"));
const spells=catalog("spells"),motion=json(values.motion);
if(spells.source.buildKey!==pack.build.buildKey) throw Error("Mismatched spell catalog");
const inputs={creatures:catalog("creatures"),characters:catalog("characters"),
  references:json(values.references) ?? {...pack.build,entries:{}},observations:json(values.observations),
  transforms:json(values.transforms),details:json(values.details)};
const input=json(values.log),raw=input.replay ?? input,raid=indexRaid(raw);
type Counts=Record<string,number>;
function add(c:Counts,k:string,n=1) { c[k]=(c[k]??0)+n; }
const key=(a:{id:number;instance:number})=>a.id+":"+a.instance;
const actor=(id:unknown,i:unknown)=>String(id)+":"+(typeof i==="number" && i>0 ? i : 1);

function inspect(file:number) {
  const name=modelKey({fileDataID:file});
  if (!pack.has(name)) return;
  const bytes=pack.read(name), timeline=readTimeline(bytes);
  const clips=Object.fromEntries(timeline.sequences.filter(s=>!s.variation && s.duration).map(s=>[s.id,s.duration]));
  const slots=new Set<number>([-1]), base=timeline.table(0x10c,2);
  for(let i=0;i<timeline.u(0x10c);i++) if(timeline.h(base+2*i)<timeline.u(0x104)) slots.add(i);
  return {clips,slots};
}
const records=new Map<number,ReturnType<typeof inspect>>();
function model(file:number) {
  if(!records.has(file)) records.set(file,inspect(file));
  return records.get(file);
}
function inspectFx(file:number) {
  const name=modelKey({fileDataID:file});
  if(!pack.has(name)) return {missing:true};
  const bytes=pack.read(name), mesh=readModel(bytes), draws=modelDraws(mesh,{});
  const shaders=[...new Set(draws.filter(d=>!supportsBatch(d.batch)).map(d=>d.batch.shader))];
  const unbound=mesh.batches.length-draws.length;
  const missingTextures=draws.flatMap(d=>d.keys).filter(k=>!pack.has(k));
  const particles=bytes.readUInt32LE(0x13c), ribbons=bytes.readUInt32LE(0x134);
  const sprites=particles ? readParticles(bytes) : undefined, trails=ribbons ? readRibbons(bytes) : undefined;
  const clips=Object.keys(model(file)!.clips).map(Number);
  const supported=(fx:typeof sprites|typeof trails)=>fx?.count && fx.keys.every(k=>pack.has(k)) ?
    clips.filter(i=>fx.supports(i)) : [];
  return {mesh:!!draws.length && !unbound && !shaders.length && !missingTextures.length,
    shaders,unbound,missingTextures,particles,particleCount:sprites?.count??0,particleClips:supported(sprites),
    ribbons,ribbonCount:trails?.count??0,ribbonClips:supported(trails)};
}
const assets:Record<number,ReturnType<typeof inspectFx>>={};
function entry(id:number) {
  const info=spells.spells[id];
  const refs=(info?.visuals??[]).filter((v:any)=>v.difficulty===0 && !v.conditions?.some(Boolean));
  const visual=refs.length===1 ? refs[0].id : undefined;
  const data=spells.visuals[visual];
  const authored=(data?.events??[]).map((e:any)=>{
    const kit=spells.kits[e.kit];
    return {start:e.start,end:e.end,target:e.target,kit:e.kit,
      models:kit?.effects?.map((p:any)=>({id:p.id,file:spells.effects[p.effect]?.fileDataID,
        slot:p.attachment,positioner:p.positioner,delay:p.delay,flags:p.flags})),
      procedures:kit?.proceduralEffects?.map((p:any)=>p.type),
      animations:kit?.animations?.map((a:any)=>[a.InitialAnimID,a.LoopAnimID,a.AnimKitID])};
  });
  return {id,name:info?.name??"",visual,authored,motions:data?.missiles?.map((m:any)=>m.motion),
    sources:{} as Counts,events:{} as Counts,decisions:{} as Counts,intervals:{} as Counts,
    animations:{} as Counts,models:{} as Counts};
}
type Summary=ReturnType<typeof entry>;
const definitions:Record<number,Pick<Summary,"name"|"visual"|"authored"|"motions">>={};
const results=[];
for(const fight of raid.chapters) {
  if(values.fight!==undefined ? fight.id!==Number(values.fight) : fight.kind==="Trash") continue;
  const source=raid.source(fight.id),pull=readPull(source,fight.id);
  const units=new Map(pull.units.filter(u=>u.type==="NPC" && u.entry>0).map(u=>[key(u),u]));
  const poses=new Map(pull.units.map(u=>[key(u),compileTrack(u.track,u.type!=="Player")]));
  const hosts=new Map(resolveAppearances(source,pull,inputs).map(a=>[key(a),a]));
  function body(k:string,t:number) {
    const host=hosts.get(k), display=host && displayAt(host,t);
    return display?.alpha ? model(display.classicFileDataID??display.fileDataID) : undefined;
  }
  const bySpell: Record<number,Omit<Summary,"name"|"visual"|"authored"|"motions">>={};
  function stats(id:number) {
    if(!bySpell[id]) {
      const {name,visual,authored,motions,...counters}=entry(id);
      definitions[id]={name,visual,authored,motions};
      bySpell[id]=counters;
    }
    return bySpell[id];
  }
  const events=source.events.filter(e=>{
    const unit=units.get(actor(e.sourceID,e.sourceInstance)), id=e.abilityGameID ??
      (e.ability as {guid?:number}|null)?.guid;
    if(e.fake || e.isFake) return false;
    if(!unit || typeof id!=="number" || id<=1) return ["interrupt","death","instakill"].includes(String(e.type));
    const s=stats(id);
    add(s.sources,unit.role+" "+unit.entry+(unit.track.samples.length?"":" unpositioned"));
    add(s.events,String(e.type)+(e.tick?" tick":""));
    if(e.type==="cast" && !(Number(e.targetID)>0)) add(s.events,"cast without unit target");
    return true;
  });
  const selected={...source,events},beams:Beam[]=[];
  const intervals=readVisuals(selected,pull,spells,(file,clip=0)=>model(file)?.clips[clip],{
    beams,motion, decision(id,stage,reason,file){
      const s=stats(id);
      add(s.decisions,stage+" / "+reason);
      if(file) {add(s.models,String(file)); assets[file]??=inspectFx(file);}
    },
  });
  for (const cue of readCues(selected,pull,spells)) {
    if (cue.kind!=="cast" && cue.kind!=="begin") continue;
    const c=stats(cue.spell).animations, rig=body(key(cue),cue.t);
    const ids=[...cue.initial??[],...cue.animations];
    add(c,cue.kind+" / "+(!ids.length?"no mapped animation":!rig?"no NPC model":
      ids.some(id=>rig.clips[id])?"clip present":"missing clip"));
  }
  function host(c:Counts,k:string,slot:number,t:number) {
    if(poses.get(k)?.(t).kind==="unknown" || !poses.has(k)) { add(c,"unknown endpoint position"); return; }
    if(!units.has(k)) return; // player sockets require the separate full body resolver
    const rig=body(k,t);
    if(!rig) add(c,"unknown NPC display");
    else if(!rig.slots.has(slot)) add(c,"missing NPC socket "+slot);
  }
  for(const v of intervals) {
    const c=stats(v.spell).intervals, a=assets[v.fileDataID]??=inspectFx(v.fileDataID);
    add(c,"models");
    if(a.mesh || a.particleClips?.includes(v.animation??0) || a.ribbonClips?.includes(v.animation??0)) add(c,"asset available");
    else add(c,"asset unavailable");
    host(c,key(v),v.attachment,v.start);
    if(v.missile) {
      add(c,"missiles");
      if (!v.missile.point) host(c,key(v.missile),v.missile.attachment,v.end);
    }
  }
  for(const b of beams) {
    const c=stats(b.spell).intervals;
    add(c,pack.has(b.texture)?"beams":"missing beam texture");
    host(c,b.from,22,b.start);
    host(c,b.to,b.attachment,b.start);
  }
  const summary:Counts={};
  for(const s of Object.values(bySpell)) {
    add(summary,"casts",s.events.cast??0);
    for(const [k,n] of Object.entries(s.intervals)) add(summary,k,n);
  }
  results.push({fight:fight.id,kind:fight.kind,title:fight.title,summary,bySpell});
  console.log(fight.id,fight.title,JSON.stringify(summary));
}
if(!results.length) throw Error("No matching encounter chapters");
if(values.output) writeFileSync(values.output,JSON.stringify({build:pack.build,revision:pack.revision,
  definitions,assets,results},null,2)+"\n");
