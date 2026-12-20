import type { readPull } from "./log.ts";

type Row=Record<string,any>;
const ability=(e:Row)=>e.abilityGameID ?? e.ability?.guid;
const batch=50;

// Some area damage is credited to Environment, including damage to the
// expiring debuff's own carrier. Identify the exclusion for Target (Not
// Caster) without assigning a source to the event or creating a cast.
// Inputs are the pull's sorted, non-synthetic events, including stack gains.
export function expiryBursts(pull:ReturnType<typeof readPull>, events:Row[], catalog:Row, targets:Row) {
  const expiry=new Map<string,number>(), removals:Row[]=[], groups=new Map<number,Row[][]>();
  for (const e of events) {
    if (e.sourceID!==-1 || e.tick || !pull.players.has(e.targetID)) continue;
    const spell=ability(e), info=catalog.spells?.[spell], rows=targets[spell];
    if (!info || !Array.isArray(rows) || rows.length!==1) continue;
    const s=rows[0];
    if (s?.index!==0 || s.chain!==0 || s.areaTrigger) continue;
    if (s.effect===6 && s.a===25 && s.b===0 && info.durationMs>0) {
      const key=spell+":"+e.targetID;
      if (e.type==="removedebuff") {
        const due=expiry.get(key);
        if (due!==undefined && Math.abs(e.timestamp-due)<=batch) removals.push(e);
        expiry.delete(key);
      } else if (e.type==="applydebuff" || e.type==="refreshdebuff" || e.type==="applydebuffstack") {
        expiry.set(key,e.timestamp+info.durationMs);
      }
    } else if (s.effect===165 && s.a===22 && s.b===30 && s.trigger===0 &&
        info.speed===0 && !info.channel && info.durationMs===0 && e.type==="damage" &&
        e.isAoE===true && e.amount>0 && ![0,7,8,10,13,14].includes(Number(e.hitType))) {
      const bursts=groups.get(spell) ?? [], last=bursts.at(-1);
      if (last && e.timestamp-last[0].timestamp<=batch) last.push(e);
      else bursts.push([e]);
      groups.set(spell,bursts);
    }
  }

  const matched=new Map<Row,Row>();
  for (const [spell,bursts] of groups) {
    const child=catalog.spells[spell];
    for (const hits of bursts) {
      const candidates=removals.filter(e=>{
        if (hits.some(h=>Math.abs(h.timestamp-e.timestamp)>batch)) return false;
        const id=ability(e), aura=catalog.spells[id], trigger=targets[id][0].trigger;
        // The 71346 Phasic Rend aura has no explicit trigger. Require the
        // same client name AND icon in addition to the observed expiry.
        return trigger===spell || trigger===0 && child.iconFile>0 && child.iconFile===aura.iconFile &&
          !!child.name && child.name===aura.name;
      });
      if (candidates.length!==1) continue;
      const removal=candidates[0];
      if (!hits.some(e=>e.targetID===removal.targetID) || !hits.some(e=>e.targetID!==removal.targetID)) continue;
      for (const e of hits) matched.set(e,removal);
    }
  }
  return matched;
}
