import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

type Row = Record<string,unknown>;
type Missile = {id:number; effect:number; motion:number; attachment:number; destination:number};
type Catalog = {
  spells: Record<number,{speed:number; visuals:{id:number; difficulty:number; conditions:number[]}[]}>;
  visuals: Record<number,{hasMissile:boolean; missiles:Missile[]}>;
  effects: Record<number,{fileDataID:number; scale:number}>;
};
type Issue = {spell:number; at:number; reason:string; actor:string};
type Group = {spell:number; actor:string; casts:number[]; hits:Set<number>; visuals:Visual[]};
const row = (v:unknown):v is Row => typeof v==="object" && !!v && !Array.isArray(v);
const id = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>0;

/** Independent direct-shot oracle. An explicitly named recipient and a
 * unique non-periodic damage/heal establish both ends without estimating
 * travel from speed. Ambiguous overlapping shots and splash are excluded. */
export function missileAudit(raw:unknown,scene:Scene,spells:Catalog):{checked:number;issues:Issue[]} {
  if (!row(raw) || !row(raw.fight) || !Array.isArray(raw.events)) throw Error("Missing missile audit input");
  const chapters = Array.isArray(raw.fight.chapters) && raw.fight.chapters.length ? raw.fight.chapters : [raw.fight];
  const fight = chapters.find(c=>row(c) && c.id===scene.fight);
  if (!fight || !Number.isSafeInteger(fight.startTime) || !Number.isSafeInteger(fight.endTime))
    throw Error("Missing missile audit fight bounds");
  const duration = Math.min(scene.duration,fight.endTime-fight.startTime);
  const players = new Set(scene.units.filter(u=>u.type==="Player").map(u=>u.id));
  const key = (n:number,i:unknown) => n+":"+(!players.has(n) && id(i) ? i : 1);
  const groups = new Map<string,Group>();
  for (const e of raw.events) {
    if (!row(e) || e.fake || e.isFake || e.tick || (e.fight!=null && e.fight!==scene.fight) ||
        (e.type!=="cast" && e.type!=="damage" && e.type!=="heal") ||
        !id(e.sourceID) || !id(e.targetID) || typeof e.timestamp!=="number") continue;
    const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
    const t = e.timestamp - fight.startTime;
    if (!id(spell) || spell===1 || !(spells.spells[spell]?.speed>0) ||
        !Number.isSafeInteger(t) || t<0 || t>duration) continue;
    const from = key(e.sourceID,e.sourceInstance), to = key(e.targetID,e.targetInstance);
    if (from===to) continue;
    const actor = from+">"+to, k = spell+":"+actor;
    let g = groups.get(k);
    if (!g) groups.set(k,g={spell,actor,casts:[],hits:new Set(),visuals:[]});
    if (e.type==="cast") g.casts.push(t);
    else g.hits.add(t);
  }
  for (const v of scene.visuals) {
    const m = v.missile;
    if (m) groups.get(v.spell+":"+v.id+":"+v.instance+">"+m.id+":"+m.instance)?.visuals.push(v);
  }

  const issues:Issue[] = [];
  let checked=0;
  for (const {spell,actor,casts,hits,visuals} of groups.values()) {
    if (!casts.length || !hits.size) continue;
    const info = spells.spells[spell];
    const defaults = info.visuals.filter(v=>v.difficulty===0 && !v.conditions.some(Boolean));
    if (defaults.length!==1) continue;
    const visual = spells.visuals[defaults[0].id];
    // A weapon-dependent ammo display cannot be inferred from this spell.
    if (!visual?.hasMissile || !visual.missiles?.length || visual.missiles.some(m=>!m.effect)) continue;
    const arrivals = [...hits].sort((a,b)=>a-b);
    casts.sort((a,b)=>a-b);
    let cursor=0, pending=0;
    for (let i=0; i<casts.length; i++) {
      const start = casts[i], next = casts[i+1] ?? Infinity;
      while (cursor<arrivals.length && arrivals[cursor]<start) cursor++;
      const begin = cursor;
      while (cursor<arrivals.length && arrivals[cursor]<next) cursor++;
      const candidates = cursor-begin, end = arrivals[begin];
      const exact = pending===0 && candidates===1 && end>start;
      pending = Math.max(0,pending+1-candidates);
      if (!exact) continue;
      checked++;
      const actual = visuals.filter(v=>v.start===start || v.end===end);
      const reasons = new Set<string>();
      const rows = new Set(visual.missiles.map(m=>m.id));
      if (actual.some(v=>!rows.has(v.kit))) reasons.add("unexpected missile row");
      for (const m of visual.missiles) {
        const parts = actual.filter(v=>v.kit===m.id), fx = spells.effects[m.effect];
        // SpellMissileMotion 5217 launches four simultaneous quarter-turn
        // offsets, in addition to any sibling missile rows on the visual.
        const count = m.motion===5217 ? 4 : 1;
        if (parts.length!==count) reasons.add(parts.length ? "missile part count" : "missing missile row");
        const indices = new Set(parts.map(v=>v.missile!.index));
        if (count===4 && parts.length && [0,1,2,3].some(n=>!indices.has(n))) reasons.add("missile part index");
        for (const v of parts) {
          const shot = v.missile!;
          if (v.start!==start) reasons.add("missile launch time");
          if (v.end!==end) reasons.add("missile arrival time");
          if (shot.estimated) reasons.add("estimated measured flight");
          if (shot.speed!==info.speed) reasons.add("missile speed");
          if ((shot.motion ?? 0)!==m.motion) reasons.add("missile motion");
          if (count===1 && shot.index!==undefined) reasons.add("missile part index");
          if (v.attachment!==m.attachment || shot.attachment!==m.destination) reasons.add("missile socket");
          if (!fx || v.fileDataID!==fx.fileDataID) reasons.add("missile model");
          if (fx && v.scale!==fx.scale) reasons.add("missile scale");
        }
      }
      for (const reason of reasons) issues.push({spell,actor,at:start,reason});
    }
  }
  return {checked,issues};
}
