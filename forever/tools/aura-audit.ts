import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

type Row=Record<string,any>;
type Problem={spell:number;at:number;reason:string;actor:string};
type State={start:number;refresh:number[];ambiguous:boolean};
const row=(x:unknown):x is Row=>!!x && typeof x==="object" && !Array.isArray(x);
const list=(x:unknown):Row[]=>Array.isArray(x) ? x.filter(row) : [];
const id=(n:unknown):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>0;
const same=(a:number,b:number)=>Math.abs(a-b)<.0001;
const key=(actor:string,spell:number,kit:number,file:number,attachment:number)=>
  [actor,spell,kit,file,attachment].join("/");
const slot=(actor:string,record:number,attachment:number)=>[actor,record,attachment].join("/");
function append<T>(map:Map<string,T[]>,key:string,value:T) {
  const group=map.get(key) ?? [];
  group.push(value);
  map.set(key,group);
}

/** One check per unambiguous attached model, from observed application to
 * observed removal. Excludes orphaned refreshes, stack changes, simultaneous
 * owners, conditional visuals, variable delays and intentional replacement.
 * The expected clock does not use scheduled intervals or nominal durations. */
export function auraAudit(raw:unknown,scene:Scene,spells:any,
  duration?:(file:number,clip:number)=>number|undefined):{checked:number;issues:Problem[]} {
  if (!row(raw) || !row(raw.fight) || !Array.isArray(raw.events)) throw Error("Missing replay events");
  const chapter=list(raw.fight.chapters).find(c=>c.id===scene.fight) ?? raw.fight;
  const epoch=chapter.startTime;
  if (chapter.id!==scene.fight || !Number.isSafeInteger(epoch)) throw Error("Missing chapter clock");
  const observations=raw.events;
  const players=new Set(scene.units.filter(u=>u.type==="Player").map(u=>u.id));
  const hosts=new Set(scene.units.map(u=>u.id+":"+u.instance));
  const actor=(unit:number,n:number)=>unit+":"+(!players.has(unit) && id(n) ? n : 1);
  const issues:Problem[]=[];
  let checked=0;
  const active=new Map<string,Visual[]>(), replacements=new Map<string,Visual[]>();
  const parts=(kit:number)=>list(spells.kits?.[kit]?.effects);
  const file=(part:Row)=>spells.effects?.[part.effect]?.fileDataID;
  const multiple=(kit:number)=>{
    const flags=spells.kits?.[kit]?.authored?.Flags;
    return !!((Array.isArray(flags) ? flags[0] : flags) & 0x200000);
  };
  for (const v of scene.visuals) {
    if (v.missile || v.attachment<0) continue;
    const owner=actor(v.id,v.instance);
    if (v.loop) append(active,key(owner,v.spell,v.kit,v.fileDataID,v.attachment),v);
    if (multiple(v.kit)) continue;
    for (const part of parts(v.kit)) {
      if (!id(part.id) || file(part)!==v.fileDataID || part.attachment!==v.attachment) continue;
      if (!v.loop && v.animation===(part.animation?.end ?? 159)) continue;
      append(replacements,slot(owner,part.id,v.attachment),v);
    }
  }
  for (const group of active.values()) group.sort((a,b)=>a.start-b.start);

  function verify(spell:number,owner:string,source:string,state:State,end:number) {
    const self=source===owner;
    const refs=list(spells.spells?.[spell]?.visuals).filter(v=>v.difficulty===0 &&
      Array.isArray(v.conditions) && !v.conditions.some(Boolean));
    if (refs.length!==1) return;
    const events=list(spells.visuals?.[refs[0].id]?.events).filter(e=>e.start==="Aura Start" &&
      e.end==="Aura End" && (e.target==="Target" || e.target===(self?"Caster":"Target (Not Caster)")));
    const visited=new Set<string>();
    for (const e of events) {
      if (!Number.isFinite(e.delay) || e.delay<0 || e.delay!==e.maxDelay ||
          events.some(other=>other.kit===e.kit && other.delay!==e.delay)) continue;
      const entries=parts(e.kit);
      for (const part of entries) {
        const fx=spells.effects?.[part.effect], attachment=part.attachment;
        if (!id(fx?.fileDataID) || fx.assetFormat!=="m2" || fx.type!==0 ||
            !Number.isInteger(attachment) || attachment<0 || attachment>=65535 ||
            part.positioner || !Number.isFinite(part.delay) || part.delay<0) continue;
        // The serialized scene cannot distinguish duplicate attachment rows
        // with the same model and socket. Count mirrored self kits only once.
        if (entries.some(p=>p!==part && p.attachment===attachment && file(p)===fx.fileDataID)) continue;
        const k=key(owner,spell,e.kit,fx.fileDataID,attachment);
        if (visited.has(k)) continue;
        visited.add(k);
        const start=state.start+e.delay+1000*part.delay;
        if (start>=end) continue;
        // Benilla's replace_same_slot is keyed by attachment record, not
        // texture, socket or file alone. Other spells can share that record.
        if (id(part.id) && !multiple(e.kit) &&
            replacements.get(slot(owner,part.id,attachment))?.some(v=>
              (v.spell!==spell || v.kit!==e.kit) && v.start>=start && v.start<end)) continue;
        const fail=(reason:string,at:number)=>issues.push({spell,actor:owner,at,
          reason:reason+" (kit "+e.kit+", file "+fx.fileDataID+", attachment "+attachment+")"});
        const seen=(active.get(k) ?? []).filter(v=>v.start<end && v.end>state.start);
        // A paired target mark has a persistent head but a single chest
        // animation. Check the latter against the model, not aura expiry.
        const head=entries.find(p=>p.attachment===20 && p.animation?.loop===158 && p.animation.end===159);
        if (!self && e.target==="Target" && attachment===34 && part.flags===36 &&
            part.authored?.AnimKitID===1 && entries.length===2 && head &&
            spells.visuals[refs[0].id].authored?.StateKit===e.kit) {
          if (!duration || !duration(file(head),158) || !duration(file(head),159) ||
              duration(fx.fileDataID,158) || duration(fx.fileDataID,159)) continue;
          // A snapshot or a reappearing target has no observed release.
          const casts=observations.filter((c:Row)=>c?.type==="cast" && !c.fake && !c.isFake && !c.tick &&
            (c.fight==null || c.fight===scene.fight) && c.timestamp>=epoch && c.timestamp<=epoch+scene.duration &&
            Math.abs(c.timestamp-epoch-state.start)<=50 && (c.abilityGameID ?? c.ability?.guid)===spell &&
            actor(c.sourceID,c.sourceInstance)===source);
          if (!state.start || casts.length!==1 || actor(casts[0].targetID,casts[0].targetInstance)!==owner) continue;
          checked++;
          const flash=replacements.get(slot(owner,part.id,attachment))?.filter(v=>v.spell===spell &&
            v.kit===e.kit && v.fileDataID===fx.fileDataID && v.start>=state.start && v.start<end) ?? [];
          const span=duration(fx.fileDataID,0), v=flash[0];
          if (seen.length || flash.length!==1 || !span || !same(v.start,start) ||
              !same(v.end,Math.min(scene.duration,start+span)) || v.clock?.kit!==1 || v.clock.clip!==0 ||
              v.clock.startMs!==0 || v.clock.speed!==1 || v.clock.flags!==1 || (v.alpha ?? 1)!==(fx.alpha ?? 1))
            fail("wrong mark flash",start);
          continue;
        }
        checked++;
        if (!seen.length) {fail("missing held aura",start); continue;}
        if (seen.some(v=>(v.alpha ?? 1)!==(fx.alpha ?? 1))) fail("wrong aura opacity",start);
        const kit=part.authored?.AnimKitID;
        if (id(kit)) {
          const segments=Object.values(spells.referenceDefinitions?.tables?.AnimKitSegment?.rows ?? {})
            .filter(row).filter(s=>s.ParentAnimKitID===kit);
          const s=segments[0];
          if (segments.length!==1 || seen.some(v=>!v.clock || v.clock.kit!==kit || v.clock.clip!==s.AnimID ||
              (v.animation ?? 0)!==s.AnimID || v.clock.speed!==s.Speed || v.clock.startMs!==s.AnimStartTime ||
              v.clock.flags!==s.SegmentFlags)) fail("unmatched aura animation kit",start);
        } else if (seen.some(v=>v.clock)) fail("unexpected aura animation kit",start);
        if (!same(seen[0].start,start)) fail("wrong aura start",start);
        // Only a contiguous Birth → Hold handover may split the interval.
        // Decay is a separate non-looping clip and never extends the aura.
        for (let i=1;i<seen.length;i++) {
          const v=seen[i],prev=seen[i-1];
          if (i===1 && same(prev.end,v.start) && (prev.animation ?? 0)===(part.animation?.start ?? 0) &&
              v.animation===(part.animation?.loop ?? 158) && v.animation!==(prev.animation ?? 0)) continue;
          const refresh=state.refresh.find(t=>t>=prev.end && t<=v.start || same(t,v.start));
          fail(refresh===undefined ? "discontinuous aura" : "aura reset on refresh",refresh ?? prev.end);
          break;
        }
        if (!same(seen[seen.length-1].end,end)) fail("wrong aura expiry",end);
      }
    }
  }

  const pending=new Map<string,Map<string,State>>();
  const events=list(raw.events).filter(e=>Number.isSafeInteger(e.timestamp) && e.timestamp>=epoch &&
    e.timestamp<=epoch+scene.duration && (e.fight==null || e.fight===scene.fight) &&
    !e.fake && !e.isFake && !e.tick && /^(apply|refresh|remove)(de)?buff(stack)?$/.test(e.type))
    .sort((a,b)=>a.timestamp-b.timestamp);
  for (const e of events) {
    const spell=e.abilityGameID ?? e.ability?.guid;
    if (!id(spell) || !id(e.targetID)) continue;
    const target=actor(e.targetID,e.targetInstance);
    if (!hosts.has(target)) continue;
    const type=e.type as string;
    const key=[target,spell,type.includes("debuff")].join("/");
    const sources=pending.get(key) ?? new Map<string,State>();
    const at=e.timestamp-epoch;
    if (type.endsWith("stack") || !id(e.sourceID) || e.stack>1) {
      for (const s of sources.values()) s.ambiguous=true;
      continue;
    }
    const source=actor(e.sourceID,e.sourceInstance);
    const prior=sources.get(source);
    if (type.startsWith("remove")) {
      if (prior && sources.size===1 && !prior.ambiguous && prior.start<at)
        verify(spell,target,source,prior,at);
      sources.delete(source);
      if (!sources.size) pending.delete(key);
    } else if (type.startsWith("refresh") && prior) {
      prior.refresh.push(at);
    } else {
      for (const s of sources.values()) s.ambiguous=true;
      sources.set(source,{start:at,refresh:[],ambiguous:sources.size>0 || !type.startsWith("apply")});
      pending.set(key,sources);
    }
  }
  return {checked,issues};
}
