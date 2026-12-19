import type { Landing } from "./hyjal-ground.ts";
import type { readPull, Unit } from "./log.ts";

type Row=Record<string,any>;
type Pull=ReturnType<typeof readPull>;
type Totem={pet:Unit; start:number; end:number; seen:number; summon:Row; relocated?:boolean};
type Release={cast:Row;slot?:Totem;info:Row};
const ability=(e:Row)=>e.abilityGameID??e.ability?.guid;
const key=(id:number,instance:number)=>id+":"+(instance||1);

// Five ranks share this destination visual. Neither the dummy cast nor
// the damage effect supplies an EffectTriggerSpell. DEST_DEST alone is
// insufficient: other spells use it for bombs and random ground strikes.
export function totemImpact(visual:unknown,selectors:Row[]) {
  const [s]=selectors;
  return visual===131764 && selectors.length===1 && s?.effect===2 && s.a===87 && s.b===16 &&
    !s.chain && !s.trigger;
}

function position(unit:Totem,at:number,cast?:Row) {
  const {pet,start,end}=unit;
  const samples=pet.track.samples.filter(p=>p.t>=start && p.t<end);
  const point=samples[0];
  const totem=key(pet.id,pet.instance);
  if (point) {
    if (samples.some(p=>p.x!==point.x || p.y!==point.y)) return;
    return {x:point.x,y:point.y,at,totem,method:"stationary totem",estimated:false};
  }
  // 71346: ImplicitTarget 44 places the fire slot three yards at +45
  // degrees in replay coordinates. Only estimate the validated Magma
  // family (visual 369): all nine sampled drops were within 0.12 yd.
  // Never reuse the shaman's later position or a pre-Call offset.
  if (unit.relocated) return;
  const p=cast?.sourceResources??(cast?.resourceActor===1?cast:undefined);
  if (!p || ![p.x,p.y,p.facing].every(Number.isFinite) || (!p.x&&!p.y)) return;
  const angle=-p.facing/100-Math.PI/4;
  return {x:p.y/100+3*Math.cos(angle),y:-p.x/100+3*Math.sin(angle),at,totem,
    method:"fire totem summon offset",estimated:true};
}

// Input is the replay's sorted, fight-scoped event stream. Match one
// release to its first witnessed child, regardless of victim count.
export function totemBursts(pull:Pull,events:Row[],catalog:Row,targets:Row) {
  const bursts=new Map<Row,Landing & {totem:string}>();
  if (catalog.source?.buildKey!=="c92e92629e8cc3b3e5c28db0b6429cc4") return bursts;
  const players=new Set(pull.units.filter(u=>u.type==="Player"&&u.role==="Shaman").map(u=>u.id));
  if (!players.size) return bursts;
  const units=new Map(pull.units.map(u=>[key(u.id,u.instance),u]));
  const slots=new Map<number,Totem>(), pets=new Map<string,Totem>();
  const casts=new Map<number,Row[]>(), releases=new Map<number,Release[]>();
  const hits:Row[]=[];
  const time=(e:Row)=>e.timestamp-pull.startTime;
  for (const e of events) {
    const t=time(e);
    if (e.type==="death" || e.type==="despawn" || e.type==="instakill") {
      const pet=pets.get(key(e.targetID,e.targetInstance));
      if (pet) pet.end=Math.min(pet.end,t);
      const slot=slots.get(e.targetID);
      if (slot && !e.isFeign) slot.end=Math.min(slot.end,t);
      continue;
    }
    if (!players.has(e.sourceID)) {
      // Talents can extend the base duration. A later action by this
      // particular instance witnesses survival only through that action.
      if ((e.type==="cast" || e.type==="damage") && pets.size) {
        const pet=pets.get(key(e.sourceID,e.sourceInstance));
        if (pet) pet.seen=t;
      }
      continue;
    }
    const spell=ability(e), info=catalog.spells?.[spell], rows=targets[spell];
    if (!info || !Array.isArray(rows) || rows.length!==1 || !rows[0]) continue;
    const s=rows[0];
    if (s.effect===28 && s.a===44 && !s.b) {
      if (e.type==="cast") {
        const list=casts.get(e.sourceID)??[];
        list.push(e);
        casts.set(e.sourceID,list);
      }
      if (e.type!=="summon") continue;
      const old=slots.get(e.sourceID);
      if (old) old.end=Math.min(old.end,t);
      const k=key(e.targetID,e.targetInstance), pet=units.get(k);
      if (pet?.type!=="Pet" || pet.petOwner!==e.sourceID || !(info.durationMs>0)) continue;
      const slot={pet,start:t,end:Infinity,seen:t,summon:e};
      slots.set(e.sourceID,slot);
      pets.set(k,slot);
    } else if (e.type==="cast" && s.effect===28 && s.a===18 && info.visuals?.[0]?.id===140079) {
      // Totemic Call moves existing instances. Split their observations
      // here; the original summon offset no longer gives a destination.
      const old=slots.get(e.sourceID);
      if (!old || old.end<=t) continue;
      old.end=t;
      const moved={...old,start:t,end:Infinity,relocated:true};
      slots.set(e.sourceID,moved);
      pets.set(key(old.pet.id,old.pet.instance),moved);
    } else if (e.type==="cast" && e.targetID===-1 && s.effect===3 && s.a===1 && !s.b && !s.trigger &&
        info.visuals?.length===1 && info.visuals[0]?.id===0 && info.iconFile && info.schoolMask===4) {
      const list=releases.get(e.sourceID)??[];
      list.push({cast:e,slot:slots.get(e.sourceID),info});
      releases.set(e.sourceID,list);
    } else if (e.type==="damage" && !e.tick && e.amount>0 && e.isAoE && e.targetID>0 &&
        ![0,7,8,10,13,14].includes(e.hitType) && info.visuals?.length===1 &&
        totemImpact(info.visuals[0]?.id,rows)) hits.push(e);
  }
  // Both pairs can straddle rows in the same 50 ms combat batch.
  // The damage spell has no rank link, so require a unique matching cast.
  const used=new Set<Row>();
  for (const hit of hits) {
    const child=catalog.spells[ability(hit)];
    const matches=releases.get(hit.sourceID)?.filter(({cast,info})=>
      hit.timestamp>=cast.timestamp && hit.timestamp-cast.timestamp<=50 &&
      info.iconFile===child.iconFile && info.schoolMask===child.schoolMask && info.name===child.name);
    if (matches?.length!==1) continue;
    const {cast,slot}=matches[0];
    if (!slot || used.has(cast) || time(hit)>=slot.end) continue;
    const summon=catalog.spells[ability(slot.summon)];
    if (time(hit)>=time(slot.summon)+summon.durationMs && time(hit)>slot.seen) continue;
    const magma=summon.visuals?.length===1 && summon.visuals[0]?.id===369;
    const drops=magma?casts.get(hit.sourceID)?.filter(e=>ability(e)===ability(slot.summon) &&
      Math.abs(e.timestamp-slot.summon.timestamp)<=50):undefined;
    const point=position(slot,time(hit),drops?.length===1?drops[0]:undefined);
    if (point) { bursts.set(hit,point); used.add(cast); }
  }
  return bursts;
}
