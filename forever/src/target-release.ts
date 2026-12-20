import { effectRange } from "./effect-scale.ts";
import type { readPull } from "./log.ts";
import { compileTrack } from "./track.ts";

type Row=Record<string,any>;
type Pull=ReturnType<typeof readPull>;

// Only a unit aura's own paired bursts. An implicit unit (25) may also
// be friendly, so require a real hostile application in the log below.
export function releaseScale(catalog:Row,info:Row,visual:Row,selectors:Row[],event:Row) {
  const kits=catalog.kits,kit=kits?.[event.kit],part=kit?.effects?.[0];
  const flags=kit?.authored?.Flags;
  if (!part || kit.effects.length!==1 || kit.proceduralEffects?.length || kit.unsupported?.length ||
      !Array.isArray(flags) || flags[0]!==0x20000 || flags.slice(1).some(Boolean)) return;
  if (info.speed!==0 || info.channel || !Number.isFinite(info.durationMs) || info.durationMs<=0 ||
      visual.hasMissile || !Array.isArray(visual.events) || !visual.events.includes(event) ||
      !selectors.some(s=>s.effect===6) || !selectors.every((s,i)=>s.index===i &&
        s.a===25 && s.b===0 && (s.effect===6 || s.effect===3) && s.chain===0 &&
        s.trigger===0 && !s.areaTrigger)) return;
  const events:Row[]=visual.events;
  const immediate=(e:Row)=>e.delay===0 && e.maxDelay===0 && !Object.keys(e.authored??{}).length;
  const state=events.find(e=>e?.start==="Aura Start");
  const hit=events.find(e=>e?.start==="Impact");
  const impact=kits[hit?.kit]?.effects;
  const paired=events.length===3 && state?.target==="Target" && state.end==="Aura End" &&
    state.kit===visual.authored?.StateKit && kits[state.kit]?.effects?.length && immediate(state) &&
    hit?.target==="Target (Not Caster)" && hit.end==="One-Shot" && immediate(hit) &&
    impact?.length===1 && impact[0]?.effect===part.effect && impact[0]?.positioner===part.positioner &&
    event.target==="Target" && event.end==="One-Shot" && immediate(event) &&
    part.delay===0 && !Object.keys(part.authored??{}).length &&
    ![part.animation?.start,part.animation?.loop,part.animation?.end].some(v=>v!=null);
  // Absolute size is still bounded by SpellVisualEffectName, independent
  // of the size of the recipient or its held aura.
  if (paired) return effectRange(flags[0],false,part.scale,catalog.effects[part.effect].authored);
}

// Lazily index only matched spells, using the same filtered rows as
// readVisuals. A dispel, timeout or lost state cannot stand in for removal.
export function targetReleases(pull:Pull,events:Row[]) {
  const cache=new Map<number,Set<Row>>();
  const poses=new Map<number,ReturnType<typeof compileTrack>>();
  return (spell:number,duration:number,event:Row)=>{
    const cached=cache.get(spell);
    if (cached) return cached.has(event);
    const ends=new Set<Row>();
    cache.set(spell,ends);
    const active=new Map<number,Map<string,{start:number;until:number}>>();
    const lastEnd=new Map<number,Row>();
    for (const e of events) {
      if ((e.abilityGameID??e.ability?.guid)!==spell || !pull.players.has(e.targetID) ||
          !["applydebuff","refreshdebuff","removedebuff"].includes(e.type)) continue;
      const t=e.timestamp-pull.startTime;
      const source=pull.units.find(u=>u.type==="NPC" && u.id===e.sourceID && u.instance===(e.sourceInstance??1));
      if (!source || e.sourceID===e.targetID) continue;
      const key=source.id+":"+source.instance;
      const group=active.get(e.targetID)??new Map<string,{start:number;until:number}>();
      const prev=group.get(key);
      if (e.type==="removedebuff") {
        if (prev?.start===t) continue;
        group.delete(key);
        if (!prev || prev.until<t || [...group.values()].some(a=>a.until>=t)) continue;
        // The source may already be gone. The recipient must survive the
        // whole hold and have a strict pose at the release itself.
        const unit=pull.units.find(u=>u.id===e.targetID);
        if (!unit || unit.deaths?.some(d=>d.start<=t && d.end>prev.start)) continue;
        const pose=poses.get(unit.id)??compileTrack(unit.track);
        poses.set(unit.id,pose);
        if (pose(t).kind!=="unknown") {
          ends.add(e);
          lastEnd.set(e.targetID,e);
        }
      } else if (t>0 && (e.stack==null || e.stack===1) && ![0,7,8,10,13,14].includes(Number(e.hitType))) {
        if (e.type==="applydebuff") {
          if (source.deaths?.some(d=>d.start<=t && t<d.end)) continue;
          // An immediate handoff is continuous even if removal was logged first.
          const last=lastEnd.get(e.targetID);
          if (last && last.timestamp===e.timestamp) ends.delete(last);
          group.set(key,{start:t,until:t+duration});
        } else if (prev && prev.until>=t) prev.until=t+duration;
        active.set(e.targetID,group);
      }
    }
    return ends.has(event);
  };
}
