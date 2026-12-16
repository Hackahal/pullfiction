import type {Layer} from "./plan-document.ts";
import {cueSpans,throughSpans,type TeachingStep} from "./plan-steps.ts";
import type {Window} from "./plan-timing.ts";

// Build once per edit or pull. The clock can move in either direction.
// When calls overlap, give the latest mechanic the floor. A longer phase
// becomes current again when a shorter interrupt or dispel ends.
export function liveCalls(steps:TeachingStep[],layers:Layer[],resolved:Map<Layer,Window[]>,duration:number){
  const staged=new Set(steps.flatMap(step=>step.cue===undefined?[]:[layers[step.cue]]));
  // A timed follow-up must stay visible for its own lifetime, even if a
  // newer call takes the caption or the follow-up also has a teaching card.
  for(const step of steps)if(step.through!==undefined)staged.delete(layers[step.through]);
  const indices=new Map(layers.map((layer,index)=>[layer,index]));
  // Two walkthrough cards may demonstrate different waves of one cue.
  // The first carries the general instruction on an arbitrary live pull.
  const primary=new Set<Layer>();
  const events=steps.flatMap(step=>{
    const layer=step.cue===undefined?undefined:layers[step.cue];
    if(!layer?.visible||primary.has(layer))return [];
    primary.add(layer);
    const spans=cueSpans(layer,resolved.get(layer)??[],duration);
    return throughSpans(spans,step,layers,resolved,duration).map(span=>({...span,step,layer}));
  }).sort((a,b)=>a.start-b.start||b.end-a.end);
  const starts:number[]=[];
  const combined=steps.some(s=>s.layers.length>1);
  const edges=[...new Set(events.flatMap(e=>[e.start,e.end]))].sort((a,b)=>a-b);
  const states=new Map<number,typeof events[number]>();
  const stack:typeof events=[];
  let i=0;
  for(const t of edges){
    while(events[i]?.start===t)stack.push(events[i++]);
    while(stack.length&&stack[stack.length-1].end<=t)stack.pop();
    // A teaching step can include a second timed cue (for example a
    // frontal during a spread). Show its drawing without replacing the
    // instruction that explicitly asked for it. Keep both cues seekable.
    let current=stack.at(-1);
    if(!current)continue;
    for(let j=stack.length-2;combined&&j>=0;j--){
      const parent=stack[j];
      if(parent.end>t&&parent.layer!==current.layer&&parent.step.through!==current.step.cue&&parent.step.layers.includes(indices.get(current.layer)!))
        current=parent;
    }
    states.set(t,current);
    if(current.start===t)starts.push(t);
  }
  function upper(list:number[],t:number){
    let lo=0,hi=list.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(list[mid]<=t)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  return {
    count:events.length,
    // Preserve independent annotations. Only diagrams with their own
    // teaching cue yield to the active step, unless it includes both.
    include(event:typeof events[number],layer:Layer){
      return !staged.has(layer)||event.step.layers.includes(indices.get(layer)!);
    },
    at(t:number){return states.get(edges[upper(edges,t)-1]);},
    next(t:number){return states.get(starts[upper(starts,t)]);},
    previous(t:number){return states.get(starts[upper(starts,Math.ceil(t)-1)-1]);},
  };
}
