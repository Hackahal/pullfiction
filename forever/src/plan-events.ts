import {type Evidence,type Rule,type Window,resolveTiming,activeWindow} from "./plan-timing.ts";
import {defaultLink} from "./plan-link.ts";
import {eventTime} from "./plan-layers.ts";
import {newLayer,type Layer} from "./plan-document.ts";
import {clipContains} from "./plan-selection.ts";
import {portablePhase} from "./plan-phases.ts";

export type FightEvent={
  rule:Rule;source:string;key:string;group:string;at?:number;window?:Window;number?:number;count:number;
};
export type EventAim={event:FightEvent;layer:Layer;all:boolean;windows:Window[]};

export function eventKey(rule:Rule){
  const t=rule.trigger;
  if(rule.phase)return "phase/"+rule.phase;
  const s="subject" in t?t.subject:undefined;
  const who=s?.kind==="boss"?s.entry:s?.kind==="player"?s.name:"entry" in t?t.entry:"";
  const detail=t.kind==="buff"||t.kind==="debuff"?[t.stacks??1,!!t.untilDispel]:[];
  return [t.kind,s?.kind,who,"spell" in t?t.spell:t.kind==="marker"?t.icon:t.kind==="health"?t.from:"",...detail].join("/");
}

// Limit the main list to encounter events. Combat logs can contain hundreds
// of thousands of player actions. Advanced timing still has the full catalog.
export function fightEvents(options:{rule:Rule;group:string}[],e?:Evidence,linked:Rule[]=[]){
  const sources=new Map<string,{rule:Rule;group:string}>();
  for(const item of options){
    const t=item.rule.trigger;
    if(!portablePhase(item.rule))continue;
    const encounterDebuff=t.kind==="debuff"&&t.subject.kind==="raid";
    if(!item.rule.phase&&!encounterDebuff&&"subject" in t&&(t.subject.kind!=="boss"||t.kind==="debuff"||t.kind==="death"))continue;
    sources.set(eventKey(item.rule),item);
  }
  // A strategy may already follow a custom threshold, cast release or
  // player-specific event outside the default list. Include its trigger,
  // keeping occurrence, offsets and end conditions on the actual layer.
  const planned=new Set<string>();
  for(const rule of linked){
    if(rule.phase||!portablePhase(rule))continue;
    const source=eventKey(rule);
    planned.add(source);
    if(!sources.has(source))sources.set(source,{rule:{title:rule.title,trigger:rule.trigger},group:"In this plan"});
  }
  const events:FightEvent[]=[];
  for(const [source,{rule:original,group}] of sources){
    const rule=defaultLink(original),t=rule.trigger;
    if(t.kind==="release"&&!planned.has(source)&&!rule.phase&&sources.has(eventKey({...rule,trigger:{...t,kind:"cast"}})))continue;
    if(!e){events.push({rule,group,key:source,source,count:0});continue;}
    const {windows}=resolveTiming(rule,e,true);
    for(const window of windows){
      const at=eventTime(rule,window);
      if(at<0||at>=e.scene.duration)continue;
      events.push({rule,group,source,at,window,count:windows.length,number:window.occurrence,key:source+"@"+window.occurrence});
    }
  }
  return events.sort((a,b)=>(a.at??0)-(b.at??0)||a.rule.title.localeCompare(b.rule.title));
}

export function primaryEvent(event:FightEvent){
  const k=event.rule.trigger.kind;
  return !!event.rule.phase||k==="cast"||k==="channel";
}

// Group repeated mechanics without losing the choice of a particular cast.
// Preserve encounter order within each section, even while the clock moves.
export function byMechanic(events:FightEvent[]){
  const groups=new Map<string,FightEvent[]>();
  for(const event of events){
    const group=groups.get(event.source)??[];
    group.push(event);groups.set(event.source,group);
  }
  return [...groups.values()].sort(([a],[b])=>Number(primaryEvent(b))-Number(primaryEvent(a)));
}

export function nearestEvent(group:FightEvent[],time:number){
  return group.find(e=>e.at===undefined||e.at>=time)??group.at(-1)!;
}

export function aimAtEvent(event:FightEvent,all=false,rule=event.rule,e?:Evidence):EventAim{
  const {number}=event;
  const single=number!==undefined&&!all&&!rule.phase;
  const suffix=single&&event.count>1?" #"+number:"";
  const layer=newLayer(rule.trigger.kind==="always"?"Whole fight":(rule.phase??rule.title).slice(0,35-suffix.length)+suffix);
  layer.rule=structuredClone(rule);
  // A new exception inherits the original lead, end condition and tail.
  // Change only recurrence, keeping the shared layer and its marks intact.
  if(!rule.phase){
    delete layer.rule.everyOther;
    if(single)layer.rule.occurrence=number;
    else delete layer.rule.occurrence;
  }
  const windows=e?resolveTiming(layer.rule,e).windows:[];
  return {event,layer,all:!single,windows};
}

export function eventOwners(events:FightEvent[],layers:Layer[],resolved:Map<Layer,Window[]>){
  const map=new Map<string,Layer[]>(),bySource=new Map<string,FightEvent[]>();
  for(const event of events){
    const list=bySource.get(event.source)??[];
    list.push(event);bySource.set(event.source,list);
  }
  for(const layer of layers){
    const matches=bySource.get(eventKey(layer.rule));
    if(!matches)continue;
    const times=new Set((resolved.get(layer)??[]).map(w=>eventTime(layer.rule,w)));
    for(const event of matches){
      if(event.at!==undefined&&!times.has(event.at))continue;
      if(event.number!==undefined&&layer.rule.occurrence&&event.number!==layer.rule.occurrence)continue;
      const group=map.get(event.key)??[];
      group.push(layer);map.set(event.key,group);
    }
  }
  return map;
}

export function atPlayhead(layer:Layer,spans:Window[],at:number,duration:number){
  if(!layer.marks.length)return false;
  switch(layer.rule.trigger.kind){
    case "always":return true;
    case "clips":return layer.marks.some(m=>clipContains(m,at,duration));
    default:return activeWindow(spans,at,duration);
  }
}

// Explicit navigation should never leave the editor aiming at an unrelated
// layer. Retain the current one if possible, otherwise prefer editable layers.
export function destinationAt(layers:Layer[],resolved:Map<Layer,Window[]>,index:number,time:number,duration:number){
  const at=(l:Layer)=>atPlayhead(l,resolved.get(l)??[],time,duration);
  const current=layers[index];
  if(current?.visible&&at(current))return index;
  const eligible=layers.filter(at);
  const next=eligible.find(l=>l.visible&&!l.locked)??eligible.find(l=>l.visible)??eligible[0];
  return next?layers.indexOf(next):-1;
}

// Sweep the schedule once. A layer with two simultaneous casts still only
// counts once. Hidden layers remain discoverable for recovery at that time.
export function planMoments(layers:Layer[],resolved:Map<Layer,Window[]>,duration:number){
  const edges=new Map<number,Map<Layer,number>>();
  function add(at:number,l:Layer,delta:number){
    const changes=edges.get(at)??new Map<Layer,number>();
    changes.set(l,(changes.get(l)??0)+delta);edges.set(at,changes);
  }
  for(const layer of layers){
    if(!layer.marks.length)continue;
    if(layer.rule.trigger.kind==="always"){add(0,layer,1);continue;}
    const spans=layer.rule.trigger.kind==="clips"?layer.marks:resolved.get(layer)??[];
    for(const span of spans){
      if(span.end<=span.start||span.start>=duration||span.end<=0)continue;
      add(Math.max(0,span.start),layer,1);
      if(span.end<duration||span.end===duration&&"exclusiveEnd" in span&&span.exclusiveEnd&&!span.clippedEnd)add(span.end,layer,-1);
    }
  }
  const active=new Map<Layer,number>(),changes:number[]=[],starts:number[]=[],overlaps:number[]=[];
  // Refresh item details at every boundary, but only offer navigation when
  // the set of layers changes. Repeated applications can overlap each other.
  const boundaries=[...edges.keys()].sort((a,b)=>a-b);
  for(const at of boundaries){
    const deltas=edges.get(at)!;
    let entered=false,changed=false;
    for(const [layer,delta] of deltas){
      const before=active.get(layer)??0,n=before+delta;
      if(!before&&n>0)entered=true;
      if(!!before!==!!n)changed=true;
      if(n>0)active.set(layer,n);else active.delete(layer);
    }
    if(!changed)continue;
    changes.push(at);
    if(entered)starts.push(at);
    if(active.size>1)overlaps.push(at);
  }
  return {boundaries,changes,starts,overlaps};
}

export function groupEvents(events:FightEvent[],x:(time:number)=>number,width:number,gap=24){
  const groups:{x:number;events:FightEvent[]}[]=[];
  for(const event of events){
    if(event.at===undefined)continue;
    const pos=x(event.at);
    if(pos<0||pos>width)continue;
    const slot=Math.min(Math.max(12,pos),Math.max(12,width-12));
    const last=groups.at(-1);
    if(last&&slot-last.x<gap)last.events.push(event);
    else groups.push({x:slot,events:[event]});
  }
  return groups;
}
