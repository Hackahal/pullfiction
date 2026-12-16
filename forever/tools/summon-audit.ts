import type { Scene } from "../src/scene.ts";
import type { Display } from "../src/appearance.ts";

type Row=Record<string,unknown>;
type Expected={spell:number;start:number;end:number;key:string;kind:string;issue?:string};
const row=(v:unknown):v is Row=>!!v && typeof v==="object" && !Array.isArray(v);
const id=(v:unknown):v is number=>typeof v==="number" && Number.isSafeInteger(v) && v>0;
const key=(a:{id:number;instance:number})=>a.id+":"+a.instance;

/** Expected [start,end) lives from the raw log, including units absent from
 * the rendered scene. A position sample is not a birth or a death. */
export function summons(raw:unknown,scene:Scene,catalog:Record<number,{durationMs?:number}>={}):Expected[] {
  if (!row(raw) || !row(raw.fight) || !Array.isArray(raw.events)) throw Error("Missing summon audit input");
  const chapters=Array.isArray(raw.fight.chapters) && raw.fight.chapters.length ? raw.fight.chapters : [raw.fight];
  const fight=chapters.find(c=>row(c) && c.id===scene.fight);
  if (!fight || !Number.isSafeInteger(fight.startTime) || !Number.isSafeInteger(fight.endTime) ||
      fight.endTime<fight.startTime) throw Error("Missing summon audit fight bounds");
  const duration=Math.min(scene.duration,fight.endTime-fight.startTime);
  const units=new Map(scene.units.map(u=>[key(u),u]));
  const players=new Set(scene.units.filter(u=>u.type==="Player").map(u=>u.id));
  const looks=new Map(scene.appearances.map(a=>[key(a),a]));
  const active=new Map<string,Expected>(), result:Expected[]=[];
  const changes=new Map<string,number[]>(), evidence=new Set<string>(), removals=new Set<string>();
  const events=raw.events.filter((e):e is Row & {timestamp:number;type:string}=>row(e) &&
    typeof e.timestamp==="number" && Number.isSafeInteger(e.timestamp) && typeof e.type==="string" &&
    e.timestamp>=fight.startTime && e.timestamp<=fight.startTime+duration &&
    (e.fight==null || e.fight===scene.fight) && !e.fake && !e.isFake && !e.isFeign &&
    /^(summon|death|instakill|despawn|resurrect|combatantinfo|(apply|refresh|remove)(de)?buff)$/.test(e.type))
    .sort((a,b)=>a.timestamp-b.timestamp);
  function expect(v:Expected,display:Display|null|undefined) {
    if (display?.alpha===0) v.issue="invisible helper";
    else if (!units.has(v.key)) v.issue="missing unit";
    else if (!display) v.issue="missing display";
    result.push(v);
  }
  for (const e of events) {
    const t=e.timestamp-fight.startTime;
    if (e.type==="combatantinfo" && id(e.sourceID) && Array.isArray(e.auras)) {
      for (const aura of e.auras) if (row(aura) && id(aura.ability))
        evidence.add(e.sourceID+":1:"+aura.ability+":"+t);
    }
    if (!id(e.targetID)) continue;
    const k=e.targetID+":"+(!players.has(e.targetID) && id(e.targetInstance)?e.targetInstance:1);
    const spell=e.abilityGameID ?? (row(e.ability)?e.ability.guid:undefined);
    if (e.type.endsWith("buff")) {
      if (id(spell)) (e.type.startsWith("remove") ? removals : evidence).add(k+":"+spell+":"+t);
      continue;
    }
    if (e.type==="combatantinfo") continue;
    const previous=active.get(k);
    if (previous) { previous.end=Math.min(previous.end,t); active.delete(k); }
    const life=changes.get(k) ?? [];
    life.push(t);
    changes.set(k,life);
    if (e.type!=="summon" || t>=duration) continue;
    // A mobile summon may be drawn as a world effect instead of a
    // targetable unit. Require that exact instance at its actual birth.
    // The effect probe checks mesh and emitter submissions separately.
    if(spell===1291080&&scene.visuals?.some(v=>v.spell===spell&&v.start===t&&v.end>t&&
      v.roll&&!v.roll.dust&&key(v.roll.summon)===k&&v.id===e.sourceID&&v.instance===(e.sourceInstance||1)&&
      scene.effectMeshes.includes(v.fileDataID)))continue;
    const held=units.get(k)?.track.stationary;
    // Never use the renderer’s own end as its expected lifetime.
    const ms=id(spell) ? catalog[spell]?.durationMs : undefined;
    const end=held?.start===t && held.summon===spell && id(ms) ? Math.min(duration,t+ms) : duration;
    const item={key:k,kind:"summon",spell:id(spell)?spell:0,start:t,end};
    active.set(k,item);
    expect(item,looks.get(k)?.base);
  }
  for (const s of result) {
    const held=units.get(s.key)?.track.stationary;
    if (!held || s.issue || s.spell!==held.summon || s.start!==held.start) continue;
    if (!id(catalog[s.spell]?.durationMs)) s.issue="missing client summon duration";
    else if (s.end!==held.end) s.issue="wrong summon lifetime";
  }
  // A mapped form alone is not proof of an aura. Require an application,
  // snapshot or a witnessed cancellation of a pre-pull form.
  for (const [k,look] of looks) for (const form of look.forms) {
    const {spell,start}=form, prefix=k+":"+spell+":";
    if (!evidence.has(prefix+start) && !(start===0 && removals.has(prefix+form.end))) continue;
    const next=changes.get(k)?.find(t=>t>start);
    const end=Math.min(duration,next ?? duration,form.end);
    if (start>=0 && start<end) expect({key:k,kind:"form",spell,start,end},form.display);
  }
  return result.sort((a,b)=>a.start-b.start);
}
