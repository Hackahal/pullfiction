import type { readPull, Unit } from "./log.ts";

type Row=Record<string,any>;
type Event=Row & {timestamp:number;type:string};
type Arrival={id:number;instance:number;end:number};
const ability=(e:Event)=>e.abilityGameID??e.ability?.guid;
const source=(e:Event)=>e.sourceID+":"+(e.sourceInstance??1);
const target=(e:Event)=>e.targetID+":"+(e.targetInstance??1);
const single=(rows:unknown):Row|undefined=>Array.isArray(rows)&&rows.length===1?rows[0]:undefined;
const untargeted=(e:Event)=>e.targetID==null||e.targetID===-1;
const self=(e:Event)=>source(e)===target(e);
const missed=(e:Event)=>[0,7,8,10,13,14].includes(Number(e.hitType));

// A killing hit can change facing in the release batch. Both rows must
// still agree with the living caster's position. Never fit a gap here.
function observed(u:Unit,e:Event,start:number) {
  if (e.resourceActor!==1 || !(e.hitPoints>0) || !Number.isFinite(e.x) ||
      !Number.isFinite(e.y) || !e.x&&!e.y) return false;
  const samples=u.track.samples.filter(s=>s.t===e.timestamp-start);
  return samples.length>0 && samples.every(s=>s.x===e.y/100 && s.y===-e.x/100);
}

// UNIT_NEARBY_ENTRY (38) does not identify a unit in the combat log.
// For a dying summon, its owner can independently witness the return:
// the owner's indefinite summon aura ends in the same batch as a new
// same-name self buff and its cast. Neither name nor proximity suffices.
export function summonReturns(pull:ReturnType<typeof readPull>,events:Event[],catalog:Row,targets:Row) {
  const returns=new Map<Row,Arrival>(), candidates=new Map<Event,Event[]>();
  const units=new Map(pull.units.map(u=>[u.id+":"+u.instance,u]));
  const multiple=new Set(pull.units.filter(u=>u.instance!==1).map(u=>u.id));
  const explicit=(id:number,instance?:number)=>!multiple.has(id) ||
    typeof instance==="number" && Number.isSafeInteger(instance) && instance>0;
  const spells=catalog.spells;
  if (!spells) return returns;
  const selfAura=(id:number)=>{
    const rows=targets[id];
    return Array.isArray(rows) && rows.length>0 && rows.every((r,i)=>
      r?.index===i && r.effect===6 && r.a===1 && r.b===0 && r.trigger===0 && r.chain===0);
  };
  for (const cast of events) {
    if (cast.type!=="cast" || !untargeted(cast) || missed(cast)) continue;
    const spell=ability(cast), r=single(targets[spell]);
    if (r?.index!==0 || r.a!==38 || r.b!==0 || r.effect!==32 || r.chain!==0 || r.trigger!==0) continue;
    const info=spells[spell], ref=single(info?.visuals), visual=catalog.visuals?.[ref?.id];
    const shot=single(visual?.missiles), impact=single(visual?.events);
    if (typeof info?.name!=="string" || !info.name || info.channel || !Number.isFinite(info.speed) || info.speed<=0 ||
        !visual?.hasMissile || shot?.motion!==0 || shot.positioner!==0 ||
        impact?.start!=="Impact" || impact.target!=="Target (Not Caster)" || impact.end!=="One-Shot") continue;

    const from=units.get(source(cast)), start=cast.timestamp-pull.startTime;
    if (from?.type!=="NPC" || !observed(from,cast,pull.startTime)) continue;
    const births=events.filter(e=>e.type==="summon" && target(e)===source(cast));
    if (births.length!==1) continue;
    const birth=births[0];
    if (birth.timestamp>=cast.timestamp || single(targets[ability(birth)])?.effect!==28 ||
        !explicit(cast.sourceID,cast.sourceInstance) || !explicit(birth.targetID,birth.targetInstance) ||
        !explicit(birth.sourceID,birth.sourceInstance)) continue;
    const owner=units.get(source(birth)), summonName=spells[ability(birth)]?.name;
    if (!summonName || owner?.type!=="NPC" || owner===from) continue;
    // Leave repeated releases and direct results to the normal matcher.
    if (events.some(e=>e!==cast && source(e)===source(cast) && ability(e)===spell)) continue;
    const actions=events.filter(e=>source(e)===source(birth) && explicit(e.sourceID,e.sourceInstance) &&
      (e.targetID!==owner.id || explicit(e.targetID,e.targetInstance)));
    const matches=actions.filter(e=>e.type==="cast" && e.timestamp>cast.timestamp &&
      spells[ability(e)]?.name===info.name && selfAura(ability(e)));
    if (matches.length!==1) continue;
    const receipt=matches[0], end=receipt.timestamp-pull.startTime;
    if (!untargeted(receipt) || missed(receipt) || !observed(owner,receipt,pull.startTime) ||
        spells[ability(receipt)].speed!==0 ||
        !from.deaths?.some(d=>start<d.start && d.start<=end && end<d.end) ||
        owner.deaths?.some(d=>d.start<=end && birth.timestamp-pull.startTime<d.end)) continue;
    if (events.some(e=>e.type==="despawn" && birth.timestamp<=e.timestamp && e.timestamp<=receipt.timestamp &&
        (target(e)===source(birth) || target(e)===source(cast)))) continue;
    const batch=actions.filter(e=>e.timestamp===receipt.timestamp && self(e));
    if (batch.filter(e=>e.type==="applybuff" && ability(e)===ability(receipt) && !missed(e)).length!==1) continue;
    const closes=batch.filter(e=>e.type==="removebuff" && spells[ability(e)]?.name===summonName &&
      spells[ability(e)].durationMs===-1 && selfAura(ability(e)));
    if (closes.length!==1) continue;
    const aura=actions.filter(e=>ability(e)===ability(closes[0]) && self(e) &&
      e.timestamp>=birth.timestamp && e.timestamp<=receipt.timestamp && e.type.endsWith("buff"));
    if (aura.length!==2 || aura[0].timestamp!==birth.timestamp ||
        aura[0].type!=="applybuff" || missed(aura[0])) continue;

    // Cross-check within one server batch. Both clocks are observed.
    const yards=Math.hypot(receipt.x-cast.x,receipt.y-cast.y)/100;
    const ms=1000*yards/info.speed;
    if (!ms || Math.abs(ms-(end-start))>50) continue;
    const group=candidates.get(receipt)??[];
    group.push(cast);
    candidates.set(receipt,group);
  }
  // No two dying summons may claim the same receipt.
  for (const [receipt,casts] of candidates) if (casts.length===1)
    returns.set(casts[0],{id:receipt.sourceID,instance:receipt.sourceInstance??1,end:receipt.timestamp-pull.startTime});
  return returns;
}
