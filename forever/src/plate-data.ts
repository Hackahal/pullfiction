import type {Evidence} from "./evidence.ts";
import type {Aura} from "./hud-combat.ts";
import {isProtection} from "./raid-layout.ts";

export type UnitMarkers=Record<number,[number,number][]>;

// A change of stack count does not itself restart a cooldown sweep.
export function auraSweep(a:Aura,t:number){
  if(a.last==="unknown")return 0;
  let start=a.start;
  for(let i=a.refresh.length-1;i>=0;i--){
    if(a.refresh[i]<=t){start=a.refresh[i];break;}
  }
  return Math.min(100,Math.max(0,Math.round(100*(t-start)/Math.max(1,a.end-start))));
}

// Markers belong to the observed unit instance, not to the underlying NPC
// template. One symbol can only be on one unit at a time.
export function unitMarkers({events,start}:Pick<Evidence,"events"|"start">,resolve:(id:number,instance:unknown)=>number){
  const marks:UnitMarkers={},owners=new Map<number,number>();
  function change(id:number,at:number,icon:number){
    const previous=marks[id]?.at(-1)?.[1]??0;
    if(previous===icon)return;
    if(previous)owners.delete(previous);
    if(icon){
      const other=owners.get(icon);
      if(other&&other!==id)change(other,at,0);
      owners.set(icon,id);
    }
    (marks[id]??=[]).push([at,icon]);
  }
  for(const e of events){
    const at=e.timestamp-start;
    for(const side of ["source","target","attacker"]){
      const actor=e[side+"ID"];
      if(typeof actor!=="number"||actor<=0)continue;
      const icon=e[side+"Marker"];
      // Missing flags on synthetic rows (notably death and combatantinfo)
      // are not evidence of a marker change.
      if(icon===undefined&&!marks[actor]&&owners.size===0)continue;
      const id=resolve(actor,e[side+"Instance"]);
      if(!id)continue;
      if(typeof icon==="number"&&Number.isInteger(icon)&&icon>=0&&icon<=8)change(id,at,icon);
      else if(marks[id]&&icon===undefined&&["damage","heal","begincast","cast"].includes(e.type))change(id,at,0);
    }
  }
  return marks;
}

// Make the common case small. Raid mechanics win over routine damage-over-
// time spells. A selected player's contributions stay visible on enemies.
export function plateAuras(active:readonly Aura[],friendly:boolean,selected:number,detail:boolean,
  enemy:(source:number)=>boolean,limit:number){
  const picks:{a:Aura;rank:number}[]=[];
  for(let i=active.length-1;i>=0;i--){
    const a=active[i];
    const rank=friendly?
      a.harmful&&enemy(a.source)?0:a.harmful?1:isProtection(a.spell)?2:9
      :!a.harmful?0:selected&&a.source===selected?1:detail?2:9;
    if(rank===9||(!detail&&friendly&&rank!==0))continue;
    const duplicate=picks.findIndex(p=>p.a.spell===a.spell);
    if(duplicate>=0){
      if(picks[duplicate].rank<=rank)continue;
      picks.splice(duplicate,1);
    }
    let at=0;
    while(at<picks.length&&picks[at].rank<=rank)at++;
    if(at>=limit)continue;
    picks.splice(at,0,{a,rank});
    if(picks.length>limit)picks.pop();
  }
  return picks.map(p=>p.a);
}
