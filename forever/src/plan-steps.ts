import type {Orbit} from "./bookmarks.ts";
import type {Layer} from "./plan-document.ts";
import type {HudData} from "./hud-data.ts";
import type {Window} from "./plan-timing.ts";

export type Framing=Orbit|{x:number;y:number;span:number};
// Example selection is scoped to a recording. It never filters the live plan.
export type ReplayExample={recording:string;fight:number;wave:number};
export function preferredWave(step:TeachingStep,recording:string|undefined,fight:number){
  const ex=step.example;
  return ex&&ex.recording===recording&&ex.fight===fight?ex.wave:undefined;
}
export type TeachingStep={title:string;instruction:string;layers:number[];cue?:number;through?:number;example?:ReplayExample;frame?:Framing};

function validFrame(frame:Framing){
  const coordinate=(n:number)=>Number.isFinite(n)&&Math.abs(n)<=100000;
  const vector=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(coordinate);
  if(!frame||typeof frame!=="object")return false;
  if("span" in frame)return coordinate(frame.x)&&coordinate(frame.y)&&coordinate(frame.span)&&frame.span>=16&&frame.span<=800;
  if(!vector(frame.eye)||!vector(frame.aim))return false;
  const distance=Math.hypot(...frame.eye.map((n,i)=>n-frame.aim[i]));
  return distance>=4.99&&distance<=400.01;
}

export function validSteps(steps:TeachingStep[],count:number){
  return Array.isArray(steps)&&steps.length<=256&&steps.every(s=>
    s&&typeof s.title==="string"&&s.title.trim()&&s.title.length<=80&&
    typeof s.instruction==="string"&&s.instruction.length<=256&&
    Array.isArray(s.layers)&&s.layers.length<=count&&new Set(s.layers).size===s.layers.length&&
    s.layers.every((i:number)=>Number.isInteger(i)&&i>=0&&i<count)&&
    (s.cue===undefined||s.layers.includes(s.cue))&&
    (s.through===undefined||s.cue!==undefined&&s.through!==s.cue&&s.layers.includes(s.through))&&
    (s.example===undefined||s.cue!==undefined&&s.example&&typeof s.example.recording==="string"&&
      /^[a-f0-9]{64}$/.test(s.example.recording)&&Number.isSafeInteger(s.example.fight)&&s.example.fight>0&&
      Number.isSafeInteger(s.example.wave)&&s.example.wave>0)&&
    (s.frame===undefined||validFrame(s.frame)));
}

// References in the portable file use layer order. Track identity through
// edits so a new neighbour can never inherit a removed layer's role.
export function remapSteps(steps:TeachingStep[],before:Layer[],after:Layer[]){
  const indices=before.map(l=>after.indexOf(l));
  for(const step of steps){
    step.layers=step.layers.map(i=>indices[i]).filter(i=>i>=0);
    if(step.cue!==undefined){
      if(indices[step.cue]<0){delete step.cue;delete step.example;}
      else step.cue=indices[step.cue];
    }
    if(step.through!==undefined){
      if(step.cue===undefined||indices[step.through]<0)delete step.through;
      else step.through=indices[step.through];
    }
  }
}

export function cueSpans(layer:Layer,windows:Window[],duration:number){
  if(layer.rule.trigger.kind==="always")return [];
  const spans=layer.rule.trigger.kind==="clips"?layer.marks:windows;
  const distinct=new Map<string,{start:number;end:number}>();
  for(const w of spans){
    const start=Math.max(0,Math.floor("waveStart" in w?w.waveStart??w.start:w.start)),end=Math.min(duration,Math.ceil(w.end));
    if(start<end)distinct.set(start+"/"+end,{start,end});
  }
  const ordered=[...distinct.values()].sort((a,b)=>a.start-b.start||a.end-b.end);
  const t=layer.rule.trigger;
  if(t.kind!=="add"&&!(t.kind==="debuff"&&t.subject.kind==="raid"))return ordered;
  // A wave can hit many players or spawn several adds. Offer one replay
  // per spawn wave or server batch, retaining exact actor windows for drawing.
  // Long debuffs can overlap many subsequent applications. Never chain
  // those into one replay. Only coalesce near-simultaneous log records.
  const waves:typeof ordered=[];
  for(const window of ordered){
    const prior=waves.at(-1);
    if(prior&&window.start<prior.end&&(t.kind==="add"||window.start-prior.start<=100))prior.end=Math.max(prior.end,window.end);
    else waves.push(window);
  }
  return waves;
}

// Join a cast to the first follow-up in the same cycle. The next cast
// starts a new cycle, so a missing wave never consumes the next one.
// Only the card and loop are extended. Each drawing keeps its own timing.
export function throughSpans<T extends {start:number;end:number}>(starts:T[],step:TeachingStep,
    layers:Layer[],resolved:Map<Layer,Window[]>,duration:number){
  const final=step.through===undefined?undefined:layers[step.through];
  if(!final?.visible)return starts;
  const ends=cueSpans(final,resolved.get(final)??[],duration);
  let i=0;
  return starts.map((span,j)=>{
    // A boss aura and the player debuffs it applies can arrive in either
    // order within a server batch. Keep the true draw windows unchanged.
    const batch=final.rule.trigger.kind==="buff"&&step.cue!==undefined&&
      layers[step.cue]?.rule.trigger.kind==="debuff"?100:0;
    while(i<ends.length&&(ends[i].start<span.start-batch||ends[i].end<=span.start))i++;
    const wave=ends[i];
    if(!wave||wave.start>=(starts[j+1]?.start??duration))return span;
    // An explicit follow-up can start after the usual 15-second aura
    // preview, e.g. Silken Tomb late in Spider Form.
    return {...span,end:Math.max(span.end,wave.end),...("application" in span&&span.application?{followTimer:true}:{})};
  });
}

// Link an aura application back to its recorded cast, where available.
// A cast and its effects may be separated by one log batch. Never infer
// a missing cast from the spell name or assume a cast time from a guide.
export function recordedSpans(layer:Layer,windows:Window[],duration:number,stats:HudData){
  const spans=cueSpans(layer,windows,duration);
  const t=layer.rule.trigger;
  const application=t.kind==="buff"||t.kind==="debuff";
  // A tracked timer teaches later stacks and the removal, not just application.
  const followTimer=application&&layer.marks.some(m=>m.anchor?.kind==="affected"&&m.anchor.timer);
  const casts=application?stats.bosses.flatMap(b=>stats.combat.units[b.id]?.casts.filter(c=>
    c.spell===t.spell&&c.outcome==="cast")??[]):[];
  const byTime=new Map<number,Window[]>();
  for(const w of windows){
    const start=w.waveStart??w.start,hits=byTime.get(start)??[];
    hits.push(w);byTime.set(start,hits);
  }
  return spans.map(span=>{
    const hits=byTime.get(span.start)??[];
    const result=hits.find(w=>w.interrupted||w.release!==undefined);
    const outcome=result?.note;
    const releasedAt=t.kind==="cast"?result?.release:undefined;
    const castStart=casts.find(c=>c.end<=span.start&&span.start-c.end<=100)?.start;
    const names=t.kind==="debuff"&&t.subject.kind==="raid"?
      [...new Set(hits.flatMap(w=>w.actor&&stats.combat.names[w.actor]?[stats.combat.names[w.actor]]:[]))]:[];
    const bearers=names.length>3?names.length+" players":names.join(", ");
    return {...span,application,castStart,outcome,releasedAt,bearers,...(followTimer&&hits.some(w=>!w.open)?{followTimer:true}:{})};
  });
}

// Context belongs to the player, never to the saved strategy. The action
// often lands *after* a cast bar finishes. A long aura is still active in
// the plan after its application has been demonstrated.
export function mechanicClip(span:{start:number;end:number;castStart?:number;application?:boolean;followTimer?:boolean},duration:number):[number,number]{
  const start=Math.min(span.start,span.castStart??span.start);
  const end=span.application&&!span.followTimer?Math.min(span.start+15000,span.end+3500):span.end+3500;
  return [Math.max(0,start-1500),Math.min(duration,end)];
}
