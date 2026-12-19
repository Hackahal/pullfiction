import { compileTrack } from "./track.ts";
import type { readPull } from "./log.ts";

type Actor = { id:number; instance:number };
export type FlightTime = { start:number; end:number; from?:Actor; estimated?:"launch"|"arrival" };
type Event = {
  spell:number; source:Actor; target?:Actor; speed:number; t:number;
  kind:"cast"|"result"|"aura"; aimed?:boolean; emit:(flight:FlightTime)=>void;
};
type Launch = Event & { used:Set<Actor>; hops?:ChainHops };

// Same-timestamp hits have no measurable flight between them. Give them
// the same incoming origin instead of inventing an order in that batch.
export class ChainHops {
  private latest?:{actor:Actor;t:number};
  private prior?:{actor:Actor;t:number};
  origin(t:number){
    return this.latest?.t===t?this.prior:this.latest;
  }
  arrive(actor:Actor,t:number){
    if(this.latest?.t!==t)this.prior=this.latest;
    this.latest={actor,t};
  }
}
const key=(a:Actor)=>a.id+":"+a.instance;

// The earlier replay importer kept at most 30 s of outstanding launches.
// That's a last resort for positions missing from the log, not a duration.
const horizon=30_000;

/** Match by caster instance, spell and recipient. One release may launch
 * several shots, and several releases can be airborne for the same target. */
export function projectiles(pull:ReturnType<typeof readPull>, targets:Record<string,unknown>) {
  const groups=new Map<string,Event[]>();
  const units=new Map(pull.units.map(u=>[key(u),u]));
  const tracks=new Map<Actor,ReturnType<typeof compileTrack>>();
  function position(a:Actor,t:number) {
    let at=tracks.get(a);
    if (!at) {
      const u=units.get(key(a));
      if (!u) return;
      at=compileTrack(u.track,u.type==="NPC");
      tracks.set(a,at);
    }
    const p=at(t);
    if (p.kind!=="unknown") return p;
  }
  // Only horizontal positions are reported. Do not extrapolate beyond a
  // track, across a teleport, or out of the selected pull to infer timing.
  function travel(v:Event, target:Actor, start:number, end:number, from=v.source) {
    const a=position(from,start), b=position(target,end);
    if (!a || !b) return;
    return Math.round(1000*Math.hypot(a.x-b.x,a.y-b.y)/v.speed);
  }
  function add(event:Event) {
    const k=key(event.source)+":"+event.spell;
    const events=groups.get(k) ?? [];
    events.push(event);
    groups.set(k,events);
  }
  // DEST_TARGET_ENEMY followed by UNIT_DEST_AREA_ENEMY has one primary.
  // Only a named release and its own damage result can time the flight.
  // A later cast closes the window, even if it names a different unit.
  function resolveAimed(events:Event[],missing:(spell:number,reason:string)=>void) {
    const pending=new Map<Actor,Event>();
    for (let i=0;i<events.length;i++) {
      const cast=events[i], {source,target,t,spell}=cast;
      if (cast.kind!=="cast") continue;
      let hit:Event|undefined, ambiguous=false;
      for (let j=i+1;j<events.length;j++) {
        const e=events[j];
        if (e.kind==="cast" || e.t-t>horizon) break;
        if (e.kind!=="result" || e.target!==target) continue;
        if (hit && hit.t!==e.t) ambiguous=true;
        hit=e;
      }
      if (!target || !hit || ambiguous || hit.t<=t) {
        missing(spell,"no unique primary result");
        if (target) pending.set(target,cast);
        continue;
      }
      const end=hit.t;
      // Reuse the direct-shot batching allowance. Horizontal distance
      // understates flight from an airborne caster. Never invent a clock.
      const plausible=(release:Event)=>{
        const dt=end-release.t, ms=travel(release,target,release.t,end);
        return ms!==undefined && dt<=horizon && dt<=ms+Math.max(1500,ms) && dt>=ms-Math.max(750,ms*.75);
      };
      const prior=pending.get(target);
      pending.delete(target);
      if (!plausible(cast) || prior && plausible(prior) ||
          units.get(key(source))?.deaths?.some(d=>d.start<=t && t<d.end) ||
          units.get(key(target))?.deaths?.some(d=>d.start<end && t<d.end)) {
        missing(spell,"unconfirmed primary destination");
        continue;
      }
      hit.emit({start:t,end});
    }
  }
  function resolve(missing:(spell:number,reason:string)=>void) {
    for (const events of groups.values()) {
      // SpellEffect implicit targets are distinct from the victims of
      // splash damage. A bomb has one unobserved ground aim, not a missile
      // for each victim. Source-area bolts do have separate destinations.
      const {spell}=events[0], rows=targets[spell];
      const primary=Array.isArray(rows) ? rows.find(r=>r?.index===0) : undefined;
      const area=primary?.a===22 && (primary.b===7 || primary.b===15);
      const chain=Number.isSafeInteger(primary?.chain) && primary.chain>1 ? primary.chain : 1;
      if (primary?.a===16 || primary?.b===16 || primary?.a===86) {
        if (events.some(e=>e.aimed)) resolveAimed(events,missing);
        else missing(spell,"no world destination");
        continue;
      }
      const launches:Launch[]=[], direct=new Map<Actor,number[]>();
      for (const e of events) {
        if (e.kind==="cast") launches.push({...e,used:new Set(),hops:chain>1&&!area?new ChainHops():undefined});
        if (e.kind==="result" && e.target) {
          const hits=direct.get(e.target) ?? [];
          hits.push(e.t);
          direct.set(e.target,hits);
        }
      }
      let first=0;
      const last=new Map<Actor,number>();
      for (const e of events) {
        const {target,t}=e;
        if (e.kind==="cast" || !target || last.get(target)===t) continue;
        // A hit and its applied debuff often occupy the same server batch.
        if (e.kind==="aura" && direct.get(target)?.some(at=>Math.abs(at-t)<=100)) continue;
        last.set(target,t);
        while (first<launches.length && launches[first].t<t-horizon) first++;
        let best:Launch|undefined, score=Infinity;
        for (let i=first;i<launches.length && launches[i].t<=t;i++) {
          const cast=launches[i];
          if (cast.used.has(target)) continue;
          const secondary=cast.target!==target;
          // Only a targeted chain can change origin. A source-area volley
          // always launches from the caster, regardless of arrival order.
          const hop=secondary?cast.hops?.origin(t):undefined;
          const start=hop?.t??cast.t;
          const dt=t-start, expected=travel(e,target,start,t,hop?.actor);
          const error=expected===undefined ? 0 : Math.abs(expected-dt);
          // A distant stale cast must not steal a triggered bolt. Keep
          // measured times through the server's batching and miss delays.
          if (expected!==undefined && dt>expected+Math.max(1500,expected)) {
            // An isolated direct result is stronger evidence than horizontal
            // distance. Preserve the guard for splash, ambiguous releases,
            // competing results, and stale casts from other target instances.
            if (e.kind!=="result" || cast.target!==target || primary?.a!==6 || chain>1) continue;
            const competing=launches.some(other=>other!==cast && other.target===target &&
              other.t<=t && other.t>=t-horizon && !other.used.has(target));
            if (competing) continue;
            const next=launches.find(other=>other.target===target && other.t>cast.t);
            const anotherHit=direct.get(target)?.some(at=>at!==t && at>cast.t && at<(next?.t ?? cast.t+horizon));
            if (anotherHit) continue;
          }
          if (secondary) {
            if (!area) {
              if (!cast.target||!cast.hops) continue;
              const pending=!cast.used.has(cast.target);
              // The first victim can be logged after another hit in the same batch.
              if (pending&&!direct.get(cast.target)?.includes(t)) continue;
              if (cast.used.size+Number(pending)>=chain) continue;
            }
            if (expected!==undefined && error>Math.max(750,expected*.75)) continue;
          }
          // A volley can arrive in any target order. For repeated hits on
          // the explicitly named unit, consume its releases in FIFO order.
          const cost=secondary ? horizon+error : 0;
          if (cost+50<score) { best=cast; score=cost; }
        }
        if (best) {
          best.used.add(target);
          if(best.hops){
            const hop=best.hops.origin(t);
            if(hop)e.emit({start:hop.t,end:t,from:hop.actor});
            else if(t>best.t)e.emit({start:best.t,end:t});
            best.hops.arrive(target,t);
          }else if (t>best.t) e.emit({start:best.t,end:t});
        } else if (e.kind==="result" && !launches.length) {
          // Some triggered bolts log the result alone. Solve backwards for
          // a moving source; the result itself stays on its measured clock.
          // A missile may still be airborne when its caster dies. Start
          // the solve at the last witnessed living pose, never the corpse.
          const death=units.get(key(e.source))?.deaths?.find(d=>d.start<=t&&t<d.end);
          const latest=death?.anchor?.t??t;
          if(t-latest>horizon)continue;
          let start=latest;
          for (let i=0;i<5;i++) {
            const ms=travel(e,target,start,t);
            if (!ms || ms>horizon || ms>t) { start=t; break; }
            const next=Math.min(latest,t-ms);
            if (start===next) break;
            start=next;
          }
          if (start<t && position(e.source,start)) e.emit({start,end:t,estimated:"launch"});
        }
      }
      for (const cast of launches) {
        const {target,t}=cast;
        if (!target) {
          if (!cast.used.size) missing(cast.spell,"no unit destination");
          continue;
        }
        if (cast.used.has(target)) continue;
        // Cast-only projectiles have a destination, but no proof of a hit.
        // Predict their flight from the client speed. Never synthesize damage.
        const ms=travel(cast,target,t,t);
        if (ms && ms<=horizon && t+ms<=pull.duration && position(target,t+ms))
          cast.emit({start:t,end:t+ms,estimated:"arrival"});
        else missing(cast.spell,"no matching result");
      }
    }
  }
  return {add,resolve};
}
