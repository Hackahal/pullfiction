import {participant,type Contribution,type RecordEvent} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";
import {slotMs,type WatchCast} from "./spell-watch.ts";

export function reviewSubject(stats:Pick<HudData,"actors"|"enemies">,id:number){
  if(!id)return;
  const player=stats.actors.find(p=>p.id===id);
  if(player)return {id,name:player.name,actor:id,instance:0};
  const unit=stats.enemies?.find(u=>u.id===id);
  if(unit)return {id,name:unit.name,actor:unit.actor,instance:unit.instance};
}
type Subject=ReturnType<typeof reviewSubject>;

export function involves(e:RecordEvent,subject:Subject){
  if(!subject)return true;
  if(e.targetID===subject.actor&&(!subject.instance||(e.targetInstance||1)===subject.instance))return true;
  const [id,instance]=participant(e,"source");
  return id===subject.actor&&(!subject.instance||instance===subject.instance);
}

// Player metrics retain the same pet attribution and damage-taken rules as
// meters. An enemy selection scopes raid contributions to that instance.
export function focusedSeries(rows:Contribution[],subject:Subject){
  if(!subject)return rows;
  return subject.instance?rows.filter(r=>involves(r.event,subject)):rows.filter(r=>r.actor===subject.actor);
}

// Whitespace narrows a search. Commas allow watching several players or
// abilities side by side. Regroup after filtering so a hidden spell never
// sets the visible timestamp for a different spell.
export function castSearch(text:string,name:(id:number)=>string,spell:(id:number)=>string){
  const terms=text.toLowerCase().split(",").map(s=>s.trim()).filter(Boolean).map(s=>s.split(/\s+/));
  return (id:number,rows:WatchCast[])=>{
    if(!terms.length)return rows;
    const actor=name(id).toLowerCase();
    let anchor=-Infinity;
    return rows.filter(r=>{
      const label=actor+" "+spell(r.item.spell).toLowerCase();
      return terms.some(words=>words.every(w=>/^#?\d+$/.test(w)?r.item.spell===Number(w.replace("#","")):label.includes(w)));
    }).map(r=>{
      if(r.at-anchor>=slotMs)anchor=r.at;
      return {...r,group:anchor};
    });
  };
}
