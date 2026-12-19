import type { readPull } from "./log.ts";

type Event = Record<string,unknown> & {type:string;timestamp:number};
type Actor = {id:number;instance:number};
type Resolve = (id:unknown,instance:unknown)=>Actor|undefined;
const spell = (e:Event) => e.abilityGameID ?? (e.ability as {guid?:number} | undefined)?.guid;
const batchMs = 50;

// Only called for held target attachments. The scheduler supplies sorted,
// pull-filtered events and one canonical actor per observed instance.
export function precastTarget(events:readonly Event[], index:number, castMs:number,
  actor:Resolve, pull:ReturnType<typeof readPull>) {
  const start=events[index];
  if (!start || start.type!=="begincast" ||
      start.targetID!=null && start.targetID!==-1 && start.targetID!==0) return;
  const source=actor(start.sourceID,start.sourceInstance);
  if (!source) return;
  const ability=spell(start), due=start.timestamp+castMs;
  const retired=new Set<Actor|undefined>();
  let release:Event|undefined;
  for (let i=index+1;i<events.length;i++) {
    const e=events[i];
    if (e.timestamp>due+batchMs) break;
    if (!release && (e.type==="despawn" || e.type==="summon"))
      retired.add(actor(e.targetID,e.targetInstance));
    if (!release && e.type==="interrupt" && actor(e.targetID,e.targetInstance)===source) {
      const extra=e.extraAbilityGameID ?? (e.extraAbility as {guid?:number} | undefined)?.guid;
      if (!extra || extra===ability) return;
    }
    if (e.type!=="cast" && e.type!=="begincast" || actor(e.sourceID,e.sourceInstance)!==source) continue;
    if (e.type==="begincast") break; // A new windup bounds a cancelled attempt.
    if (spell(e)!==ability) continue;
    // A prior release (even targetless) consumes the attempt. Never skip
    // over it to find a convenient destination or consult damage rows.
    if (release || e.timestamp<=start.timestamp || e.timestamp<due-batchMs) return;
    release=e;
  }
  if (!release) return;
  const target=actor(release.targetID,release.targetInstance);
  if (!target || retired.has(source) || retired.has(target)) return;
  // A near-duplicate start could claim this same release in either order.
  for (let i=index-1;i>=0 && events[i].timestamp>=release.timestamp-castMs-batchMs;i--) {
    const e=events[i];
    if (e.type==="begincast" && spell(e)===ability && actor(e.sourceID,e.sourceInstance)===source) return;
  }
  const from=start.timestamp-pull.startTime, to=release.timestamp-pull.startTime;
  for (const u of pull.units) {
    if (!u.deaths?.some(d=>d.start<=to && d.end>from)) continue;
    const who=actor(u.id,u.instance);
    if (who===source || who===target) return;
  }
  return target;
}
