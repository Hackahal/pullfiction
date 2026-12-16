import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {reportSpecs,talentSpec,talentArt,specArt,type SpecArt} from "../src/library-identity.ts";
import { guildIndex } from "../src/guilds.ts";
import {createHash} from "node:crypto";
import { dirname, join } from "node:path";
import { compile, serve, type Routes } from "./serve.ts";
import { imported, finishImport, readImport } from "./run-import.ts";
import { parseArgs } from "node:util";
import { openPack } from "./pack.ts";
import { withSupplement } from "./spell-supplement.ts";
import { referenceClocks } from "./reference-clocks.ts";
import { buildHud } from "../src/hud-data.ts";
import { reportSpellArt } from "./report-spells.ts";
import { ability,pullEvidence } from "../src/evidence.ts";
import { itemCatalog,snapshotBuffs,type Catalog } from "../src/consumables.ts";
import { gzipSync } from "node:zlib";
import { iconPNG } from "./hud-icon.ts";
import { inspectionIndex } from "./inspect-data.ts";
import { reportCooldowns } from "../src/report-cooldowns.ts";
import {collectArena} from "./plan-arenas.ts";
import type {PlanArena} from "../src/plan-arena.ts";
import { portrait } from "./portrait.ts";
import { engagements, type Engagement } from "../src/engagements.ts";
import { logFields } from "./log-fields.ts";
import { fieldAudit } from "./field-audit.ts";
import { inspectModels } from "./model-fields.ts";
import { missileAudit } from "./missile-audit.ts";
import { auraAudit } from "./aura-audit.ts";
import { groundAudit } from "./ground-audit.ts";
import { actorAudit } from "./actor-audit.ts";
import { animationAudit } from "./animation-audit.ts";
import { eventLedger } from "./event-ledger.ts";
import { battalionAudit } from "./battalion-audit.ts";
import { strictFailure, issues, type Integrity, type Coverage } from "./strict.ts";
import { expectedSpells } from "./expected-spells.ts";
import { spellAudit } from "./spell-audit.ts";
import { verify } from "./verify.ts";
import { stageGround, stageSelector } from "../src/stage.ts";
import { worldFiles } from "./world-files.ts";
import { supportsBatch } from "../src/skin.ts";
import { readParticles } from "../src/particles.ts";
import { readRibbons } from "../src/ribbons.ts";
import { indexRaid, reportRoles, type Chapter } from "../src/raid.ts";
import { readPull } from "../src/log.ts";
import { type Scene } from "../src/scene.ts";

import { resolveAppearances } from "../src/appearance.ts";
import { stationarySummons } from "../src/stationary.ts";
import { modelKey, modelDraws } from "../src/model-assets.ts";
import { readModel, type Model } from "../src/model.ts";
import { readBlp } from "../src/blp.ts";
import { readCues } from "../src/cues.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { readTimeline } from "../src/animation.ts";
import { readRoster } from "../src/roster.ts";
import { players, characterSurfaces } from "../src/players.ts";
import { readRgba } from "../src/rgba.ts";
import { readMotionEvents } from "../src/motion-events.ts";
import {lavaHits} from "../src/onyxia.ts";
import { readShapeshifts } from "../src/shapeshift.ts";
import { shadowTexture } from "../src/shadows.ts";

const { values } = parseArgs({ options: {
  pack: { type: "string" }, log: { type: "string" }, fight: { type: "string" }, "save-arenas":{type:"string"},
  references: { type: "string" }, observations: { type: "string" }, transforms: { type: "string" },
  details: { type: "string" }, races: { type: "string" }, bodies: { type: "string" },
  motion: {type:"string"}, shapeshift: {type:"string"}, supplement: {type:"string"}, inspection:{type:"string"},
  port: { type: "string", default: "8097" }, check: { type: "boolean" }, raid: { type: "boolean" }, audit: { type: "boolean" },
  dev: { type:"boolean" }, watch:{type:"boolean"}, hud:{type:"boolean"}, "field-test":{type:"string"}, "spell-test":{type:"string"}, spell:{type:"string"},
} });
if (!values.pack || !values.log) throw Error("Supply --pack DIRECTORY --log EXPORT.json [--fight ID]");
const strictPath=values["spell-test"], focus=values.spell===undefined ? undefined : Number(values.spell);
if (focus!==undefined && (!strictPath || !Number.isSafeInteger(focus) || focus<=0))
  throw Error("Use --spell ID with --spell-test OUTPUT.json");
const fieldPath=values["field-test"];
if (fieldPath && (strictPath || values.dev || values.check)) throw Error("Run --field-test separately so verification code cannot count as a consumer");
if (strictPath || fieldPath) values.audit=true;
const fields=fieldPath ? fieldAudit() : undefined;
function watch<T>(name:string,value:T):T { return fields ? fields.watch(name,value) : value; }
const strict=!!(values.dev || strictPath);
const results:Coverage[]=[];
const checks:Record<number,Record<string,{checked:number;issues:number}>>={};
const integrity:Record<number,Integrity>={};
const validate=new Map<string,()=>string|undefined>();
const pack = withSupplement(openPack(values.pack), values.supplement, !!imported);
const json = (path?: string) => path ? JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) : undefined;
const input = imported ? readImport(imported,map=>pack.has("map:"+map)) : json(values.log);
const original=input.replay ?? input;
const listfile=join(dirname(values.pack),"verified-listfile.csv");
const logArt=reportSpellArt(values.hud?original.abilities:undefined,
  values.hud&&existsSync(listfile)?readFileSync(listfile,"utf8"):"");
const guildPath=values.log+".guilds.json";
const guilds=values.hud?guildIndex(original,!imported&&existsSync(guildPath)?json(guildPath):undefined):undefined;
const reads=fields ? logFields(original) : undefined;
const {events:ignoredEvents,rosterEvents:derivedRoster,...metadata}=original;
const reportData=watch("report",metadata);
// Track chapter discovery without giving the metadata spread in raid.source
// credit for every top-level key. The roster is derived from the same events.
const raid=indexRaid(reads ? {...reads.instrumented as object,fight:reportData.fight} : original);
const section=imported?.kind==="forever-run"&&input.section ? new Set<number>(input.section) : undefined;
const wanted = values.fight===undefined ? raid.chapters.find(c=>!section||section.has(c.id))?.id : Number(values.fight);
const chapters = values.raid ? raid.chapters.filter(c=>!section||section.has(c.id)) : raid.chapters.filter(c=>c.id===wanted);
if (wanted===undefined || !chapters.length || !chapters.some(c=>c.id===wanted)) throw Error("Unknown starting fight");
const creatures = watch("creatures",JSON.parse(pack.read("catalog:creatures").toString("utf8")));
const spells = watch("spells",JSON.parse(pack.read("catalog:spells").toString("utf8")));
if (spells.source?.buildKey !== pack.build.buildKey) throw Error("Mismatched spell catalog");
if (creatures.source?.buildKey !== pack.build.buildKey) throw Error("Mismatched creature catalog");
const characters = watch("characters",JSON.parse(pack.read("catalog:characters").toString("utf8")));
const items = watch("items",JSON.parse(pack.read("catalog:items").toString("utf8")));
if (items.source?.buildKey !== pack.build.buildKey) throw Error("Mismatched item catalog");

const extras = watch("extra",{
  races:json(values.races), bodies:json(values.bodies), motion:json(values.motion),
  shapeshift:json(values.shapeshift), references:json(values.references),
  observations:json(values.observations), details:json(values.details), transforms:json(values.transforms),
});

const selectors = new Map<number,ReturnType<typeof stageSelector>>();
const history = new Map<number,ReturnType<ReturnType<typeof stageSelector>>>();
const assets = new Map<string,Buffer>();
const models = new Map<string,Model>();
const maps = new Map<number,ReturnType<typeof worldFiles>>();
const timings = new Map<number,ReturnType<typeof readTimeline>["sequences"]>();
const verified = new Set<string>();
const particles = new Map<number,ReturnType<typeof readParticles>>();
const ribbons = new Map<number,ReturnType<typeof readRibbons>>();
const routes:Routes = new Map();
function cached(key:string) {
  let bytes=assets.get(key);
  if (!bytes) {
    bytes=pack.read(key);
    assets.set(key,bytes);
  }
  return bytes;
}
function duration(id:number, animation=0) {
  const key=modelKey({fileDataID:id});
  if (!pack.has(key)) return;
  const clips=timings.get(id) ?? readTimeline(cached(key)).sequences;
  timings.set(id,clips);
  return clips.find(c=>c.id===animation && !c.variation)?.duration;
}

let currentRoster:ReturnType<typeof readRoster>|undefined;
function prepare(chapter:Chapter, report:Record<string,unknown>) {
  currentRoster=undefined;
  const source=raid.source(chapter.id);
  const raw=fields ? new Proxy(source,{get(target,key,receiver){
    return typeof key==="string" && Object.hasOwn(reportData,key) ? reportData[key] : Reflect.get(target,key,receiver);
  }}) : source;
  const pull=readPull(raw,chapter.id);
  const audit:Integrity|undefined=strict ? integrity[chapter.id]={
    events:eventLedger(raw,pull),actors:[],animations:[],resources:[]
  } : undefined;
  const map=pull.map;
  if (!map || !Number.isSafeInteger(map)) throw Error("Missing client map identity");
  const points=[...pull.players.values()].flatMap(player=>player.samples);
  if (!pull.duration || points.length<2) {
    chapter.reason="No continuous player track";
    return;
  }
  // Reuse a world already served by the host. A different raid loads its own
  // terrain on demand. Strict validation always runs the world audit.
  if (!maps.has(map) && (strict || !imported?.shared.has("/world/"+map)))
    maps.set(map,worldFiles(map,cached,pack.has));
  const select=selectors.get(map) ?? stageSelector(pack.read,watch("map"+map,JSON.parse(pack.read("map:"+map).toString("utf8"))));
  selectors.set(map,select);
  const stage=select(pull, history.get(map));
  if (stage.supported) history.set(map,stage);
  const {floor,groups,objects,supported}=stage;
  const terrain=stage.terrain.map(tile=>tile.key);
  Object.assign(report,{map,samples:points.length,supported,ambiguous:stage.ambiguous,
    groups:groups.map(g=>g.placement.instance+":"+g.group),tiles:terrain.length});
  if (!supported) throw Error("No supported player positions on scene floor");
  const origin:[number,number,number]=groups[0]?.placement.origin ??
    [points[0].x,points[0].y,floor.vertices[0]?.[2] ?? 0];
  const appearances = resolveAppearances(raw, pull, {
    characters, details: extras.details,
    creatures, references: extras.references ?? { ...pack.build, entries: {} },
    observations: extras.observations, transforms: extras.transforms,
  });
  const atlases: Scene["atlases"] = {};
  if (values.bodies) {
    const roster = readRoster(raw, pull, extras.races, pack.build.buildKey);
    currentRoster=roster;
    const people = players(roster, extras.bodies, creatures, items, characters);
    characterSurfaces(appearances,extras.bodies,atlases);
    const positioned = [...roster].filter(([id])=>pull.players.get(id)?.samples.length).map(([,entry])=>entry);
    Object.assign(report, {playerBodies: people.appearances.length, gearIssues: people.gaps,
      playerIdentity: {
        positioned: positioned.length,
        reportRaces: positioned.filter(p=>p.raceSource==="report").length,
        racialCasts: positioned.filter(p=>p.raceSource==="spell").length,
        profileRaces: positioned.filter(p=>p.raceSource==="wcl").length,
        unknownRace: positioned.filter(p=>p.unknownRace).length,
        reportSexes: positioned.filter(p=>p.sexSource==="report").length,
        profileSexes: positioned.filter(p=>p.sexSource==="wcl").length,
        unknownSex: positioned.filter(p=>p.unknownSex).length,
      },
      fallbackRaces: people.appearances.flatMap(a=>a.base?.fallbackRace ?? [])});
    appearances.push(...people.appearances);
    Object.assign(atlases, people.atlases);
  }
  // An observed form can identify a player model even when race is unknown.
  const shifts = readShapeshifts(raw, pull, extras.shapeshift, creatures);
  for (const [id, forms] of shifts) {
    const player = appearances.find(a => a.id === id && a.instance === 1);
    if (player) player.forms = forms;
    else if (forms.length) appearances.push({ id, instance: 1, entry: 0, base: null, forms });
  }
  const files = new Set<string>(), textures = new Set<string>();
  if (pack.has(shadowTexture)) textures.add(shadowTexture);
  const missing = new Set<string>(), unsupported = new Set<number>();
  const resource=(key:string)=>{files.add(key); return cached(key);};
  function model(key:string) {
    const data=models.get(key) ?? readModel(cached(key));
    models.set(key,data);
    return data;
  }
  function bind(part:Parameters<typeof modelKey>[0] & Parameters<typeof modelDraws>[1], spellModel=false) {
    const key=modelKey(part);
    if (!pack.has(key)) {missing.add(key);return false;}
    const info=model(key), draws=modelDraws(info,part);
    if (audit && !spellModel) {
      const bytes=cached(key);
      if (bytes.readUInt32LE(0x13c)) audit.resources.push(key+" has unbound actor/prop particles");
      if (bytes.readUInt32LE(0x134)) audit.resources.push(key+" has unbound actor/prop ribbons");
      if (!draws.length) audit.resources.push(key+" has no drawable batches");
    }
    // Independent batches can use embedded textures even when another batch
    // requires an unavailable runtime binding. Strict checks still compare
    // every original batch index against actual submissions.
    if (!draws.length) return false;
    for (const {batch,keys} of draws) {
      if (!supportsBatch(batch)) {unsupported.add(batch.shader);return false;}
      for (const k of keys) if (!Object.hasOwn(atlases,k) && !pack.has(k)) {missing.add(k);return false;}
    }
    files.add(key);
    for (const draw of draws) for (const k of draw.keys) textures.add(k);
    return true;
  }
  for (const appearance of appearances) {
    for (const display of [appearance.base,...appearance.forms.map(f=>f.display)]) {
      if (!display || !display.alpha) continue;
      if (!bind(display)) {
        if (appearance.base===display) appearance.base=null;
        for (const form of appearance.forms) if (form.display===display) form.display=null;
        continue;
      }
      if (display.equipment) display.equipment=display.equipment.filter(item=>bind(item));
    }
  }
  const cues=readCues(raw,pull,spells,items);
  report.stationarySummons=stationarySummons(raw.events,pull,appearances,cues,spells,duration);
  const channels:NonNullable<Scene["beams"]>=[];
  const test=strict ? spellAudit(spells.spells,focus) : undefined;
  const intervals = readVisuals(raw,pull,spells,duration,{items,beams:channels,motion:extras.motion,
    height:pull.units.some(u=>u.entry===250079) ? stageGround(floor) : undefined,
    decision:test?.decision,trace:test?.trace});
  const hosts = new Set(appearances.filter(a=>a.base || a.forms.length).map(a=>a.id+":"+a.instance));
  const beams=channels.filter(b=>{
    if (!hosts.has(b.from) || !hosts.has(b.to)) return false;
    if (!pack.has(b.texture)) { missing.add(b.texture); return false; }
    textures.add(b.texture);
    return true;
  });
  const bound = intervals.filter(v=>v.ground || hosts.has(v.id+":"+v.instance));
  const effectMeshes = new Set<number>(), emitters = new Set<number>(), trails = new Set<number>();
  for (const fileDataID of new Set(bound.map(v=>v.fileDataID))) {
    const key=modelKey({fileDataID});
    if (bind({fileDataID},true)) effectMeshes.add(fileDataID);
    if (!pack.has(key)) continue;
    const bytes=cached(key);
    function bindEffect(fx:{count:number;keys:string[]}, models:Set<number>) {
      if (!fx.count || !fx.keys.every(k=>pack.has(k))) return;
      files.add(key);
      models.add(fileDataID);
      for (const k of fx.keys) textures.add(k);
    }
    if (bytes.readUInt32LE(0x13c)) {
      const fx=particles.get(fileDataID) ?? readParticles(bytes);
      particles.set(fileDataID,fx);
      bindEffect(fx,emitters);
    }
    if (bytes.readUInt32LE(0x134)) {
      const fx=ribbons.get(fileDataID) ?? readRibbons(bytes);
      ribbons.set(fileDataID,fx);
      bindEffect(fx,trails);
    }
  }
  const visuals=bound.filter(v=>effectMeshes.has(v.fileDataID) ||
    trails.has(v.fileDataID) && ribbons.get(v.fileDataID)?.supports(v.animation ?? 0) ||
    emitters.has(v.fileDataID) && particles.get(v.fileDataID)?.supports(v.animation ?? 0));
  const spellNames: Record<number,string> = {};
  if (values.hud) for (const e of raw.events) {
    const spell=e.abilityGameID;
    if (typeof spell==="number" && spells.spells[spell]?.name) spellNames[spell]=spells.spells[spell].name;
  }
  for (const {spell} of [...visuals,...beams,...appearances.flatMap(a=>a.forms)]) {
    const name=spells.spells[spell]?.name;
    if (name) spellNames[spell]=name;
  }
  const props=objects.filter(o=>bind(o));
  for (const atlas of Object.values(atlases)) for (const {fileDataID} of atlas.layers) {
    const key="read:id:"+fileDataID;
    if (!assets.has(key) && !pack.has(key) && values.bodies)
      assets.set(key,readFileSync(join(dirname(values.bodies),fileDataID+".blp")));
    textures.add(key);
  }
  for (const key of textures) if (!Object.hasOwn(atlases,key)) {
    // The host has already decoded and verified these immutable textures.
    // Refer to the same asset route without inflating the pack again.
    if(imported?.shared.has("/asset/"+encodeURIComponent(key))&&!strict){files.add(key);continue;}
    const bytes=resource(key);
    if (verified.has(key)) continue;
    if (bytes[8]===2) readBlp(bytes);
    else readRgba(bytes);
    verified.add(key);
  }
  const scene:Scene={
    strict:!!values.dev,
    title:pull.title,fight:pull.id,duration:pull.duration,version:pack.build.version,revision:pack.revision,
    map,floor,origin,groups,terrain,objects:props,particleModels:[...emitters],ribbonModels:[...trails],effectMeshes:[...effectMeshes],
    motion:Object.fromEntries(readMotionEvents(raw,pull,extras.motion,pack.build.buildKey)),
    lavaHits:map===249?lavaHits(raw.events,pull.startTime):undefined,
    units:pull.units.filter(u=>u.track.samples.length),resources:[...files],
    appearances,cues,visuals,beams,spellNames,atlases,
  };
  Object.assign(report,{units:scene.units.length,missing:[...missing],unsupported:[...unsupported],
    unresolved:[...new Set(appearances.filter(a=>a.entry && !a.base).map(a=>a.entry))],
    effects:intervals.length,renderable:visuals.length,meshes:effectMeshes.size,particles:emitters.size,ribbons:trails.size,
    missiles:visuals.filter(v=>v.missile).length,channels:channels.filter(b=>!b.lifeMs).length,
    bolts:channels.filter(b=>b.lifeMs).length,beams:beams.length,assets:files.size,
    forms:appearances.reduce((n,a)=>n+a.forms.length,0)});
  if (test && audit) {
    const validateScene=()=>{
      const scheduledScene={...scene,visuals:intervals};
      const clocks={battalion:battalionAudit(raw.events,pull.startTime,scene,cached),auras:auraAudit(raw,scheduledScene,spells),missiles:missileAudit(raw,scheduledScene,spells),
        ground:groundAudit(raw,pull,spells,extras.motion,scene.visuals)};
      for (const [type,check] of Object.entries(clocks)) {
        for (const issue of check.issues) test.decision(issue.spell,type,issue.reason,undefined,issue.at,issue.actor);
      }
      const result=test.run(raw,scene,key=>{
        if (!files.has(key)) throw Error("Unserved spell resource "+key);
        return cached(key);
      },expectedSpells(raw,pull,spells,items),[...intervals,...channels],id=>{
        const key=modelKey({fileDataID:id});
        if (!pack.has(key)) return {batches:0,failure:"missing model"};
        const parsed=model(key), draws=modelDraws(parsed,{});
        const shader=draws.find(d=>!supportsBatch(d.batch))?.batch.shader;
        const texture=draws.flatMap(d=>d.keys).find(k=>!pack.has(k));
        const bytes=cached(key);
        const fx=particles.get(id) ?? (bytes.readUInt32LE(0x13c) ? readParticles(bytes) : undefined);
        const strips=ribbons.get(id) ?? (bytes.readUInt32LE(0x134) ? readRibbons(bytes) : undefined);
        const absent=texture ?? [...fx?.keys ?? [],...strips?.keys ?? []].find(k=>!pack.has(k));
        return {batches:parsed.batches.length,particles:fx,ribbons:strips,
          failure:absent ? "missing "+absent : shader!==undefined ? "unsupported shader "+shader :
            draws.length!==parsed.batches.length ? "unresolved texture" : undefined};
      });
      audit.actors=actorAudit(scene);
      audit.animations=animationAudit(scene,cached);
      const resources=new Set(audit.resources);
      for (const key of missing) resources.add("Missing "+key);
      for (const shader of unsupported) resources.add("Unsupported shader "+shader);
      if (supported<points.length) resources.add((points.length-supported)+" ungrounded positions");
      if (raid.accounting.unassigned) resources.add(raid.accounting.unassigned+" unassigned report events");
      if (raid.accounting.ambiguous) resources.add(raid.accounting.ambiguous+" multiply assigned report events");
      if (!pack.has(shadowTexture)) resources.add("Missing "+shadowTexture);
      for (const [file,reason] of Object.entries(maps.get(map)!.report.gaps)) resources.add("Scenery "+file+" · "+reason);
      for (const id of maps.get(map)!.report.clutter.missingEffects) resources.add("Missing GroundEffectTexture "+id);
      for (const [name,n] of Object.entries(report.gearIssues ?? {})) if (n) resources.add("Gear "+name+" ×"+n);
      audit.resources=[...resources];
      if (strictPath) results.push(result);
      const {bySpell,...summary}=result;
      report.spellTest=summary;
      report.clocks=checks[chapter.id]=Object.fromEntries(Object.entries(clocks).map(([k,c])=>[k,{checked:c.checked,issues:c.issues.length}]));
      return strictFailure(result,audit);
    };
    if (strictPath || values.check || values.audit) {
      const message=validateScene();
      if (message && !strictPath) throw Error(message);
    } else validate.set("/chapter/"+chapter.id,validateScene);
  }
  return scene;
}

const portraits:Record<string,string>=Object.create(null);
const arenas=new Map<number,PlanArena>();
const inspectClient=json(values.inspection);
if(inspectClient&&(inspectClient.buildKey!==pack.build.buildKey||inspectClient.product!=="wowf"))
  throw Error("Inspection catalog does not match the client build");
const talents=values.hud&&pack.has("catalog:talents")?JSON.parse(pack.read("catalog:talents").toString("utf8")):undefined;
if(talents&&talents.source?.buildKey!==pack.build.buildKey)throw Error("Mismatched talent catalog");
function hudIcon(file?:number){
  if(!file)return;
  const key="read:id:"+file,url="/icon/"+file+".png";
  if(file>0 && !routes.has(url) && pack.has(key))
    routes.set(url,{type:"image/png",body:iconPNG(pack.read(key))});
  return routes.has(url)?file:undefined;
}
const inspect=values.hud?inspectionIndex(original,items,talents,spells.spells,inspectClient?.races??{},hudIcon,inspectClient?.talentLayout,inspectClient?.tooltips):undefined;
const consumables=values.hud&&inspectClient?.itemUses?itemCatalog(inspectClient.itemUses,extras.motion?.targets):undefined;
function hudSpell(id:number){
  const row=spells.spells[id];
  const logged=logArt.get(id);
  if(!row)return logged&&{name:logged.name,icon:hudIcon(logged.iconFile)};
  const periodicSpells:number[]=[];
  let areaCast:string|undefined,areaDamage:string|undefined;
  for(const effect of extras.motion?.targets?.[id]??[]){
    if(row.channel&&effect.effect===6&&effect.periodMs>0&&effect.trigger>0)periodicSpells.push(effect.trigger);
    // Both sides must carry a destination and an area selector. These
    // shape keys support a separately labelled inference, never an ID link.
    if(!row.name||!row.schoolMask||!effect.a||!effect.b)continue;
    const shape=[row.schoolMask,effect.a,effect.b].join("/");
    if(row.channel&&effect.effect===179&&effect.areaTrigger>0)areaCast=shape;
    if(!row.channel&&effect.effect===2)areaDamage=shape;
  }
  return {name:id===1?"Melee":row.name||logged?.name||"Spell "+id,icon:hudIcon(row.iconFile)??hudIcon(logged?.iconFile),cooldown:inspectClient?.cooldowns[id],
    dispelType:inspectClient?.dispelTypes?.[id],
    periodicSpells:periodicSpells.length?periodicSpells:undefined,areaCast,areaDamage,
    castMs:row.castMs,durationMs:row.durationMs,channel:row.channel===true||undefined};
}
let recoveryKey:string|undefined;
if(values.hud&&inspectClient?.cooldowns&&!values.check&&!values.audit){
  const history=reportCooldowns(original,raid.chapters,id=>inspectClient.cooldowns[id]?hudSpell(id):undefined);
  const body=gzipSync(JSON.stringify(history),{level:1});
  recoveryKey=createHash("sha256").update(body).digest("hex");
  routes.set("/cooldowns/"+recoveryKey,{type:"application/json",encoding:"gzip",body});
}
const enemies:Engagement[]=[];
const recordedSpecs=reportSpecs(original.playerDetails);
let specIcons:SpecArt|undefined;
const performanceRows:Record<number,import("../src/library-data.ts").Score[]>={};
let failed=0;
for (const chapter of chapters) {
  const report:Record<string,unknown>={chapter:chapter.id};
  const spans=values.hud?engagements(raid.source(chapter.id),chapter):[];
  enemies.push(...spans);
  try {
    const scene=prepare(chapter,report);
    if (!scene && strict && !strictPath && (chapter.id===wanted || values.check || values.audit))
      throw Error("Strict mode stopped fight "+chapter.id+" · "+chapter.reason);
    if (scene && values.check) {
      report.check=verify(scene,key=>{
        if (!assets.has(key)) throw Error("Unserved resource "+key);
        return assets.get(key)!;
      }, values.raid ? 1000 : 50);
    }
    if (scene && !values.audit && !values.check) {
      routes.set("/chapter/"+chapter.id,{type:"application/json",body:Buffer.from(JSON.stringify(scene))});
      for(const actor of spans){
        const key=String(actor.id);
        if(portraits[key])continue;
        const display=scene.appearances.find(a=>a.id===actor.id && a.instance===actor.instance)?.base;
        if(display){
          try{portraits[key]=portrait(display,cached);}
          catch(error){console.warn("Portrait unavailable",actor.name,String(error));}
        }
      }
      if (values.hud){
        const raw=raid.source(chapter.id);
        const evidence=pullEvidence(raw,chapter);
        const stats=buildHud(raw,chapter,hudSpell,evidence,spans,guilds);
        evidence.inspection=inspect!(chapter,stats,scene,currentRoster);
        evidence.inspection.recoveryKey=recoveryKey;
        const links:Catalog={};
        for(const e of evidence.events){
          if(!e.sourceID||!evidence.players[e.sourceID])continue;
          if(e.type==="cast"){
            const id=ability(e);
            if(consumables?.[id])links[id]=consumables[id];
          }else if(e.type==="combatantinfo"){
            for(const {spell:id} of snapshotBuffs(e)??[]){
              stats.combat.spells[id]??=hudSpell(id)??{name:"Spell "+id};
              if(consumables?.[id])links[id]=consumables[id];
            }
          }
        }
        if(consumables)evidence.inspection.consumables=links;
        for(const actor of stats.actors){
          const unit=scene.units.find(u=>u.type==="Player"&&u.id===actor.id);
          if(unit)actor.deaths=unit.deaths?.map(d=>d.start)??[];
        }
        if(evidence.inspection.branches)specIcons??=talentArt(evidence.inspection.branches,hudIcon(spells.spells[5487]?.iconFile));
        for(const actor of stats.actors){
          const spec=talentSpec(evidence.inspection,actor.id,actor.role,chapter.start)??recordedSpecs.get(actor.id);
          actor.spec=specArt(specIcons,actor.role,spec);
        }
        if(!imported)performanceRows[chapter.id]=stats.actors.map(actor=>({
          spec:recordedSpecs.get(actor.id)??talentSpec(evidence.inspection,actor.id,actor.role,chapter.start),
          id:actor.id,name:actor.name,role:actor.role,damage:actor.damage.at(-1)?.[1]??0,
          healing:actor.healing.at(-1)?.[1]??0,taken:actor.taken.at(-1)?.[1]??0,
          deaths:actor.deaths.length,interrupts:actor.interrupts.at(-1)?.[1]??0,dispels:actor.dispels.at(-1)?.[1]??0
        }));
        routes.set("/evidence/"+chapter.id,{type:"application/json",encoding:"gzip",
          body:gzipSync(JSON.stringify(evidence),{level:1})});
        routes.set("/hud/"+chapter.id,{type:"application/json",body:Buffer.from(JSON.stringify(stats))});
        collectArena(arenas,pack.build.buildKey,chapter,scene,stats,{chapters,initial:wanted,engagements:spans},cached);
      }
      for (const key of scene.resources){
        const path="/asset/"+encodeURIComponent(key);
        if(!imported?.shared.has(path))routes.set(path,{type:"application/octet-stream",body:cached(key)});
      }
    }
  } catch (error) {
    if (!values.raid || values.dev && !strictPath) throw error;
    chapter.reason=error instanceof Error ? error.message : "Could not load chapter";
    failed++;
  }
  console.log(JSON.stringify({...report,reason:chapter.reason}));
}
console.log(JSON.stringify({version:pack.build.version,chapters:chapters.length,failed,
  playable:chapters.filter(c=>!c.reason).length,assetsMB:[...assets.values()].reduce((s,b)=>s+b.length,0)/1e6}));
for (const [map,{world,blocks,emitters,report}] of maps) {
  console.log(JSON.stringify({map,...report}));
  if (values.check || values.audit || imported?.shared.has("/world/"+map)) continue;
  const path="/world/"+map;
  routes.set(path,{type:"application/json",body:Buffer.from(JSON.stringify({world,blocks,emitters}))});
  blocks.forEach((list,i)=>routes.set(path+"/"+i,{
    type:"application/octet-stream",body:Buffer.concat(list.map(([key])=>cached(key))),
  }));
}
if (fieldPath && reads && fields) {
  const events=reads.summary();
  const catalogs=fields.summarize();
  const binary=inspectModels(assets);
  const summarize=(rows:{present:number;read:number;reached?:number}[])=>({
    paths:rows.length,present:rows.reduce((s,r)=>s+r.present,0),
    untouched:rows.filter(r=>!r.read && (r.reached ?? r.present)>0).length,
    partial:rows.filter(r=>r.read>0 && r.read<(r.reached ?? r.present)).length,
    outside:rows.filter(r=>r.reached===0).length,
  });
  const summary={build:pack.build.version,report:raid.accounting,chapters:chapters.length,failed,
    events:summarize(events),catalogs:summarize(catalogs),models:binary.models,
    modelFields:summarize(binary.fields),decoderErrors:binary.problems.filter(p=>p.error).length};
  const notes=["Event examples are absolute timestamps. Catalog examples are numeric keys. Model examples are file IDs.",
    "Read includes property copies and validation. It does not imply use in rendering.",
    "Catalog present counts include unrelated numeric records. Reached excludes records outside the selected replay.",
    "PFM1 read counts are records with at least one scalar access through the model decoder during setup. Decoding is separate from draw and animation probes."];
  writeFileSync(fieldPath,JSON.stringify({summary,notes,events,catalogs,binary},null,2)+"\n");
  console.log(JSON.stringify({fieldTest:summary,output:fieldPath}));
  if (summary.decoderErrors || raid.accounting.unassigned || raid.accounting.ambiguous ||
      [summary.events,summary.catalogs,summary.modelFields].some(s=>s.untouched || s.partial)) process.exitCode=1;
}
if (strictPath) {
  const skipped=chapters.filter(c=>c.reason).map(({id,reason})=>({id,reason}));
  const ids=new Set<string>(), gaps=new Set<string>(), triggered=new Set<string>();
  const causes:Record<string,number>={};
  let scheduled=0,submitted=0,complete=0,frames=0;
  for (const chapter of results) {
    scheduled+=chapter.scheduled;
    submitted+=chapter.submitted;
    complete+=chapter.complete;
    frames+=chapter.frames;
    for (const [id,s] of Object.entries(chapter.bySpell)) {
      ids.add(id);
      if (s.scheduled || s.expectedRows) triggered.add(id);
      if (s.issues.length) gaps.add(id);
      for (const i of s.issues) causes[i.reason]=(causes[i.reason] ?? 0)+i.count;
    }
  }
  const records=Object.values(integrity).reduce((s,c)=>s+c.events.total,0);
  const unhandled=Object.values(integrity).reduce((s,c)=>s+c.events.unhandled,0);
  const integrityIssues=Object.values(integrity).reduce((s,c)=>s+issues(c),0);
  const summary={build:pack.build.version,tested:results.length,skipped,frames,abilities:ids.size,
    records,unhandled,integrityIssues,report:raid.accounting,
    verified:[...triggered].filter(id=>!gaps.has(id)).length,withIssues:gaps.size,scheduled,submitted,complete};
  const reasons=Object.fromEntries(Object.entries(causes).sort((a,b)=>b[1]-a[1]));
  writeFileSync(strictPath,JSON.stringify({summary,reasons,integrity,checks,results},null,2)+"\n");
  console.log(JSON.stringify({spellTest:summary,output:strictPath}));
  if (!ids.size || gaps.size || skipped.length || focus===undefined && integrityIssues) {
    console.error("Spell coverage incomplete",Object.entries(reasons).slice(0,8));
    process.exitCode=1;
  }
}
pack.release();
if (values.check || values.audit) {
  if (failed) process.exitCode=1;
} else {
  const initial=chapters.find(c=>c.id===wanted && !c.reason) ?? (!strict && (chapters.find(c=>!c.reason) ?? (section && chapters[0])));
  if (!initial) throw Error(chapters[0]?.reason ?? "No chapters are playable");
  if (!imported) {
    const bundle=await compile();
    routes.set("/",{type:"text/html",body:readFileSync("index.html")});
    if (!strict) {
      const references=referenceClocks(input.replay ?? input).filter(p=>chapters.some(c=>c.id===p.fight));
      if (references.length) {
        routes.set("/reference",routes.get("/")!);
        routes.set("/reference.json",{type:"application/json",body:Buffer.from(JSON.stringify(references))});
      }
    }
    routes.set("/app.js",{type:"text/javascript",body:bundle.outputFiles[0].contents});
    routes.set("/combat-worker.js",{type:"text/javascript",body:(await compile("src/combat-worker.ts")).outputFiles[0].contents});
    routes.set("/chapter-worker.js",{type:"text/javascript",body:(await compile("src/chapter-worker.ts")).outputFiles[0].contents});
    if(values.hud)routes.set("/comparison-worker.js",{type:"text/javascript",body:(await compile("src/comparison-worker.ts")).outputFiles[0].contents});
  }
  const marks="read:interface/targetingframe/ui-raidtargetingicons.blp";
  const raidMarks=!!values.hud&&pack.has(marks);
  if(raidMarks)routes.set("/icon/raid-marks.png",{type:"image/png",body:iconPNG(pack.read(marks))});
  for(const [id,room] of arenas)routes.set("/arena/"+id,{type:"application/json",body:Buffer.from(JSON.stringify(room))});
  if(values["save-arenas"])writeFileSync(values["save-arenas"],JSON.stringify([...arenas.values()]));
  const recording=values.hud?createHash("sha256").update(original.report?.code?
    "wcl:"+original.report.code:readFileSync(values.log!)).digest("hex"):undefined;
  const index=section?raid.chapters.map(c=>section.has(c.id)?c:{...c,pending:true}):chapters;
  routes.set("/raid.json",{type:"application/json",body:Buffer.from(JSON.stringify({chapters:index,initial:initial.id,strict,hud:values.hud,raidMarks,arenas:[...arenas.keys()],
    recording,roleHints:values.hud?reportRoles(original.playerDetails):undefined,
    portraits:values.hud?portraits:undefined,engagements:values.hud?enemies:undefined}))});
  if(imported)finishImport(imported,initial.id,routes,validate);
  else {
    if(values.hud){
      const {libraryRoutes}=await import("./library.ts");
      const {showcaseRoutes}=await import("./showcase-routes.ts");
      showcaseRoutes(routes,pack,values.bodies);
      const {wipeHealth}=await import("./library-health.ts");
      const bosses=new Set<number>(original.actors.filter((a:{subType:string})=>a.subType==="Boss").map((a:{id:number})=>a.id));
      const libraryChapters=chapters.map(c=>{
        const fight=original.fight.chapters?.find((f:{id:number})=>f.id===c.id)??(original.fight.id===c.id?original.fight:undefined);
        return {...c,...wipeHealth(c,fight,bosses,raid.source(c.id).events as import("../src/evidence.ts").RecordEvent[])};
      });
      await libraryRoutes(routes,{
        code:original.report?.code??"local",title:original.report?.title??original.fight.name,
        zone:original.fight.gameZone?.name,chapters:libraryChapters,initial:initial.id,
        startTime:original.report?.startTime,guild:original.report?.guild?.name,
        rooms:[...arenas.values()].map(({map,name,encounter})=>({map,name,encounter})),
        scores:performanceRows,specIcons,guildFaction:original.report?.guild?.faction?.name
      });
    }
    serve(routes,values,validate);
  }
}
