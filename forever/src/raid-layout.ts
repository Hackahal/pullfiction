import type {Aura,Combat} from "./hud-combat.ts";

// Priority is a display policy only. Unknown buffs remain on the unit card.
// IDs include the Forever ranks observed in the Summit export.
const protections=new Set([2565,22812,10901,5277,12976,1020,871,10193,17540,
  11740,27779,3169,17548,19753,10278,17544,10177,17549,10225,1239570,17546,22842,1311015]);
export const isProtection=(id:number)=>protections.has(id);

export function raidDetail(width:number,height:number){
  const cast=height>=60;
  const icon=Math.max(20,Math.min(28,Math.floor(height-(cast?39:22)),
    Math.floor((width-6)/(width>=144?6:5))-2));
  // Each lane gets a slot before any lane expands. Reserve a two-pixel
  // gap between icons and four pixels of padding at both ends.
  const slots=Math.max(3,Math.floor((width-6)/(icon+2)));
  return {
    power:height>=38,
    cast,icon,
    deficit:width>=192,
    buffs:Math.min(3,Math.floor((slots+1)/3)),
    debuffs:Math.min(3,Math.ceil(slots/3)),
    cooldowns:Math.min(3,Math.floor(slots/3))
  };
}

const dispels:Record<number,string>={1:"Magic",2:"Curse",3:"Disease",4:"Poison"};
export function dispelName(a:Aura,spells:Combat["spells"]){
  return a.harmful?dispels[spells[a.spell]?.dispelType??0]:undefined;
}

export type RaidRole="Tank"|"Healer"|"DPS";
export function raidRole(id:number,hints:readonly string[],bosses:readonly {id:number;name:string}[],combat:Combat){
  const roles=hints.filter((s):s is RaidRole=>s==="Tank"||s==="Healer"||s==="DPS");
  if(roles.length===1)return {role:roles[0],source:"Warcraft Logs · report role"};
  // Some players switch roles during a raid. A sustained share of one
  // boss's melee swings can resolve a tank hint. A stray hit cannot.
  if(roles.includes("Tank")){
    for(const boss of bosses){
      let total=0,received=0;
      for(const [,spell,to] of combat.units[boss.id]?.releases??[]){
        if(spell!==1||!to)continue;
        total++;if(to===id)received++;
      }
      if(received>=4&&received>=total*.25){
        return {role:"Tank" as const,source:"Inferred · "+received+" of "+total+" melee swings from "+boss.name};
      }
    }
  }
  return {role:undefined,source:roles.length?"Report roles · "+roles.join(" / "):"Role not recorded"};
}

// IDs for short support effects which may be self-cast. External healing,
// shields and boss-granted benefits can also be identified without a list.
const support=new Set([10901,10929,8910,9841,9858,408120,1238215,1240849,14893,2893,1044,1311033,1328551]);
const cooldowns=new Set([17116,14751,28682,12042,10060,16188,16166,12472,13750,20216,29166]);
export function raidEffects(active:Aura[],id:number,spells:Combat["spells"],bosses:Set<number>){
  const buffs:Aura[]=[],debuffs:Aura[]=[],cooldownsActive:Aura[]=[];
  for(let i=active.length-1;i>=0;i--){
    const a=active[i],info=spells[a.spell],cd=info?.cooldown;
    if(a.harmful){debuffs.push(a);continue;}
    if(bosses.has(a.source)){buffs.push(a);continue;}
    // Power Word: Shield is frequent external support. Keep the cooldown
    // slot free for abilities such as Barkskin or Shield Wall.
    if((isProtection(a.spell)&&a.spell!==10901)||cooldowns.has(a.spell)||
       (cd&&Math.max(cd.recoveryMs,cd.categoryMs)>=30000&&!info.channel&&!info.areaCast)){
      cooldownsActive.push(a);
    }else if(support.has(a.spell)||(a.source!==id&&a.source>0&&info?.durationMs&&info.durationMs>0&&info.durationMs<=60000)){
      buffs.push(a);
    }
  }
  const bossFirst=(a:Aura,b:Aura)=>Number(bosses.has(b.source))-Number(bosses.has(a.source));
  // Sort a copy of the active set. Keep the effect driving the tint
  // visible in the first slot even when other debuffs overflow.
  debuffs.sort((a,b)=>Number(!!dispelName(b,spells))-Number(!!dispelName(a,spells))||bossFirst(a,b));
  return {buffs:buffs.sort(bossFirst),debuffs,
    cooldowns:cooldownsActive.sort((a,b)=>Number(isProtection(b.spell))-Number(isProtection(a.spell)))};
}

// Count names with at least three quarters of their row visible. Page to the first unread
// row and wrap at the end, including when the final row is incomplete.
export function rosterPage(count:number,columns:number,height:number,stride:number,scroll:number){
  const rows=Math.ceil(count/columns);
  const margin=(stride-2)/4;
  const first=Math.max(0,Math.ceil((scroll-margin)/stride));
  const end=Math.min(rows,Math.floor((scroll+height+2+margin)/stride));
  const shown=Math.max(0,Math.min(end*columns,count)-first*columns);
  const next=end>=rows?0:Math.max(end*stride,scroll+1);
  return {hidden:count-shown,next};
}
