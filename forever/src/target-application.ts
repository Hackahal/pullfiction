import type { readPull } from "./log.ts";
import { targetBase } from "./target-base.ts";
import { compileTrack } from "./track.ts";

type Row=Record<string,any>;
type Pull=ReturnType<typeof readPull>;

// Only a plain, absolute-scale impact paired with the same effect at
// release. Dummy (3) rows must agree with Apply Aura (6) on a single unit.
export function pairedImpact(catalog:Row,info:Row,visual:Row,selectors:Row[]) {
  if (info.speed!==0 || info.channel || !Number.isFinite(info.durationMs) || info.durationMs<=0 || visual.hasMissile ||
      !Array.isArray(visual.events) || visual.events.length!==3 ||
      !selectors.some(s=>s?.effect===6) || !selectors.every((s,i)=>s?.index===i &&
        s.a===25 && s.b===0 && (s.effect===6 || s.effect===3) && s.chain===0 &&
        s.trigger===0 && !s.areaTrigger)) return;
  const events:Row[]=visual.events;
  const state=events.find(e=>e?.start==="Aura Start");
  const hit=events.find(e=>e?.start==="Impact");
  const end=events.find(e=>e?.start==="Aura End");
  if (state?.target!=="Target" || state.end!=="Aura End" || state.kit!==visual.authored?.StateKit ||
      !catalog.kits?.[state.kit]?.effects?.length ||
      hit?.target!=="Target (Not Caster)" || hit.end!=="One-Shot" ||
      end?.target!=="Target" || end.end!=="One-Shot" ||
      events.some(e=>e.delay!==0 || e.maxDelay!==0 || Object.keys(e.authored??{}).length)) return;
  const kit=catalog.kits[hit.kit], part=kit?.effects?.[0], flags=kit?.authored?.Flags;
  const release=catalog.kits[end.kit]?.effects;
  if (part && kit.effects.length===1 && Array.isArray(flags) && flags[0]===0x20000 &&
      !flags.slice(1).some(Boolean) && !kit.proceduralEffects?.length && !kit.unsupported?.length &&
      release?.length===1 && release[0]?.effect===part.effect && release[0]?.positioner===part.positioner &&
      part.delay===0 && !Object.keys(part.authored??{}).length &&
      ![part.animation?.start,part.animation?.loop,part.animation?.end].some(v=>v!=null) &&
      part.positioner===113) {
    const attachment=targetBase(catalog,part);
    if (attachment!==undefined) return {hit,part:{...part,positioner:0,attachment}};
  }
}

// Index first applications lazily, using the scheduler's filtered events.
// Several source instances may hold the same state on a single player.
export function targetApplications(pull:Pull,events:Row[]) {
  const cache=new Map<number,Set<Row>>();
  return (spell:number,duration:number,event:Row)=>{
    const cached=cache.get(spell);
    if (cached) return cached.has(event);
    const starts=new Set<Row>();
    cache.set(spell,starts);
    const active=new Map<number,Map<string,{start:number;until:number}>>();
    const poses=new Map<number,ReturnType<typeof compileTrack>>();
    for (const e of events) {
      if ((e.abilityGameID??e.ability?.guid)!==spell || !pull.players.has(e.targetID) ||
          !["applydebuff","refreshdebuff","removedebuff"].includes(e.type)) continue;
      const source=pull.units.find(u=>u.type==="NPC" && u.id===e.sourceID && u.instance===(e.sourceInstance??1));
      if (!source || e.sourceID===e.targetID) continue;
      const key=source.id+":"+source.instance;
      const t=e.timestamp-pull.startTime;
      const group=active.get(e.targetID)??new Map<string,{start:number;until:number}>();
      const previous=group.get(key);
      // A same-batch handoff never leaves a visible gap, in either log order.
      if (e.type==="removedebuff") {
        if (previous && previous.start<t) previous.until=Math.min(previous.until,t);
        continue;
      }
      const target=pull.units.find(u=>u.id===e.targetID);
      if (!target || [source,target].some(u=>u.deaths?.some(d=>d.start<=t && t<d.end)) ||
          [0,7,8,10,13,14].includes(Number(e.hitType))) continue;
      const death=target.deaths?.find(d=>d.start>t);
      const until=Math.min(t+duration,death?.start??pull.duration);
      if (e.type==="refreshdebuff") {
        if (previous && previous.until>=t) previous.until=until;
        continue;
      }
      if (t>0 && (e.stack==null || e.stack===1) && ![...group.values()].some(a=>a.until>=t)) {
        const pose=poses.get(target.id)??compileTrack(target.track);
        poses.set(target.id,pose);
        if (pose(t).kind!=="unknown") starts.add(e);
      }
      group.set(key,{start:t,until});
      active.set(e.targetID,group);
    }
    return starts.has(event);
  };
}
