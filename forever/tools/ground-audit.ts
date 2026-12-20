import type { readPull } from "../src/log.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { attachmentScale } from "../src/effect-scale.ts";

type Row=Record<string,any>;
type Problem={spell:number;at:number;reason:string;actor:string};
const rows=(v:unknown):Row[]=>Array.isArray(v) ? v : [];

// Count each authored part against the final scene. A damage burst with no
// cast is evidence to investigate, never a count of individual area spawns.
export function groundAudit(raw:unknown,pull:ReturnType<typeof readPull>,catalog:any,motion:unknown,visuals:Visual[]) {
  const issues:Problem[]=[];
  let checked=0;
  const targets=(motion as Row)?.targets;
  const actor=(id:number,n:number)=>id+":"+(!pull.players.has(id) && n>0 ? n : 1);
  const evidence=new Map<string,Row[]>();
  const active=new Map<string,Map<string,number>>();
  const events=rows((raw as Row).events).filter(e=>Number.isSafeInteger(e.timestamp) &&
    e.timestamp>=pull.startTime && e.timestamp<pull.startTime+pull.duration &&
    (e.fight==null || e.fight===pull.id) && !e.fake && !e.isFake && !e.tick &&
    /^(cast|damage|heal|summon|applydebuffstack|(apply|remove)(de)?buff)$/.test(e.type)).sort((a,b)=>a.timestamp-b.timestamp);
  for (const e of events) {
    const spell=e.abilityGameID ?? e.ability?.guid;
    const source=actor(e.sourceID,e.sourceInstance), target=actor(e.targetID,e.targetInstance);
    const at=e.timestamp-pull.startTime;
    if (e.type.endsWith("buff")) {
      for (const link of rows(targets?.[spell])) {
        if (!link.trigger || !link.periodMs) continue;
        const key=source+"/"+link.trigger, a=active.get(key) ?? new Map<string,number>();
        if (e.type.startsWith("remove")) {
          if (Math.abs((a.get(target) ?? -Infinity)-at)>50) a.delete(target);
        }
        else a.set(target,at+catalog.spells?.[spell]?.durationMs);
        active.set(key,a);
      }
    }
    const key=source+"/"+spell;
    const group=evidence.get(key) ?? [];
    const carriers=Array.from(active.get(key) ?? []).filter(([,until])=>until+50>=at);
    group.push({spell,source,target,at,type:e.type,carrier:carriers.length===1 ? carriers[0][0] : undefined});
    evidence.set(key,group);
  }
  const bound=new Map<string,Visual[]>();
  for (const v of visuals) {
    if (!v.ground) continue;
    const part=catalog.kits?.[v.kit]?.effects?.[v.ground.part];
    if (part && typeof part.scale==="number" && attachmentScale(v,[1,0,0])!==part.scale)
      issues.push({spell:v.spell,at:v.start,actor:v.ground.source,reason:"wrong ground scale for kit "+v.kit+" part "+v.ground.part});
    const k=[v.spell,v.ground.source,v.ground.stage,v.kit,v.ground.part,v.ground.witness].join("/");
    const parts=bound.get(k) ?? [];
    parts.push(v);
    bound.set(k,parts);
  }
  for (const group of evidence.values()) {
    const {spell,source}=group[0], info=catalog.spells?.[spell];
    // The parent has no Area event. A missing child spell therefore used
    // to produce zero checks even on a full Wild Form phase.
    if (pull.map===2981 && (spell===1269048 || spell===1269933)) {
      for (const aura of group.filter(q=>q.type==="applybuff")) {
        const stop=group.find(e=>e.type==="removebuff" && e.at>aura.at)?.at ?? pull.duration;
        const fail=(at:number,reason:string)=>issues.push({spell:1269525,at,actor:source,reason});
        if (!rows(targets?.[spell]).some(s=>s.trigger===1269526 && s.periodMs===10000) ||
            rows(targets?.[1269526]).filter(s=>s.trigger===1269525).length!==3 ||
            catalog.spells?.[1269525]?.durationMs!==20000) fail(aura.at,"incomplete Assimilation trigger chain");
        for(let at=aura.at+10000;at<stop;at+=10000) {
          checked+=3;
          const parts=bound.get([1269525,source,"Area Trigger Start",250824,0,at].join("/")) ?? [];
          const runs=new Map<string,Visual[]>();
          for (const v of parts) {
            const p=v.ground?.point;
            if (!p || v.fileDataID!==1503052 || v.plantedAt!==at || !Number.isFinite(p.x+p.y)) continue;
            const key=p.x+"/"+p.y;
            const list=runs.get(key) ?? [];
            list.push(v);
            runs.set(key,list);
          }
          if (runs.size!==3) fail(at,"expected three distinct Assimilation pools, found "+runs.size);
          for(const list of runs.values()) {
            const end=Math.min(pull.duration,at+20000);
            const clips=list.filter(v=>v.loop).sort((a,b)=>a.start-b.start);
            if (clips[0]?.start!==at || clips.at(-1)?.end!==end ||
                clips.some((v,i)=>i>0 && v.start!==clips[i-1].end)) fail(at,"wrong Assimilation lifetime");
            if (end>at+800 && !clips.some(v=>v.animation===158 && v.start===at+800))
              fail(at,"missing Assimilation hold");
            if (end<pull.duration && !list.some(v=>v.animation===159 && v.start===end))
              fail(at,"missing Assimilation decay");
          }
          if (runs.size) fail(at,"unrecorded Assimilation destinations");
        }
      }
    }
    // Independent of the renderer's choice of linked visual. Each new stack
    // of Spore-Scarred is a separate ground obligation, including partial
    // dispels with no full removal. Do not lose rows when the track is sparse.
    if (pull.map===2981 && spell===1258753) {
      for (const e of group.filter(q=>q.type==="applydebuff" || q.type==="applydebuffstack")) {
        const at=e.at, actor=e.target;
        const fail=(reason:string)=>issues.push({spell,at,actor,reason});
        const parts=rows(catalog.kits?.[245423]?.effects);
        if (parts.length!==7) fail("incomplete Mycosis kit 245423");
        const point=bound.get([spell,source,"Area Trigger Start",245423,0,at].join("/"))?.[0]?.ground?.point;
        if (point?.estimated) fail("estimated Mycosis position");
        else if (point && !pull.players.get(Number(actor.split(":")[0]))?.samples.some(s=>
          s.t===at && s.x===point.x && s.y===point.y)) fail("unconfirmed Mycosis position");
        for (const [i,p] of parts.entries()) {
          const begin=at+p.delay*1000;
          if (begin>=pull.duration) continue;
          checked++;
          const runs=bound.get([spell,source,"Area Trigger Start",245423,i,at].join("/")) ?? [];
          const file=catalog.effects?.[p.effect]?.fileDataID;
          const first=runs.find(v=>v.start===begin && v.fileDataID===file && v.plantedAt===at);
          if (!first) fail("missing Mycosis kit 245423 part "+i);
          else if (i===6 && Math.max(...runs.filter(v=>v.loop).map(v=>v.end))!==Math.min(at+300000,pull.duration))
            fail("wrong Mycosis hold time");
        }
        if (point) fail("unverified Mycosis growth flag 8");
      }
      continue;
    }
    const refs=rows(info?.visuals).filter(v=>v.difficulty===0 && !v.conditions?.some(Boolean));
    if (refs.length!==1) continue; // ambiguous references handled by expectedSpells
    const casts=group.filter(e=>e.type==="cast");
    const witnesses=casts.slice();
    if (!casts.length) {
      for (const e of group) {
        if (e.type.startsWith("remove") || e.at-(witnesses.at(-1)?.at ?? -Infinity)<=50) continue;
        witnesses.push(e);
      }
    }
    const effects=rows(targets?.[spell]),selectors=effects.flatMap(r=>[r.a,r.b]);
    const aimed=info.speed>0 && effects.some(r=>r.index===0 && r.a===53 && r.b===16 && r.effect===2);
    for (const event of rows(catalog.visuals?.[refs[0].id]?.events)) {
      if (event.target!=="Area" && event.target!=="Missile Destination") continue;
      const kit=catalog.kits?.[event.kit];
      const signals=event.start==="Aura Start" ? group.filter(e=>e.type.startsWith("apply")) :
        event.start==="Aura End" ? group.filter(e=>e.type.startsWith("remove")) : witnesses;
      for (const e of signals) {
        // A named splash destination is witnessed on arrival. Look up
        // the primary damage independently of the scheduled missile.
        const landing=aimed && event.start==="Travel End" && event.end==="One-Shot" &&
          e.type==="cast" && Number(e.target.split(":")[0])>0;
        const next=landing ? casts.find(c=>c.at>e.at)?.at ?? Infinity : e.at;
        const arrivals=landing ? new Set(group.filter(h=>h.type==="damage" && h.target===e.target &&
          h.at>e.at && h.at<next).map(h=>h.at)) : undefined;
        const confirmed=arrivals?.size===1;
        const at=confirmed ? [...arrivals][0] : e.at;
        const fail=(reason:string)=>issues.push({spell,at,actor:source,reason:event.start+" kit "+event.kit+" "+reason});
        if (!kit) { checked++; fail("missing kit"); continue; }
        for (const [part,p] of rows(kit.effects).entries()) {
          const start=at+event.delay+p.delay*1000;
          if (start>=pull.duration) continue;
          checked++;
          const file=catalog.effects?.[p.effect]?.fileDataID;
          const k=[spell,source,event.start,event.kit,part,at].join("/");
          const runs=(bound.get(k) ?? []).filter(v=>v.attachment===-1 && v.fileDataID===file);
          const expected=confirmed ? e.target : selectors.includes(62)||selectors.includes(18) ? source :
            selectors.includes(63) ? e.type==="cast" && !e.target.startsWith("-1:") ? e.target : e.carrier : undefined;
          const problem=(why:string)=>fail("part "+part+" model "+file+" "+why);
          const point=runs[0]?.ground?.point;
          if (point?.estimated) { problem("estimated "+point.method); continue; }
          if (!expected && !point) { problem(casts.length ? "unresolved destination" : "no cast or confirmed destination"); continue; }
          const first=runs.find(v=>Math.abs(v.start-start)<.001);
          if (!first) { problem("missing ground start"); continue; }
          if (!point && runs.some(v=>actor(v.id,v.instance)!==expected || v.plantedAt!==at)) { problem("wrong ground anchor"); continue; }
          if (event.end==="Area Trigger End" && info.durationMs>0) {
            let stop=start;
            for (const v of runs.filter(v=>v.loop).sort((a,b)=>a.start-b.start)) {
              if (Math.abs(stop-v.start)>.001) { problem("ground gap or overlap"); break; }
              stop=v.end;
            }
            if (stop!==Math.min(pull.duration,at+info.durationMs)) problem("wrong ground lifetime");
          }
        }
        for (const proc of rows(kit.proceduralEffects)) {
          if ((proc.type===0 || proc.type===12) && proc.values?.[1]===0) continue;
          checked++;
          fail("unverified ground procedure "+proc.id);
        }
      }
    }
  }
  return {checked,issues};
}
