import type { readPull } from "../src/log.ts";
import { pairedImpact } from "../src/target-application.ts";
import { arrowEffect, usesArrows } from "../src/arrow.ts";
import { expiryBursts } from "../src/expiry-bursts.ts";
import { readRoster } from "../src/roster.ts";

type Pull=ReturnType<typeof readPull>;
type Row=Record<string,any>;
type Evidence={at:number; source:string; target:string; action:string; raw:Row};
export type ExpectedSpell={
  spell:number; stage:string; kind:"model"|"missile"|"procedure"|"event";
  kit?:number; file?:number; part?:number; expected:number; at:number; issue?:string;
};
const row=(x:unknown):x is Row=>!!x && typeof x==="object" && !Array.isArray(x);
const list=(x:unknown):Row[]=>Array.isArray(x) ? x : [];
const id=(x:unknown):x is number=>typeof x==="number" && Number.isSafeInteger(x) && x>0;
const kinds=/^(cast|begincast|damage|heal|(apply|refresh|remove)(de)?buff)$/;
const misses=new Set([0,7,8,10,13,14]);
const self=(e:Evidence)=>!!e.source && e.source===e.target;

// Inventory the raw log and client tables independently of the scheduler,
// asset filters and drawing code. Counts are witnessed triggers, before kit
// replacement, flight timing, spatial coverage and clip splitting.
export function expectedSpells(raw:unknown,pull:Pull,spells:any,items:unknown,motion?:unknown):ExpectedSpell[] {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Missing replay events");
  const targets=row(motion) && motion.product==="wowf" && motion.buildKey===spells.source?.buildKey ?
    motion.targets : undefined;
  const weapons=new Map<number,number>();
  const arrows=new Set<string>();
  if (row(items) && row(items.items) && row(items.displays)) {
    if (items.source?.buildKey!==spells.source?.buildKey) throw Error("Mismatched item and spell builds");
    for (const [actor,player] of readRoster(raw,pull,undefined,items.source?.buildKey)) {
      const weapon=player.gear.find(g=>g.slot===17);
      const item=weapon && items.items[weapon.id];
      const visual=item && items.displays[item.display]?.rangedVisual;
      if (item?.class===2 && [15,25,26].includes(item.inventory) && id(visual)) {
        weapons.set(actor,visual);
        if (weapon && usesArrows(items,weapon.id,item,visual)) arrows.add(actor+":1");
      }
    }
  }
  const identity=(actor:number,instance:number)=>id(actor) ?
    actor+":"+(!pull.players.has(actor) && id(instance) ? instance : 1) : "";
  const observed=new Map<string,{spell:number; weapon?:number; events:Evidence[]}>();
  const active=new Map<string,number>();
  const events=list(raw.events).filter(e=>row(e) && Number.isSafeInteger(e.timestamp) &&
    e.timestamp>=pull.startTime && e.timestamp<pull.startTime+pull.duration &&
    (e.fight==null || e.fight===pull.id) && !e.fake && !e.isFake && !e.tick &&
    typeof e.type==="string" && (kinds.test(e.type) || e.type==="applydebuffstack"))
    .sort((a,b)=>a.timestamp-b.timestamp);
  const expiries=expiryBursts(pull,events,spells,targets ?? {});
  for (const e of events) {
    if (e.type==="applydebuffstack") continue;
    const spell=e.abilityGameID ?? e.ability?.guid;
    if (!id(spell) || spell===1 || spell===6603) continue;
    const source=identity(e.sourceID,e.sourceInstance),target=identity(e.targetID,e.targetInstance);
    const at=e.timestamp-pull.startTime;
    let action=e.type;
    if (action.endsWith("buff")) {
      const key=[spell,source,target,action.endsWith("debuff")].join("/");
      if (action.startsWith("remove")) {
        active.delete(key);
        action="off";
      } else {
        const prior=active.get(key);
        active.set(key,at);
        if (prior===at || prior!==undefined && action.startsWith("refresh")) continue;
        action="on";
      }
    } else if (action==="damage" || action==="heal") {
      action=action==="damage" && misses.has(Number(e.hitType)) ? "miss" : "hit";
    }
    const weapon=spells.spells?.[spell]?.attributes?.[0]&2 ? weapons.get(e.sourceID) : undefined;
    const key=spell+":"+(weapon ?? 0);
    let group=observed.get(key);
    if (!group) observed.set(key,group={spell,weapon,events:[]});
    group.events.push({action,source,target,at,raw:e});
  }

  const rows=new Map<string,ExpectedSpell>();
  for (const {spell,weapon,events} of observed.values()) {
    function add(stage:string,signal:Evidence[],detail:Pick<ExpectedSpell,"kind"|"kit"|"file"|"part"|"issue">) {
      if (!signal.length) return;
      const key=[spell,stage,detail.kind,detail.kit,detail.part,detail.file,detail.issue].join("/");
      const at=signal[0].at, previous=rows.get(key);
      if (previous) {
        previous.expected+=signal.length;
        previous.at=Math.min(previous.at,at);
      } else rows.set(key,{spell,stage,...detail,expected:signal.length,at});
    }
    const info=spells.spells?.[spell];
    const refs=list(info?.visuals);
    const defaults=refs.filter(v=>v.difficulty===0 && Array.isArray(v.conditions) && !v.conditions.some(Boolean));
    // SpellXSpellVisual explicitly stores zero for some passive effects.
    // Only a nonzero reference promises a record in SpellVisual.
    const visual=defaults.length===1 ? defaults[0].id : 0;
    const own=visual && spells.visuals?.[visual];
    const equipped=weapon && spells.visuals?.[weapon];
    const issue=!info ? "missing spell" : !Array.isArray(info.visuals) ? "missing visual list" :
      refs.length && defaults.length!==1 ? "conditional or ambiguous" :
      visual!==0 && !own || weapon && !equipped ? "missing visual" : undefined;
    if (issue || !own && !equipped) {
      add("Spell",events,{kind:"event",issue:issue ?? "no visual"});
      continue;
    }
    const authored=list(own?.events);
    const kits=[...authored,...list(equipped?.events).filter(e=>
      !authored.some(a=>a.start===e.start && a.target===e.target))];
    const missile=own?.hasMissile ? own : equipped?.hasMissile ? equipped : undefined;
    const casts=events.filter(e=>e.action==="cast");
    const castBy=new Set(casts.map(e=>e.source));
    const hits=events.filter(e=>e.action==="hit");
    // Splash-only children can have no cast row at all. Count the witnessed
    // bursts once per source. GroundAudit checks individual parts and clocks.
    const groundSignals=casts.slice(), lastBurst=new Map<string,number>();
    for (const e of hits) {
      if (castBy.has(e.source) || e.at-(lastBurst.get(e.source) ?? -Infinity)<=50) continue;
      groundSignals.push(e);
      lastBurst.set(e.source,e.at);
    }
    // Missing launch rows do occur on triggered bolts. Do not count the
    // arrival as a second launch when that caster has a release in the log.
    const launches=events.filter(e=>e.action==="cast" ||
      ((e.action==="hit" || e.action==="miss") && !castBy.has(e.source) && !self(e)));
    if (missile && info.speed>0) {
      const flights=launches.filter(e=>!self(e));
      // Some spells (e.g. Serpent Sting) report the arrival only via the
      // applied aura. Never duplicate a direct hit or infer a launch from
      // an aura alone. Matching is per caster, recipient and spell.
      const pair=(e:Evidence)=>e.source+">"+e.target;
      const direct=new Set(events.filter(e=>e.action==="hit" || e.action==="miss").map(pair));
      const pending=new Set<string>();
      for (const e of events) {
        if (self(e) || !e.target || direct.has(pair(e))) continue;
        if (e.action==="cast") pending.add(pair(e));
        if (e.action==="on" && pending.delete(pair(e))) hits.push(e);
      }
      hits.sort((a,b)=>a.at-b.at);
      const shots=list(missile.missiles);
      if (!shots.length) add("Missile",flights,{kind:"event",issue:"missing missile set"});
      for (const [part,m] of shots.entries()) {
        const ammo=missile===equipped && shots.length===1 ? arrowEffect(info,weapon,m,spells.effects) : undefined;
        const eligible=(e:Evidence)=>arrows.has(e.source);
        if (ammo) add("Missile",flights.filter(eligible),{kind:"missile",part,kit:m.id,file:spells.effects[ammo].fileDataID});
        const fx=spells.effects?.[m.effect];
        add("Missile",ammo ? flights.filter(e=>!eligible(e)) : flights,{kind:"missile",part,...(id(m.id) && {kit:m.id}),
          ...(id(fx?.fileDataID) ? {file:fx.fileDataID} : {issue:!m.effect ? "ammo display unavailable" :
            fx ? "missing model" : "missing effect"})});
      }
    }
    // Count instantaneous Apply Aura witnesses separately. They do not
    // establish casts, area centres, caster impacts or procedural effects.
    const selectors=list(targets?.[spell]);
    const paired=own && !equipped && pairedImpact(spells,info,own,selectors);
    const debuffs:Evidence[]=[];
    if (own && !equipped && !missile && info.speed===0 && !info.channel && selectors.length &&
        (paired || selectors.every((s,i)=>s?.index===i && s.effect===6 && !s.areaTrigger))) {
      const direct=events.filter(e=>e.action==="hit" || e.action==="miss");
      for (const e of events) {
        if (e.raw.type!=="applydebuff" || !e.at || !e.source || !e.target || self(e) ||
            e.raw.stack!=null && e.raw.stack!==1 || misses.has(Number(e.raw.hitType))) continue;
        if (!direct.some(r=>r.source===e.source && r.target===e.target && Math.abs(r.at-e.at)<=100))
          debuffs.push(e);
      }
    }
    if (!kits.length && !missile) add("Spell",events,{kind:"event"});
    for (const event of kits) {
      const stage=event.start || "Unknown",kit=event.kit;
      let eligible:Evidence[],modelDebuffs:Evidence[]|undefined,problem:string|undefined;
      switch(stage) {
        case "Precast Start": eligible=events.filter(e=>e.action==="begincast"); break;
        case "Area Trigger Start": case "Cast": eligible=casts; break;
        case "Travel Start": case "Travel End": eligible=missile ? launches : casts; break;
        case "Channel Start": eligible=info.channel ? casts : []; break;
        case "Impact":
          // A ground impact belongs to the cast, not to every splash victim.
          eligible=event===paired?.hit ? [] : event.target==="Area" ? casts : hits;
          if (debuffs.length && event.end==="One-Shot" &&
              (event.target==="Target" || event.target==="Target (Not Caster)"))
            modelDebuffs=debuffs;
          break;
        case "Aura Start": eligible=events.filter(e=>e.action==="on"); break;
        case "Aura End": eligible=events.filter(e=>e.action==="off"); break;
        default: eligible=casts.length ? casts : events; problem="unknown stage";
      }
      if (event.target==="Area" && ["Impact","Cast","Area Trigger Start","Travel End"].includes(stage))
        eligible=groundSignals;
      if (event.target==="Target (Not Caster)") eligible=eligible.filter(e=>{
        if (stage!=="Impact" || e.source) return !self(e);
        const removal=expiries.get(e.raw);
        return removal && removal.targetID!==e.raw.targetID;
      });
      if (event.target==="Caster" && (stage.startsWith("Aura") || stage==="Impact")) {
        if (stage==="Impact" && kits.some(e=>e.start===stage && e.target==="Target")) continue;
        if (kits.some(e=>e.start===stage && e.target==="Target" && e.kit===kit)) continue;
        // A self buff can be the only success row for a direct, caster-only
        // impact. An initial refresh also becomes "on" but isn't a new hit.
        if (stage==="Impact" && !missile && !equipped && !info.channel && info.speed===0 &&
            list(targets?.[spell]).every(s=>s?.a===1 && s.b===0) &&
            kits.every(e=>e.start!=="Impact" || e.target==="Caster" && e.end==="One-Shot"))
          eligible=events.filter(e=>e.raw.type==="applybuff");
        eligible=eligible.filter(self);
      }
      if (!eligible.length && !modelDebuffs) continue;
      if (!["Caster","Target","Target (Not Caster)","Area","Missile Destination"].includes(event.target))
        problem ??= "unknown target";
      const recipe=spells.kits?.[kit];
      if (!recipe) {
        add(stage,eligible,{kind:"event",kit,issue:problem ?? "missing kit"});
        continue;
      }
      // Benilla's channel slot belongs to the caster. A Target hold is
      // the fallback only. Its endpoint procedures still carry the beam.
      const mirrored=stage==="Channel Start" && event.target==="Target" &&
        kits.some(e=>e.start===stage && e.target==="Caster");
      const models=mirrored ? [] : list(recipe.effects),procedures=list(recipe.proceduralEffects);
      const modelSignals=modelDebuffs ? [...eligible,...modelDebuffs].sort((a,b)=>a.at-b.at) : eligible;
      for (const [part,m] of models.entries()) {
        const fx=spells.effects?.[m.effect];
        const file=fx?.fileDataID;
        const issue=problem ?? (!fx ? "missing effect" : !id(file) ? "missing model" :
          fx.assetFormat && fx.assetFormat!=="m2" ? "unsupported model format" : undefined);
        add(stage,modelSignals,{kind:"model",kit,part,...(id(file) && {file}),...(issue && {issue})});
      }
      for (const [part,p] of procedures.entries()) {
        // A chain with zero strands is a no-op in the client.
        const empty=(p.type===0 || p.type===12) && p.values?.[1]===0;
        add(stage,eligible,{kind:empty ? "event" : "procedure",kit,part,...(problem && {issue:problem})});
      }
      let unsupported=false;
      for (const other of list(recipe.unsupported)) {
        if (other.type==="SoundKitID" || other.type==="SpellProceduralEffectID" &&
            procedures.some(p=>p.id===other.id)) continue;
        unsupported=true;
        add(stage,eligible,{kind:"event",kit,issue:"unsupported "+other.type});
      }
      if (!models.length && !procedures.length && !unsupported)
        add(stage,eligible,{kind:"event",kit,...(problem && {issue:problem})});
    }
  }
  return [...rows.values()].sort((a,b)=>a.at-b.at || a.spell-b.spell);
}
