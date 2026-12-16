import {setLabel as put} from "./hud-text.ts";
import {dispelName,raidEffects,type raidDetail} from "./raid-layout.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {combatClock,castFill,type Aura,type Combat} from "./hud-combat.ts";
import {auraSweep} from "./plate-data.ts";


const seconds=(ms:number)=>ms>=60000?Math.round(ms/60000)+"m":ms>10000?Math.round(ms/1000)+"s":(ms/1000).toFixed(1)+"s";

export function gameIcon(c:Pick<Combat,"spells">,spell:number){
  const info=c.spells[spell];
  if(!info?.icon){
    const missing=document.createElement("span");
    missing.className="missingArt";
    missing.dataset.spell=String(spell);
    missing.textContent="?";
    missing.title="Missing game icon · "+spell;
    return missing;
  }
  const image=document.createElement("img");
  image.src="/icon/"+info.icon+".png";
  image.alt=info.name;
  image.dataset.spell=String(spell);
  image.draggable=false;
  return image;
}

export function unitFrames(root:HTMLElement,stats:HudData,detail:()=>ReturnType<typeof raidDetail>,
  reviewAura:(target:number,spell:number,harmful:boolean)=>void){
  const c=stats.combat;
  const indices=new Map(Object.entries(c.units).map(([id,unit])=>[Number(id),combatClock(unit)]));
  const roster=root.querySelectorAll<HTMLButtonElement>(".roster button");
  const bosses=new Set(stats.bosses.map(b=>b.id));
  const spell=(n:number)=>c.spells[n]?.name??"Spell "+n;
  const slots=stats.actors.map(({id},index)=>{
    const button=roster[index];
    const strip=document.createElement("i");
    strip.className="raidStatus";
    function lane(kind:"buffs"|"debuffs"|"cooldowns",title:string){
      const box=document.createElement("i");
      box.className=kind;strip.append(box);
      const badges=Array.from({length:3},()=>{
        const badge=document.createElement("i"),count=document.createElement("b");
        const timer=kind==="cooldowns"?document.createElement("em"):undefined;
        badge.className="raidEffect";badge.hidden=true;badge.dataset.aura="";
        box.append(badge);
        return {badge,count,timer,spell:0};
      });
      return (auras:Aura[],limit:number,t:number)=>{
        for(let i=0;i<badges.length;i++){
          const item=badges[i],{badge,count,timer}=item,a=i<limit?auras[i]:undefined;
          if(badge.hidden===!!a)badge.hidden=!a;
          if(!a)continue;
          if(item.spell!==a.spell){
            item.spell=a.spell;
            badge.dataset.spell=String(a.spell);
            badge.replaceChildren(gameIcon(c,a.spell),count);
            if(timer)badge.append(timer);
            badge.oncontextmenu=e=>{
              e.preventDefault();e.stopPropagation();reviewAura(id,a.spell,a.harmful);
            };
          }
          const stacks=atTime(a.changes,t)?.[1]??1,remaining=a.end-t;
          const overflow=i===limit-1?auras.slice(limit):[];
          put(count,stacks>1?String(stacks):overflow.length?"+"+overflow.length:"");
          if(timer){
            put(timer,a.last!=="unknown"&&remaining<=10000?String(Math.ceil(remaining/1000)):"");
            const sweep=auraSweep(a,t)+"%";
            if(badge.style.getPropertyValue("--elapsed")!==sweep)badge.style.setProperty("--elapsed",sweep);
          }
          const dispel=dispelName(a,c.spells);
          if(badge.dataset.dispel!==dispel){
            if(dispel)badge.dataset.dispel=dispel;else delete badge.dataset.dispel;
          }
          const tip=spell(a.spell)+"\n"+(dispel?dispel+" debuff":title)+" · "+(c.names[a.source]??"Unknown source")+
            (stacks>1?" · "+stacks+" stacks":"")+"\n"+(a.last==="unknown"?"End unknown":seconds(remaining)+" left")+
            (overflow.length?"\nAlso active · "+overflow.map(x=>spell(x.spell)).join(", "):"")+
            "\nRight-click for history";
          if(badge.dataset.tip!==tip)badge.dataset.tip=tip;
        }
      };
    }
    const buffs=lane("buffs","Buff"),debuffs=lane("debuffs","Debuff"),cooldowns=lane("cooldowns","Active cooldown");
    const cast=document.createElement("i"),fill=document.createElement("i"),label=document.createElement("span");
    cast.className="raidCast";cast.hidden=true;
    cast.append(fill,label);
    button.append(strip,cast);
    return {button,buffs,debuffs,cooldowns,cast,fill,label,id,spell:0,clock:indices.get(id)!,
      version:-1,groups:undefined as ReturnType<typeof raidEffects>|undefined,
      next:0,phase:200*(index+1)/stats.actors.length};
  });
  function update(t:number,now:number,full:boolean){
    const limit=detail();
    for(const slot of slots){
      const version=slot.clock.auraVersion(t);
      const changed=full||slot.version!==version;
      if(full)slot.next=now+slot.phase;
      if(!changed&&now<slot.next)continue;
      if(now>=slot.next)slot.next+=200*(1+Math.floor((now-slot.next)/200));
      if(changed){
        slot.version=version;
        const groups=raidEffects(slot.clock(t).auras,slot.id,c.spells,bosses);
        slot.groups=groups;
        const tint=groups.debuffs.length?dispelName(groups.debuffs[0],c.spells):undefined;
        if(slot.button.dataset.dispel!==tint){
          if(tint)slot.button.dataset.dispel=tint;else delete slot.button.dataset.dispel;
        }
      }
      // Only visible effects need a periodic countdown or tooltip refresh.
      // Events always bypass this stagger, including the last aura expiring.
      const groups=slot.groups!;
      if(changed||groups.buffs.length)slot.buffs(groups.buffs,limit.buffs,t);
      if(changed||groups.debuffs.length)slot.debuffs(groups.debuffs,limit.debuffs,t);
      if(changed||groups.cooldowns.length)slot.cooldowns(groups.cooldowns,limit.cooldowns,t);
    }
  }
  function tick(time:number){
    const named=detail().cast;
    for(const slot of slots){
      const {cast,fill,label}=slot;
      const current=slot.clock.castAt(time);
      if(cast.hidden===!!current)cast.hidden=!current;
      if(!current)continue;
      fill.style.transform="scaleX("+castFill(current,time)+")";
      if(slot.spell!==current.spell||named!==!!label.childElementCount){
        slot.spell=current.spell;
        const name=c.spells[current.spell]?.name??"Spell "+current.spell;
        if(named)label.replaceChildren(gameIcon(c,current.spell),name);
        else if(label.childElementCount)label.replaceChildren();
        cast.dataset.tip=name+"\n"+(current.channel?"Channeling":"Casting");
        cast.dataset.spell=String(current.spell);
      }
    }
  }
  return {update,tick,clock:(id:number)=>indices.get(id)};
}
