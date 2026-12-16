import type { Pose, Sample } from "./track.ts";

export type LifeEvent={t:number;kind:"death"|"resurrect"|"summon"|"alive"};
export type Death={start:number;end:number;anchor?:Sample;returnBy?:LifeEvent["kind"]};

// Keep life intervals separate from movement samples. Repeated death
// records without a new life must not restart the animation.
export function deathWindows(events:LifeEvent[],samples:readonly Sample[],duration:number) {
  const deaths:Death[]=[];
  let since=0,dead:Death|undefined;
  for (const {kind,t} of events.sort((a,b)=>a.t-b.t)) {
    if (kind==="death") {
      if (dead) continue;
      const i=samples.findLastIndex(s=>s.t<=t && s.t>=since);
      const anchor=i>=0 && samples[i-1]?.t!==samples[i].t ? samples[i] : undefined;
      dead={start:t,end:duration+1,anchor};
      deaths.push(dead);
    } else {
      if (kind==="alive" && (!dead || t<=dead.start+100)) continue;
      if (dead) {
        dead.end=t;
        dead.returnBy=kind;
        dead=undefined;
      }
      since=t;
    }
  }
  return deaths;
}

export function lifeTrack(at:(t:number)=>Pose,deaths?:Death[]):(t:number)=>Pose {
  if (!deaths?.length) return at;
  return t=>{
    const dead=deaths.find(d=>d.start<=t && t<d.end);
    if (!dead) return at(t);
    if (!dead.anchor) return {kind:"unknown",reason:"boundary"};
    return {...dead.anchor,kind:"interpolated",t,vx:0,vy:0,deadSince:dead.start};
  };
}

type Sequence={id:number;duration:number;variation:number};
export const fallSequence=(sequences:readonly Sequence[])=>sequences.find(s=>s.id===1&&!s.variation&&s.duration>0);

// Classic rigs without Dead (6) hold the last frame of Death (1).
// Sample just inside the half-open M2 clock so the fall cannot repeat.
export function deathClip(sequences:readonly Sequence[],age:number) {
  const fall=fallSequence(sequences),held=sequences.find(s=>s.id===6&&!s.variation&&s.duration>0);
  if (held && (!fall || age>=fall.duration)) return {id:6,elapsed:age-(fall?.duration ?? 0)};
  if (fall) return {id:1,elapsed:Math.min(age,fall.duration-.001)};
}
