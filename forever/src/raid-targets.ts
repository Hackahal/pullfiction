import type {UnitMarkers} from "./plate-data.ts";
import type {Unit} from "./log.ts";
import type {Layer,Mark} from "./plan-document.ts";
import type {PositionAt} from "./plan-review.ts";
import {markerName} from "./world-markers.ts";

export type RaidTarget={id:number;icon:number;name:string;start:number;end:number};
export function raidTargetClips(history:UnitMarkers,names:Record<number,string>,duration:number){
  const clips:RaidTarget[]=[];
  for(const [key,changes] of Object.entries(history)){
    const id=Number(key);
    for(let i=0;i<changes.length;i++){
      const [t,icon]=changes[i],start=Math.max(0,t),end=Math.min(duration,changes[i+1]?.[0]??duration);
      if(icon&&end>start)clips.push({id,icon,start,end,name:names[id]??"Unit "+id});
    }
  }
  return clips.sort((a,b)=>a.start-b.start||a.id-b.id);
}

// Keep the log's instance ids in the reference layer only. An editable copy
// can follow a named player or a unique creature, never an arbitrary add.
export function copyRaidTargets(clips:RaidTarget[],units:Map<number,Unit>,at:PositionAt){
  const layer:Layer={name:"Raid markers",visible:true,marks:[],rule:{title:"Fixed clips",trigger:{kind:"clips"}}};
  const skipped:string[]=[];
  for(const {start,end,icon,id,name} of clips){
    const u=units.get(id);
    if(!u||u.type!=="Player"&&(!u.entry||[...units.values()].some(v=>v!==u&&v.type==="NPC"&&v.entry===u.entry))){
      skipped.push(name);continue;
    }
    let pose=at(u,start);
    if(!pose||pose.kind==="unknown"){
      const sample=u.track.samples.find(s=>s.t>=start&&s.t<end);
      if(sample)pose=at(u,sample.t);
    }
    if(!pose||pose.kind==="unknown"){skipped.push(name);continue;}
    const anchor:Mark["anchor"]=u.type==="Player"?{kind:"player",name}:{kind:"boss",entry:u.entry};
    layer.marks.push({start,end,anchor,marker:icon,point:[pose.x,pose.y,pose.z],note:markerName(icon)});
  }
  return {layer,skipped};
}
