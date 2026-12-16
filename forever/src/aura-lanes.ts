import type {Aura} from "./hud-combat.ts";
import type {HudData} from "./hud-data.ts";

export type AuraRow={id:number;name:string;role:string;spell?:number;clips:Aura[];uptime:number};
type Roster=Pick<HudData,"actors"|"combat">;
type Choice={spell:number;players:number;applications:number;active:number};

// Uptime is time covered on the recipient, even when two sources overlap.
// Unknown ends in the combat index are open through the last sample.
export function auraUptime(sorted:Aura[],duration:number){
  let covered=0,end=0;
  for(const a of sorted){
    const until=Math.min(a.end,duration);
    covered+=Math.max(0,until-Math.max(a.start,end));
    end=Math.max(end,until);
  }
  return covered;
}

export function auraIndex(hud:Roster,harmful:boolean,duration:number,now:number){
  const options=new Map<number,Choice>();
  const roster=hud.actors.map(({id,name,role})=>{
    const spells=new Map<number,Aura[]>();
    for(const aura of hud.combat.units[id]?.auras??[]){
      if(aura.harmful!==harmful||aura.end<0||aura.start>duration)continue;
      let clips=spells.get(aura.spell);
      if(!clips)spells.set(aura.spell,clips=[]);
      clips.push({...aura,start:Math.max(0,aura.start),end:Math.min(duration,aura.end)});
    }
    const rows:AuraRow[]=[];
    for(const [spell,clips] of spells){
      clips.sort((a,b)=>a.start-b.start||b.end-a.end);
      const option=options.get(spell)??{spell,players:0,applications:0,active:0};
      option.players++;option.applications+=clips.length;
      if(clips.some(a=>a.start<=now&&a.end>now))option.active++;
      options.set(spell,option);
      rows.push({id,name,role,spell,clips,uptime:auraUptime(clips,duration)});
    }
    return {id,name,role,rows};
  });
  const choices=[...options.values()].sort((a,b)=>b.players-a.players||b.applications-a.applications||a.spell-b.spell);
  // Pick once when opening. Don't reorder the timeline during playback.
  const initial=choices.reduce<Choice|undefined>((best,ch)=>!best||ch.active>best.active?ch:best,undefined);
  const label=(spell:number)=>hud.combat.spells[spell]?.name??"Spell "+spell;
  const matches=(spell:number,q:string)=>label(spell).toLowerCase().includes(q)||String(spell)===q;
  function rows(player:number,spell:number,query:string):AuraRow[]{
    const q=query.trim().toLowerCase();
    if(player){
      return (roster.find(r=>r.id===player)?.rows??[]).filter(row=>matches(row.spell!,q))
        .sort((a,b)=>Number(b.spell===spell)-Number(a.spell===spell)||b.uptime-a.uptime||a.clips[0].start-b.clips[0].start);
    }
    if(!spell)return [];
    return roster.filter(p=>p.name.toLowerCase().includes(q)).map(({id,name,role,rows})=>{
      const match=rows.find(r=>r.spell===spell);
      return {id,name,role,clips:match?.clips??[],uptime:match?.uptime??0};
    });
  }
  return {choices,initial:initial?.spell??0,rows,matches,label};
}

export function uptimeText(covered:number,duration:number){
  if(!covered||!duration)return "0%";
  if(covered===duration)return "100%";
  const pct=covered/duration*100;
  return pct<.1?"<0.1%":pct>99.9?">99.9%":Number(pct.toFixed(1))+"%";
}

// Refresh events can repeat the existing count. A change of stack count
// produces a new section of the same bar, never a new application.
export function stackSections(a:Aura){
  const steps:{start:number;end:number;count:number}[]=[];
  for(const [ms,count] of a.changes){
    const start=Math.max(ms,a.start);
    if(start>=a.end)break;
    const prev=steps.at(-1);
    if(prev?.count===count)continue;
    if(prev?.start===start)prev.count=count;
    else{
      if(prev)prev.end=start;
      steps.push({start,end:a.end,count});
    }
  }
  return steps;
}
