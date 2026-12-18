import type {Raid} from "./raid.ts";
import type {Interval} from "./hud-raid.ts";
import type {Rule,Window} from "./plan-timing.ts";
import {newLayer,validateLayers,type Layer} from "./plan-document.ts";

// Keep route times relative to the recording, even when the HUD remounts
// on a different pull. Only the playback windows use the pull's clock.
export function routeClock(raid:Raid,map:number,fight:number){
  const current=raid.chapters.find(c=>c.id===fight);
  if(!current||raid.chapters.length<2)return;
  const start=Math.min(...raid.chapters.map(c=>c.start));
  const duration=Math.max(...raid.chapters.map(c=>c.start+c.duration))-start;
  const offset=current.start-start,pullDuration=current.duration;
  const identity=raid.recording??JSON.stringify(raid.chapters.map(c=>[c.id,c.start,c.duration,c.title]));
  const key="forever.route.v1."+map+"."+identity;
  function span(rule:Rule):Interval{
    const t=rule.trigger;
    return t.kind==="fixed"?[t.start,t.end]:[0,duration];
  }
  function windows(rule:Rule):Window[]{
    const [a,b]=span(rule);
    const start=Math.max(0,a-offset),end=Math.min(pullDuration,b-offset);
    return end>start?[{start,end,exclusiveEnd:b<duration&&b===offset+end?true:undefined}]:[];
  }
  function rule([start,end]:Interval):Rule{
    return start===0&&end===duration?newLayer("").rule:{title:"Route",trigger:{kind:"fixed",start,end}};
  }
  function save(storage:Pick<Storage,"setItem">,layers:Layer[]){
    storage.setItem(key,JSON.stringify(layers));
  }
  function load(storage:Pick<Storage,"getItem">):Layer[]{
    const raw=storage.getItem(key);
    if(raw===null)return [newLayer("Route")];
    const layers:Layer[]=JSON.parse(raw);
    validateLayers(layers);
    for(const {rule:{trigger:t}} of layers){
      if(t.kind!=="always"&&(t.kind!=="fixed"||t.end>duration))throw Error("Invalid route timing");
    }
    return layers;
  }
  return {key,duration,offset,span,windows,rule,load,save,fromPull:([a,b]:Interval):Interval=>[a+offset,b+offset]};
}
