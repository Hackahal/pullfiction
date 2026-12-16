import type {HudPulse} from "./hud-schedule.ts";
import {setLabel as put} from "./hud-text.ts";
import type {Scene} from "./scene.ts";
import type {InspectModel} from "./inspect-model.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {unitKeys} from "./hud-hostiles.ts";
import {castDuration,castFill,type combatClock,type Aura,type Cast,type Release} from "./hud-combat.ts";
import {type Evidence,ability} from "./evidence.ts";
import {action,node} from "./hud-evidence-list.ts";
import {powerAt} from "./inspection.ts";
import {powerColors,powerLabel} from "./hud-power.ts";
import {gameIcon} from "./hud-unit.ts";
import {timecode} from "./hud-track.ts";
import {raidMark} from "./hud-markers.ts";
import {markerName} from "./world-markers.ts";
import {auraSweep} from "./plate-data.ts";
import {orderEffects,recentHealth,targetRecipient,type Recipient} from "./subject-data.ts";

type Actions={
  clock:(id:number)=>ReturnType<typeof combatClock>|undefined;
  select:(id:number)=>void;
  portrait:InspectModel;art?:Record<string,string>;mark:(id:number,t:number)=>number;
  inspect:(id:number,tab:"Gear"|"Resources")=>void;locate:(id:number)=>void;follow:(id:number)=>void;
  casts:(id:number,spell:number)=>void;auras:(id:number,spell:number,harmful:boolean)=>void;
  watch:(id:number,spell:number,kind:"buff"|"debuff"|"cast"|"channel")=>void;
  records:()=>Promise<Evidence>;seek:(t:number)=>void;recap:(id:number,at:number)=>void;redraw:()=>void;
};
const num=(n:number)=>n.toLocaleString("en-US");
const seconds=(ms:number)=>ms>=60000?Math.ceil(ms/60000)+"m":ms>10000?Math.ceil(ms/1000)+"s":(ms/1000).toFixed(1)+"s";

function control(label:string,path:string,click:()=>void){
  const button=action("",click);
  button.dataset.tip=label;button.setAttribute("aria-label",label);
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  return button;
}

export function subjectFrames(root:HTMLElement,data:Scene,stats:HudData,colors:Map<number,string>,ops:Actions,signal:AbortSignal){
  const c=stats.combat,players=new Map(stats.actors.map(p=>[p.id,p]));
  const actors=new Map([...stats.actors,...stats.bosses,...stats.enemies??[]].map(a=>[a.id,a]));
  const bosses=new Set(stats.bosses.map(b=>b.id));
  const keyOf=unitKeys(stats.enemies),units=new Map(data.units.map(u=>[keyOf(u),u]));
  const spell=(n:number)=>c.spells[n]?.name??"Spell "+n;
  let time=0,target=0;
  let other:Recipient|undefined;
  function resolve(t:number,id:number){
    const actor=c.units[id],u=units.get(id);
    other=actor&&!u?.deaths?.some(d=>t>=d.start&&t<d.end)?
      targetRecipient(id,actor.releases,t,ops.clock(id)?.castAt(t)):undefined;
    if(other&&(!actors.has(other.id)||u?.deaths?.some(d=>d.end<=t&&d.end>other!.at)))other=undefined;
    return other?.id??0;
  }
  const popup=node("div","subjectPopup smoke");
  popup.hidden=true;root.append(popup);
  let hover:HTMLElement|undefined,closeTimer=0,showTimer=0,token=0;
  function close(){
    ++token;clearTimeout(showTimer);clearTimeout(closeTimer);hover=undefined;popup.hidden=true;popup.replaceChildren();
  }
  function show(anchor:HTMLElement){
    close();hover=anchor;popup.hidden=false;
    const rect=anchor.getBoundingClientRect();
    const left=Math.max(6,Math.min(innerWidth-popup.offsetWidth-6,rect.left));
    popup.style.left=left+"px";
    const above=rect.top>280;
    popup.style.top=above?"auto":rect.bottom+"px";
    popup.style.bottom=above?innerHeight-rect.top+"px":"auto";
    return token;
  }
  const leave=()=>{clearTimeout(closeTimer);closeTimer=window.setTimeout(close,180);};
  popup.onpointerenter=()=>clearTimeout(closeTimer);
  popup.onpointerleave=leave;
  root.addEventListener("pointerdown",e=>{if(!popup.contains(e.target as Node))close();},{capture:true,signal});
  window.addEventListener("keydown",e=>{
    if(!popup.hidden&&e.key==="Escape"){close();e.preventDefault();}
  },{signal});
  signal.addEventListener("abort",close,{once:true});
  function option(label:string,fn:()=>void){popup.append(action(label,()=>{close();fn();}));}
  function menu(el:HTMLElement,id:number){
    show(el);popup.append(node("strong","",actors.get(id)!.name));
    if(id!==target)option("Target",()=>ops.select(id));
    option("Locate",()=>ops.locate(id));
    option("Follow with camera",()=>ops.follow(id));
    if(players.has(id))option("Inspect",()=>ops.inspect(id,"Gear"));
    option("Cast history",()=>ops.casts(id,0));
    if(target===id)option("Clear target",()=>ops.select(0));
  }
  async function history(el:HTMLElement,id:number){
    const stamp=time,request=show(el),u=units.get(id),hp=atTime(actors.get(id)!.hp,stamp);
    const shield=atTime(players.get(id)?.absorb??[],stamp);
    popup.append(node("strong","",hp?num(hp[1])+" / "+num(hp[2])+" HP":"Health unrecorded"));
    if(shield?.[1])popup.append(node("small","",num(shield[1])+" shield at "+timecode(shield[0])));
    const heading=node("small","","Recent health events · "+timecode(stamp));popup.append(heading);
    try{
      const ledger=await ops.records();
      if(request!==token)return;
      const events=recentHealth(ledger,u?.id??id,u?.instance??1,stamp);
      if(!events.length)put(heading,"No health events in the last 5 seconds");
      for(const event of events){
        const at=event.timestamp-ledger.start,n=ability(event),hit=event.type==="damage",absorb=event.type==="absorbed";
        const line=action("",()=>{close();ops.seek(at);},"subjectEvent");
        line.append(node("small","",timecode(at)),gameIcon(c,n),node("span","",spell(n)),
          node("b",hit?"loss":absorb?"absorb":"gain",(hit?"−":absorb?"":"+")+num(event.amount!)));
        line.dataset.tip=spell(n)+"\n"+(c.names[event.sourceID??0]??"Unknown source")+" · "+event.type+"\nJump to "+timecode(at);
        popup.append(line);
      }
    }catch{if(request===token)put(heading,"Combat records unavailable");}
  }
  const panels=root.querySelector<HTMLElement>(".units")!;
  const council=stats.bosses.length>1;
  panels.classList.toggle("council",council);
  panels.style.setProperty("--boss-count",String(stats.bosses.length));
  function frame(kind:"target"|"recipient"|"boss"){
    const secondary=kind==="recipient",boss=kind==="boss",compact=boss&&council;
    const label=boss?"Boss":secondary?"Target of target":"Target";
    const el=node("section","unitCard subjectUnit "+kind+"Frame");
    el.hidden=true;el.setAttribute("aria-label",label);(boss?panels:root).append(el);
    const core=node("div","subjectCore smoke"),face=node("button","subjectFace"),picture=node("canvas","subjectPortrait");
    const mark=node("span","subjectMark");face.append(picture,mark);
    const info=node("div","subjectInfo"),head=node("div","unitTop"),name=node("button","subjectName");
    const health=node("button","subjectHealth"),fill=node("i","subjectFill"),trail=node("i","subjectTrail"),
      shield=node("i","subjectShield"),amount=node("span"),pct=node("b");
    const power=node("button","subjectPower"),energy=node("i"),resource=node("small");
    const slot=node("div","subjectAction"),cast=node("button","subjectCast"),progress=node("i"),ticks=node("div","subjectTicks"),
      caption=node("span"),remaining=node("small"),recipient=node("button","subjectRecipient");
    const buffs=node("div","effectsRow helpful"),debuffs=node("div","effectsRow hostile");
    const recap=node("button","subjectDeath","Death recap");
    const tag=node("span","subjectTag",label),source=node("small");
    if(secondary)tag.append(source);
    let id=0,stop:(()=>void)|undefined,icon=0,oldTime=-1,capacity=8;
    const dismiss=control("Clear target","M6 6l12 12M6 18 18 6",()=>ops.select(0));
    head.append(tag,name);
    if(!boss&&!secondary)head.append(dismiss);
    health.append(trail,fill,shield,amount,pct);power.append(energy,resource);
    info.append(head,health,power);core.append(face,info);
    cast.append(progress,ticks,caption,remaining);slot.append(cast,recipient,recap);
    el.append(buffs,core,slot,debuffs);
    name.onclick=()=>secondary||boss?ops.select(id):players.has(id)?ops.inspect(id,"Gear"):ops.locate(id);
    face.onclick=e=>{if(e.detail!==2)ops.locate(id);};
    face.ondblclick=()=>ops.follow(id);
    power.onclick=()=>ops.inspect(id,"Resources");
    health.onpointerenter=()=>{
      if(!popup.hidden&&hover!==health)return;
      showTimer=window.setTimeout(()=>void history(health,id),220);
    };
    health.onpointerleave=()=>{
      clearTimeout(showTimer);
      if(hover===health)leave();
    };
    health.onclick=()=>secondary||boss?ops.select(id):void history(health,id);
    el.oncontextmenu=e=>{e.preventDefault();menu(core,id);};
    let priorCast:Cast|Release|undefined,cut=false;
    const observer=new ResizeObserver(([entry])=>{
      const next=Math.max(3,Math.floor((entry.contentRect.width+2)/(compact?23:28)));
      if(next!==capacity){capacity=next;ops.redraw();}
    });
    observer.observe(el);
    signal.addEventListener("abort",()=>{stop?.();observer.disconnect();},{once:true});
    function change(next:number){
      clearTimeout(showTimer);
      if(hover&&el.contains(hover))close();
      stop?.();stop=undefined;id=next;priorCast=undefined;oldTime=-1;
      el.hidden=!id;
      if(!id)return;
      const actor=actors.get(id)!,unit=units.get(id),player=players.get(id);
      el.style.setProperty("--unit",colors.get(id)??"#ec8077");
      if(player)el.dataset.inspectPlayer=String(id);else delete el.dataset.inspectPlayer;
      if(boss)el.setAttribute("aria-label","Boss · "+actor.name);
      put(name,actor.name);name.dataset.tip=actor.name+"\n"+(secondary||boss?"Target":player?"Inspect":"Locate");
      face.dataset.tip=actor.name+"\nClick to locate · Double-click to follow";
      face.setAttribute("aria-label","Locate "+actor.name);
      health.setAttribute("aria-label",actor.name+" health and recent events");
      picture.classList.remove("live");picture.width=picture.height=80;
      const src=ops.art?.[unit?.id??id];
      if(src)picture.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(atob(src),v=>v.charCodeAt(0)),80,80),0,0);
      if(unit){
        try{stop=ops.portrait(unit.id,picture,{instance:unit.instance,mirror:secondary,compact});}
        catch(error){console.warn("Unit portrait unavailable",actor.name,error);}
      }
      face.classList.toggle("noArt",!stop&&!src);
      face.dataset.initial=actor.name[0];
    }
    function row(box:HTMLElement,harmful:boolean){
      let entries:{a:Aura;button:HTMLButtonElement;count:HTMLElement;clock:HTMLElement}[]=[],owner=0,priorCount=0;
      return (all:Aura[])=>{
        const values=orderEffects(all.filter(a=>a.harmful===harmful),bosses);
        const visible=values.length>capacity?values.slice(0,capacity-1):values;
        if(owner!==id||priorCount!==values.length||visible.length!==entries.length||visible.some((a,i)=>entries[i].a!==a)){
          const reuse=new Map((owner===id?entries:[]).map(entry=>[entry.a,entry]));
          owner=id;priorCount=values.length;
          const make=(a:Aura)=>{
            const button=action("",()=>{close();ops.auras(id,a.spell,harmful);},"subjectEffect");
            const count=node("b"),clock=node("small");
            button.dataset.aura="";button.setAttribute("aria-label",spell(a.spell));
            button.append(gameIcon(c,a.spell),count,clock);
            button.oncontextmenu=e=>{
              e.preventDefault();e.stopPropagation();close();ops.watch(id,a.spell,harmful?"debuff":"buff");
            };
            return {a,button,count,clock};
          };
          // Preserve running sweeps, hover, keyboard focus and decoded icons
          // when just one effect starts, expires or changes priority.
          entries=visible.map(a=>reuse.get(a)??make(a));
          const retained=new Set(entries.map(entry=>entry.button));
          for(const button of Array.from(box.children))if(!retained.has(button as HTMLButtonElement))button.remove();
          let cursor=box.firstChild;
          for(const {button} of entries){
            if(cursor===button)cursor=button.nextSibling;
            else box.insertBefore(button,cursor);
          }
          if(values.length>visible.length){
            const more=action("+"+(values.length-visible.length),()=>{
              show(box);
              const list=node("div","subjectAll "+(harmful?"hostile":"helpful"));
              for(const a of values){
                const item=make(a);
                paint(item);list.append(item.button);
              }
              popup.append(node("strong","",harmful?"Active debuffs":"Active buffs"),list);
            },"subjectMore");
            more.dataset.tip=harmful?"Show all debuffs":"Show all buffs";box.append(more);
          }
        }
        function paint({a,button,count,clock}:typeof entries[number]){
          const stacks=atTime(a.changes,time)?.[1]??1;
          put(count,stacks>1?String(stacks):"");
          put(clock,a.last==="unknown"?"":seconds(a.end-time));
          button.style.setProperty("--sweep",auraSweep(a,time)+"%");
          const dispel=a.dispelled&&c.units[id].responses?.find(r=>r.kind==="dispel"&&r.spell===a.spell&&Math.abs(r.at-a.end)<250);
          const tip=spell(a.spell)+"\n"+(harmful?"Debuff":"Buff")+" · "+(c.names[a.source]??"Unknown source")+
            (stacks>1?" · "+stacks+" stacks":"")+"\n"+(a.first==="apply"?"Applied ":"First observed ")+timecode(a.start)+
            (a.last==="unknown"?" · End unobserved":" · Ends "+timecode(a.end))+
            (dispel?"\n"+(a.dispelled==="adjacent"?"Possible dispel":"Dispelled")+" by "+(c.names[dispel.by]??"Unknown")+" · "+spell(dispel.action):"")+
            "\nClick for history · Right-click to track";
          if(button.dataset.tip!==tip)button.dataset.tip=tip;
        }
        entries.forEach(paint);
      };
    }
    const helpful=row(buffs,false),hostile=row(debuffs,true);
    function animate(t:number,dead:boolean){
      const index=ops.clock(id);
      const current=dead?undefined:index?.castAt(t);
      const active=dead?undefined:current??index?.interruptedAt(t);
      const release=dead||active?undefined:index?.releasedAt(t);
      const interrupted=!!active&&!current,record=active??release;
      const n=active?.spell??release?.[1];
      if(cast.hidden===!!n)cast.hidden=!n;
      const to=active?.target??release?.[2];
      const hideRecipient=!boss||!to||!actors.has(to);
      if(recipient.hidden!==hideRecipient)recipient.hidden=hideRecipient;
      if(record!==priorCast||cut!==interrupted){
        priorCast=record;cut=interrupted;ticks.replaceChildren();
        cast.classList.toggle("cut",cut);cast.classList.toggle("recent",!!release);
        if(n){
          cast.querySelector("img,.missingArt")?.remove();
          cast.prepend(gameIcon(c,n));
          const response=interrupted&&active&&c.units[id].responses?.find(r=>r.kind==="interrupt"&&r.spell===n&&r.at===active.end);
          const by=active?.by??(response?response.by:undefined);
          const lost=active?.expected&&active.expected-(active.end-active.start);
          const stopInfo="Interrupted"+(by?" by "+c.names[by]:"")+(response?" · "+spell(response.action):"")+
            (lost&&lost>0?" · "+seconds(lost)+" left":"");
          put(caption,interrupted?"Interrupted"+(by&&c.names[by]?" · "+c.names[by].split(" ")[0]:""):spell(n));
          cast.dataset.tip=spell(n)+"\n"+(interrupted?stopInfo:release?"Released "+timecode(release[0]):active?.channel?"Channel":"Casting")+
            (to?" → "+c.names[to]:"")+(active?.outcome==="unknown"?"\nEstimated duration":"")+
            (active?.inferredHits?.length?"\nAmber ticks are possible area hits":"")+"\nClick for history · Right-click to track";
          cast.onclick=()=>ops.casts(id,n);
          cast.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();ops.watch(id,n,active?.channel?"channel":"cast");};
          if(active)for(const hits of [active.hits,active.inferredHits])for(const hit of hits??[]){
            const tick=node("i",hits===active.inferredHits?"possible":"");
            tick.style.left=castFill(active,hit)*100+"%";ticks.append(tick);
          }
          if(to&&!recipient.hidden){
            const name=actors.get(to)!.name;
            recipient.style.setProperty("--other",colors.get(to)??"#ec8077");
            recipient.dataset.tip=(release?"Release target":"Cast target")+" · "+name+"\nClick to target";
            put(recipient,to===id?"Self":name.split(" ")[0]);
            recipient.onclick=()=>ops.select(to);
          }
        }
      }
      if(!n)return;
      if(to&&!recipient.hidden){
        const hp=atTime(actors.get(to)!.hp,t);
        recipient.style.setProperty("--life",hp&&hp[2]?100*hp[1]/hp[2]+"%":"0%");
      }
      progress.style.transform="scaleX("+(active?castFill(active,t):0)+")";
      put(remaining,release?"Last":interrupted?"":active?(active.outcome==="unknown"?"~":"")+seconds(Math.max(100,active.start+castDuration(active)-t)):"");
    }
    let version=-1;
    function draw(next:number,t:number,pulse:HudPulse){
      if(id!==next)change(next);
      if(!id)return;
      const actor=actors.get(id)!,unit=units.get(id),life=unit?.deaths?.find(d=>d.start<=t&&t<d.end);
      if(pulse.motion||oldTime<0)animate(t,!!life);
      const clock=ops.clock(id),current=clock?.auraVersion(t)??0;
      if(pulse.log||oldTime<0||version!==current){
        version=current;
        const active=clock?.(t).auras??[];
        helpful(active);hostile(active);
      }
      if(!pulse.health&&oldTime>=0)return;
      if(boss)el.classList.toggle("isTarget",id===target);
      if(secondary&&other){
        const previous=other.kind==="last";
        const detail=(previous?"Last recorded target":"Current "+other.kind+" target")+" · "+(other.spell===1?"Melee":spell(other.spell))+" · "+timecode(other.at);
        const age=Math.floor((t-other.at)/1000);
        put(source,previous?(other.spell===1?"Melee":"Last cast")+(age?" · "+age+"s ago":" · now"):other.kind==="channel"?"Channeling":"Casting");
        tag.dataset.tip=detail+"\n"+(actors.get(target)?.name??"")+" → "+actor.name;
        name.dataset.tip=tag.dataset.tip+"\nClick to target";
      }
      const nextMark=ops.mark(id,t);
      if(icon!==nextMark){
        icon=nextMark;mark.replaceChildren();
        if(icon){mark.append(raidMark(icon));mark.dataset.tip=markerName(icon);}
        else delete mark.dataset.tip;
      }
      const hp=atTime(actor.hp,t),dead=!!life||hp?.[1]===0;
      const ratio=dead||!hp?.[2]?0:Math.min(1,hp[1]/hp[2]);
      el.classList.toggle("fallen",dead);
      el.classList.toggle("immediate",oldTime<0||t<oldTime||t-oldTime>350);
      fill.style.transform=trail.style.transform="scaleX("+ratio+")";
      const absorb=atTime(players.get(id)?.absorb??[],t);
      if(shield.hidden===!!(absorb?.[1]&&ratio))shield.hidden=!shield.hidden;
      if(!shield.hidden){
        const total=Math.min(1,absorb![1]/hp![2]);
        shield.style.width=total*100+"%";
        shield.style.left=Math.min(1-total,ratio)*100+"%";
        shield.style.opacity=t-absorb![0]>3000?".4":"1";
      }
      put(amount,dead?"Dead":hp?num(hp[1]):"—");
      put(pct,dead||!hp?"":(ratio*100).toFixed(ratio>0&&ratio<.1?1:0)+"%");
      const resourceSample=powerAt(stats.power?.[id]??[],t);
      const hidePower=!resourceSample||dead;
      if(power.hidden!==hidePower)power.hidden=hidePower;
      if(resourceSample&&!dead){
        const [ms,type,value,max]=resourceSample;
        power.dataset.tip=powerLabel(resourceSample)+"\nInspect resources";
        energy.style.transform="scaleX("+value/max+")";
        energy.style.background=powerColors[type]??"#ddd";
        energy.style.opacity=t-ms>3000?".55":"1";
        put(resource,Math.round(100*value/max)+"%");
      }
      if(recap.hidden===!!life)recap.hidden=!life;
      if(life){
        put(recap,(players.has(id)?"Death recap":"Replay death")+"  ·  "+timecode(life.start));
        recap.onclick=()=>ops.recap(id,life.start);
      }
      oldTime=t;
    }
    return draw;
  }
  const overview=stats.bosses.map(actor=>({actor,draw:frame("boss")}));
  const main=frame("target"),secondary=frame("recipient");
  return {resolve,recipient:()=>other?.id??0,draw(t:number,id:number,pulse:HudPulse){
    time=t;target=id;
    for(const {actor,draw} of overview){
      draw(atTime(actor.hp,t)?actor.id:0,t,pulse);
    }
    main(actors.has(id)?id:0,t,pulse);
    secondary(other?.id??0,t,pulse);
  }};
}
