import type { Appearance } from "./appearance.ts";
import { animationWindow, type Cue } from "./cues.ts";
import type { Unit } from "./log.ts";
import type { PreviousPose } from "./skin.ts";
import { compileTrack, type Pose } from "./track.ts";

type Gait = { start:number; since:number; id:number };
type Sequence = { id:number; variation:number; duration:number; blendMs:number };
type Window = ReturnType<typeof animationWindow>;

// Creatures have no recorded movement keys. Derive gait changes once from
// the same Hermite velocities used for their positions. Include each knot
// and sample between knots at 60 Hz independently of rendering or seeking.
export function creatureGaits(unit:Unit, cues:readonly Cue[]=[], appearance?:Appearance) {
  const at = compileTrack(unit.track,unit.type==="NPC");
  const phases:Gait[] = [];
  let current:Gait | undefined;
  let lastTime = 0;
  function observe(pose:Pose) {
    if (pose.kind==="unknown") {
      current = undefined;
      return;
    }
    const speed = Math.hypot(pose.vx,pose.vy);
    const id = speed > .1 ? speed < 4 ? 4 : 5 : 0;
    // Locate the threshold inside the interval. A steep acceleration can
    // cross both thresholds between samples, briefly passing through Walk.
    if (current && current.id!==id && pose.t-lastTime>.001) {
      observe(at((lastTime+pose.t)/2));
      observe(pose);
      return;
    }
    lastTime = pose.t;
    if (current?.id===id) return;
    current = {start:pose.t, since:current?.since ?? pose.t, id};
    phases.push(current);
  }
  const {samples} = unit.track;
  for (let i=0; i<samples.length; i++) {
    const a=samples[i], b=samples[i+1];
    observe(at(a.t));
    if (!b || b.t<=a.t) continue;
    const mid=at((a.t+b.t)/2);
    if (mid.kind==="unknown") current=undefined;
    else if (a.x!==b.x || a.y!==b.y) {
      const steps=Math.max(2,Math.ceil((b.t-a.t)*60/1000));
      for (let j=1; j<steps; j++) observe(at(a.t+(b.t-a.t)*j/steps));
    }
  }
  function phaseAt(time:number) {
    let lo=0, hi=phases.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (phases[mid].start<=time) lo=mid+1; else hi=mid;
    }
    return phases[lo-1];
  }

  // Benilla's engaged idle is ReadyUnarmed (25) with an empty hand.
  // WCL omits the engagement flag. Estimate it only between recorded
  // swings in the same life, coverage span and form, never outside them.
  const ready:{start:number;end:number}[]=[];
  let stance:typeof ready[number] | undefined;
  for (const cue of cues) {
    if (cue.kind==="stop") stance=undefined;
    if (cue.kind!=="melee" || unit.type==="Player") continue;
    const gait=phaseAt(cue.t);
    if (!gait || at(cue.t).kind==="unknown") continue;
    const latest=appearance?.forms.findLast(f=>f.start<=cue.t);
    const form=latest && latest.end>cue.t ? latest : undefined;
    const display=form ? form.display : appearance?.base;
    if (display?.equipment?.some(e=>e.weapon)) continue;
    const since=Math.max(gait.since,form?.start ?? latest?.end ?? -Infinity);
    if (!stance || stance.start<since) {
      stance={start:cue.t,end:cue.t};
      ready.push(stance);
    } else stance.end=cue.t;
  }
  return (time:number) => {
    const gait=phaseAt(time);
    if (gait?.id!==0) return gait;
    const engaged=ready.findLast(r=>r.start<=time);
    return engaged && time<engaged.end ? {...gait,id:25,start:Math.max(gait.start,engaged.start)} : gait;
  };
}

// A creature's actions replace the full body. Only blend from an outgoing
// pose on the same skeleton, in the same uninterrupted observation span.
export function creatureClip(gaitAt:ReturnType<typeof creatureGaits>|undefined, sequences:readonly Sequence[],
                             cues:readonly Cue[], origin:number, window:Window, time:number,
                             depth=0):Omit<PreviousPose,"age"> {
  const gait=gaitAt?.(time);
  const action=window && time<window.end ? window : undefined;
  const id=action?.id ?? gait?.id ?? 0;
  const sequence=sequences.find(s=>s.id===id && !s.variation) ??
    sequences.find(s=>s.id===0 && !s.variation);
  const clip={id:sequence?.id ?? 0,elapsed:action?.elapsed ?? time-origin};
  if (!gait || !sequence?.blendMs || depth>=12) return clip;
  const change=action?.start ?? Math.max(gait.start,window?.end ?? -Infinity);
  const age=time-change;
  if (change<=Math.max(origin,gait.since) || age>=sequence.blendMs) return clip;
  const before=change-.001;
  const prior=creatureClip(gaitAt,sequences,cues,origin,animationWindow(cues,before,sequences),
    before,depth+1);
  return {...clip,previous:{...prior,age}};
}
