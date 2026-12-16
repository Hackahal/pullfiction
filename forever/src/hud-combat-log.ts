import {logIndex,logKinds,logResult,type LogFilter} from "./combat-log.ts";
import {node,action,choice,eventList} from "./hud-evidence-list.ts";
import {ability,participant,type RecordEvent,type Evidence} from "./evidence.ts";
import {lastEventIndex} from "./event-query.ts";
import {outcome} from "./incoming.ts";
import {reviewSubject} from "./review-subject.ts";
import type {HudData} from "./hud-data.ts";
import type {Interval} from "./hud-raid.ts";
import {timecode,stamp} from "./hud-track.ts";
import {gameIcon} from "./hud-unit.ts";
import {raidMark} from "./hud-markers.ts";

type Side="source"|"target";
type LogControls={
  host:HTMLElement;body:HTMLElement;dismiss:HTMLElement;data:Evidence;stats:HudData;colors:Map<number,string>;
  actor:(e:RecordEvent,side:Side)=>string;spellText:(e:RecordEvent)=>string;spell:(id:number)=>string;
  label:(type:string)=>string;value:(e:RecordEvent)=>string;tint:Record<string,string>;
  isMarker:(e:RecordEvent)=>e is RecordEvent&{icon:number};
  time:()=>number;selected:()=>number;select:(id:number)=>void;range:()=>Interval|undefined;
  seek:(t:number)=>void;detail:(e:RecordEvent)=>void;advanced:(events:RecordEvent[],range:Interval)=>void;
};
type State=LogFilter&{live:boolean};
export const logState=():State=>({kind:"All",search:"",spell:0,live:true});

export function combatLog(o:LogControls,state:State){
  const {host,body,dismiss,data,stats,colors,spellText,actor,spell,label}=o;
  host.classList.add("compactLog");
  const players=new Set(stats.actors.map(p=>p.id));
  const units=new Map(stats.enemies?.map(u=>[u.actor+"/"+u.instance,u.id]));
  const secondary=(e:RecordEvent)=>e.extraAbilityGameID?spell(e.extraAbilityGameID):"";
  const filter=logIndex(data.events,e=>[actor(e,"source"),actor(e,"target"),spellText(e),secondary(e),e.type,label(e.type)].join(" "));
  let selected=o.selected(),rows:RecordEvent[]=[],span:Interval;
  const search=node("input","logSearch"),options=node("datalist");
  search.type="search";search.placeholder="Player or spell…";
  search.setAttribute("aria-label","Search combat log");search.value=state.search;
  options.id="combatLogOptions";search.setAttribute("list",options.id);
  let suggestions:string[]|undefined;
  search.oninput=()=>{
    state.search=search.value;
    const q=search.value.trim().toLowerCase();
    options.replaceChildren();
    if(q){
      if(!suggestions){
        const names=new Set(stats.actors.map(p=>p.name));
        for(const u of stats.enemies??[])names.add(stats.combat.names[u.actor]);
        const ids=new Set<number>();
        for(const e of data.events){
          ids.add(ability(e));
          if(e.extraAbilityGameID)ids.add(e.extraAbilityGameID);
        }
        for(const id of ids)if(id)names.add(spell(id));
        suggestions=Array.from(names).filter(Boolean);
      }
      for(const s of suggestions){
        if(s.toLowerCase().includes(q)&&s.toLowerCase()!==q)options.append(new Option(s,s));
        if(options.childElementCount===6)break;
      }
    }
    refresh();
  };
  const advanced=action("…",()=>o.advanced(rows,span),"logMore");
  advanced.setAttribute("aria-label","Advanced events");
  advanced.dataset.tip="Advanced events\nAnalyze these results, build filters or pin a track";
  dismiss.before(search,options,advanced);

  const filters=node("div","logFilters"),chips=node("div","logChips");
  const tabs=logKinds.map(kind=>action(kind,()=>{state.kind=kind;refresh();}));
  const kinds=choice("Event type",logKinds.map(k=>[k,k]),state.kind,k=>{
    state.kind=logKinds.find(x=>x===k)!;refresh();
  });
  filters.append(...tabs,kinds);
  const footer=node("div","logFooter"),count=node("span"),period=node("span"),clock=node("span");
  const live=action("",()=>setLive(!state.live),"logLive");
  footer.append(live,clock,node("span","push"),period,count);

  function name(e:RecordEvent,side:Side){
    const [raw,n]=participant(e,side);
    if(!raw)return node("span","logEmpty","—");
    const player=players.has(raw),id=player?raw:units.get(raw+"/"+n);
    const text=actor(e,side);
    const el=id?action(text,()=>o.select(id),"logName"):node("span","logName",text);
    if(player)el.dataset.inspectPlayer=String(raw);
    el.style.color=colors.get(raw)??(data.owners[raw]?"#b5cad9":"#f2afa4");
    el.dataset.tip=text+(id?"\nTarget"+(player?" · Shift-click to inspect":""):"");
    return el;
  }
  function row(e:RecordEvent){
    const el=node("div","logRow"),t=e.timestamp-data.start,id=ability(e),kind=label(e.type);
    const jump=action(timecode(t).slice(0,-2),()=>{o.seek(Math.max(0,t-500));setLive(true);},"logTime");
    jump.append(node("span","logPrecision",timecode(t).slice(-2)));
    jump.dataset.tip=timecode(t)+"\nJump to half a second before";
    const title=spellText(e),extra=secondary(e);
    const skill=id?action("",()=>{state.spell=state.spell===id?0:id;refresh();},"logSpell"):node("span","logSpell");
    if(id)skill.append(gameIcon(stats.combat,id));
    else if(o.isMarker(e))skill.append(raidMark(e.icon));
    const display=title+(extra?" › "+extra:"");
    skill.append(node("span","",display));
    skill.dataset.tip=display+"\n"+kind+(id?" · "+(state.spell===id?"Clear spell filter":"Filter by spell"):"");
    const result=action(logResult(e,o.value(e),kind),()=>o.detail(e),"logValue");
    result.style.color=o.tint[e.type]??(e.type.includes("debuff")?"#ffbb7a":e.type.includes("buff")?"#98d9fa":"");
    const info=[kind+" · "+display];
    if(e.hitType!=null)info.push(outcome(e));
    for(const key of ["absorbed","resisted","blocked","overkill","overheal","mitigated"] as const){
      if(e[key])info.push(label(key)+" "+e[key]!.toLocaleString());
    }
    result.dataset.tip=[...info,"Open event details"].join("\n");
    result.setAttribute("aria-label","Event details · "+timecode(t)+" · "+display+" · "+result.textContent);
    el.append(jump,name(e,"source"),skill,name(e,"target"),result);
    return el;
  }
  const height=25,list=eventList(row,height),box=list.box;
  box.setAttribute("aria-label","Combat log events");
  body.append(filters,chips,box,footer);
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  let animation:Animation|undefined,last=-2,down=false,reading=false,previous=-Infinity;
  function follow(t:number,animate:boolean){
    if(!state.live||down||reading)return;
    const at=lastEventIndex(rows,data.start+t);
    if(last===at)return;
    const before=box.scrollTop;
    list.follow(at);
    const delta=box.scrollTop-before;
    animation?.cancel();
    if(animate&&last!==-2&&delta&&Math.abs(delta)<=3*height&&!reduce.matches)
      animation=box.firstElementChild!.animate([{transform:"translateY("+delta+"px)"},{transform:"translateY(0)"}],{duration:125,easing:"ease-out"});
    last=at;
  }
  function setLive(enabled:boolean){
    reading=false;
    state.live=enabled;
    live.textContent=enabled?"Live":"Resume";
    live.setAttribute("aria-pressed",String(enabled));
    live.dataset.tip=enabled?"Hold this position while the replay continues":"Follow the playhead";
    if(enabled)follow(o.time(),false);
    else{animation?.cancel();last=-2;list.follow();}
  }
  function pause(){if(state.live)setLive(false);}
  // Dense pulls can fill the entire viewport in a fraction of a second.
  // Keep the intended row still while reading it or reaching for an action.
  box.onpointerenter=e=>{
    if(e.pointerType!=="mouse"||!state.live)return;
    reading=true;
    animation?.cancel();
    live.textContent="Held";
  };
  box.onpointerleave=()=>{
    if(reading)setLive(true);
  };
  box.onwheel=pause;
  box.ontouchmove=pause;
  box.onkeydown=e=>{
    if(["ArrowDown","ArrowUp","PageUp","PageDown","Home","End"].includes(e.key))pause();
  };
  // Hold a moving row under the pointer until the click has been dispatched.
  box.onpointerdown=e=>{
    if(e.target===box)pause();
    else {down=true;animation?.pause();}
  };
  const release=()=>{
    if(!down)return;
    down=false;
    previous=-Infinity;
    if(animation?.playState==="paused")animation.play();
  };
  window.addEventListener("pointerup",release,true);
  window.addEventListener("pointercancel",release,true);

  function refresh(){
    selected=o.selected();
    const subject=reviewSubject(stats,selected),range=o.range();
    span=range??[0,data.duration];
    rows=filter(state,subject,data.start+span[0],data.start+span[1]);
    tabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(logKinds[i]===state.kind)));
    kinds.value=state.kind;
    chips.replaceChildren();
    function chip(text:string,reset:()=>void){
      const b=action(text+" ×",reset);
      b.dataset.tip=text+" · Clear filter";chips.append(b);
    }
    if(subject)chip(subject.name,()=>o.select(0));
    if(state.spell)chip(spell(state.spell),()=>{state.spell=0;refresh();});
    count.textContent=rows.length.toLocaleString("en-US")+(rows.length===1?" event":" events");
    period.textContent=range?stamp(range[0])+" – "+stamp(range[1]):"";
    animation?.cancel();last=-2;
    const t=o.time();
    list.set(rows,lastEventIndex(rows,data.start+t),"No events match these filters");
    clock.textContent=timecode(t);
    setLive(state.live);
  }
  refresh();
  return {refresh,update(t:number){
    if(selected!==o.selected()){refresh();return;}
    if(previous===t)return;
    previous=t;
    const now=timecode(t);
    if(clock.textContent!==now)clock.textContent=now;
    follow(t,true);
  },dispose(){
    window.removeEventListener("pointerup",release,true);
    window.removeEventListener("pointercancel",release,true);
    animation?.cancel();list.dispose();search.remove();options.remove();advanced.remove();
    host.classList.remove("compactLog");
  }};
}
