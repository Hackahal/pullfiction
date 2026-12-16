import type {Layer,Mark} from "./plan-document.ts";
import {canFollow,type Bindings} from "./plan-review.ts";
import {clipContains} from "./plan-selection.ts";
import type {Window} from "./plan-timing.ts";

type Destination={layer:Layer;mark:Mark;row:number;index:number};
type Claim={name:string;places:Destination[]};
export type Conflict={name:string;winner:Destination;others:Destination[]};
export type Conflicts={conflicts:Conflict[];overridden:Set<Mark>};
type Input={
  layers:Layer[];bindings:Bindings;players:readonly {id:number;name:string}[];
  resolved:Map<Layer,Window[]>;time:number;duration:number;standalone?:Layer;solo?:Layer;
  draft?:{layer:Layer;windows:Window[]};teaching?:Set<Layer>;
};

// Resolve planned destinations only. Never change movement data or the
// individual assignment checks. Later layers (then later objects) win.
export function positionConflicts(input:Input):Conflicts{
  const {layers,bindings,players,resolved,time,duration,standalone,solo,draft}=input;
  const byName=new Map<string,number>(),byID=new Map<number,string>();
  for(const p of players){
    byName.set(p.name,(byName.get(p.name)??0)+1);byID.set(p.id,p.name);
  }
  const claims=new Map<string,Claim>();
  const preserve=new Set<Mark>();
  layers.forEach((layer,row)=>{
    if(input.teaching?!input.teaching.has(layer):!layer.visible||solo&&layer!==solo)return;
    const editing=draft?.layer===layer;
    const fixed=!standalone&&!editing&&layer.rule.trigger.kind==="clips";
    const windows=editing?draft.windows:resolved.get(layer)??[];
    const active=windows.filter(w=>clipContains(w,time,duration));
    if(standalone?!input.teaching&&layer!==standalone&&layer.rule.trigger.kind!=="always":!fixed&&!active.length)return;
    layer.marks.forEach((mark,index)=>{
      if(!mark.assignment||mark.to||mark.shape||fixed&&!clipContains(mark,time,duration))return;
      const who=mark.assignment.who,dest={mark,layer,row,index};
      function claim(name:string,slot=false){
        if(!slot&&!standalone&&byName.get(name)!==1){preserve.add(mark);return;}
        const key=(slot?"slot/":"player/")+name;
        const entry=claims.get(key)??{name,places:[]};
        if(entry.places.at(-1)?.mark!==mark)entry.places.push(dest);
        claims.set(key,entry);
      }
      switch(who.kind){
        case "player":claim(who.name);break;
        case "slot":{
          const roster=bindings.get(who.name);
          if(roster?.length)for(const name of roster)claim(name);
          else claim(who.name,true);
          break;
        }
        case "raid":
          if(standalone)claim("Whole raid",true);
          else for(const player of players)claim(player.name);
          break;
        case "affected":
          if(canFollow(layer))for(const w of active){
            const name=w.actor===undefined?undefined:byID.get(w.actor);
            if(name)claim(name);
          }
          break;
      }
    });
  });
  const conflicts:Conflict[]=[],overridden=new Set<Mark>();
  for(const {name,places} of claims.values()){
    const winner=places.at(-1)!;
    preserve.add(winner.mark);
    const others:Destination[]=[];
    for(const entry of places){
      if(entry===winner)continue;
      const a=entry.mark.anchor,b=winner.mark.anchor;
      const same=a||b?
        a?.kind==="player"&&b?.kind==="player"&&a.name===b.name||
        a?.kind==="boss"&&b?.kind==="boss"&&a.entry===b.entry||
        a?.kind==="affected"&&b?.kind==="affected"&&entry.layer===winner.layer:
        entry.mark.point.every((v,i)=>Math.abs(v-winner.mark.point[i])<.001);
      if(same){
        preserve.add(entry.mark);continue;
      }
      others.push(entry);overridden.add(entry.mark);
    }
    if(others.length)conflicts.push({name,winner,others});
  }
  for(const mark of preserve)overridden.delete(mark);
  return {conflicts,overridden};
}
