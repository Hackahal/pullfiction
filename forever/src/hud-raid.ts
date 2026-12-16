import {setLabel as text} from "./hud-text.ts";
import { atTime, type HudData } from "./hud-data.ts";
import type { Scene } from "./scene.ts";
import {powerAt} from "./inspection.ts";
import {powerColors,powerLabel} from "./hud-power.ts";
import {raidDetail,rosterPage,raidRole} from "./raid-layout.ts";
import {raidMark} from "./hud-markers.ts";
import {markerName} from "./world-markers.ts";
import { timecode } from "./hud-track.ts";

export type Interval=readonly [number,number];
export type PickPlayer={inspect:(id:number)=>void;select:(id:number)=>void;follow:(id:number)=>void};
type Series=[number,number][];
const compact=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});

export function amountIn(series:Series,[start,end]:Interval){
  return (atTime(series,end)?.[1]??0)-(atTime(series,start-1)?.[1]??0);
}

function playerRows(list:HTMLElement,stats:HudData,colors:Map<number,string>,actions:Pick<PickPlayer,"select"|"inspect">,doubleClick:(id:number)=>void){
  return stats.actors.map(actor=>{
    const button=document.createElement("button"),label=document.createElement("span"),value=document.createElement("small");
    button.append(label,value);
    button.style.setProperty("--c",colors.get(actor.id)!);
    button.dataset.inspectPlayer=String(actor.id);
    button.onclick=()=>actions.select(actor.id);
    button.oncontextmenu=e=>{e.preventDefault();actions.inspect(actor.id);};
    button.ondblclick=()=>doubleClick(actor.id);
    list.append(button);
    return {actor,button,label,value};
  });
}

const symbols={
  Tank:'<path fill-rule="evenodd" d="M8 1 14 3v4c0 3-2.4 6.1-6 8-3.6-1.9-6-5-6-8V3ZM8 3v9.7c2.6-1.6 4-3.8 4-6V4.5Z"/>',
  Healer:'<path d="M6 1.5h4V6h4.5v4H10v4.5H6V10H1.5V6H6Z"/>',
  DPS:'<path d="m14.8 1.2-.6 4.1-6 5.2-2.7-2.7 5.2-6Z"/><path stroke="currentColor" stroke-width="2" d="m3.3 7 5.7 5.7M6 10l-4 4"/>'
};
export function roleGlyph(role:ReturnType<typeof raidRole>["role"]){
  const emblem=document.createElement("i");
  emblem.className="raidRole";
  if(role)emblem.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+symbols[role]+'</svg>';
  else emblem.textContent="?";
  return emblem;
}
export function raidFrames(host:HTMLElement,scene:Scene,stats:HudData,colors:Map<number,string>,actions:PickPlayer,
  signal:AbortSignal,redraw:()=>void,hints:Record<number,string[]>={},marker:(id:number,t:number)=>number=()=>0){
  const count=host.querySelector(".sub")!;
  const units=new Map(scene.units.filter(u=>u.type==="Player").map(u=>[u.id,u]));
  const list=host.querySelector<HTMLElement>(".roster")!;
  host.style.setProperty("--raid-rows",String(Math.ceil(stats.actors.length/2)));
  const measure=document.createElement("canvas").getContext("2d")!;
  const rows=playerRows(list,stats,colors,actions,actions.follow).map(row=>{
    const {role,source}=raidRole(row.actor.id,hints[row.actor.id]??[],stats.bosses,stats.combat);
    const emblem=roleGlyph(role),mark=document.createElement("i");
    mark.className="raidFlag";mark.hidden=true;
    const roleInfo=(role??"Role unknown")+"\n"+source;
    emblem.dataset.tip=roleInfo;
    row.label.className="raidName";
    row.button.prepend(emblem);row.label.after(mark);
    const full=row.actor.name,short=full.split(" ")[0];
    const unique=stats.actors.every(a=>a.id===row.actor.id||a.name.split(" ")[0]!==short);
    row.label.textContent=full;
    const power=document.createElement("i"),shield=document.createElement("i"),deficit=document.createElement("em");
    power.className="raidPower";shield.className="raidShield";deficit.className="raidDeficit";
    shield.hidden=power.hidden=deficit.hidden=true;
    row.value.before(deficit);
    // Change the transform on the two fills only. An inherited custom
    // property on the button also invalidated every descendant aura icon.
    const fill=document.createElement("i"),trail=document.createElement("i");
    fill.className="raidFill";trail.className="raidTrail";
    row.button.append(trail,fill,shield,power);
    return {...row,mark,roleInfo,full,short:unique?short:full,power,shield,deficit,fill,trail,last:{
      icon:0,picked:false,instant:false,
      hp:undefined as number[]|undefined,shield:undefined as number[]|undefined,
      resource:undefined as ReturnType<typeof powerAt>,gone:false,stale:0,detail:undefined as ReturnType<typeof raidDetail>|undefined
    }};
  });
  const more=document.createElement("button");
  more.className="morePlayers";more.hidden=true;
  count.before(more);
  let next=0,detail=raidDetail(0,0),columns=1,stride=0,height=0;
  function page(){
    if(!stride||!height)return;
    const state=rosterPage(rows.length,columns,height,stride,list.scrollTop);
    next=state.next;
    more.hidden=!state.hidden;
    text(more,(next?"↓":"↑")+state.hidden);
    more.title=state.hidden+" players out of view · "+(next?"Next rows":"Back to top");
    more.setAttribute("aria-label",more.title);
  }
  more.onclick=()=>list.scrollTop=next;
  list.addEventListener("scroll",page,{signal});
  const observer=new ResizeObserver(()=>{
    if(!rows.length||!list.clientHeight)return;
    const {width:w,height:h}=rows[0].button.getBoundingClientRect();
    if(!w||!h)return;
    columns=Math.max(1,Math.round((list.clientWidth-10+2)/(w+2)));
    stride=h+2;height=list.clientHeight;
    page();
    const d=raidDetail(w,h);
    if((Object.keys(d) as (keyof typeof d)[]).every(key=>detail[key]===d[key]))return;
    detail=d;
    list.style.setProperty("--aura-size",d.icon+"px");
    list.classList.toggle("showPower",d.power);
    list.classList.toggle("showCast",d.cast);
    redraw();
  });
  observer.observe(list);
  if(rows.length)observer.observe(rows[0].button);
  signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
  // Measure each name once. Only re-evaluate the choice when its own slot
  // changes width, including changes to markers, deficits and scrollbars.
  const entries=new Map<Element,{full:string;short:string;width:number}>();
  if(rows.length){
    const font=getComputedStyle(rows[0].label);
    measure.font=font.fontWeight+" "+font.fontSize+" "+font.fontFamily;
  }
  const names=new ResizeObserver(changes=>{
    for(const entry of changes){
      const name=entries.get(entry.target)!;
      text(entry.target,entry.contentRect.width>=name.width?name.full:name.short);
    }
  });
  for(const {label,short,full} of rows){
    entries.set(label,{full,short,width:Math.ceil(measure.measureText(full).width)});
    names.observe(label);
  }
  signal.addEventListener("abort",()=>names.disconnect(),{once:true});
  let previous=-Infinity;
  function paint(t:number,id:number,resources:boolean){
    let dead=0;
    const seek=t<previous||t-previous>450;
    previous=t;
    for(const {actor:a,button,value,shield,power,deficit,mark,roleInfo,last,fill,trail} of rows){
      const icon=marker(a.id,t);
      if(icon!==last.icon){
        last.icon=icon;mark.hidden=!icon;mark.replaceChildren();
        if(icon){mark.append(raidMark(icon));mark.dataset.tip=markerName(icon);}
      }
      const hp=atTime(a.hp,t),gone=units.get(a.id)?.deaths?.some(d=>t>=d.start && t<d.end)??false;
      if(gone)dead++;
      const picked=id===a.id,instant=seek||last.gone!==gone;
      if(picked!==last.picked)button.classList.toggle("pick",last.picked=picked);
      if(instant!==last.instant)button.classList.toggle("instant",last.instant=instant);
      const sample=gone||!a.absorb?undefined:atTime(a.absorb,t);
      const resource=!detail.power||gone?undefined:
        resources||last.gone||last.detail!==detail?powerAt(stats.power?.[a.id]??[],t):last.resource;
      const stale=(sample&&t-sample[0]>3000?1:0)+(resource&&t-resource[0]>3000?2:0);
      // Repeated samples can have new timestamps but identical values.
      const healthChanged=last.gone!==gone||last.detail!==detail||
        last.hp?.[1]!==hp?.[1]||last.hp?.[2]!==hp?.[2];
      const shieldChanged=last.shield!==sample||((last.stale^stale)&1)!==0||last.hp?.[2]!==hp?.[2];
      const powerChanged=last.resource!==resource||((last.stale^stale)&2)!==0;
      if(!healthChanged&&!shieldChanged&&!powerChanged)continue;
      last.hp=hp;last.shield=sample;last.resource=resource;last.gone=gone;last.stale=stale;last.detail=detail;
      const n=gone || !hp?0:Math.max(hp[1]>0?1:0,Math.round(100*hp[1]/hp[2]));
      const label=gone?"Dead":!hp?"—":n+"%";
      if(healthChanged){
        if(value.textContent!==label){
          value.textContent=label;
          button.classList.toggle("dead",gone);
          button.classList.toggle("critical",!!hp&&!gone&&n<=25);
        }
        const ratio=gone||!hp?.[2]?0:Math.min(1,Math.max(0,hp[1]/hp[2]));
        fill.style.transform=trail.style.transform="scaleX("+ratio+")";
        const missing=hp?hp[2]-hp[1]:0;
        const showDeficit=!gone&&!!missing&&detail.deficit;
        if(deficit.hidden===showDeficit)deficit.hidden=!showDeficit;
        if(showDeficit)text(deficit,"−"+compact.format(missing));
        const aria=a.name+" "+label;
        if(button.getAttribute("aria-label")!==aria)button.setAttribute("aria-label",aria);
      }
      if(shieldChanged){
        if(shield.hidden===!!sample?.[1])shield.hidden=!sample?.[1];
        if(sample?.[1]&&hp){
          shield.style.transform="scaleX("+Math.min(1,sample[1]/hp[2])+")";
          shield.classList.toggle("stale",t-sample[0]>3000);
        }
      }
      if(powerChanged){
        if(power.hidden===!!resource)power.hidden=!resource;
        if(resource){
          const [ms,type,amount,max]=resource;
          power.style.setProperty("--resource",powerColors[type]??"#aaa");
          power.style.setProperty("--amount",String(amount/max));
          power.classList.toggle("stale",t-ms>3000);
        }
      }
      let title=a.name+" · "+a.role+"\n"+roleInfo+"\n"+(gone || !hp?label:hp[1].toLocaleString()+" / "+hp[2].toLocaleString()+" HP");
      if(sample?.[1]&&hp)title+="\n"+sample[1].toLocaleString()+" shield observed · "+timecode(sample[0]);
      if(resource)title+="\n"+powerLabel(resource);
      if(gone)title+="\nClick for death recap";
      title+="\nDouble-click to follow · Shift-click or right-click to inspect";
      if(button.dataset.tip!==title)button.dataset.tip=title;
    }
    text(count,(rows.length-dead)+" / "+rows.length);
  }
  return {paint,detail:()=>detail};
}
