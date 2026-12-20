import { landingStates } from "./landing-states.ts";
import {barrowEffects} from "./barrow-effects.ts";
import { pairedImpact, targetApplications } from "./target-application.ts";
import { arrowEffect } from "./arrow.ts";
import { summonReturns } from "./summon-returns.ts";
import { battalion, type Roll } from "./battalion.ts";
import { targetBase } from "./target-base.ts";
import { releaseScale, targetReleases } from "./target-release.ts";
import { precastTarget } from "./precast-target.ts";
import { expiryBursts } from "./expiry-bursts.ts";
import type { readPull } from "./log.ts";
import { barrowReleases } from "./barrow-flights.ts";
import { groundThrows, isGroundThrow } from "./ground-throws.ts";
import { hyjalGround, type Landing } from "./hyjal-ground.ts";
import { summonFlights } from "./summon-flights.ts";
import { landingFlights } from "./landing-flights.ts";
import { rangedVisuals } from "./cues.ts";
import { effectRange, scaleSpread, variedScale, type ScaleRange } from "./effect-scale.ts";
import { stateTint, tintEvents } from "./actor-tints.ts";
import { beamStyle, type Beam, type BeamStyle } from "./beam-events.ts";
import { totemBursts, totemImpact } from "./totem-bursts.ts";
import { projectiles, type FlightTime } from "./projectile-events.ts";
import { attachmentClock, simpleOneShotClock, type EffectClock } from "./effect-clock.ts";

import { compileTrack, partition, type Track } from "./track.ts";

type Row = Record<string, unknown>;
type Actor = { id: number; instance: number };
type Vec = [number,number,number];
type Model = { positioned?:boolean; offset?:Vec; rotation?:Vec; kit: number; fileDataID: number; attachment: number; scale: number; scaleRange?: ScaleRange; loop: boolean; alpha?:number; clock?:EffectClock };
type Flight = Actor & { attachment:number; speed:number; estimated?:FlightTime["estimated"];
  motion?:number; index?:number; ranged?:boolean; point?:never } |
  { point:Landing; origin?:{x:number;y:number}; attachment:number; speed:number; motion?:number; ranged?:boolean;
    id?:never; instance?:never; index?:number; estimated?:never };
export type Visual = Actor & Model & {
  start: number; end: number; spell: number; animation?: number; missile?: Flight; plantedAt?:number;
  creatureTextures?:number[];
  clampToFeet?:boolean;
  travel?:{from:{x:number;y:number};to:{x:number;y:number};start:number;end:number;arc:boolean};
  roll?:Roll;
  impactGap?:{hit:number;death:number};
  orb?:{x:number;y:number;shadow:boolean;estimated:true};
  ground?:{source:string;stage:string;part:number;point?:Landing;witness:number};
};
export type Trace = {stage:string; kit?:number; part?:number; sharedAuraEnd?:number};
type Options = {
  height?:(x:number,y:number)=>number|undefined;
  trace?:(visual:Visual|Beam, origin:Trace)=>void;
  items?: unknown;
  creatures?: unknown;
  motion?: unknown;
  beams?: Beam[];
  decision?: (spell:number, stage:string, reason:string, file?:number, at?:number) => void;
};
type Rule = {
  explicitAnimation?:boolean;
  yaw?:number;
  selfImpact?:boolean;
  application?:boolean;
  ground?: "source"|"target"|"point";
  variation?: {spread:number; flags:number; fields?:Row};
  event: Row; part?:number; model?: Model; reason?: string; file?: number; record?: number; multiples?: boolean;
  arrow?:boolean;
  tint?:number;
  beam?: BeamStyle; motion?:number; index?:number; ranged?:boolean;
  contact?:"direct"|"area";
  targetPrecast?:boolean; markHead?:number;
  markFlash?:boolean;
  birth?: number; hold?: number; decay?: number; destination?: number; attachMs?: number;
};
type Plan = { info: Row; stages: Map<string,Rule[]>; reason?: string; debuffImpact?: boolean; groundThrow?:Rule };
type Pending = { spell:number; target?:Actor; list:{end:number}[] };
export type { Plan, Rule };

const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const slot = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 0xffff;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const lookup = (table: unknown, key: unknown) => row(table) && id(key) ? table[key] : undefined;
const vector = (v:unknown):v is Vec => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const stage = (e:Row) => String(e.start) + "/" + String(e.target);
const array = (v:unknown):Row[] => Array.isArray(v) ? v.filter(row) : [];

// The cast observation is still on the departure side. Use the first
// observed jump, never a projected point or an ordinary walking interval.
function teleportArrival(track:Track, t:number) {
  const {samples}=track;
  const i=samples.findIndex(s=>s.t===t);
  if (i<0 || samples[i+1]?.t===t) return;
  // Several resource rows can repeat the departure before the jump.
  const from=samples[i];
  for (let j=i+1;j<samples.length;j++) {
    const to=samples[j];
    if (samples[j+1]?.t===to.t) return;
    if (from.x===to.x && from.y===to.y) continue;
    const {gaps}=partition({samples:[from,to],breaks:track.breaks});
    return gaps[0]==="displacement" ? to.t : undefined;
  }
}

// SpellMissileMotion.db2 (897955), layout 0200ab02. Only enable the
// formulas verified for this client. No script execution from the catalog.
const motions=new Set([13,38,4659,4708,4900,5063,5069,5084,5217,5218]);
const motionBuild="c92e92629e8cc3b3e5c28db0b6429cc4";

// In the matched recordings the 11/16 pair follows the moving victim
// with world axes and the authored root offset. Treating source 34 as
// a chest attachment puts the convergence above the head. Only accept
// the complete static signature observed for direct enemy damage.
function impactRoot(catalog:Row,p:Row,event:Row,selectors:Row[]) {
  if (event.start!=="Impact" || event.end!=="One-Shot" || event.target!=="Target" ||
      p.flags!==4 || p.scale!==1 || p.attachment!==-1 || !id(p.positioner) ||
      !row(catalog.source) || catalog.source.buildKey!==motionBuild ||
      !selectors.some(s=>s.effect===2 && s.a===6 && s.b===0) ||
      !vector(p.rotation) || p.rotation.some(Boolean) || !vector(p.offset) ||
      p.offset[0]!==0 || p.offset[1]!==0 || p.offset[2]!==1) return;
  const tables=(catalog.referenceDefinitions as Record<string,any>)?.tables;
  const root=tables?.Positioner?.rows?.[p.positioner];
  const state=tables?.PositionerState?.rows?.[root?.FirstStateID];
  if (root?.Flags!==0 || root.StartLife!==0 || root.StartLifePercent!==0 ||
      state?.Flags!==0 || state.NextStateID!==0 || state.TransformMatrixID!==0 ||
      state.EndLife!==100 || state.EndLifePercent!==0) return;
  const entries=tables.PositionerStateEntry?.rows;
  function track(key:number,type:number,style:number,source:boolean) {
    const v=entries?.[key];
    return v?.EntryType===type && v.Style===style &&
      v.SrcType===(source?0:-1) && v.SrcValType===(source?1:0) && v.SrcVal===(source?34:0) &&
      v.DstType===-1 && v.DstValType===0 && v.DstVal===0 &&
      v.CurveID===0 && v.ParamA===0 && v.ParamB===0;
  }
  if (track(state.PosEntryID,0,11,true) && track(state.RotEntryID,1,16,true) &&
      track(state.ScaleEntryID,2,1,false)) return -1;
}

// Only static, single-state, source-socket positioners. Rot/scale entries
// must have the same default styles as the inspected client records.
function socket(catalog:Row,p:Row,event:Row) {
  if (p.attachment!==-1 || !row(catalog.source) || catalog.source.buildKey!==motionBuild) return;
  if (event.start==="Aura End" && event.end==="One-Shot" && event.target==="Target")
    return targetBase(catalog,p);
  if (event.start==="Cast" && event.end==="One-Shot" && event.target==="Caster" && p.positioner) {
    const joint=casterBaseSocket(catalog,p,event);
    if (joint!==undefined) return joint;
  }
  const windup=event.start==="Precast Start"&&event.target==="Caster"&&p.positioner===3841;
  const aura=event.start==="Aura Start" && event.target==="Target" && [113,4253].includes(Number(p.positioner));
  // On caster kits the positioner's source is unambiguous, even when
  // the cast has no unit target. Keep area and impact placement separate.
  const casterBase=p.positioner===113 && event.target==="Caster" &&
    (event.start==="Precast Start" && event.end==="Precast End" ||
     event.start==="Cast" && event.end==="One-Shot");
  const impact=p.positioner===113 && event.start==="Impact" && event.end==="One-Shot" &&
    event.target==="Target (Not Caster)" && p.flags===0 && id(p.id) &&
    vector(p.rotation) && !p.rotation.some(Boolean) && vector(p.offset) && !p.offset[0] && !p.offset[1];
  if (!windup && !aura && !casterBase && !impact) return;
  const tables=(catalog.referenceDefinitions as Record<string,any>)?.tables;
  const root=tables?.Positioner?.rows?.[Number(p.positioner)];
  const state=tables?.PositionerState?.rows?.[root?.FirstStateID];
  if (!state || root.Flags || state.NextStateID || state.TransformMatrixID || state.Flags!==256) return;
  const entries=tables.PositionerStateEntry?.rows;
  const a=entries?.[state.PosEntryID],b=entries?.[state.RotEntryID],c=entries?.[state.ScaleEntryID];
  // Forceful Kick has a position entry only. Its source is the caster's
  // foot, with no separate rotation or scale tracks.
  if(windup&&!state.RotEntryID&&!state.ScaleEntryID&&a?.EntryType===0&&a.Style===0&&
      a.SrcType===0&&a.SrcValType===1&&a.SrcVal===47&&a.DstType===-1&&
      !a.CurveID&&!a.ParamA&&!a.ParamB)return a.SrcVal;
  if ([a,b,c].some((v,i)=>!v || v.CurveID || v.ParamA || v.ParamB || v.EntryType!==i ||
      v.Style!==[0,4,1][i] || v.DstType!==-1)) return;
  if (impact && (root.StartLife!==0 || root.StartLifePercent!==0 || state.EndLife!==100 ||
      state.EndLifePercent!==100 || b.SrcVal!==-1 || c.SrcVal!==-1 ||
      [a,b,c].some(v=>v.SrcValType!==1 || v.DstValType!==1 || v.DstVal!==-1))) return;
  if ((casterBase || impact) && (a.SrcVal!==19 || b.SrcType!==-1 || c.SrcType!==-1)) return;
  if (a.SrcType===0 && a.SrcValType===1 && [19,34].includes(a.SrcVal)) return a.SrcVal;
}

// A positioner follows the victim without inheriting its size. Clamp the
// contact to the effect bounds once, then lock both ends to that size.
function contactRange(scale:number,fields:unknown):ScaleRange {
  const bounds=effectRange(0,true,scale,row(fields)?fields:undefined);
  const size=bounds ? Math.max(bounds[0],Math.min(scale,bounds[1])) : scale;
  return [size,size];
}

// A caster-only impact has no target kit to mirror. The successful self
// application is its witness. Reject competing destinations, including
// non-self SpellEffect selectors when the optional motion table is present.
function selfBuffImpact(info:Row, visual:Row, events:Row[], selectors:Row[]) {
  const impacts=events.filter(e=>e.start==="Impact");
  return impacts.length>0 && impacts.every(e=>e.target==="Caster" && e.end==="One-Shot") &&
    !visual.hasMissile && !info.channel && info.speed===0 && selectors.every(s=>s.a===1 && s.b===0);
}

// Repeated apply rows can describe a unit becoming visible again. For an
// instant target mark require a unique release in the same combat batch,
// in either log order. Only the application supplies the visual's start.
function markRelease(events: Array<Row & {timestamp:number;type:string}>, index:number,
                     actor:(id:unknown,instance:unknown)=>Actor|undefined,
                     spell:number, source:Actor, target:Actor) {
  const at=events[index].timestamp;
  const batchMs=50;
  let first=index, found=false;
  while (first && events[first-1].timestamp>=at-batchMs) first--;
  for (let i=first;i<events.length && events[i].timestamp<=at+batchMs;i++) {
    const e=events[i];
    if (i===index || e.type!=="cast" && e.type!=="applydebuff" ||
        actor(e.sourceID,e.sourceInstance)!==source ||
        (e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined))!==spell) continue;
    if (e.type!=="cast" || found || actor(e.targetID,e.targetInstance)!==target) return false;
    found=true;
  }
  return found;
}

// Select only the default unconditional visual. As in Benilla resolve_stages,
// the ranged display can fill absent stages but never overwrite an authored one.
function plan(catalog:Row, spell:number, weapon?:number, selectors:Row[]=[], local=false, related?:Row[]): Plan {
  const info = lookup(catalog.spells,spell);
  const stages = new Map<string,Rule[]>();
  if (spell===1 || !row(info)) return {info:{}, stages, reason:spell===1 ? "melee swing" : "missing spell"};
  // 1258753 creates a ground trigger but has no direct visual. The
  // companion aura supplies the area kit. Never inherit its caster kit.
  const patch=local && spell===1258753 && selectors.some(r=>r.effect===179 && r.a===62 && r.areaTrigger===39965)
    && related?.some(r=>r.effect===6 && r.areaTrigger===39965);
  const linked=patch && lookup(catalog.spells,1258772);
  const refs = array(row(linked) ? linked.visuals : info.visuals);
  const defaults = refs.filter(v => v.difficulty === 0 && Array.isArray(v.conditions) && !v.conditions.some(Boolean));
  if (defaults.length>1 || !defaults.length && refs.length) return {info,stages,reason:"conditional or ambiguous"};
  if (totemImpact(defaults[0]?.id,selectors)) local=true;
  const own = lookup(catalog.visuals,defaults[0]?.id);
  const fallback = Array.isArray(info.attributes) && (info.attributes[0]&2) && lookup(catalog.visuals,weapon);
  if (!row(own) && !row(fallback)) return {info,stages,reason:defaults.length && defaults[0].id!==0 ? "missing visual" : "no visual"};
  const events = row(own) ? array(own.events).filter(e=>!patch || e.target==="Area") : [];
  if (row(fallback)) {
    const present = new Set(events.map(stage));
    events.push(...array(fallback.events).filter(e=>!present.has(stage(e))));
  }
  const application=row(own) && !row(fallback) ? pairedImpact(catalog,info,own,selectors) : undefined;
  const selfImpact=row(own) && !row(fallback) && selfBuffImpact(info,own,events,selectors);
  function add(event:Row, rule:Omit<Rule,"event">) {
    if (application && event===application.hit && rule.model) {
      rule.application=true;
      rule.model.positioned=true;
    }
    const key = String(event.start), group = stages.get(key) ?? [];
    if (event.start==="Aura End" && rule.model?.positioned) {
      const bounds=row(own) && !row(fallback) && releaseScale(catalog,info as Row,own,selectors,event);
      if (bounds) rule.model.scaleRange=bounds;
      else rule={reason:"placement",file:rule.model.fileDataID};
    }
    group.push({event, ...rule, selfImpact:selfImpact && event.start==="Impact"});
    stages.set(key,group);
  }
  // SpellEffect.ImplicitTarget (SharedDefines.h). 62 explicitly projects
  // to caster ground. 63 needs a real primary target, never a splash victim.
  const points=selectors.flatMap(s=>[s.a,s.b]);
  const caster=points.includes(18)||points.includes(62);
  const target=points.includes(63);
  // 53 supplies the destination unit. 16 selects victims around it.
  // Limit this path to one straight damage missile, without competing
  // selectors, random offsets, chains or an encounter-owned landing.
  const primary=selectors.find(s=>s.index===0);
  const shots=row(own) && own.hasMissile ? array(own.missiles) : [];
  const aimed=!local && primary?.a===53 && primary.b===16 && primary.effect===2 &&
    selectors.every(s=>!s.chain && (s.a===53 && s.b===16 || s.a===6 && s.b===0)) &&
    positive(info.speed) && shots.length===1 && shots[0].motion===0;
  // DEST_DEST (87) can consume an earlier destination in the same spell
  // (e.g. Consecration). It supplies no point on its own. Random offsets do.
  const ground=local ? "point" : aimed ? "target" : caster===target || points.includes(86) ? undefined :
    caster ? "source" : "target";
  for (const e of events) {
    const kit = lookup(catalog.kits,e.kit);
    if (!row(kit) || !id(e.kit)) { add(e,{reason:"missing kit"}); continue; }
    const words = row(kit.authored) ? kit.authored.Flags : undefined;
    const flags = Number(Array.isArray(words) ? words[0] : words) >>> 0;
    const procedures=array(kit.proceduralEffects);
    for (const [part,proc] of procedures.entries()) {
      if (e.start==="Aura Start" && row(own) && !row(fallback) && !info.channel &&
          (info.durationMs===-1 || positive(info.durationMs))) {
        const tint=stateTint(own,events,kit,e.kit,proc);
        if (tint!==undefined) {
          if (e.target!=="Caster") add(e,{part,tint});
          continue;
        }
      }
      const channel=e.start==="Channel Start" && e.end==="Channel End" && e.target==="Target";
      const bolt=e.start==="Cast" && e.end==="One-Shot" && e.target==="Caster";
      const beam=(channel || bolt) &&
        e.delay===0 && e.maxDelay===0 && (!row(e.authored) || !Object.keys(e.authored).length)
        ? beamStyle(catalog.chainEffects,own,proc,channel,catalog.referenceDefinitions) : undefined;
      add(e,beam ? {beam,part} : {part,reason:"procedural effect"});
    }
    // Resolve the verified aura socket before ordinary impact placement.
    // Work on a copy: the same kit may also be used by unrelated spells.
    const parts = application && application.hit===e ? [application.part] : array(kit.effects);
    // Empty model lists are valid for sound and animation kits. The independent
    // inventory checks unsupported kit features before accepting these events.
    for (const [part,p] of parts.entries()) {
      const fx = lookup(catalog.effects,p.effect);
      const file = row(fx) && id(fx.fileDataID) ? fx.fileDataID : undefined;
      const fail = (reason:string) => add(e, {reason,file});
      let contact:Rule["contact"];
      if (e.start==="Impact" && p.positioner===113) {
        // Only the spell's own unit or destination-area damage can
        // witness this hit. Never borrow it from a weapon display.
        const damage=selectors.filter(s=>s.effect===2);
        const [s]=damage;
        if ((Array.isArray(words) ? words.some(Boolean) : flags) || !row(own) || !array(own.events).includes(e) ||
            damage.length!==1 || !(s.a===6 && s.b===0 || s.a===138 && s.b===16) ||
            selectors.some(r=>r.a!==s.a || r.b!==s.b || r.chain!==0 || r.trigger!==0)) {
          fail("placement");
          continue;
        }
        contact=s.b===16?"area":"direct";
      }
      const spread=e.target!=="Area" && slot(p.attachment) && row(p.authored) && "ScaleVariation" in p.authored &&
        positive(p.scale) && row(fx) && positive(fx.scale) ? scaleSpread(p.authored.ScaleVariation,p.scale,fx.scale) : undefined;
      const star=local && spell===1271357 && e.kit===265153 && p.positioner===113;
      const joint=socket(catalog,p,e) ?? (flags===0x100000 ? impactRoot(catalog,p,e,selectors) : undefined);
      const starfall=local && spell===1294725 && e.kit===265071 && row(p.authored) && p.authored.YawVariation===1078530011;
      // 0x20 alone also occurs on persistent fire and unrelated impacts.
      // Only the paired target mark has a verified independent chest flash.
      const markFlash=p.flags===36 && id(p.id) && p.attachment===34 && p.positioner===0 && p.delay===0 &&
        p.scale===1 && vector(p.offset) && !p.offset.some(Boolean) && vector(p.rotation) && !p.rotation.some(Boolean) &&
        row(p.authored) && p.authored.AnimKitID===1 && Object.keys(p.authored).length===1 &&
        e.start==="Aura Start" && e.end==="Aura End" && e.target==="Target" && e.delay===0 &&
        row(own) && row(own.authored) && own.authored.StateKit===e.kit && !own.hasMissile &&
        parts.length===2 && !procedures.length && row(kit.authored) && !Object.keys(kit.authored).length &&
        (!Array.isArray(kit.unsupported) || !kit.unsupported.length) && parts.some(h=>h.attachment===20 && h.flags===4 &&
          row(h.animation) && h.animation.loop===158 && h.animation.end===159) &&
        info.castMs===0 && info.speed===0 && !info.channel && positive(info.durationMs) &&
        row(catalog.source) && catalog.source.buildKey===motionBuild;
      const growth=patch && e.kit===245423 && p.flags===8;
      const zone=e.start==="Area Trigger Start" && e.end==="Area Trigger End" &&
        (positive(info.durationMs) || local && info.durationMs===-1);
      const instant=e.end==="One-Shot" && ["Cast","Impact","Travel End"].includes(String(e.start));
      const planted=e.target==="Area" && !!ground && (aimed ? e.start==="Travel End" && instant :
        (zone || instant) && (local || !positive(info.speed)));
      const timing=row(e.authored)?e.authored:undefined;
      const endMs=timing?.EndMinOffsetMs;
      const fixedEnd=timing && slot(endMs) && endMs===timing.EndMaxOffsetMs &&
        Object.keys(timing).every(k=>k==="EndMinOffsetMs"||k==="EndMaxOffsetMs");
      const precastEnd=e.start==="Precast Start" && e.end==="Precast End";
      // Both edges refer to the same logged release. Only a fixed, positive
      // caster window has a known end independent of the spell's aura.
      const castEnd=e.start==="Cast" && e.end==="Cast" && e.target==="Caster" &&
        fixedEnd && slot(e.delay) && endMs>e.delay;
      if ((e.target==="Area" && !planted) || e.target==="Missile Destination") fail("no world destination");
      else if (e.start==="Impact" && e.target==="Caster" && !selfImpact) fail("caster impact mirror");
      else if (e.start==="Channel Start" && e.target!=="Caster" &&
        events.some(a=>a.start===e.start && a.target==="Caster")) fail("channel uses caster kit");
      else if (!planted && !["Caster","Target","Target (Not Caster)"].includes(String(e.target))) fail("unknown target");
      else if (!slot(e.delay) || e.delay!==e.maxDelay ||
          timing && Object.keys(timing).length && !castEnd && !(precastEnd && fixedEnd) ||
          !(planted || e.end==="One-Shot" || e.end==="Aura End" && e.start==="Aura Start" ||
            precastEnd || castEnd ||
            e.end==="Channel End" && e.start==="Channel Start")) fail("unsupported timing");
      else if (!(slot(p.attachment) || p.attachment===-1) || p.positioner!==0 && !star && joint===undefined || !vector(p.offset) || !vector(p.rotation)) fail("placement");
      else if (typeof p.delay!=="number" || p.delay<0 || !Number.isFinite(p.delay) ||
          p.flags!==0 && p.flags!==4 && !markFlash && !(p.flags===8 && (star || growth)) || row(p.authored) &&
          Object.keys(p.authored).some(k=>!["StartAnimID","AnimID","EndAnimID","AnimKitID"].includes(k) &&
            !(starfall && k==="YawVariation") && !(spread && k==="ScaleVariation"))) fail("attachment options");
      else if (!row(fx) || fx.assetFormat!=="m2" || fx.type!==0 || !file ||
          fx.speed!==0 || !positive(fx.alpha) || fx.alpha>1 || !positive(fx.scale) || !positive(p.scale)) fail("unsupported effect");
      else {
        const a = row(p.animation) ? p.animation : {};
        const animKit=row(p.authored) ? p.authored.AnimKitID : undefined;
        const clock=id(animKit) ? attachmentClock(catalog.referenceDefinitions,animKit) : undefined;
        const oneShot=instant || e.start==="Aura End" && e.end==="One-Shot";
        const supported=clock && (clock.blend
          ? row(catalog.source) && catalog.source.buildKey===motionBuild && e.start==="Cast" && oneShot &&
            e.target==="Caster" && (p.attachment===21 || p.attachment===22) && p.flags===4
          : oneShot && simpleOneShotClock(clock) || zone && clock.kit===29677 ||
            e.start==="Aura Start" && e.end==="Aura End");
        if (animKit!=null && (!supported ||
            [a.start,a.loop,a.end].some(v=>v!=null))) { fail("unsupported attachment animation kit"); continue; }
        if ([a.start,a.loop,a.end].some(v=>v!=null && !slot(v))) { fail("animation"); continue; }
        const casterBaseBurst=e.target==="Caster" && p.attachment===19 && instant && !spread;
        const targetPrecast=e.start==="Precast Start" && e.end==="Precast End" &&
          (e.target==="Target" || e.target==="Target (Not Caster)") && slot(p.attachment);
        // Zero start on a reverse segment means the end of the sequence
        // for planted caster releases. Socket and impact semantics are unverified.
        if (oneShot && clock && clock.speed<0 && (e.start!=="Cast" || e.target!=="Caster" ||
            p.attachment!==-1 || p.positioner!==0 || p.flags!==0)) {
          fail("unsupported attachment animation kit"); continue;
        }
        // classic_spells.py has already multiplied the attachment by the effect scale.
        const scaleRange:ScaleRange|undefined=joint!==undefined ? [p.scale,p.scale] : planted ? undefined :
          effectRange(flags,e.start==="Impact",p.scale,row(fx.authored)?fx.authored:undefined,p.attachment===-1?undefined:fx.scale,casterBaseBurst);
        // SpellVisualKitModelAttach.StartDelay is seconds from the kit's
        // queue time (Benilla spell_fx). The event delay is already in ms.
        add(e,{part,targetPrecast,ground:planted?ground:undefined,record:id(p.id)?p.id:undefined,multiples:!!(flags & 0x200000),attachMs:1000*p.delay,
          contact,
          yaw:starfall?Math.PI:undefined,
          markFlash,
          variation:spread ? {spread,flags,fields:row(fx.authored)?fx.authored:undefined} : undefined,
          model:{kit:e.kit,fileDataID:file,attachment:planted?-1:joint??p.attachment,scale:p.scale,loop:e.end!=="One-Shot" && !growth && !markFlash,
            ...(fx.alpha!==1 && {alpha:fx.alpha}), ...(clock && {clock}),
            ...(joint===19 && e.target==="Caster" && {clampToFeet:true}),
            ...(joint!==undefined&&{positioned:true}),...(p.offset.some(Boolean)&&{offset:p.offset}), ...(p.rotation.some(Boolean)&&{rotation:p.rotation}),
            ...(contact ? {scaleRange:contactRange(p.scale,fx.authored)} : scaleRange && {scaleRange})},
          birth:clock?.clip ?? (slot(a.start)?a.start:0),
          explicitAnimation:[a.start,a.loop,a.end].some(v=>v!=null),
          hold:clock ? undefined : slot(a.loop)?a.loop:e.start==="Aura Start" || zone || targetPrecast?158:undefined,
          decay:clock ? undefined : slot(a.end)?a.end:159});
      }
    }
  }
  const precast=stages.get("Precast Start") ?? [];
  for (const r of precast) {
    if (!r.targetPrecast || r.model?.attachment!==34 || r.birth || r.hold!==158 || r.decay!==159) continue;
    r.markHead=precast.find(h=>h.event===r.event && h.model?.attachment===20)?.model?.fileDataID;
  }
  // Reuse only the caster one-shots of a direct, instant source-area
  // child. A pulse cannot witness a target cast or a ranged weapon kit.
  const [damage]=selectors, cast=stages.get("Cast");
  if (row(own) && !fallback && !own.hasMissile && info.channel===false &&
      info.speed===0 && info.castMs===0 && selectors.length===1 && damage.effect===2 &&
      damage.a===22 && damage.b===15 && !damage.chain && cast &&
      cast.every(r=>r.event.target==="Caster" && r.event.end==="One-Shot"))
    stages.set("Pulse",cast);
  const missile = row(own) && own.hasMissile ? own : fallback;
  // SpellEffect 29 with caster-relative directions (47–50, 55) can
  // leap without a hit. Reuse the matching, validated socket models
  // without enabling caster mirrors on ordinary hits.
  if (row(own) && !fallback && !own.hasMissile && !info.channel && info.speed===0 && info.castMs===0 &&
      selectors.filter(s=>s.effect===29).length===1 && selectors.every(s=>s.a===1 &&
        (s.effect===29 ? id(s.b) && [47,48,49,50,55].includes(s.b) : s.b===0))) {
    const pair=events.filter(e=>e.start==="Impact" && e.target!=="Area");
    const self=pair.find(e=>e.target==="Caster");
    if (self && pair.length===2 && pair.every(e=>e.kit===self.kit && e.end==="One-Shot" &&
        e.delay===0 && e.maxDelay===0 && (!row(e.authored) || !Object.keys(e.authored).length))) {
      const parts=stages.get("Impact")?.filter(r=>r.event.target==="Target (Not Caster)" &&
        r.model && r.model.attachment>=0 && !r.attachMs);
      if (parts?.length) stages.set("Teleport",parts.map(r=>({...r,event:self,multiples:false})));
    }
  }
  if (row(missile) && missile.hasMissile) {
    const event = { start:"Missile", target:"Caster", delay:0, aimed };
    if (!array(missile.missiles).length) add(event,{reason:"missing missile set"});
    for (const [part,m] of array(missile.missiles).entries()) {
      const arrow = missile === fallback && Array.isArray(missile.missiles) && missile.missiles.length === 1
        ? arrowEffect(info,weapon,m,catalog.effects) : undefined;
      const fx = lookup(catalog.effects,arrow ?? m.effect);
      const file = row(fx) && id(fx.fileDataID) ? fx.fileDataID : undefined;
      if (!m.effect && !arrow) add(event,{reason:"ammo display unavailable"});
      else if (!positive(info.speed)) add(event,{reason:"instant spell",file});
      else if (!row(fx) || !file || fx.assetFormat!=="m2" || fx.type!==0 || !positive(fx.alpha) || fx.alpha>1 ||
          !positive(fx.scale) || !id(m.id)) add(event,{reason:"unsupported missile",file});
      else if (m.positioner!==0 || m.motion!==0 && !(row(catalog.source) &&
          catalog.source.buildKey===motionBuild && id(m.motion) && motions.has(m.motion)) ||
          !(slot(m.attachment) || m.attachment===-1) || !slot(m.destination))
        add(event,{reason:"missile motion or placement",file});
      else {
        const ranged=Array.isArray(info.attributes) && (info.attributes[0]&2);
        const count=m.motion===5217 ? 4 : 1;
        for (let i=0;i<count;i++) add(event,{part,arrow:!!arrow,
          model:{kit:m.id,fileDataID:file,attachment:m.attachment,scale:fx.scale,loop:true,...(fx.alpha!==1 && {alpha:fx.alpha})},
          destination:m.destination, motion:id(m.motion)?m.motion:undefined,
          index:count>1?i:undefined, ranged:m.attachment===-1 ? !!ranged : undefined});
      }
    }
  }
  // SpellEffect 6 (Apply Aura) can succeed without any direct damage or
  // healing. Outside the paired case require contiguous aura-only rows.
  const debuffImpact=!!application || row(own) && !row(fallback) && info.speed===0 && !info.channel &&
    !stages.has("Missile") && stages.has("Impact") && selectors.length>0 &&
    selectors.every((s,i)=>s.index===i && s.effect===6 && !s.areaTrigger);
  // A direct destination selector has no primary unit. Keep its ordinary
  // Missile trace, but match the release to a single damage batch instead.
  const shot=stages.get("Missile")?.[0];
  const groundThrow=!local && missile===own && row(catalog.source) && catalog.source.buildKey===motionBuild &&
    shots.length===1 && shots[0].motion===0 && shot?.model?.kit===11681 && shot.model.fileDataID===165980 &&
    isGroundThrow(defaults[0]?.id,info.speed,selectors) ? shot : undefined;
  return {info, stages, debuffImpact, groundThrow};
}

// A tint is an appearance property, independent of model and beam intervals.
// Resolve each distinct buff through the same unconditional visual planner.
export function readActorTints(raw:unknown,pull:ReturnType<typeof readPull>,spells:unknown) {
  if (!row(raw) || !Array.isArray(raw.events) || !row(spells)) throw Error("Missing tint inputs");
  return tintEvents(raw.events,pull,spell=>{
    const {info,stages}=plan(spells,spell);
    const rule=stages.get("Aura Start")?.find(r=>r.tint!==undefined);
    if (!rule || rule.tint===undefined) return;
    return {rgb:rule.tint,kit:Number(rule.event.kit),duration:Number(info.durationMs),
      other:rule.event.target==="Target (Not Caster)"};
  });
}

/** Pull-relative [start,end) in ms. Estimated flight clocks are explicitly
 * marked. Positions on cast rows describe actors, not ground aim. */
export function readVisuals(raw:unknown, pull:ReturnType<typeof readPull>, spells:unknown,
  duration?:(fileDataID:number, animation?:number)=>number|undefined, options:Options={}): Visual[] {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Missing replay events");
  if (!row(spells) || !row(spells.source) || spells.source.product!=="wowf" ||
      typeof spells.source.buildKey!=="string" || !/^[a-f0-9]{32}$/.test(spells.source.buildKey))
    throw Error("Expected a Forever spell catalog");
  const { decision, motion } = options;
  if (motion!=null && (!row(motion) || motion.product!=="wowf" || motion.buildKey!==spells.source.buildKey))
    throw Error("Motion catalog must match the Forever asset build");
  const targets:Record<string,unknown>=row(motion) && row(motion.targets) ? motion.targets : {};
  const arrows = new Set<number>();
  const weapons = rangedVisuals(raw,pull,spells,options.items,arrows);
  const actors = new Map<string,Actor>();
  for (const {id,instance} of pull.units) actors.set(id+":"+instance,{id,instance});
  const actor = (key:unknown,n:unknown) => id(key)
    ? actors.get(key+":"+(!pull.players.has(key) && id(n) ? n : 1)) : undefined;
  const lengths = new Map<string,number>(), defaults=spells.modelDurations;
  function length(file:number, anim=0) {
    const key = file+":"+anim;
    const value = lengths.get(key) ?? duration?.(file,anim) ?? (!anim && lookup(defaults,file));
    const ms = id(value) ? value : 0;
    lengths.set(key,ms);
    return ms;
  }
  const plans = new Map<string,Plan>();
  const throws=groundThrows(pull);
  const endOffsets=new WeakMap<{end:number},number>();
  const casts = new Map<Actor,Pending>(), channels = new Map<Actor,Pending>();
  const auras = new Map<string,{start:number;end:number}[]>(), flights=projectiles(pull,targets);
  const debuffs=new Map<string,{direct:number[]; applications:Map<number,()=>void>}>();
  const contacts=new Map<string,{start:number;kind:NonNullable<Rule["contact"]>}>();
  const output: Visual[] = [], rules = new WeakMap<Visual,Rule>();
  const beams: Beam[]=[];
  // Each periodic trigger belongs to the aura carrier. Keep instances separate
  // and require a matching logged burst before consuming a client clock tick.
  type Pulse={owner:Actor; since:number; until:number; period:number; last:number; channel?:number; burst?:number};
  const pulses=new Map<string,Map<string,Pulse>>();
  // A channel may lack a playable model. Track the release independently
  // of the active visuals, including when the self-buff is logged first.
  const released=new Map<Actor,{spell:number;at:number}>();
  const explicit=new Set<string>();
  const childKey=(owner:Actor,spell:number)=>[owner.id,owner.instance,spell].join(":");
  const poses=new Map<Actor,ReturnType<typeof compileTrack>>();
  function located(owner:Actor,t:number) {
    let pose=poses.get(owner);
    if (!pose) {
      const unit=pull.units.find(u=>u.id===owner.id && u.instance===owner.instance);
      if (!unit) return false;
      pose=compileTrack(unit.track,!pull.players.has(owner.id));
      poses.set(owner,pose);
    }
    return pose(t).kind!=="unknown";
  }
  function end(map:Map<Actor,Pending>, who:Actor|undefined, t:number, spell?:unknown, confirmed=false) {
    const prev = who && map.get(who);
    if (!who || !prev || spell && spell!==prev.spell) return;
    for (const v of prev.list) {
      const stop=Math.min(pull.duration,t+(endOffsets.get(v)??0));
      v.end = confirmed ? stop : Math.min(v.end,stop);
    }
    map.delete(who);
  }
  const events = raw.events.filter((e:unknown):e is Row & {type:string;timestamp:number} =>
    row(e) && typeof e.timestamp==="number" && Number.isSafeInteger(e.timestamp) &&
    e.timestamp>=pull.startTime && e.timestamp<=pull.startTime+pull.duration &&
    (e.fight==null || e.fight===pull.id) && !e.fake && !e.isFake &&
    (!e.tick || [1289130,1290793,1272606].includes(Number(e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined)))) &&
    typeof e.type==="string" && /^(begincast|cast|summon|interrupt|despawn|death|instakill|damage|heal|(apply|refresh|remove)(de)?buff|applydebuffstack|removedebuffstack)$/.test(e.type))
    .sort((a,b)=>a.timestamp-b.timestamp);
  const batchMs=50;
  // A pet has no presentation hold after its last sample. Only bridge
  // a witnessed killing blow to its matching death in the same log batch.
  // Never extrapolate a stale anchor across a break or another lifetime.
  const terminal=new Map<Actor,{hit:number;death:number;since:number;damage?:Row;confirmed?:boolean}>();
  for (const unit of pull.units) {
    if (unit.type!=="Pet" || unit.deaths?.length!==1) continue;
    const d=unit.deaths[0], hit=d.anchor?.t;
    if (hit===undefined || d.returnBy || unit.track.samples.at(-1)?.t!==hit ||
        hit>=d.start || d.start-hit>batchMs || unit.track.breaks.some(t=>hit<=t && t<d.start)) continue;
    const victim=actor(unit.id,unit.instance), since=unit.track.breaks.findLast(t=>t<hit) ?? 0;
    if (victim) terminal.set(victim,{hit,death:d.start,since});
  }
  if (terminal.size) for (const e of events) {
    if (e.type!=="death" && e.type!=="despawn" && e.type!=="summon" &&
        !(e.type==="damage" && e.resourceActor===2 && e.hitPoints===0)) continue;
    const victim=actor(e.targetID,e.targetInstance), last=victim&&terminal.get(victim);
    if (!victim || !last) continue;
    const ms=e.timestamp-pull.startTime;
    if (ms>last.death) continue;
    if (e.type==="despawn" || e.type==="summon" && ms>=last.hit) terminal.delete(victim);
    else if (e.type==="summon") last.since=Math.max(last.since,ms);
    else if (e.type==="damage" && ms===last.hit && positive(e.amount) && id(e.sourceID) &&
        id(e.abilityGameID) && Number.isFinite(e.x) && Number.isFinite(e.y) && (e.x!==0 || e.y!==0))
      last.damage=e;
    else if (e.type==="death" && ms===last.death && last.damage && !e.isFeign && !e.feign)
      last.confirmed=last.damage.sourceID===e.killerID && last.damage.abilityGameID===e.killingAbilityGameID;
  }
  const bursts=totemBursts(pull,events,spells,targets);
  const summoned=summonFlights(pull,events,spells,targets,options.creatures,options.height);
  // A frontal can log a targetless cast and several simultaneous hits.
  // Match by instance and exact batch, including hits ordered before release.
  const frontal=new Set([1322304]); // Crystal Breaker
  const witnessedEnd=targetReleases(pull,events);
  const hits=new Map<string,Set<Actor>>();
  const batch=(u:Actor,spell:number,time:number)=>[u.id,u.instance,spell,time].join(":");
  for(const e of events){
    // A real child cast owns its release, in either log order.
    if (e.type==="cast") {
      const spell=e.abilityGameID??(row(e.ability)?e.ability.guid:undefined);
      const from=actor(e.sourceID,e.sourceInstance);
      if (from && id(spell) && array(targets[spell]).some(s=>s.a===22 && s.b===15))
        explicit.add(childKey(from,spell));
    }
    if(e.type!=="damage"||e.tick||[0,7,8,10,13,14].includes(Number(e.hitType)))continue;
    const spell=e.abilityGameID??(row(e.ability)?e.ability.guid:undefined);
    if(!id(spell)||!frontal.has(spell))continue;
    const from=actor(e.sourceID,e.sourceInstance),to=actor(e.targetID,e.targetInstance);
    if(!from||!to)continue;
    const key=batch(from,spell,e.timestamp),group=hits.get(key)??new Set<Actor>();
    group.add(to);
    hits.set(key,group);
  }
  const releases=barrowReleases(pull,events,spells,targets);
  const expiries=expiryBursts(pull,events,spells,targets);
  const {rolls,attacks,impacts}=battalion(pull,events);
  const firstApplication=targetApplications(pull,events);
  // The damage row has no visual. Its launch belongs to the spell that
  // triggers it at the destination (SpellEffect 32).
  const chaotic=array(targets[1291026]).some(r=>r.effect===32&&r.trigger===1294592);
  const returns=summonReturns(pull,events,spells,targets);
  const hyjal=hyjalGround(pull,events,spells,targets,options.height);
  for (const [index,e] of [...events,...hyjal.triggered].entries()) {
    if (e.type==="despawn") {
      const gone=actor(e.targetID,e.targetInstance) ?? actor(e.sourceID,e.sourceInstance);
      if (gone) released.delete(gone);
      continue;
    }
    if (e.type==="summon" || e.tick || e.type.endsWith("stack") && !hyjal.landings.has(e)) continue;
    const t=e.timestamp-pull.startTime;
    const returned=returns.get(e), source=actor(e.sourceID,e.sourceInstance);
    const target=returned ? actor(returned.id,returned.instance) : actor(e.targetID,e.targetInstance);
    if (e.type==="interrupt" || e.type==="death" || e.type==="instakill") {
      if (e.isFeign) continue;
      const extra=e.type==="interrupt" ? e.extraAbilityGameID ?? (row(e.extraAbility)?e.extraAbility.guid:undefined) : undefined;
      end(casts,target,t,extra,true);
      end(channels,target,t,extra,true);
      if (target && (!extra || released.get(target)?.spell===extra)) released.delete(target);
      if (target && e.type!=="interrupt")
        for (const [caster,pending] of channels) if (pending.target===target) end(channels,caster,t);
      continue;
    }
    const ability=e.abilityGameID ?? (row(e.ability)?e.ability.guid:undefined);
    if (!id(ability)) continue;
    const splash=ability===1294592&&chaotic&&attacks.has(e);
    const spell=splash?1291026:ability;
    const release=e.type==="cast", begin=e.type==="begincast";
    if (begin) { end(casts,source,t); end(channels,source,t); }
    if (release) end(casts,source,t,spell,true);
    const intercept=releases?.get(e);
    const weapon=source && weapons.get(source.id), key=spell+":"+(weapon ?? 0)+(intercept?":intercept":"");
    const recipe=plans.get(key) ?? plan(spells,spell,weapon,array(targets[spell]),!!intercept||hyjal.handles(spell),
      spell===1258753 ? array(targets[1258772]) : undefined);
    plans.set(key,recipe);
    if (source && (begin || release && recipe.info.channel)) {
      released.delete(source);
      if (release && (!target || target===source)) released.set(source,{spell,at:t});
    }
    if (source && target && e.type.endsWith("buff")) {
      for (const r of array(targets[spell])) {
        if (r.effect!==6 || !id(r.trigger) || !id(r.periodMs)) continue;
        const index=childKey(source,r.trigger), active=pulses.get(index) ?? new Map<string,Pulse>();
        const token=[spell,target.id,target.instance].join(":");
        if (e.type.startsWith("remove")) {
          // A natural expiry and its final triggered damage can be logged
          // in either order in the same batch. Dispelled auras end immediately.
          const previous=active.get(token);
          if (previous && Math.abs(t-previous.until)>batchMs) active.delete(token);
        }
        else if (e.type.startsWith("apply") && positive(recipe.info.durationMs)) {
          const channel=e.type==="applybuff" && source===target && recipe.info.channel===true &&
            r.a===1 && r.b===0 && !r.chain ? spell : undefined;
          active.set(token,{owner:target,since:t,until:t+recipe.info.durationMs,period:r.periodMs,last:0,channel});
        }
        pulses.set(index,active);
      }
    }
    if (recipe.reason) { decision?.(spell,e.type,recipe.reason,undefined,t); continue; }
    const {info,stages}=recipe;
    const selfApplication=e.type==="applybuff" && !!source && source===target;
    const pair = [spell,source?.id,source?.instance,target?.id,target?.instance].join(":");
    const primary=begin && !target && positive(info.castMs) && stages.get("Precast Start")?.some(r=>r.targetPrecast)
      ? precastTarget(events,index,info.castMs,actor,pull) : undefined;
    const until = positive(info.durationMs) ? Math.min(t+info.durationMs,pull.duration) : pull.duration;
    function play(stage:string, stop=until, flight?:FlightTime, area?:{primary?:Actor;point?:Landing},hit?:Actor) {
      const held:(Visual|Beam)[]=[];
      let at=stage==="Impact" && returned ? returned.end : t;
      if (stage==="Teleport") {
        const track=source && pull.players.get(source.id);
        const arrival=track && teleportArrival(track,t);
        if (arrival===undefined) return held;
        at=arrival;
      }
      for (const rule of stages.get(stage) ?? []) {
        const {event,model}=rule;
        // A buff and a direct hit may coexist. Each witnesses only its
        // own impact, even when both were logged on the same actor.
        if (!area && stage==="Impact" && !!rule.selfImpact!==selfApplication) continue;
        if (rule.application && e.type!=="applydebuff") continue;
        if ((event.target==="Area")!==!!area) continue;
        if (rule.ground==="point" && !area?.point) continue;
        // Target rows are emitted once for each logged victim below.
        if(!hit&&!target&&stage==="Cast"&&frontal.has(spell)&&
          (event.target==="Target"||event.target==="Target (Not Caster)")&&source&&hits.has(batch(source,spell,e.timestamp)))continue;
        if(hit&&(event.target!=="Target"&&event.target!=="Target (Not Caster)"||!model))continue;
        const report = (why:string) => decision?.(spell,String(event.start),why,model?.fileDataID ?? rule.file,at);
        if (stage==="Aura End" && model?.positioned && !witnessedEnd(spell,Number(info.durationMs),e)) {
          report("unverified target release"); continue;
        }
        if (rule.beam) {
          if (!source || !target || source===target) { report("missing beam endpoint"); continue; }
          const end=rule.beam.lifeMs ? Math.min(t+rule.beam.lifeMs,pull.duration) : stop;
          const beam={...rule.beam,start:t,end,spell,
            from:source.id+":"+source.instance,to:target.id+":"+target.instance};
          if(!rule.beam.lifeMs) held.push(beam);
          beams.push(beam);
          options.trace?.(beam,{stage,kit:Number(event.kit),part:rule.part});
          report(rule.beam.lifeMs ? "chain bolt" : "channel beam");
          continue;
        }
        // Eligibility is per actor. Plans are shared by weapons with the same visual.
        if (rule.arrow && (!source || !arrows.has(source.id))) {
          report("ammo display unavailable"); continue;
        }
        if (rule.tint!==undefined) {
          // The appearance pass owns these holds. Unsupported recipients
          // still belong in the ordinary procedure diagnostics.
          if (e.type!=="refreshbuff" && !(selfApplication ||
              e.type==="applybuff" && source && target && event.target==="Target (Not Caster)"))
            report("procedural effect");
          continue;
        }
        if (!model) { report(rule.reason!); continue; }
        const recipient=target ?? (rule.targetPrecast ? primary : undefined);
        if (event.target==="Target (Not Caster)") {
          if (source===recipient) continue;
          if (!source) {
            const removal=expiries.get(e);
            if (!removal || removal.targetID===recipient?.id || stage!=="Impact" ||
                event.end!=="One-Shot" || model.attachment!==-1 || model.positioned) continue;
          }
        }
        // The caster row of an aura applies only to a witnessed self aura.
        if (stage.startsWith("Aura") && event.target==="Caster" && source!==target) continue;
        if (model.positioned && model.attachment===-1 && (e.type!=="damage" || !source || !target || source===target)) continue;
        const owner=rule.ground==="source" || rule.ground==="point" ? source : rule.ground==="target" ? area?.primary :
          event.target==="Caster" || stage==="Channel Start" ? source : hit??recipient;
        if (!owner) { report("missing actor"); continue; }
        const start=(flight?.start ?? area?.point?.at ?? at)+Number(event.delay)+(rule.attachMs ?? 0);
        if (start>=pull.duration) { report("outside pull"); continue; }
        if (rule.contact) {
          if (e.type!=="damage" || !source || !target || target===source) continue;
          // A direct contact and the resulting area hit can name the same
          // kit row on the same victim, even across adjacent log milliseconds.
          // Slot replacement alone still emits the first frame of both.
          const key=[source.id,source.instance,target.id,target.instance,model.kit,rule.record].join(":");
          const prior=contacts.get(key);
          if (prior && prior.kind!==rule.contact && Math.abs(start-prior.start)<=1) continue;
          contacts.set(key,{start,kind:rule.contact});
        }
        const needsClip=!model.loop || !!rule.birth || !!model.clock;
        // A file-level default cannot corroborate a segment's exact clip span.
        const span=model.clock?.blend ? duration?.(model.fileDataID,rule.birth) ?? 0 :
          needsClip ? length(model.fileDataID,rule.birth) : 0;
        if (needsClip && !span) { report("missing clip"); continue; }
        if (rule.markFlash) {
          const head=stages.get(stage)?.find(r=>r.event===event && r.model?.attachment===20 &&
            r.model.loop && !r.attachMs && !r.birth && r.hold===158 && r.decay===159)?.model;
          const clock=model.clock;
          if (!head || !length(head.fileDataID) || !length(head.fileDataID,158) || !length(head.fileDataID,159) ||
              length(model.fileDataID,158) || length(model.fileDataID,159) ||
              !clock || clock.clip!==0 || clock.flags!==1 || clock.startMs!==0 || clock.speed!==1) {
            report("unsupported mark animation"); continue;
          }
          if (e.type!=="applydebuff" || t<=0 || !source || !target || source===target ||
              e.stack!=null && e.stack!==1 || [0,7,8,10,13,14].includes(Number(e.hitType)) ||
              !markRelease(events,index,actor,spell,source,target)) continue;
        } else if (model.clock) {
          if (model.clock.startMs>=span) { report("invalid animation start"); continue; }
          if (model.clock.blend) {
            if (span!==model.clock.blend.inMs+model.clock.blend.duration) { report("attachment blend span mismatch"); continue; }
          } else if (!simpleOneShotClock(model.clock) || model.loop && model.clock.speed!==1)
            report("unverified attachment animation clock "+model.clock.kit);
        }
        const lifetime=model.clock?.blend?.duration ?? (!model.loop && model.clock && model.clock.speed>0
          ? (span-model.clock.startMs)/model.clock.speed : span);
        const v:Visual={...owner,...model,spell:splash?ability:spell,start,end:model.loop?Math.min(stop,pull.duration):Math.min(start+lifetime,pull.duration)};
        if (!model.loop && model.clock && model.clock.speed<0) {
          // A file default cannot locate the end of this specific clip.
          // Sampling at span wraps to frame zero, so start on the last
          // integer millisecond even when the pull truncates the effect.
          if (defaults && !id(duration?.(model.fileDataID,rule.birth))) { report("missing clip"); continue; }
          v.clock={...model.clock,startMs:span-1};
          v.end=Math.min(start+span/Math.abs(model.clock.speed),pull.duration);
        }
        if(model.loop && row(event.authored) && slot(event.authored.EndMinOffsetMs)){
          const offset=event.authored.EndMinOffsetMs;
          if (stage==="Cast") {
            v.end=Math.min(t+offset,pull.duration);
            if (start>=v.end) { report("outside cast window"); continue; }
          } else if (stage==="Precast Start") {
            endOffsets.set(v,offset);
            v.end=Math.min(stop+offset,pull.duration);
          }
        }
        if (rule.yaw && area?.point) {
          const hash=Math.imul(Math.round(area.point.x*100),73856093)^Math.imul(Math.round(area.point.y*100),19349663)^Math.imul(t,83492791);
          v.rotation=[(model.rotation?.[0]??0)+rule.yaw*hash/2147483648,model.rotation?.[1]??0,model.rotation?.[2]??0];
        }
        if (rule.ground && source) v.ground={source:source.id+":"+source.instance,stage,part:rule.part!,witness:t,point:area?.point};
        if (model.attachment===-1 && !model.positioned && rule.destination===undefined) v.plantedAt=rule.ground ? area?.point?.at ?? t : start;
        if (rule.birth) v.animation=rule.birth;
        if (rule.destination!==undefined) {
          if (!target || !flight || start>=flight.end || target===source || !positive(info.speed)) {
            report("no measured flight"); continue;
          }
          // A bounce leaves the exact socket where the previous leg landed.
          if(flight.from){
            v.id=flight.from.id;
            v.instance=flight.from.instance;
            v.attachment=rule.destination;
          }
          v.missile={...target,attachment:rule.destination,speed:info.speed};
          if (flight.estimated) v.missile.estimated=flight.estimated;
          if (rule.motion) v.missile.motion=rule.motion;
          if (rule.index!==undefined) v.missile.index=rule.index;
          if (rule.ranged!==undefined) v.missile.ranged=rule.ranged;
          // A projectile can author its trail only in the InFlight clip.
          if (length(model.fileDataID,144)) v.animation=144;
          v.end=flight.end;
        } else if (model.loop) held.push(v);
        if (stage==="Impact" && e.type==="damage" && owner===target && !model.loop && v.plantedAt===undefined && !v.missile) {
          const last=terminal.get(owner);
          if (last?.confirmed && t>=last.since && start<=last.hit && v.end>last.hit)
            v.impactGap={hit:last.hit,death:last.death};
        }
        rules.set(v,rule);
        output.push(v);
        report("scheduled");
      }
      return held;
    }
    const shot=recipe.groundThrow;
    if (shot && source && (release || e.type==="damage")) {
      throws.add(source,spell,t,e,target,point=>{
        const {model,destination,ranged}=shot;
        if (!model || destination===undefined || !positive(info.speed)) return;
        // The InFlight skeleton supplies both the arc and the tumble.
        // Play it once over the measured release-to-splash interval.
        const span=length(model.fileDataID,144);
        if (!span) { decision?.(spell,"Missile","missing clip",model.fileDataID,t); return; }
        const v:Visual={...source,...model,start:t,end:point.at,spell,animation:144,
          clock:{kit:model.kit,clip:144,startMs:0,speed:span/(point.at-t),flags:0},
          missile:{point,attachment:destination,speed:info.speed,ranged}};
        output.push(v);
        rules.set(v,shot);
        decision?.(spell,"Missile","scheduled",model.fileDataID,t);
      });
    }
    const missile=stages.has("Missile") && positive(info.speed);
    const aimed=stages.get("Missile")?.[0]?.event.aimed===true;
    function groundAt(primary?:Actor,point?:Landing) {
      if (aimed) return; // planted by the primary result below
      for (const stage of ["Cast","Impact","Travel End","Area Trigger Start"]) {
        if (e.type==="ground" && e.groundStages && !e.groundStages.includes(stage)) continue;
        if (!stages.has(stage)) continue;
        play(stage,point?.until ?? until,undefined,{primary,point});
      }
    }
    if(intercept)play("Cast",until,undefined,{point:intercept});
    for (const point of hyjal.landings.get(e) ?? []) groundAt(undefined,point);
    if (e.type==="ground" || e.type.endsWith("stack")) continue;
    if (begin) {
      const list=play("Precast Start",positive(info.castMs)?Math.min(t+info.castMs,pull.duration):t);
      if (source && list.length) casts.set(source,{spell,list});
    } else if (release) {
      if (!hyjal.handles(spell)) groundAt(target);
      play("Cast");
      if (stages.has("Teleport") && !e.isFeign && (e.targetID==null || e.targetID===-1 || source===target) &&
          row(motion) && array(lookup(motion.spells,spell)).some(r=>r.on==="cast" && r.kind==="teleport"))
        play("Teleport");
      if(!target&&source&&frontal.has(spell))
        for(const hit of hits.get(batch(source,spell,e.timestamp))??[])play("Cast",until,undefined,undefined,hit);
      for (const stage of ["Area Trigger Start","Travel Start","Travel End"])
        if (stages.has(stage) && !(missile && stage==="Travel End")) play(stage);
      if (summoned.has(e)) continue;
      if (info.channel && source) {
        end(channels,source,t);
        const list=play("Channel Start");
        if (list.length) channels.set(source,{spell,list,target});
      }
      if (!shot && stages.has("Missile")) {
        if (!source || source===target) decision?.(spell,"Missile","no unit destination",undefined,t);
        else if (!positive(info.speed)) decision?.(spell,"Missile","instant spell",undefined,t);
        else if (returned) {
          play("Missile",returned.end,{start:t,end:returned.end});
          play("Impact");
        } else flights.add({kind:"cast",spell,source,target,speed:info.speed,t,aimed,
          emit:flight=>play("Missile",flight.end,flight)});
      }
    } else {
      let pulse:Pulse|undefined;
      const active=source && e.type==="damage" && pulses.get(childKey(source,spell));
      if (active && !hyjal.handles(spell)) {
        const matches=[...active.values()].filter(p=>{
          const age=t-p.since, tick=Math.round(age/p.period);
          // Server batches split one pulse over multiple rows. Never synthesize
          // unobserved ticks or pick a carrier when two clocks coincide.
          return tick>0 && t<=p.until+50 && Math.abs(age-tick*p.period)<=50;
        });
        if (matches.length===1) {
          const p=matches[0], tick=Math.round((t-p.since)/p.period);
          if (tick>p.last) { p.last=tick; groundAt(p.owner); }
          if (stages.has("Pulse") && p.burst!==tick && p.channel) pulse=p;
        }
      }
      // A triggered destination hit witnesses only Impact/Area. Replaying
      // Cast/Area would duplicate the ring and include two hand sockets.
      const point=bursts.get(e);
      if (point) play("Impact",until,undefined,{point});
      const aura = e.type.endsWith("buff"), remove=e.type.startsWith("remove");
      if (!remove && target) {
        // Misses fly too, but never activate a successful impact kit.
        const missed = (e.type==="damage" || e.type==="applydebuff") && [0,7,8,10,13,14].includes(Number(e.hitType));
        if (!shot && missile && source && source!==target && positive(info.speed)) {
          // Only a primary damage result can anchor an aimed splash.
          if (!aimed || e.type==="damage") flights.add({kind:aura?"aura":"result",spell,source,target,speed:info.speed,t,emit:flight=>{
            if(splash)play("Cast",flight.end,flight);
            play("Missile",flight.end,flight);
            play("Travel End");
            // Travel End is independent of Impact. Freeze the floor under
            // the named recipient at arrival, even for delayed kit parts.
            if (aimed && stages.get("Missile")?.[0]?.model)
              play("Travel End",until,undefined,{primary:target});
            if (aura) play("Impact");
          }});
        }
        // A miss may precede the first hit in a split batch. Keep this
        // witness separate from the existing ground clock.
        if (pulse && !missed && source && target!==source && !explicit.has(childKey(source,spell))) {
          const channel=released.get(source);
          if (channel && channel.spell===pulse.channel && Math.abs(channel.at-pulse.since)<=50 && located(source,t)) {
            pulse.burst=pulse.last;
            play("Pulse");
          }
        }
        // Upheaval's parent cast (1302987) has no target. Each primary
        // hit is the only witness for the child spell's Target/Cast kit.
        // Splash bystanders (1305105) must never grow a second spike.
        if (!missed && e.type==="damage" && spell===1302989 && pull.map===3052)
          play("Cast",until,undefined,undefined,target);
        if (!missed && !aura) play("Impact");
        if (recipe.debuffImpact && source && source!==target) {
          const group=debuffs.get(pair) ?? {direct:[],applications:new Map<number,()=>void>()};
          if (!aura) group.direct.push(t);
          // Pull-start rows can be snapshots. Refreshes and stack changes
          // are state updates, never a new hit. Only play target models.
          else if (t>0 && e.type==="applydebuff" && !missed && (e.stack==null || e.stack===1) &&
              (!stages.get("Impact")?.some(r=>r.application) || firstApplication(spell,Number(info.durationMs),e)))
            group.applications.set(t,()=>play("Impact",until,undefined,undefined,target));
          debuffs.set(pair,group);
        }
      }
      if (!aura || !target) continue;
      const auraKey=pair+":"+e.type.endsWith("debuff");
      const prev=auras.get(auraKey);
      if (remove) {
        for (const v of prev ?? []) v.end=t;
        auras.delete(auraKey);
        play("Aura End");
        if (info.channel && source && channels.get(source)?.target===target) end(channels,source,t,spell);
      } else if (prev && (e.type.startsWith("refresh") || prev[0].start===t)) {
        for (const v of prev) v.end=until;
      } else {
        for (const v of prev ?? []) v.end=Math.min(v.end,t);
        const list=play("Aura Start");
        if (selfApplication) play("Impact");
        if (list.length) auras.set(auraKey,list);
      }
    }
  }
  // As for missile arrivals, direct results (including misses) win in
  // either log order within the same caster, spell and recipient batch.
  for (const {direct,applications} of debuffs.values())
    for (const [t,emit] of applications) if (!direct.some(at=>Math.abs(at-t)<=100)) emit();
  flights.resolve((spell,reason)=>decision?.(spell,"Missile",reason));
  throws.resolve(spell=>decision?.(spell,"Missile","no unique ground fit"));
  for (const beam of beams) if (beam.end>beam.start) options.beams?.push(beam);
  if (pull.map===2981 && row(spells.spells)) {
    landingStates(pull,output,spells.spells,targets,id=>plan(spells,id),length,(v,rule)=>{
      rules.set(v,rule);
      output.push(v);
    });
  }
  // One state kit per owner even if the aura is held by multiple sources.
  const last = new Map<string,Visual>();
  const slots = new Map<string,Visual>(), replaced = new WeakSet<Visual>();
  const sharedEnds=options.trace && new WeakMap<Visual,number>();
  const unique = output.sort((a,b)=>a.start-b.start).filter(v=>{
    if (v.end<=v.start) return false;
    const {record,multiples,event}=rules.get(v)!;
    if (multiples) return true;
    const key=[v.id,v.instance,v.spell,v.kit,record,v.fileDataID,v.attachment,v.scale,v.loop,v.missile?.id,v.missile?.instance,v.missile?.index,v.ground?.source,v.ground?.stage,v.ground?.part,v.ground?.point?.x,v.ground?.point?.y].join(":");
    const prior=last.get(key);
    if (prior && !replaced.has(prior) && (prior.start===v.start || (v.loop && !v.missile && v.plantedAt===undefined && prior.end>v.start))) {
      prior.end=Math.max(prior.end,v.end);
      return false;
    }
    // Benilla's replace_same_slot keys on the kit attachment row. Spells
    // and casters can share that row. Different rows can share an M2.
    // Cut emission here and let particles already born finish naturally.
    if (record && v.plantedAt===undefined && !v.missile) {
      const slotKey=[v.id,v.instance,record,v.attachment].join(":");
      const active=slots.get(slotKey);
      if (active && active.end>v.start) {
        // A form swap logs a Cast and an Aura End in either order. The
        // same timed attachment plays once, attributed to the new form.
        if (active.start===v.start && active.kit===v.kit && active.clock && v.clock && !active.loop && !v.loop) {
          const previous=rules.get(active)!.event.start;
          if (previous==="Cast" && event.start==="Aura End") {
            sharedEnds?.set(active,v.spell);
            return false;
          }
          if (previous==="Aura End" && event.start==="Cast") sharedEnds?.set(v,active.spell);
        }
        active.end=v.start;
        replaced.add(active);
      }
      slots.set(slotKey,v);
    }
    last.set(key,v);
    return true;
  });
  // Benilla's persistent state starts on Stand, hands over to Hold when
  // authored, then plays Decay once on release. Nothing wraps a one-shot.
  const result:Visual[]=[];
  for (const v of unique) {
    if (v.end<=v.start) continue;
    const rule=rules.get(v)!;
    // In a paired target mark the head owns Hold and Decay. The chest
    // reticle fades to zero in its single Stand clip and must not restart.
    if (rule.markHead && length(rule.markHead,158) && length(rule.markHead,159) &&
        !length(v.fileDataID,158) && !length(v.fileDataID,159)) {
      const span=length(v.fileDataID);
      if (span) { v.end=Math.min(v.end,v.start+span); v.loop=false; }
    }
    function append(part:Visual) {
      if (options.trace) {
        const origin:Trace={stage:String(rule.event.start),kit:v.kit,part:rule.part};
        const shared=sharedEnds?.get(v);
        if (shared!==undefined) origin.sharedAuraEnd=shared;
        options.trace(part,origin);
      }
      result.push(part);
    }
    // Keep deduplication on the authored row. Stand, Hold, Decay and all
    // historical particle births must share the same scale and bounds.
    if (rule.variation) {
      const {spread,flags,fields}=rule.variation;
      v.scale=variedScale(v,rule.record??rule.part!,spread);
      v.scaleRange=effectRange(flags,rule.event.start==="Impact",v.scale,fields);
    }
    append(v);
    if (!v.loop || v.missile) continue;
    const {fileDataID:file,end}=v;
    for (const clip of [rule.hold,rule.decay]) {
      if (clip!==undefined && clip!==158 && clip!==159 && !length(file,clip))
        decision?.(v.spell,String(rule.event.start),"missing requested clip "+clip,file,v.start);
    }
    if (rule.hold!==undefined && rule.hold!==rule.birth && length(file,rule.hold)) {
      const span=length(file,rule.birth);
      if (span && v.start+span<end) {
        v.end=v.start+span;
        append({...v,start:v.end,end,animation:rule.hold});
      }
    }
    if (!replaced.has(v) && rule.decay!==undefined && end<pull.duration) {
      const span=length(file,rule.decay);
      if (span) append({...v,start:end,end:Math.min(end+span,pull.duration),loop:false,animation:rule.decay});
    }
  }
  if (row(spells.spells))
    landingFlights(pull,events,result,spells.spells,targets,id=>plan(spells,id),length,options.trace);
  for (const v of summoned.values()) {
    options.trace?.(v,{stage:"Missile",kit:v.kit,part:0});
    result.push(v);
  }
  if(impacts.length){
    // Aegis 1291148 pulses every two seconds. 1291151 has a delayed
    // area kit and triggers damage spell 1291152 on arrival. Use that
    // delay, not distance/speed, to reconstruct the missing launch.
    const orb=plan(spells,1291151);
    const ref=array(orb.info.visuals).find(v=>v.difficulty===0);
    const visual=lookup(spells.visuals,ref?.id);
    const landing=row(visual)&&array(visual.events).find(e=>e.target==="Area"&&e.kit===262908);
    const linked=array(targets[1291151]).some(r=>r.effect===32&&r.trigger===1291152);
    if(linked&&landing&&id(landing.delay)&&landing.delay===landing.maxDelay){
      // The area row uses equal start and end offsets. Play its one-shot
      // kit at the observed time without applying the delay a second time.
      const burst=plan({...spells,visuals:{[Number(ref?.id)]:{events:[
        {...landing,start:"Impact",end:"One-Shot",delay:0,maxDelay:0,authored:{}}
      ]}}},1291151,undefined,[],true);
      for(const {at,x,y,caster} of impacts){
        const start=at-landing.delay;
        for(const rule of [...orb.stages.get("Missile")??[],...orb.stages.get("Cast")??[],
            ...burst.stages.get("Impact")??[]]){
          const model=rule.model;
          if(!model)continue;
          const stage=String(rule.event.start),begin=stage==="Impact"?at:start;
          if(begin<0||begin>=pull.duration)continue;
          const end=stage==="Missile"?at:Math.min(pull.duration,begin+length(model.fileDataID));
          if(end<=begin)continue;
          const v:Visual={...model,...caster,spell:1291152,start:begin,end};
          if(stage==="Missile"){
            v.orb={x,y,shadow:model.kit===30206,estimated:true};
            if(model.kit===28630)v.clock={kit:36692,clip:0,startMs:100,speed:.05,flags:2};
          }else if(stage==="Impact"){
            v.plantedAt=at;
            v.ground={source:caster.id+":"+caster.instance,stage,part:rule.part!,witness:at,
              point:{at,x,y,estimated:true,method:"Prismatic Aegis hit cluster"}};
          }
          options.trace?.(v,{stage,kit:v.kit,part:rule.part});
          result.push(v);
        }
      }
    }
  }
  if(rolls.length){
    // Continue the actual Boulder_Missile model from Basaltus's hand.
    // The summon has no actor coordinates. Its companion area trigger
    // provides the moving dirt and smoke, independent of player impacts.
    const precast=plan(spells,1291080).stages.get("Precast Start")??[];
    const debris=plan(spells,1291087,undefined,array(targets[1291087]),true).stages.get("Area Trigger Start")??[];
    for(const {start,end,caster,roll} of rolls){
      for(const rule of [...precast,...debris]){
        const dust=rule.event.target==="Area",model=rule.model;
        if(!model||!dust&&model.attachment!==22)continue;
        const v:Visual={...model,...caster,spell:1291080,start,end,attachment:-1,loop:true,roll:{...roll,dust}};
        if(!dust)v.animation=0;
        options.trace?.(v,{stage:dust?"Rolling debris":"Rolling summon",kit:v.kit,part:rule.part});
        result.push(v);
      }
    }
  }
  barrowEffects(pull,events,spells,result,length,options.trace);
  return result.sort((a,b)=>a.start-b.start);
}

// The observed 11/12 caster pair takes both position and rotation from
// the base socket. Kit 276629 binds the same spark model directly to 19.
// Do not infer the separate hand transform from its rotation style alone.
function casterBaseSocket(catalog:Row,p:Row,event:Row) {
  const kit=lookup(catalog.kits,event.kit);
  const flags=row(kit) && row(kit.authored) && kit.authored.Flags;
  if (!Array.isArray(flags) || flags[0]!==0x100000 || flags.slice(1).some(Boolean) ||
      !id(p.positioner) || p.flags!==4 || p.scale!==1 || p.delay!==0 ||
      !vector(p.offset) || p.offset.some(Boolean) || !vector(p.rotation) || p.rotation.some(Boolean)) return;
  const tables=(catalog.referenceDefinitions as Record<string,any>)?.tables;
  const root=tables?.Positioner?.rows?.[p.positioner];
  const state=tables?.PositionerState?.rows?.[root?.FirstStateID];
  if (root?.Flags!==0 || root.StartLife!==0 || root.StartLifePercent!==0 ||
      state?.Flags!==0 || state.EndLife!==100 || state.EndLifePercent!==0 ||
      state.NextStateID!==0 || state.TransformMatrixID!==0) return;
  const entries=tables.PositionerStateEntry?.rows;
  function track(key:number,type:number,style:number,base:boolean) {
    const v=entries?.[key];
    return v?.EntryType===type && v.Style===style &&
      v.SrcType===(base?0:-1) && v.SrcValType===(base?1:0) && v.SrcVal===(base?19:0) &&
      v.DstType===-1 && v.DstValType===0 && v.DstVal===0 &&
      v.CurveID===0 && v.ParamA===0 && v.ParamB===0;
  }
  if (track(state.PosEntryID,0,11,true) && track(state.RotEntryID,1,12,true) &&
      track(state.ScaleEntryID,2,1,false)) return 19;
}
