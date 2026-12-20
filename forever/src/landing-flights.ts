import { distance } from "./ground-fit.ts";
import type { readPull } from "./log.ts";
import type { Plan, Trace, Visual } from "./spell-visuals.ts";
import { compileTrack } from "./track.ts";

type Row=Record<string,unknown>;
type Event=Row & {timestamp:number;type:string};
const ability=(e:Event)=>e.abilityGameID ?? (e.ability as Row|undefined)?.guid;

// Some targetless area casts are dummy selectors. The missile spell itself
// is silent in the log, but its SpellEffect 32 names the logged splash.
// Invert that link only for already located, radius-bounded Travel Ends.
export function landingFlights(pull:ReturnType<typeof readPull>,events:Event[],visuals:Visual[],
    spells:Row,targets:Row,resolve:(id:number)=>Plan,length:(file:number,clip:number)=>number,
    trace?:(v:Visual,t:Trace)=>void) {
  const hits=visuals.filter(v=>v.ground?.stage==="Travel End" && v.ground.point?.splashRadius);
  if (!hits.length) return;
  const children=new Set(hits.map(v=>v.spell));
  const parents=new Map<number,number[]>();
  for (const key of Object.keys(targets)) {
    const rows=targets[key];
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (r?.effect!==32 || r.a!==63 || r.b!==0 || !children.has(r.trigger)) continue;
      const list=parents.get(r.trigger) ?? [];
      list.push(Number(key));
      parents.set(r.trigger,list);
    }
  }
  for (const child of children) {
    const links=parents.get(child), damage=targets[child];
    if (links?.length!==1 || !Array.isArray(damage) ||
        !damage.some(r=>r?.effect===2 && r.a===87 && r.b===16)) continue;
    const spell=links[0], {info,stages}=resolve(spell), {name,iconFile,speed}=info;
    const parts=stages.get("Missile");
    if (!name || !iconFile || !info.schoolMask || typeof speed!=="number" || !(speed>0) || parts?.length!==1) continue;
    const {model,part,motion,ranged,destination}=parts[0];
    if (!model || destination===undefined) continue;
    // The dummy has no explicit trigger. Require the same spell art and
    // school, a source-area selector and one unambiguous measured release.
    const releases=events.filter(e=>{
      if (e.type!=="cast" || Number(e.targetID)>0) return false;
      const id=Number(ability(e)), cast=spells[id] as Row|undefined, rows=targets[id];
      return cast?.name===name && cast.iconFile===iconFile && cast.schoolMask===info.schoolMask &&
        cast.speed===0 && Array.isArray(cast.visuals) && !cast.visuals.length &&
        Array.isArray(rows) && rows.length===1 && rows[0]?.effect===3 && rows[0].a===22 && rows[0].b===15;
    });
    // Compile each source track once. A directly logged missile belongs to
    // the regular projectile matcher, even if a dummy cast also exists.
    const launches=new Map<string,{start:number;x:number;y:number}[]>();
    for (const unit of pull.units) {
      const same=(e:Event)=>e.sourceID===unit.id && (e.sourceInstance||1)===unit.instance;
      const casts=releases.filter(same);
      if (!casts.length || events.some(e=>same(e) && ability(e)===spell)) continue;
      const pose=compileTrack(unit.track,unit.type==="NPC");
      const starts=casts.flatMap(e=>{
        const start=e.timestamp-pull.startTime, p=pose(start);
        if (p.kind!=="observed" || unit.deaths?.some(d=>d.start<=start && start<d.end)) return [];
        return [{start,x:p.x,y:p.y}];
      });
      launches.set(unit.id+":"+unit.instance,starts);
    }
    const seen=new Set<string>();
    for (const hit of hits) {
      if (hit.spell!==child || !stages.get("Impact")?.some(r=>r.model?.fileDataID===hit.fileDataID)) continue;
      const {id,instance}=hit, point=hit.ground!.point!, end=point.at;
      const key=[id,instance,end,point.x,point.y].join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      const matches=launches.get(id+":"+instance)?.filter(from=>from.start<end &&
        Math.abs(distance(from,point)-speed*(end-from.start)/1000)<=point.splashRadius!);
      if (matches?.length!==1) continue;
      const v:Visual={...model,id,instance,spell,start:matches[0].start,end,
        missile:{point,attachment:destination,speed,motion,ranged}};
      if (length(model.fileDataID,144)) v.animation=144;
      trace?.(v,{stage:"Missile",kit:model.kit,part});
      visuals.push(v);
    }
  }
}
