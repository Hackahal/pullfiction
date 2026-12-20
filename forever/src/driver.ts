import type { MotionEvent } from "./motion-events.ts";
import { partition, wrap, type Pose, type Sample, type Track, type TravelGap } from "./track.ts";

type Axis = -1 | 0 | 1;
type Gait = "stand" | "walk" | "run" | "sprint" | "backpedal";
type Phase = { gait:Gait; start:number };
export type Motion = {
  forward: Axis; left: Axis;
  mode: "idle" | "walk" | "run" | "backpedal" | "charge" | "forced" | "root" | "stun";
  evidence: "inferred" | "uncertain" | "spell";
  spell?: number;
  yards: number;
  elapsed: number;
  twist: number;
  phase: Phase;
};
type Stick = Pick<Motion, "forward" | "left">;
const zero: Stick = {forward:0,left:0};
const directions: (Stick & {angle:number})[] = [];
for (const forward of [1,0,-1] as const) for (const left of [0,1,-1] as const)
  if (forward || left) directions.push({forward,left,angle:Math.atan2(left,forward)});

// Benilla net/motion/remote.rs and net::current_speed. Ground movement is
// the normalized sum of forward and strafe axes, with no diagonal speedup.
export function velocity(facing: number, keys: Stick, run: number, walk = false) {
  const {forward, left} = keys;
  const speed = walk ? Math.min(2.5, run) : forward < 0 ? Math.min(4.5, run) : run;
  const gain = speed / (Math.hypot(forward, left) || 1);
  const c = Math.cos(facing), s = Math.sin(facing);
  return {x:(forward*c-left*s)*gain, y:(forward*s+left*c)*gain};
}

const sinc = (a: number) => Math.abs(a) < 1e-8 ? 1 : Math.sin(a)/a;
const dist = (a: Sample, b: Sample) => Math.hypot(b.x-a.x,b.y-a.y);
const heading = (a: Sample, b: Sample) => Math.atan2(b.y-a.y,b.x-a.x);
const diff = (a: number,b: number) => Math.abs(wrap(a-b));
type Step = { keys: Stick; angle: number; sweep: number; length: number; duration: number };
type Window = { start:number; end:number; step:Step; x:number; y:number; yards:number; elapsed:number;
  walk:boolean; from:number; twist:number; phase:Phase };
type Plan = { windows:Window[]; event?:MotionEvent; uncertain:boolean; turnStart:number; turnEnd:number;
  restFrom:number; rest:Phase };
const maxImpulseSpeed = 50;
const travelTolerance = 1.14;

function pace(track: Track, gaps: (string|undefined)[], effects: readonly MotionEvent[]) {
  // Estimate persistent bonuses, e.g. boots, only from sustained, nearly
  // straight runs with no temporary speed effect. Do not infer a key from class.
  const sustained: number[] = [];
  for (let i=0; i<gaps.length; i++) {
    const a=track.samples[i], b=track.samples[i+1];
    if (gaps[i] || b.t-a.t < 125 || a.facing === null || b.facing === null ||
        diff(a.facing,b.facing) > .14 || diff(heading(a,b),a.facing) > 1.7) continue;
    const speed = dist(a,b)*1000/(b.t-a.t);
    if (speed >= 6.5 && speed <= 9 && !effects.some(e => e.start < b.t && e.end > a.t)) sustained.push(speed);
  }
  if (sustained.length < 5) return 7;
  sustained.sort((a,b)=>a-b);
  return Math.max(7,sustained[Math.floor(sustained.length/2)]);
}

function fit(a: Sample, b: Sample, before: Sample | undefined, after: Sample | undefined,
             run: number, event?: MotionEvent): Plan {
  const gap = b.t-a.t;
  let start = a.t, end = b.t;
  const length = dist(a,b), angle = heading(a,b);
  const yaw = a.facing ?? b.facing ?? angle;
  const sweep = b.facing === null ? 0 : wrap(b.facing-yaw);
  const result: Plan = {windows:[], uncertain:false, event, turnStart:start, turnEnd:end,
    restFrom:0,rest:{gait:"stand",start}};
  if (!length) return result;
  const locked = event && (event.kind === "root" || event.kind === "stun");
  if (locked) {
    if (event.start <= start) start = Math.min(end,event.end);
    else if (event.end >= end) end = Math.max(start,event.start);
    else if (event.start-start >= end-event.end) end = event.start;
    else start = event.end;
  }
  if (event?.kind === "charge" && event.start < end) {
    // A combat event can arrive after movement began. Never compress the
    // whole displacement into a few milliseconds just to match that clock.
    if (length*1000 <= maxImpulseSpeed*(end-event.start)) start = Math.max(start,event.start);
    else result.uncertain=true;
  }
  const forced = event?.kind === "charge" || event?.kind === "forced" || start === end;
  if (start === end) { start=a.t; end=b.t; result.uncertain=true; }
  const span = end-start;
  const prev = before && dist(before,a) > .04 ? heading(before,a) : undefined;
  const next = after && dist(b,after) > .04 ? heading(b,after) : undefined;
  const enter = prev === undefined ? 0 : Math.max(0, Math.cos(prev-angle));
  const leave = next === undefined ? 0 : Math.max(0, Math.cos(next-angle));

  // A held input under a turn travels on an arc. Integrate the rotating
  // velocity analytically. A large instant mouse turn can instead precede
  // or follow the input. Preserve both observed facings in all three cases.
  const choices = [
    {sweep, offset:sweep/2, penalty:Math.abs(sweep)*.04, pivot:0},
    {sweep:0, offset:0, penalty:.025, pivot:1},
    {sweep:0, offset:sweep, penalty:.025, pivot:-1},
  ];
  let best = Infinity, pivot=0, mismatch=0;
  let steps: Step[] = [];
  for (const d of directions) for (const option of choices) {
    const turn = option.sweep;
    const path = length / sinc(turn/2);
    const duration = 1000*path/(d.forward < 0 ? Math.min(4.5,run) : run);
    const error = diff(angle, yaw+d.angle+option.offset);
    // Prefer a continuous turn over a snap when only the arc explains a
    // full-speed interval. An isolated tap still has room for a rest.
    const timeError = Math.min(.25,Math.abs(1-duration/span));
    const score = error + option.penalty + .45*timeError + .35*Math.max(0,duration/span-1.08);
    if (score >= best) continue;
    best=score; pivot=option.pivot; mismatch=error;
    steps=[{keys:d, angle:angle-turn/2, sweep:turn, duration, length:path}];
  }
  // Solve the time spent on each of two directions. Accept a corner only
  // when both durations are positive, fit in the gap and improve the match.
  if (!forced && gap>=120 && a.facing!==null && b.facing!==null && (mismatch>.065 || (enter && leave))) {
    for (const first of directions) {
      const v=velocity(yaw,first,run), h0=yaw+first.angle;
      if (diff(h0,angle)>1.65) continue;
      for (const last of directions) {
        const h1=yaw+sweep+last.angle;
        if (diff(h1,angle)>1.65 || diff(h0,h1)>2.45) continue;
        const w=velocity(yaw+sweep,last,run), det=v.x*w.y-v.y*w.x;
        if (Math.abs(det)<.01) continue;
        const u=((b.x-a.x)*w.y-(b.y-a.y)*w.x)/det*1000;
        const z=((b.y-a.y)*v.x-(b.x-a.x)*v.y)/det*1000;
        if (u<40 || z<40 || u+z>span*1.12) continue;
        const match = (prev !== undefined && diff(prev,h0)<.18 ? 1 : 0) +
          (next !== undefined && diff(next,h1)<.18 ? 1 : 0);
        // Two positive durations alone admit several arbitrary detours.
        // Require an adjacent observation to support one of the directions.
        if (!match) continue;
        const score=.13+.04*diff(h0,h1)+.5*Math.max(0,(u+z)/span-1)-.055*match;
        if (best<=score) continue;
        best=score; mismatch=0; pivot=0;
        steps=[{keys:first,angle:h0,sweep:0,length:Math.hypot(v.x,v.y)*u/1000,duration:u},
          {keys:last,angle:h1,sweep:0,length:Math.hypot(w.x,w.y)*z/1000,duration:z}];
      }
    }
  }

  // A witnessed loss of control has a displacement but no locomotion keys.
  if (forced) steps=[{keys:zero, angle, sweep:0, length, duration:span}];
  const walk = !forced && steps.length===1 && Math.abs(length*1000/span-2.5)<.2 &&
    ((before && Math.abs(dist(before,a)*1000/(a.t-before.t)-2.5)<.3) ||
     (after && Math.abs(dist(b,after)*1000/(after.t-b.t)-2.5)<.3));
  if (walk) steps[0].duration = steps[0].length*400;
  const total = steps.reduce((sum,s)=>sum+s.duration,0);
  result.uncertain ||= a.facing===null || b.facing===null || mismatch>.13 || total>span*travelTolerance;
  // No sub-frame stops to explain ordinary timestamp jitter. For a genuine
  // tap, account for the unused time as rest at one or both recorded points.
  const moving = total >= span*.9 || span-total < 28 ? span : total;
  const hold = span-moving;
  const bias = enter+leave > .05 ? .5*(1+leave-enter) :
    before && !after ? 1 : !before && after ? 0 : .5;
  let time=start + hold*bias, x=a.x, y=a.y;
  for (const step of steps) {
    step.duration *= moving/total;
    const {forward,left}=step.keys;
    const twist=left*(forward ? Math.PI/4 : Math.PI/2)*(forward<0 ? -1 : 1);
    const window = {start:time,end:time+step.duration,x,y,step,yards:0,elapsed:0,walk:!!walk,from:0,twist,
      phase:result.rest};
    result.windows.push(window);
    time=window.end;
    x+=Math.cos(step.angle)*step.length;
    y+=Math.sin(step.angle)*step.length;
  }
  // Give larger changes in aim more time. The ordinary keyboard turn
  // rate is a timing prior, not a limit on observed mouse turns.
  const halfTurn=Math.abs(sweep)*500/Math.PI;
  if (steps.length===2) {
    const turn = result.windows[1].start;
    result.turnStart=Math.max(a.t,turn-Math.max(40,halfTurn));
    result.turnEnd=Math.min(b.t,turn+Math.max(40,halfTurn));
  } else if (pivot && !forced) {
    const span=Math.min(gap/2,Math.max(60,halfTurn));
    if (pivot<0) result.turnEnd=Math.min(b.t,result.windows[0].start+span);
    else result.turnStart=Math.max(a.t,result.windows[0].end-span);
  } else if (steps[0].sweep) {
    result.turnStart=result.windows[0].start;
    result.turnEnd=result.windows[0].end;
  }
  return result;
}

// Benilla's unmounted turn response evaluated at absolute time, including on seeks.
const steerAt = (w: Window,t: number) => w.twist+(w.from-w.twist)*Math.exp(-17.26*(t-w.start)/1000);
const clamp = (n:number) => Math.min(1,Math.max(0,n));
const sweepAt = (plan:Plan,t:number) => clamp((t-plan.turnStart)/(plan.turnEnd-plan.turnStart));

// Benilla player/gait.rs. Standing still lets the aim lead the body by up
// to 90 degrees. Releasing the steering input closes the gap at 8 × π rad/s.
function resting(a:Sample,b:Sample,plan:Plan,from:number,t:number,offset:number) {
  const release = (dt:number) => Math.sign(offset)*Math.max(0,Math.abs(offset)-dt*8*Math.PI/1000);
  const turn = a.facing===null || b.facing===null ? 0 : wrap(b.facing-a.facing);
  if (!turn || t<=plan.turnStart || from>=plan.turnEnd) return release(t-from);
  if (from<plan.turnStart) offset=release(plan.turnStart-from);
  offset-=turn*(sweepAt(plan,t)-sweepAt(plan,from));
  offset=Math.min(Math.PI/2,Math.max(-Math.PI/2,offset));
  return t>plan.turnEnd ? release(t-plan.turnEnd) : offset;
}

function resolve(a: Sample, b: Sample, t: number, plan: Plan) {
  const turn = sweepAt(plan,t);
  const facing = a.facing===null || b.facing===null ? null : wrap(a.facing+turn*wrap(b.facing-a.facing));
  const effect = plan.event;
  const active = effect && effect.start<=t && (effect.end>t || effect.kind==="charge" ||
    (effect.kind==="forced" && effect.start===effect.end)) ? effect : undefined;
  const motion: Motion = { ...zero, mode: active?.kind==="stun" ? "stun" : active?.kind==="root" ? "root" : "idle",
    yards:0, elapsed:0, twist:0, phase:plan.rest,
    evidence: plan.uncertain ? "uncertain" : active ? "spell" : "inferred",
    ...(active && {spell:active.spell}) };
  for (const window of plan.windows) {
    const {start,end,x,y,step,yards,walk}=window;
    if (t<start) break;
    if (t>=end) continue;
    const u=(t-start)/(end-start), sweep=step.sweep*u;
    const travel=u*step.length, chord=travel*sinc(sweep/2);
    const speed=step.length*1000/(end-start);
    motion.forward=step.keys.forward;
    motion.left=step.keys.left;
    motion.mode = !motion.forward && !motion.left ? active?.kind==="charge" ? "charge":"forced" :
      walk ? "walk" : motion.forward<0 ? "backpedal" : "run";
    motion.yards=yards+travel;
    motion.elapsed=window.elapsed+t-start;
    motion.twist=steerAt(window,t);
    motion.phase=window.phase;
    return { x:x+chord*Math.cos(step.angle+sweep/2), y:y+chord*Math.sin(step.angle+sweep/2),
      vx:speed*Math.cos(step.angle+sweep), vy:speed*Math.sin(step.angle+sweep), facing, motion };
  }
  const last=plan.windows.at(-1);
  const atEnd=last && t>=last.end;
  const pos=atEnd ? b : a;
  motion.twist=atEnd ? resting(a,b,plan,last.end,t,steerAt(last,last.end)) :
    resting(a,b,plan,a.t,t,plan.restFrom);
  if (atEnd) motion.phase={gait:"stand",start:last.end};
  return {x:pos.x,y:pos.y,vx:0,vy:0,facing,motion};
}

export type TravelCheck = (a:Sample,b:Sample,windows:readonly Pick<Window,"x"|"y"|"step">[])=>TravelGap|undefined;
export function compilePlayer(track: Track, events: readonly MotionEvent[] = [], check?:TravelCheck) {
  return drive(track,events,false,check);
}

// Keep the evidence sampler strict. Only a single playback interval may
// relax the time cutoff, with the original movement boundaries intact.
export function driveGap(a:Sample,b:Sample,breaks:Track["breaks"]){
  return drive({samples:[a,b],breaks},[],true);
}

function drive(track:Track,events:readonly MotionEvent[],playbackGap:boolean,check?:TravelCheck):(t:number)=>Pose {
  const {samples}=track;
  const {gaps,conflict}=partition(track);
  const base=pace(track,gaps,events);
  const departures=new Set(events.filter(e=>e.kind==="teleport" && e.start===e.end).map(e=>e.start));
  if(playbackGap && gaps[0]==="sparse") gaps[0]=undefined;
  const plans: (Plan|undefined)[]=[];
  let previous: Window|undefined;
  let launch: MotionEvent|undefined, direction=0;
  const eventsAt = gaps.map((reason,i) => {
    const a=samples[i], b=samples[i+1];
    const inside = events.filter(e=>e.start===e.end ? e.kind==="teleport" ?
      e.start>a.t && e.start<=b.t : e.start>=a.t && e.start<b.t :
      e.start < b.t && e.end > a.t);
    if (inside.some(e=>e.kind==="teleport")) {gaps[i]="teleport"; launch=undefined; return;}
    // A cast can record the departure itself. Keep ordinary steps, but if
    // even straight travel exceeds the fastest supported pace, leave a gap
    // until the observed arrival. Never project a landing from the cast.
    if (!reason && departures.has(a.t) && !track.blocked?.[a.t] &&
        !inside.some(e=>e.kind==="charge" || e.kind==="forced")) {
      const fastest=base*inside.reduce((m,e)=>Math.max(m,e.multiplier??1),1);
      if (dist(a,b)*1000>fastest*(b.t-a.t)*travelTolerance) {
        gaps[i]="teleport"; launch=undefined; return;
      }
    }
    // A cast can coincide with the last point BEFORE motion. Follow its
    // coherent high-speed observations only until normal speed resumes.
    const impulse = inside.find(e=>e.start===e.end && (e.kind==="charge" || e.kind==="forced"));
    if (impulse) {launch=impulse;direction=heading(a,b);}
    if (launch && reason==="displacement" && b.t-a.t<=500 && b.t-launch.start<=1200 &&
        diff(heading(a,b),direction)<.3 && dist(a,b)*1000<=maxImpulseSpeed*(b.t-a.t)) {
      gaps[i]=undefined;
      return launch;
    }
    launch=undefined;
    return inside.find(e=>e.kind==="forced" && e.end>e.start) ??
      inside.find(e=>e.kind==="root" || e.kind==="stun") ??
      inside.filter(e=>e.multiplier).sort((a,b)=>Math.abs(1-b.multiplier!)-Math.abs(1-a.multiplier!))[0];
  });
  let offset=0;
  for (let i=0; i<gaps.length; i++) {
    if (gaps[i]) {previous=undefined;offset=0;continue;}
    const event=eventsAt[i], a=samples[i], b=samples[i+1];
    const run=base*(event?.multiplier && event.multiplier>0 ? event.multiplier : 1);
    const plan=fit(a,b,gaps[i-1]?undefined:samples[i-1],gaps[i+1]?undefined:samples[i+2],run,event);
    // Preparation checks the actual fitted legs once. A transported recording
    // carries just the rejected intervals so replay and seek break gait alike.
    const blocked=track.blocked?.[a.t] ?? check?.(a,b,plan.windows);
    if (blocked) {
      gaps[i]=blocked;
      previous=undefined;
      offset=0;
      continue;
    }
    plans[i]=plan;
    plan.restFrom=offset;
    if (previous) plan.rest.start=previous.end;
    else if (plans[i-1]) plan.rest=plans[i-1]!.rest;
    let time=a.t;
    for (const window of plan.windows) {
      const speed=window.step.length*1000/window.step.duration;
      const gait=window.step.keys.forward<0 ? "backpedal" : speed>=11 ? "sprint" : speed>5 ? "run" : "walk";
      window.phase={gait,start:window.start};
      if (previous && previous.phase.gait===gait && Math.abs(previous.end-window.start)<1e-5) {
        window.phase=previous.phase;
        window.yards=previous.yards+previous.step.length;
        window.elapsed=previous.elapsed+previous.step.duration;
      }
      window.from=resting(a,b,plan,time,window.start,offset);
      time=window.end;
      offset=steerAt(window,time);
      previous=window;
    }
    offset=resting(a,b,plan,time,Math.max(time,b.t),offset);
  }
  return t=>{
    let lo=0, hi=samples.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (samples[mid].t<=t) lo=mid+1; else hi=mid;
    }
    const i=lo-1, a=samples[i], b=samples[lo], plan=plans[i];
    if (!a || (a.t!==t && !b)) return {kind:"unknown",reason:"outside"};
    if (conflict[i]) return {kind:"unknown", reason:"conflict"};
    if (!plan) return a.t===t ? {kind:"observed",...a,vx:0,vy:0} :
      {kind:"unknown",reason:gaps[i]!};
    const value=resolve(a,b,t,plan);
    return a.t===t ? {kind:"observed",...value,...a} : {kind:"interpolated",t,...value};
  };
}
