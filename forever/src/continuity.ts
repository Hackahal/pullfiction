import {driveGap} from "./driver.ts";
import type {Engagement} from "./engagements.ts";
import type {Positioned, Missing} from "./frame.ts";
import type {Unit} from "./log.ts";
import type {MotionEvent} from "./motion-events.ts";
import type {Pose,Sample} from "./track.ts";

type Ground=(x:number,y:number)=>number|undefined;
type Sampler=(time:number)=>Positioned|Missing;
const outside={kind:"unknown",reason:"outside"} as const;
const ease=(t:number)=>t*t*(3-2*t);

// Ask the ordinary keyboard driver to fit short, plausible holes. Never
// synthesize inputs through a spell, blocked path, life boundary or cliff.
function bridge(a:Sample,b:Sample,unit:Unit,events:MotionEvent[],floor:Ground){
  const dt=b.t-a.t;
  if(dt>6000||Math.hypot(b.x-a.x,b.y-a.y)>7*dt/1000||unit.track.blocked?.[a.t]||
     events.some(e=>e.start<b.t&&e.end>=a.t))return;
  const at=driveGap(a,b,unit.track.breaks);
  let z=floor(a.x,a.y);
  for(let t=a.t+80;t<b.t+80;t+=80){
    const p=at(Math.min(t,b.t));
    if(p.kind==="unknown"||Math.hypot(p.vx,p.vy)>8)return;
    const next=floor(p.x,p.y);
    if(z===undefined||next===undefined||Math.abs(next-z)>1)return;
    z=next;
  }
  return at;
}

// Presentation only. All decisions use encounter time and immutable samples,
// so seeking to a hole gives the same pose as playing through it.
export function continuous(unit:Unit,duration:number,start:number,lives:Engagement[],
                           events:MotionEvent[],floor:Ground,raw:Sampler):Sampler{
  const {samples,stationary}=unit.track;
  if(!samples.length)return raw;
  if(unit.type==="Pet"){
    if(!unit.totemHolds)return raw;
    const holds=unit.totemHolds.map(i=>({a:samples[i],b:samples[i+1]}));
    return time=>{
      const pose=raw(time);
      if(pose.kind==="observed"||pose.kind==="interpolated"&&pose.deadSince!==undefined)return pose;
      // Even a short interpolation can straddle a relocation or replacement.
      const span=holds.find(({a,b})=>a.t<time&&time<b.t);
      if(!span)return pose.kind==="unknown"?pose:outside;
      if(pose.kind!=="unknown"||pose.reason!=="sparse")return pose;
      const z=floor(span.a.x,span.a.y);
      return z===undefined?pose:{...span.a,t:time,z,kind:"interpolated",continuity:"held",vx:0,vy:0};
    };
  }
  const player=unit.type==="Player";
  // The Battalion bosses withdraw and return in rotation. A long
  // break between their two appearances is a bench phase. Holding the
  // outgoing pose here can put Basaltus directly on top of Astraea.
  const rotates=unit.type==="NPC"&&[250080,250081,261790].includes(unit.entry);
  const first=samples[0].t,last=samples.at(-1)!.t;
  const entry=lives[0],exit=lives.at(-1);
  const summoned=entry?.first==="summon";
  const seen=stationary?.start??(summoned?entry.start-start:Math.min(first,entry?entry.start-start:first));
  const until=stationary?.end??Math.max(last,exit?exit.end-start:last,unit.deaths?.at(-1)?.start??0);
  const prePull=!summoned&&!stationary&&!player;
  const from=player||prePull&&seen<=1000?0:prePull?seen-650:seen;
  const full=from===0?0:prePull?seen:from+320;
  const end=player||until>=duration-650?duration:until+650;
  const paths=new Map<number,((t:number)=>Pose)|undefined>();
  // Discard simultaneous contradictory coordinates as anchors. Resolve
  // floor lazily, once per endpoint used, rather than on every frame.
  const anchors=samples.filter((s,i)=>s.t!==samples[i-1]?.t&&s.t!==samples[i+1]?.t);
  const adjacent=player&&samples.length!==anchors.length?
    new Map(samples.map((s,i)=>[s,samples[i+1]])):undefined;
  const heights=new Map<Sample,number|undefined>();
  function supported(i:number,step:number){
    for(;i>=0&&i<anchors.length;i+=step){
      const s=anchors[i];
      if(!heights.has(s))heights.set(s,floor(s.x,s.y));
      if(heights.get(s)!==undefined)return s;
    }
  }
  function fill(time:number,gap:Missing,dead?:{start:number}):Positioned|Missing{
    const t=dead?.start??time;
    let lo=0,hi=anchors.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(anchors[mid].t<=t)lo=mid+1;else hi=mid;
    }
    const a=supported(lo-1,-1),b=supported(lo,1);
    if(!a&&!b)return gap;
    if(rotates&&!dead&&a&&b&&b.t-a.t>10000){
      const entering=b.t-time<time-a.t,anchor=entering?b:a;
      const opacity=ease(Math.max(0,1-Math.abs(time-anchor.t)/650));
      if(!opacity)return outside;
      return {...anchor,z:heights.get(anchor)!,t:time,kind:"interpolated",continuity:"held",vx:0,vy:0,opacity};
    }
    if(player&&!dead&&gap.reason==="sparse"&&a&&b&&a===anchors[lo-1]&&b===anchors[lo]&&
       (!adjacent||adjacent.get(a)===b)){
      if(!paths.has(a.t))paths.set(a.t,bridge(a,b,unit,events,floor));
      const p=paths.get(a.t)?.(t);
      if(p&&p.kind!=="unknown"){
        const z=floor(p.x,p.y);
        if(z!==undefined)return {...p,z,continuity:"inferred",motion:p.motion&&{...p.motion,evidence:"uncertain"}};
      }
    }
    const blink=a&&b&&events.find(e=>e.kind==="teleport"&&a.t<e.start&&e.start<=t);
    const anchor=(blink?b:a??b)!;
    return {...anchor,z:heights.get(anchor)!,t:time,kind:"interpolated",continuity:"held",vx:0,vy:0,
      deadSince:dead?.start,motion:!player||dead?undefined:{
        forward:0,left:0,mode:"idle",evidence:"uncertain",yards:0,elapsed:0,twist:0,
        phase:{gait:"stand",start:blink?blink.start:a?.t??0}
      }};
  }
  return time=>{
    if(time<0||time>duration)return outside;
    const dead=unit.deaths?.find(d=>d.start<=time&&time<d.end);
    if(!dead&&(time<from||time>end||stationary&&time>=stationary.end))return outside;
    const sample=raw(time);
    const pose=sample.kind==="unknown"?fill(time,sample,dead):sample;
    if(pose.kind==="unknown"||dead||player)return pose;
    const fadeIn=time<full?(time-from)/(full-from):1;
    const fadeOut=end<duration&&time>until?(end-time)/(end-until):1;
    const opacity=ease(Math.min(fadeIn,fadeOut));
    return opacity<=0?outside:opacity<1?{...pose,opacity}:pose;
  };
}
