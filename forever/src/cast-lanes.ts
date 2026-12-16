import type {Cast, CombatUnit} from "./hud-combat.ts";
import type {HudData} from "./hud-data.ts";

export type CastClip = {
  start:number; end:number; spell:number; target?:number;
  windup?:Cast; channel?:Cast; release?:number;
};

// Attach the release to both adjacent stages, consuming each match once.
// A proc at exactly the same timestamp must remain a separate selectable cast.
export function castClips(unit:CombatUnit):CastClip[] {
  const clips:CastClip[]=[];
  const ends=new Map<string,CastClip[]>(), starts=new Map<string,Cast[]>();
  function add<T>(index:Map<string,T[]>,key:string,item:T){
    const group=index.get(key);
    if(group) group.push(item);
    else index.set(key,[item]);
  }
  for(const windup of unit.casts){
    const {spell,start,end,target}=windup;
    const clip={spell,start,end,target,windup};
    clips.push(clip);
    if(windup.outcome==="cast")add(ends,spell+"/"+end,clip);
  }
  for(const channel of unit.channels??[])add(starts,channel.spell+"/"+channel.start,channel);
  for(const [at,spell,target] of unit.releases){
    if(spell===1)continue; // ordinary melee swings
    const key=spell+"/"+at;
    let clip=ends.get(key)?.shift();
    if(!clip) {
      clip={spell,start:at,end:at};
      clips.push(clip);
    }
    clip.release=at;
    const channel=starts.get(key)?.shift();
    if(channel){clip.channel=channel;clip.end=channel.end;}
    clip.target=target||channel?.target||clip.target;
  }
  for(const list of starts.values())for(const channel of list){
    const {spell,start,end,target}=channel;
    clips.push({spell,start,end,target,channel});
  }
  return clips.sort((a,b)=>a.start-b.start||b.end-a.end);
}

export const preroll=(at:number)=>Math.max(0,at-1000);

export function castRows(hud:HudData){
  return hud.actors.map(({id,name,role})=>{
    const unit=hud.combat.units[id];
    return {id,name,role,clips:unit?castClips(unit):[]};
  });
}
export type CastRow=ReturnType<typeof castRows>[number];

export function filterRows(rows:CastRow[],spells:HudData["combat"]["spells"],player:number,query:string,kind:string){
  const q=query.toLowerCase().trim();
  return rows.flatMap(row=>{
    if(player && player!==row.id)return [];
    const named=!q||row.name.toLowerCase().includes(q);
    const clips=row.clips.filter(c=>{
      if(!named&&!spells[c.spell]?.name.toLowerCase().includes(q)&&String(c.spell)!==q)return false;
      switch(kind){
        case "channel":return !!c.channel;
        case "instant":return !c.channel&&!c.windup;
        case "cast":return !!c.windup;
        case "interrupt":return (c.channel??c.windup)?.outcome==="interrupt";
        default:return true;
      }
    });
    return clips.length||(!q&&!kind)?[{...row,clips}]:[];
  });
}

// Share the height of a row only where marks would obscure each other.
// An instant has an icon hit area, never a fictional duration.
export function clipLayout<T extends CastClip>(clips:T[],scale:number,minimum=23){
  const boxes:{clip:T;x:number;width:number;slot:number;count:number}[]=[];
  let first=0,ends:number[]=[];
  function finish(){
    for(let i=first;i<boxes.length;i++)boxes[i].count=ends.length;
    ends=[];first=boxes.length;
  }
  for(const clip of clips){
    const x=clip.start*scale,width=Math.max(minimum,(clip.end-clip.start)*scale-1);
    if(ends.length&&ends.every(end=>end<=x))finish();
    const available=ends.findIndex(end=>end<=x);
    const slot=available<0?ends.length:available;
    ends[slot]=x+width;
    boxes.push({clip,x,width,slot,count:1});
  }
  finish();
  return boxes;
}

export type CastLane=CastRow & {spell?:number};
export function splitSpells(rows:CastRow[],player:number):CastLane[]{
  if(!player)return rows;
  const row=rows.find(r=>r.id===player);
  if(!row)return [];
  const groups=new Map<number,CastClip[]>();
  for(const clip of row.clips){
    const group=groups.get(clip.spell);
    if(group)group.push(clip);
    else groups.set(clip.spell,[clip]);
  }
  // The full pull fixes lane order. Seeking must never reshuffle the list.
  return Array.from(groups,([spell,clips])=>({...row,spell,clips}))
    .sort((a,b)=>b.clips.length-a.clips.length||a.clips[0].start-b.clips[0].start);
}

export function castOrigin(origin:number|undefined,ms:number,span:number,duration:number,playing:boolean,elapsed=0){
  const limit=Math.max(0,duration-span);
  const fit=(n:number)=>Math.max(0,Math.min(limit,n));
  if(origin===undefined)return fit(ms-span*.39);
  // A seek moves the needle. Scroll only at an edge, or when the requested
  // time is entirely out of view. Resume from the existing window.
  if(ms<origin||ms>origin+span){
    if(ms<origin-span||ms>origin+2*span)return fit(ms-span*.39);
    return fit(ms<origin?ms:ms-span);
  }
  return fit(playing?Math.max(origin,Math.min(origin+Math.max(0,elapsed),ms-span*.8)):origin);
}
