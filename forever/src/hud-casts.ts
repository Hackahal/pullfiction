import {action,choice,eventList,node} from "./hud-evidence-list.ts";
import {eventOf,interruptDelay,inWindow,outcome,type CastReview,type Dispel,type SpellCast} from "./cast-review.ts";
import {casterKey} from "./cast-history.ts";
import {responsesTo} from "./event-tracks.ts";
import {ability,participant,type RecordEvent} from "./evidence.ts";
import type {AuraLedger} from "./aura-ledger.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";
import {timecode} from "./hud-track.ts";

type View={
  planAction:import("./hud-timing.ts").PlanAction;
  body:HTMLElement;ledger:AuraLedger;index:CastReview;
  actor:(e:RecordEvent,side:"source"|"target")=>string;
  spell:(id:number)=>string;icon:(id:number)=>HTMLElement;
  push:(title:string,render:()=>void)=>void;seek:(t:number)=>void;time:()=>number;range:()=>Interval|undefined;
  pin:(channel:Channel)=>void;markers:(event:RecordEvent)=>void;
  detail:(e:RecordEvent)=>void;browse:(events:RecordEvent[],name:string,range:Interval)=>void;
  auras:(filter:{target:number;spell:number;harmful:boolean})=>void;
  watch:(range:()=>void,stop:()=>void)=>void;
};
type Item=SpellCast|Dispel;
const delay=(t?:number)=>t==null?"Unknown":(t/1000).toFixed(3)+"s";
const isClear=(r:Item):r is Dispel=>"event" in r;
const skill=(r:Item)=>isClear(r)?r.event.extraAbilityGameID??0:r.spell;
const cleared=(d:Dispel)=>!d.removal?"Unpaired":d.removal.type.endsWith("stack")?"Stack lost":"Removed";
function owner(r:Item):[RecordEvent,"source"|"target"]{
  if(isClear(r))return [r.event,"target"];
  return [eventOf(r),r.start||r.release?"source":"target"];
}
function unit(v:View,r:Item){
  const [e,side]=owner(r);
  return v.ledger.resolve(...participant(e,side));
}

export function castDetail(v:View,r:Item){
  const {body,actor,spell,icon,ledger:{data}}=v;
  const id=skill(r),who=actor(...owner(r)),target=unit(v,r);
  const event=isClear(r)?r.event:r.interrupt;
  const name=spell(id);
  v.push(who+"  ›  "+name,()=>{
    const list=node("div","evScroll castDetail"),tools=node("div","evTools");
    body.append(list,tools);
    function step(e:RecordEvent,title:string,description:string){
      const row=node("div","evLine"),t=e.timestamp-data.start;
      const link=action("",()=>v.detail(e),"castStep"),copy=node("div","evCopy");
      copy.append(node("b","",title),node("small","",description));
      link.title=title+" · "+description+" · View record";
      if(ability(e))link.append(icon(ability(e)));
      link.append(copy,node("span","","›"));
      row.append(action(timecode(t),()=>v.seek(t),"evTime"),link);list.append(row);
    }
    const note=(text:string)=>list.append(node("p","castNote",text));
    if(isClear(r)){
      if(r.run&&r.run.first!==(r.removal&&v.ledger.order.get(r.removal))){
        const e=data.events[r.run.first];
        step(e,r.run.aura.first==="apply"?"Applied":"First observation",actor(e,"source")+" → "+who);
      }
      if(r.removal)step(r.removal,cleared(r)+(r.stack!=null?" · "+r.stack+" left":""),
        r.delay!=null?delay(r.delay)+" after application":"Application time unknown");
      step(r.event,"Dispelled by "+actor(r.event,"source"),spell(ability(r.event)));
      if(r.match==="adjacent")note("Likely match. The removal is the previous record, 1 ms earlier.");
      if(!r.removal)note(r.match==="ambiguous"?"Multiple matching removals. Timing unknown.":"No matching removal recorded. Timing unknown.");
      if(r.run)tools.append(action("Aura history",()=>v.auras({target,spell:id,harmful:r.run!.aura.harmful})));
    }else{
      const to=(e:RecordEvent)=>(e.targetID??0)>0?" → "+actor(e,"target"):"";
      if(r.start)step(r.start,"Cast started",who+(to(r.start)||" · No target recorded at start"));
      if(r.release)step(r.release,r.channel?"Channel started":"Released",
        (r.start?delay(r.release.timestamp-r.start.timestamp)+" windup":who)+to(r.release));
      if(r.boundary&&r.boundary!==event){
        const e=r.boundary;
        step(e,e.type.includes("buff")?"Aura removed":actor(e,"target")+" died",
          delay(e.timestamp-(r.release??r.start)!.timestamp)+(r.channel?" into channel":" into cast"));
      }
      if(r.interrupt){
        const e=r.interrupt,t=interruptDelay(r);
        step(e,"Interrupted by "+actor(e,"source"),spell(ability(e))+" · "+(t==null?"No matching start":delay(t)+(r.channel?" into channel":" into cast")));
      }else if(r.channel?.outcome==="unknown")note("Channel end unconfirmed. "+(r.channel.end>r.channel.start?"The timeline shows an estimated span.":"Only the start is known."));
      else if(!r.release&&!r.boundary)note("No release or interruption recorded.");
      if(target&&(r.start||r.release))tools.append(action("Track casts",()=>v.pin({mode:"cast",spell:id,actor:target})));
      if(target&&r.channel)tools.append(action("Track channels",()=>v.pin({mode:"channel",spell:id,actor:target})));
      if(r.channel&&r.channel.end>r.channel.start){
        const {start,end}=r.channel;
        function showHits(hits:RecordEvent[],inferred:boolean){
          const sum=(type:string)=>hits.reduce((s,e)=>s+(e.type===type?e.amount??0:0),0).toLocaleString("en-US");
          const text=[sum("heal")+" healing",sum("damage")+" damage"].filter(s=>!s.startsWith("0 ")).join(" · ");
          const targets=new Set(hits.filter(e=>(e.targetID??0)>0).map(e=>casterKey(e,"target")));
          const ids=[...new Set(hits.map(ability))];
          const desc=inferred?" possible area hits":" hit records in "+(estimated?"estimated ":"")+"channel window";
          const link=action(hits.length+desc+"  ›",()=>v.browse(hits,inferred?name+" · Possible hits":name,[start,end]),"castHits");
          if(inferred)link.classList.add("possible");
          for(const s of ids)link.prepend(icon(s));
          list.append(link);
          note(ids.map(s=>spell(s)+(s!==id?" #"+s:"")).join(", ")+" · "+targets.size+" recipient"+(targets.size===1?"":"s")+(text?" · "+text:""));
          if(inferred)note("Inferred from caster, time, name, school and area targeting. The client gives no direct trigger link.");
          else if(ids.some(s=>s!==id))note("Includes periodic effects linked by the client. Simultaneous hits stay separate.");
        }
        const estimated=r.channel.outcome==="unknown";
        if(r.hits?.length)showHits(r.hits,false);
        if(r.inferredHits?.length)showHits(r.inferredHits,true);
        if(r.ambiguousHits?.length){
          list.append(action("Overlapping channels · "+r.ambiguousHits.length+" unassigned  ›",
            ()=>v.browse(r.ambiguousHits!,name+" · Unassigned",[start,end]),"castHits possible"));
        }else if(!r.hits?.length&&!r.inferredHits?.length)note("No matching hit records. Other effects may use a different spell ID.");
      }
    }
    if(event){
      const count=responsesTo(data,event).length;
      const button=action(isClear(r)?"Track dispels":"Track interrupts",()=>v.markers(event));
      button.title=count+" "+(isClear(r)?"dispels":"interrupts")+" · "+name+" on "+who+" in this pull";
      tools.append(button);
    }
    const plan=v.planAction(target,id,isClear(r)?"dispel":r.channel?"channel":r.start?"cast":r.release?"release":"interrupt");
    if(plan)tools.append(node("span","push"),plan);
  });
}

export function castBrowser(v:View,initial?:{actor:number;spell:number}){
  const {ledger:{data},index,actor,body,spell,icon}=v;
  const modes=["Casts","Interrupts","Dispels"] as const;
  type Mode=typeof modes[number];
  const enemy=(r:Item)=>{const [e,side]=owner(r),[id]=participant(e,side);return id>0&&!data.players[id]&&!data.owners[id]&&!!unit(v,r);};
  let mode:Mode="Casts",scope=initial?"unit":index.attempts.some(enemy)?"enemy":"all";
  let query="",status="",selection=!!v.range()&&!initial;
  const at=(r:Item)=>isClear(r)?r.event:mode==="Interrupts"?r.interrupt!:eventOf(r);
  function line(r:Item){
    const row=node("div","evRow"),copy=node("div","evCopy"),numbers=node("div","evNumbers");
    const e=at(r),t=e.timestamp-data.start,who=actor(...owner(r));
    const hit=action("",()=>{v.seek(t);castDetail(v,r);},"evHit");
    const stop=isClear(r)?r.event:r.interrupt;
    const recipient=!isClear(r)&&r.release&&(r.release.targetID??0)>0?r.release:e;
    const desc=stop?actor(stop,"source")+" → "+who:who+((recipient.targetID??0)>0?" → "+actor(recipient,"target"):"");
    const text=isClear(r)?cleared(r):mode==="Interrupts"?(r.channel?"Channel":r.start?"Cast":"No start"):r.channel&&!stop?r.channel.outcome==="unknown"?"End unknown":"Channel":outcome(r);
    const dt=isClear(r)?r.delay:r.interrupt?interruptDelay(r):r.channel?r.channel.outcome==="unknown"?undefined:r.channel.end-r.channel.start:r.start&&r.release?r.release.timestamp-r.start.timestamp:undefined;
    copy.append(node("b","",spell(skill(r))),node("small","",desc));
    const timing=dt==null?(stop?"Unknown":""):(isClear(r)&&r.match==="adjacent"?"≈ ":"")+delay(dt);
    numbers.append(node("strong","",stop&&mode!=="Casts"?timing:text),
      node("small","",stop&&mode!=="Casts"?text:timing));
    hit.append(icon(skill(r)),copy);
    if(stop){
      const art=icon(ability(stop));art.title=spell(ability(stop));hit.append(art);
      numbers.classList.add(isClear(r)?"cleansed":"kicked");
    }
    hit.append(numbers);
    hit.title=[spell(skill(r)),desc,stop?spell(ability(stop)):"",text,timing].filter(Boolean).join(" · ");
    row.append(action(timecode(t),()=>v.seek(t),"evTime"),hit);return row;
  }
  v.push("Cast history",()=>{
    const tabs=node("div","evTools castTabs"),filters=node("div","evTools castFilters");
    const list=eventList<Item>(line),foot=node("div","evFoot castFoot"),summary=node("span");
    const search=node("input");search.type="search";search.placeholder="Spell, unit or ID";search.value=query;
    search.setAttribute("aria-label","Search casts and responses");
    const rangeButton=action("",()=>{selection=!selection;refresh();});
    const buttons=modes.map(m=>action(m,()=>{mode=m;scope="all";status="";setup();}));
    tabs.append(...buttons,node("span","push"),rangeButton);
    foot.append(summary,action("Now",()=>scrollToTime()));
    body.append(tabs,filters,list.box,foot);
    let pool:{r:Item;terms:string}[]=[],visible:Item[]=[];
    const scrollToTime=()=>{
      const now=data.start+v.time(),i=visible.findLastIndex(r=>at(r).timestamp<=now);
      list.box.scrollTop=Math.max(0,i*42-list.box.clientHeight/2+21);
    };
    function refresh(){
      const range=v.range();
      if(!range)selection=false;
      rangeButton.hidden=!range;rangeButton.textContent=selection?"Selection":"Full pull";
      rangeButton.setAttribute("aria-pressed",String(selection));
      const words=query.toLowerCase().trim().split(/\s+/);
      visible=[];
      let releases=0,stops=0,known=0;
      for(const {r,terms} of pool){
        if(selection&&range&&!inWindow(at(r),data.start,range)||!words.every(w=>terms.includes(w)))continue;
        if(scope==="unit"&&(unit(v,r)!==initial?.actor||initial.spell&&skill(r)!==initial.spell)||scope==="enemy"&&!enemy(r))continue;
        if(!isClear(r)){
          if(status==="channel"&&!r.channel||status==="stop"&&!r.interrupt||status==="released"&&!r.release||status==="unknown"&&outcome(r)!=="Unconfirmed")continue;
          if(r.release)releases++;
          if(r.interrupt)stops++;
          if(interruptDelay(r)!=null)known++;
        }else if(r.delay!=null)known++;
        visible.push(r);
      }
      summary.textContent=visible.length+(mode==="Casts"?" attempts · "+releases+" released · "+stops+" stopped":" "+mode.toLowerCase()+" · "+known+" timed");
      summary.title=mode==="Casts"?"Grouped by first record. A channel can be released and then interrupted.":mode==="Interrupts"?"Elapsed since the cast or channel started":"Elapsed since application, including partial stack removals";
      list.set(visible);
    }
    function setup(){
      buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(mode===modes[i])));
      const rows=mode==="Casts"?index.attempts:mode==="Interrupts"?index.interrupts:index.dispels;
      pool=rows.map(r=>{
        const stop=isClear(r)?r.event:r.interrupt,e=at(r);
        const terms=[spell(skill(r)),skill(r),actor(...owner(r)),actor(e,"target"),!isClear(r)&&r.release?actor(r.release,"target"):"",stop?spell(ability(stop)):"",stop?ability(stop):"",stop?actor(stop,"source"):""];
        return {r,terms:terms.join(" ").toLowerCase()};
      });
      filters.replaceChildren();
      if(mode==="Casts"){
        const scopes:[string,string][]=[["all","Everyone"],["enemy","Enemies"]];
        if(initial)scopes.unshift(["unit",initial.spell?spell(initial.spell):"This unit"]);
        filters.append(choice("Cast scope",scopes,scope,x=>{scope=x;refresh();}),
          choice("Cast outcome",[["","All outcomes"],["released","Released"],["channel","Channels"],["stop","Interrupted"],["unknown","Unconfirmed"]],status,x=>{status=x;refresh();}));
      }
      filters.append(search);refresh();
    }
    search.oninput=()=>{query=search.value;refresh();};
    setup();if(initial)scrollToTime();
    v.watch(refresh,list.dispose);
  });
}
