import type { TintAura } from "../src/actor-tints.ts";
import { embeddedArrowMeshes } from "../src/embedded-arrow.ts";
import type { Scene, Reader } from "../src/scene.ts";
import type { Trace, Visual } from "../src/spell-visuals.ts";
import type { Beam } from "../src/beam-events.ts";
import type { readParticles } from "../src/particles.ts";
import type { readRibbons } from "../src/ribbons.ts";
import { summons } from "./summon-audit.ts";
import { probeSpells, type Probe } from "./probe-spells.ts";

type Demand = {spell:number;stage:string;kind:string;kit?:number;part?:number;file?:number;at:number;expected:number;issue?:string};
type Defect = Trace & {reason:string;file?:number;clip?:number;firstMs:number;count:number;actor?:string};
type Parts = {batches:number;particles?:ReturnType<typeof readParticles>;ribbons?:ReturnType<typeof readRibbons>;
  failure?:string};
type Issue = Omit<Defect,"count"|"firstMs">;
type Spell = {name:string; expectedRows:number; scheduled:number; submitted:number; complete:number;
  components:number; observed:number; notes:Record<string,number>; issues:Record<string,Defect>};
type Effect = Visual|Beam;
type Check = Probe & {spell:number;trace:Trace;file?:number;clip?:number;broken?:boolean};
const key=(spell:number,t:Trace,file?:number)=>[spell,t.stage,t.kit,t.part,file].join(":");
const disposition=new Set(["no visual","melee swing","outside pull","instant spell","caster impact mirror","channel uses caster kit"]);
const success=new Set(["scheduled","channel beam","chain bolt"]);

export function spellAudit(names:Record<number,{name?:string;durationMs?:number}>,focus?:number) {
  const rows:Record<number,Spell>={}, origins=new WeakMap<Effect,Trace>();
  const wanted=(spell:number)=>focus===undefined || focus===spell;
  const row=(id:number):Spell=>rows[id] ??= {name:names[id]?.name ?? "",expectedRows:0,scheduled:0,
    submitted:0,complete:0,components:0,observed:0,notes:{},issues:{}};
  function issue(spell:number,what:Issue,at:number,n=1) {
    const list=row(spell).issues;
    const k=key(spell,what,what.file)+":"+what.clip+":"+what.reason;
    const entry=list[k] ??= {...what,firstMs:at,count:0};
    entry.count+=n;
    if (at<entry.firstMs) {entry.firstMs=at;entry.actor=what.actor;}
  }
  function note(id:number,why:string,n=1) {
    const notes=row(id).notes;
    notes[why]=(notes[why] ?? 0)+n;
  }
  function decision(id:number,stage:string,reason:string,file?:number,at=0,actor?:string) {
    if (!wanted(id) || success.has(reason)) return;
    if (disposition.has(reason)) note(id,reason);
    else issue(id,{stage,reason,file,actor},at);
  }
  function trace(v:Effect,t:Trace) { origins.set(v,t); }

  function run(raw:unknown,data:Scene,read:Reader,expected:Demand[],planned:Effect[],parts:(file:number)=>Parts,tints:TintAura[]=[]) {
    const checks:Check[]=[];
    const bound=new Set<Effect>([...data.visuals,...data.beams ?? []]);
    const scheduled=new Set<string>();
    const meshes=new Set(data.effectMeshes), particles=new Set(data.particleModels), ribbons=new Set(data.ribbonModels);
    const hosts=new Set(data.units.map(u=>u.id+":"+u.instance));
    const stationary=new Set(data.units.filter(u=>u.track.stationary).map(u=>u.id+":"+u.instance));
    const embedded=embeddedArrowMeshes(data);
    const components=new Map<number,Parts>();
    for (const effect of planned) {
      const {start,end}=effect;
      const file="fileDataID" in effect ? effect.fileDataID : undefined;
      let spell=effect.spell, origin=origins.get(effect);
      // One slot, one probe. A focused audit of the outgoing form must
      // still check the actual attachment shared with the incoming cast.
      if (origin?.sharedAuraEnd!==undefined && wanted(origin.sharedAuraEnd)) {
        const endTrace={stage:"Aura End",kit:origin.kit,part:origin.part};
        const outgoing=origin.sharedAuraEnd;
        note(outgoing,"shared attachment with simultaneous cast");
        if (wanted(spell)) scheduled.add(key(outgoing,endTrace,file));
        else { spell=outgoing; origin=endTrace; }
      }
      if (!wanted(spell)) continue;
      if (!origin) throw Error("Missing renderer trace for spell "+spell);
      const clip="fileDataID" in effect ? effect.animation ?? 0 : undefined;
      const check:Check={spell,start,end,effect,trace:origin,file,clip,need:new Set(),seen:new Set()};
      const who="id" in effect ? effect.id+":"+effect.instance : effect.from+">"+effect.to;
      const fail=(reason:string)=>{
        check.broken=true;
        issue(spell,{...origin,file,clip,reason,actor:who},start);
      }
      scheduled.add(key(spell,origin,file));
      row(spell).scheduled++;
      if ("fileDataID" in effect) {
        const id=effect.fileDataID;
        const model=components.get(id) ?? parts(id);
        components.set(id,model);
        if (model.failure) fail(model.failure);
        if (!hosts.has(who) && !effect.ground?.point) fail("unpositioned host");
        if (model.batches && !meshes.has(id)) fail("mesh not bound");
        if (!embedded.has(effect)) for (let i=0;i<model.batches;i++) check.need.add("mesh:"+i);
        for (const [kind,def,loaded] of [["particle",model.particles,particles],["ribbon",model.ribbons,ribbons]] as const) {
          if (!def) continue;
          if (def.skipped) fail(def.skipped+" unsupported "+kind+" emitters");
          const indices=def.indices(clip);
          if (indices.length && !loaded.has(id)) fail(kind+" not bound");
          for (const index of indices) check.need.add(kind+":"+index);
        }
        if (!check.need.size) fail("no active model component");
      } else check.need.add("beam:0");
      if (!bound.has(effect)) {fail("fileDataID" in effect ? "discarded before scene" : "missing beam host or texture");continue;}
      checks.push(check);
    }
    for (const {id,instance,spell,kit,start,end,rgb} of tints) {
      if (!wanted(spell) || end<=start) continue;
      const trace={stage:"Aura Start",kit,part:0};
      scheduled.add(key(spell,trace));
      const actor=id+":"+instance;
      const spans=data.appearances.find(a=>a.id===id && a.instance===instance)?.tints;
      const visible=spans?.find(v=>v.rgb===rgb && v.end>start && v.start<end);
      if (!visible) {
        let until=start;
        for (const v of spans ?? []) if (v.start<=until) until=Math.max(until,v.end);
        if (until>=end) note(spell,"covered by newer tint");
        else issue(spell,{...trace,actor,reason:"missing actor tint"},start);
        continue;
      }
      row(spell).scheduled++;
      checks.push({spell,actor,trace,start:Math.max(start,visible.start),end:Math.min(end,visible.end),
        need:new Set(["tint:"+rgb]),seen:new Set()});
    }
    // This side starts at the log + DB2, independently of what the planner admitted.
    // Count recipe rows, not damage events. Several hits can legitimately replace
    // the same attachment, and one aura can have separate birth, hold and decay.
    for (const e of expected) {
      if (!wanted(e.spell)) continue;
      const {spell,stage,kit,part,file,at}=e;
      if (e.issue==="no visual") {note(spell,"no authored visual",e.expected);continue;}
      if (e.kind==="event" && !e.issue) {note(spell,"non-model event",e.expected);continue;}
      row(spell).expectedRows++;
      const reason=e.issue ?? (!scheduled.has(key(spell,e,file)) ? "no scheduled "+e.kind : undefined);
      if (reason) issue(spell,{stage,kit,part,file,reason},at,e.expected);
    }
    for (const s of summons(raw,data,names)) {
      if (!wanted(s.spell)) continue;
      const {spell,start,end,key:actor,kind:stage}=s;
      if (s.issue==="invisible helper") {note(spell,s.issue);continue;}
      row(spell).expectedRows++;
      if (s.issue || end<=start) {
        issue(spell,{stage,actor,reason:s.issue ?? "empty actor window"},start);continue;
      }
      row(spell).scheduled++;
      const need=new Set(["actor:0"]);
      if (stage==="summon" && stationary.has(actor)) need.add("lifetime:0");
      checks.push({spell,start,end,actor,trace:{stage},need,seen:new Set()});
    }
    const frames=checks.length ? probeSpells(data,read,checks) : 0;
    for (const p of checks) {
      const entry=row(p.spell);
      entry.components+=p.need.size;
      entry.observed+=p.seen.size;
      if (p.seen.size) entry.submitted++;
      if (!p.broken && p.need.size && p.seen.size===p.need.size) entry.complete++;
      if (p.need.size===p.seen.size) continue;
      const v=p.effect;
      const actor=p.actor ?? (v && ("id" in v ? v.id+":"+v.instance : v.from+">"+v.to));
      for (const part of p.need) if (!p.seen.has(part))
        issue(p.spell,{...p.trace,file:p.file,clip:p.clip,actor,reason:p.failure ?? "unobserved "+part},p.start);
    }
    const bySpell=Object.fromEntries(Object.entries(rows).map(([id,s])=>[id,{...s,issues:Object.values(s.issues)}]));
    const all=Object.values(bySpell);
    const sum=(field:"scheduled"|"submitted"|"complete"|"components"|"observed")=>all.reduce((n,s)=>n+s[field],0);
    return {fight:data.fight,title:data.title,frames,abilities:all.length,
      withIssues:all.filter(s=>s.issues.length).length,verified:all.filter(s=>s.complete && !s.issues.length).length,
      scheduled:sum("scheduled"),submitted:sum("submitted"),complete:sum("complete"),
      components:sum("components"),observed:sum("observed"),bySpell};
  }
  return {decision,trace,run};
}
