import type {Layer,Mark} from "./plan-document.ts";
import {needsPlayerAura} from "./plan-link.ts";
import {sameRule} from "./plan-phases.ts";
import {clipContains} from "./plan-selection.ts";
import {activeWindow,type Rule,type Window} from "./plan-timing.ts";

// The drawing destination, the saved eye and visibility at the playhead are
// independent. Use the same half-open intervals as the canvas.
export type Presence={kind:"hidden"|"excluded"|"empty"|"always"|"preview"|"inactive"|"now"|"next"|"past"|"missing";at?:number};
export function spanOnPull(w:Window,duration:number,clips:boolean){
  return w.end>w.start&&w.end>0&&(w.start<duration||clips&&clipContains(w,duration,duration));
}
export function layerPresence(layer:Layer,windows:Window[],time:number,duration:number,room:boolean,active:boolean,solo:boolean):Presence{
  if(!layer.visible)return {kind:"hidden"};
  if(solo&&!active)return {kind:"excluded"};
  if(!layer.marks.length)return {kind:"empty"};
  const kind=layer.rule.trigger.kind;
  if(kind==="always")return {kind:"always"};
  if(room)return {kind:active?"preview":"inactive"};
  const clips=kind==="clips";
  if(clips?layer.marks.some(m=>clipContains(m,time,duration)):activeWindow(windows,time,duration))return {kind:"now"};
  let next=Infinity,last=-Infinity;
  for(const w of clips?layer.marks:windows){
    if(!spanOnPull(w,duration,clips))continue;
    if(w.start>time)next=Math.min(next,w.start);
    else last=Math.max(last,w.start);
  }
  if(Number.isFinite(next))return {kind:"next",at:next};
  if(Number.isFinite(last))return {kind:"past",at:last};
  return {kind:"missing"};
}

export function eventTime(rule:Rule,span:Window){
  return span.triggerAt??span.start+(rule.lead??0);
}

// A recorded event can be repeated or affect several players at once.
// Windows at the same instant share one navigation target.
export function layerMoments(layer:Layer,spans:Window[],duration:number){
  const clips=layer.rule.trigger.kind==="clips";
  const windows:Window[]=clips?layer.marks:spans;
  const moments:(Window&{at:number})[]=[];
  for(const w of windows){
    if(!spanOnPull(w,duration,clips))continue;
    const at=clips?w.start:eventTime(layer.rule,w);
    moments.push({start:Math.max(0,w.start),end:Math.min(duration,w.end),at,open:w.open,
      exclusiveEnd:clips?undefined:w.exclusiveEnd,clippedEnd:w.end>duration?true:w.clippedEnd});
  }
  moments.sort((a,b)=>a.start-b.start||a.at-b.at);
  return moments.filter((m,i)=>{
    const next=moments[i+1];
    if(!next||m.start!==next.start||m.at!==next.at)return true;
    // At a shared endpoint the group is live if any member is still live.
    if(m.end>next.end){
      next.end=m.end;next.exclusiveEnd=m.exclusiveEnd;next.clippedEnd=m.clippedEnd;
    }else if(m.end===next.end){
      next.exclusiveEnd&&=m.exclusiveEnd;next.clippedEnd||=m.clippedEnd;
    }
    next.open||=m.open;
    return false;
  });
}

export function suggestedLayerName(layers:Layer[]){
  const used=new Set(layers.map(l=>l.name.toLowerCase()));
  let n=layers.length+1;
  while(used.has("layer "+n))n++;
  return "Layer "+n;
}

// Only move the selected objects. Preserve assignments, notes, geometry and
// group identity. Returning to a clips layer restores the original times.
export function layerTransfer(layers:Layer[],marks:ReadonlySet<Mark>,target:Layer,span?:readonly [number,number]){
  if(target.locked)return {error:"Locked"};
  if(!target.visible)return {error:"Hidden"};
  if(!layers.includes(target))return {error:"Layer unavailable"};
  const clips=target.rule.trigger.kind==="clips";
  const moving:Mark[]=[];
  let found=0;
  for(const layer of layers){
    for(const mark of layer.marks){
      if(!marks.has(mark))continue;
      found++;
      if(layer===target)continue;
      if(layer.locked||!layer.visible)return {error:"Show and unlock the source layer first"};
      if(needsPlayerAura(mark,target.rule))return {error:"Needs a player aura"};
      if(mark.replay&&!sameRule(layer.rule,target.rule))
        return {error:"Needs its recorded mechanic"};
      if(clips&&!mark.end&&(!span||span[1]<=span[0]))return {error:"Needs replay time"};
      moving.push(mark);
    }
  }
  if(found!==marks.size)return {error:"Selection changed"};
  if(!moving.length)return {error:"Current layer"};
  if(target.marks.length+moving.length>2000)return {error:"Layer full"};
  return {move(){
    for(const layer of layers)if(layer!==target)layer.marks=layer.marks.filter(m=>!marks.has(m));
    if(clips&&span)for(const m of moving)if(!m.end)[m.start,m.end]=span;
    target.marks.push(...moving);
  }};
}
