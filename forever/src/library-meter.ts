import {engagements} from "./engagements.ts";
import {analysis,scopeBar,views,type Replay,type View,type CompareSource} from "./library-analysis-view.ts";
import {scoped,type Query,type Scope} from "./library-analysis.ts";
import {reportSpecs,specArt,type Spec} from "./library-identity.ts";
import type {Catalog} from "./library-data.ts";
import {localBuild,onlineBuild,showBuild} from "./library-build.ts";
import {ability,contributions,metrics,pullEvidence,type Evidence,type Metric} from "./evidence.ts";
import {buildHud,classes,type HudData} from "./hud-data.ts";
import {recordedDeaths} from "./death-review.ts";
import {graphAverage,graphHits,graphSlice,rates,type GraphSeries,type GraphMetric} from "./combat-graph.ts";
import type {Chapter} from "./raid.ts";

type Snapshot={hud:HudData;evidence:Evidence};
type Channel=Metric|"deaths"|"summary"|View;
const main={summary:"Summary",damage:"Damage",healing:"Healing",taken:"Taken",deaths:"Deaths"};
const extra:Metric[]=["casts","interrupts","dispels","shields","overheal"];
const format=new Intl.NumberFormat("en",{maximumFractionDigits:0});
const short=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:2});
function stamp(t:number){
  return Math.floor(t/60000)+":"+String(Math.floor(t/1000)%60).padStart(2,"0");
}

// Keep the event filter, pet credit and life boundaries identical to the replay.
export function meterSnapshot(raw:unknown,chapter:Chapter):Snapshot{
  if(raw&&typeof raw==="object"&&"hud" in raw&&"evidence" in raw){
    const snapshot=raw as Snapshot;
    if(snapshot.evidence.fight!==chapter.id||snapshot.evidence.start!==chapter.start||
      snapshot.evidence.duration!==chapter.duration)throw Error("Combat data belongs to another pull.");
    return snapshot;
  }
  const evidence=pullEvidence(raw,chapter);
  const spells=new Map<number,string>();
  if(raw&&typeof raw==="object"&&"abilities" in raw&&Array.isArray(raw.abilities)){
    for(const a of raw.abilities)if(Number.isSafeInteger(a?.gameID)&&typeof a.name==="string"&&a.name)
      spells.set(a.gameID,a.name);
  }
  const lives=raw&&typeof raw==="object"&&"fight" in raw&&raw.fight?engagements(raw,chapter):[];
  const hud=buildHud(raw,chapter,id=>spells.has(id)?{name:spells.get(id)!}:undefined,evidence,lives);
  return {evidence,hud};
}

export function meterSeries(data:Evidence,key:Metric,player=0){
  const rate=key in rates?rates[key as GraphMetric]:undefined;
  const interval=[0,data.duration] as const;
  const hits=rate?graphHits(data,key as GraphMetric):contributions(data,key,interval)
    .map(r=>({...r,t:r.event.timestamp-data.start,spell:ability(r.event),other:""}));
  const {series,rows}=graphSlice(hits,interval,player,"");
  return {series,rows,rate,average:(total:number)=>graphAverage(total,interval)};
}

function node<K extends keyof HTMLElementTagNameMap>(tag:K,text="",name=""){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(name)el.className=name;
  return el;
}
function button(text:string,action:()=>void,name=""){
  const el=node("button",text,name);
  el.type="button";el.onclick=action;return el;
}

let chartId=0;
type Line={series:GraphSeries;unit:string;color:string};
function chart(series:GraphSeries,duration:number,rate:string|undefined,replay?:Replay,lines?:Line[],deaths?:{t:number;name:string}[],offset=0){
  const graph=node("div","","lmPlot");
  const span=Math.max(duration,1),step=rate?Math.min(span,5000):0;
  // Match the editor's trailing DPS window. Counts, including sparse actions,
  // are shown as an exact running total instead of an invented rate.
  const read=(t:number)=>step?series.rate(t,step):series.at(t);
  const samples=Array.from({length:241},(_,i)=>read(span*i/240));
  const curves=lines?.map(line=>({...line,samples:samples.map((_,i)=>line.series.rate(span*i/240,step))}));
  const max=Math.max(1,...samples,...(curves?.flatMap(c=>c.samples)??[]));
  const y=(n:number)=>98-95*n/max;
  const path=rate?samples.map((n,i)=>(i?"L":"M")+i*3+","+y(n).toFixed(2)).join(""):
    "M0,98"+series.hits.map(hit=>"H"+(hit.t*720/span).toFixed(3)+"V"+y(series.at(hit.t)).toFixed(2)).join("")+"H720";
  const id="lmGradient"+(++chartId);
  graph.innerHTML=`<svg viewBox="0 0 720 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" x2="0" y2="1">
      <stop stop-color="currentColor" stop-opacity=".34"/>
      <stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
    </linearGradient></defs>
    <path d="M0 25H720M0 50H720M0 75H720" stroke="#ffffff13" stroke-dasharray="3 4"/>
    <path d="${path}V100H0Z" fill="url(#${id})"/>
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
  if(curves){
    const paths=curves.map(c=>`<path stroke="${c.color}" stroke-width="1.7" fill="none" vector-effect="non-scaling-stroke" d="${c.samples.map((n,i)=>(i?"L":"M")+i*3+","+y(n).toFixed(2)).join("")}"/>`);
    graph.querySelector("svg")!.innerHTML=paths.join("");
    for(const d of deaths??[]){
      const mark=node("i","","deathTick");mark.style.left=100*d.t/span+"%";
      graph.append(mark);
    }
  }
  const caret=node("div","","lmCaret"),tip=node("span");
  const input=node("input");
  input.type="range";input.min="0";input.max=String(span);input.step="1";input.value="0";
  input.setAttribute("aria-label","Inspect time"+(replay?" · Click or press Enter to replay":""));
  input.title="";
  caret.append(tip);graph.append(caret,input);
  function show(t:number){
    const near=deaths?.filter(d=>Math.abs(t-d.t)<span/160).map(d=>d.name);
    const label=stamp(t+offset)+" · "+(lines?lines.map(l=>format.format(l.series.rate(t,step))+" "+l.unit).join(" · "):
      format.format(read(t))+" "+(rate??"total"))+(near?.length?" · "+near.join(", ")+" died":"");
    input.value=String(t);input.setAttribute("aria-valuetext",label);
    caret.style.left=100*t/span+"%";
    tip.style.transform=t<span*.3?"none":t>span*.7?"translateX(-100%)":"translateX(-50%)";
    tip.textContent=label;
  }
  const time=(e:MouseEvent)=>{
    const rect=input.getBoundingClientRect();
    return Math.max(0,Math.min(span,Math.round((e.clientX-rect.left)*span/rect.width)));
  };
  input.onpointermove=e=>show(time(e));
  input.oninput=()=>show(input.valueAsNumber);
  input.onkeydown=e=>{
    if(e.key==="Enter"&&replay){e.preventDefault();replay(input.valueAsNumber);}
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();
      show(Math.min(span,Math.max(0,input.valueAsNumber+(e.key==="ArrowRight"?1000:-1000))));
    }
  };
  if(replay){
    input.style.cursor="pointer";
    input.onclick=e=>replay(e.detail?time(e):input.valueAsNumber);
  }
  show(0);
  const axis=node("div","","lmAxis");
  for(let i=0;i<5;i++)axis.append(node("span",stamp(offset+duration*i/4)));
  return [graph,axis];
}

// One application may lose multiple stacks to different dispellers. Keep
// individual actions on the meter, and count the affected interval only once.
export function dispelWindows(data:Evidence){
  type Window={target:number;time:number;handled:boolean;removedAt?:number};
  const groups=new Map<number,Window[]>(),active=new Map<string,Window>(),seen=new Set<number>();
  for(const event of data.events){
    const target=event.targetID;
    if(!target||!data.players[target])continue;
    const spell=event.type==="dispel"?event.extraAbilityGameID:ability(event);
    if(!spell)continue;
    const key=target+"/"+spell;
    if(event.type==="applydebuff"){
      const row={target,time:event.timestamp-data.start,handled:false};
      const group=groups.get(spell)??[];group.push(row);groups.set(spell,group);active.set(key,row);
    }else if(event.type==="removedebuff"){
      const window=active.get(key);
      if(window)window.removedAt=event.timestamp;
    }else if(event.type==="dispel"){
      seen.add(spell);
      const window=active.get(key);
      // Removal can come first in the same log tick. Never match an expired aura.
      if(window&&(window.removedAt==null||window.removedAt===event.timestamp))window.handled=true;
    }
  }
  for(const id of groups.keys())if(!seen.has(id))groups.delete(id);
  return groups;
}
export type MeterFocus={metric:Channel;player:number;filters?:Scope&Query};
export function meter(host:HTMLElement,raw:unknown,chapter:Chapter,play?:Replay,focus:MeterFocus={metric:"damage",player:0},onFocus?:()=>void,catalog?:Pick<Catalog,"specIcons"|"scores">,source?:CompareSource):void{
  const {hud,evidence:full}=meterSnapshot(raw,chapter);
  let evidence=scoped(full,focus.filters??{});
  const replay:Replay|undefined=play?((t,id,view,skill)=>play(t+evidence.start-full.start,id,view,skill)):undefined;
  const actors=new Map(hud.actors.map(p=>[p.id,p]));
  const allDeaths=recordedDeaths(full,hud.actors);
  const local=evidence.inspection?catalog?.scores[chapter.id]:undefined;
  const specs=local?new Map(local.map(r=>[r.id,r.spec])):reportSpecs((raw as {playerDetails?:unknown})?.playerDetails);
  const art=new Map<number,Spec>();
  for(const a of hud.actors){
    const spec=specArt(catalog?.specIcons,a.role,specs.get(a.id));
    if(spec)art.set(a.id,spec);
  }
  function decorate(el:HTMLElement,id:number){
    const spec=art.get(id);
    if(!spec)return;
    const img=document.createElement("img");
    img.className="specIcon";img.src="/icon/"+spec.icon+".png";img.alt=spec.name;
    img.title=spec.name+" "+actors.get(id)!.role;
    el.prepend(img);
  }
  const root=node("section","","meterView"),tabs=node("div","","lmTabs"),body=node("div");
  root.setAttribute("aria-label","Pull performance");
  const tools=node("div","","lmTabs lmTools"),range=node("div");
  root.append(tabs,tools,range,body);
  for(const [key,name] of Object.entries(views))tools.append(button(name,()=>paint(key as View,player)));
  let current:Channel="damage",player=0;
  const controls=new Map<Channel,HTMLButtonElement>();
  for(const [key,name] of Object.entries(main)){
    const el=button(name,()=>paint(key as Channel,player));
    el.title=key==="summary"?"Fight summary":key==="deaths"?"Recorded deaths":key==="taken"?"Damage taken after absorbs":metrics[key as Metric];
    tabs.append(el);controls.set(key as Channel,el);
  }
  const more=node("select");
  more.setAttribute("aria-label","More performance metrics");
  const placeholder=new Option("More","");placeholder.disabled=true;
  more.append(placeholder);
  for(const key of extra)more.append(new Option(metrics[key],key));
  more.onchange=()=>paint(more.value as Metric,player);
  tabs.append(more);

  function tint(id:number){
    return classes[actors.get(id)?.role??""]??"#efc783";
  }
  function spell(id:number){
    const info=hud.combat.spells[id];
    const text=info?.name||(id?"Spell "+id:"Unknown ability"),label=node("span",text,"lmName");
    if(info?.icon&&Number.isSafeInteger(info.icon)){
      const img=node("img");img.src="/icon/"+info.icon+".png";img.alt="";img.loading="lazy";
      label.prepend(img);
    }
    label.title=text+(id?" · "+id:"");
    return label;
  }
  function renderDeaths(){
    if(player)body.append(button("‹ Raid   ·   "+actors.get(player)!.name,()=>paint("deaths"),"scopeBack"));
    const head=node("div","","lmDeathRow lmHeader");
    for(const key of ["Time","Player","Killing blow","Last hits","Source"])head.append(node("span",key));
    body.append(head);
    if(!deaths.some(d=>!player||d.id===player))body.append(node("p","No player deaths recorded for this pull.","lmEmpty"));
    for(const death of deaths.filter(d=>!player||d.id===player)){
      const row=replay?button("",()=>play!(Math.max(0,death.t+offset-5000),death.id,"review",death.spell),"lmDeathRow"):node("div","","lmDeathRow");
      if(replay)row.title="Replay five seconds before this death";
      const victim=node("span",death.name,"lmName");
      decorate(victim,death.id);victim.style.color=tint(death.id);
      const killer=node("span",hud.combat.names[death.source]||"Unknown","lmName");
      victim.title=death.name;killer.title=killer.textContent!;
      const hits=evidence.events.filter(e=>e.type==="damage"&&e.targetID===death.id&&e.amount&&
        e.timestamp<=death.t+evidence.start&&e.timestamp>=death.t+evidence.start-10000).slice(-3);
      const trail=node("span","","hitTrail");
      for(const hit of hits){
        const icon=spell(ability(hit));
        icon.title=(icon.textContent??"")+" · "+format.format(hit.amount!)+" · "+((hit.timestamp-evidence.start-death.t)/1000).toFixed(2)+"s";
        trail.append(icon);
      }
      if(death.instance>1)killer.textContent+=" #"+death.instance;
      row.append(node("time",stamp(death.t+offset)),victim,spell(death.spell),trail,killer);
      body.append(row);
      const review=button("Review final 10s and next 5s ›",()=>paint("events",death.id,{
        from:Math.max(0,death.t+offset-10000),to:Math.min(full.duration,death.t+offset+5000),target:undefined,noPets:false,
      }),"deathWindow");
      body.append(review);
    }
  }
  let deaths=allDeaths,offset=0;
  function paint(key:Channel,id=0,query?:Query&Scope){
    const {from,to,target,noPets}=focus.filters??{};
    const filters=focus.filters={from,to,target,noPets,...query};
    if(key==="resources"){filters.target=undefined;filters.noPets=false;}
    if(key==="resources"&&!id)id=hud.actors[0]?.id??0;
    evidence=scoped(full,filters);offset=evidence.start-full.start;
    deaths=allDeaths.filter(d=>d.t>=offset&&d.t<=offset+evidence.duration&&(!target||target===d.id)).map(d=>({...d,t:d.t-offset}));
    const independent=key==="resources";
    range.replaceChildren(scopeBar(full,hud,filters,change=>paint(key,id,{...filters,...change}),source?.phases));
    if(independent)range.querySelectorAll("select").forEach((el,i)=>{if(i>0)el.hidden=true;});
    [...tools.children].forEach((el,i)=>el.setAttribute("aria-pressed",String(Object.keys(views)[i]===key)));
    current=focus.metric=key;player=focus.player=id;
    onFocus?.();
    controls.forEach((b,k)=>b.setAttribute("aria-pressed",String(k===key)));
    more.value=controls.has(key)||key in views?"":key;
    body.replaceChildren();
    if(key==="events"||key==="auras"||key==="resources"||key==="timeline"||key==="compare"||key==="mechanics"){
      analysis({body,data:evidence,full,hud,id,view:key,q:filters,paint,spell,play,source});return;
    }
    if(key==="summary"){
      const legend=node("div","","lmLegend");
      const lines=(["damage","taken","healing"] as const).map((metric,i)=>{
        const stats=meterSeries(evidence,metric,id),color=["#83bafb","#ff9486","#7de4b5"][i];
        const control=button((metric==="taken"?"Taken after absorbs":metrics[metric])+"  "+format.format(stats.average(stats.series.total))+" "+stats.rate,()=>paint(metric,id));
        control.style.color=color;legend.append(control);
        return {...stats,unit:stats.rate!,color,metric};
      });
      if(id)body.append(button("‹ Raid   ·   "+actors.get(id)!.name,()=>paint("summary"),"scopeBack"));
      const losses=id?deaths.filter(d=>d.id===id):deaths;
      legend.append(button(losses.length+" deaths",()=>paint("deaths",id)));
      body.append(legend,...chart(lines[0].series,evidence.duration,"DPS",replay,lines,losses,offset),
        node("div","5s rolling rates · Red ticks mark deaths"+(replay?" · Click to replay":""),"lmNote"));
      const pair=node("div","","lmPair");
      for(const line of [lines[0],lines[2]]){
        const pane=node("div","","lmTop");
        pane.append(button(metrics[line.metric]+"  ›",()=>paint(line.metric,id)));
        for(const row of line.rows.slice(0,5)){
          const el=button("",()=>id?paint("events",id,{amount:line.metric,spell:row.id}):paint(line.metric,row.id));
          const label=id?spell(row.id):node("span",actors.get(row.id)?.name??"Player "+row.id);
          if(!id){label.style.color=tint(row.id);decorate(label,row.id);}
          el.append(label,node("b",format.format(line.average(row.series.total))+" "+line.unit));
          pane.append(el);
        }
        pair.append(pane);
      }
      body.append(pair);
      if(losses.length){
        const d=losses[0],first=button("",()=>paint("deaths",id),"firstLoss");
        first.append(node("span","First death · "+stamp(d.t+offset)),node("b",d.name),spell(d.spell),node("span","›"));
        body.append(first);
      }
      return;
    }
    if(key==="deaths"){renderDeaths();return;}
    const {series,rows,rate,average}=meterSeries(evidence,key,id);
    const actor=actors.get(player);
    const summary=node("div","","lmSummary");
    body.style.setProperty("--lmTint",actor?tint(id):"#efc783");
    if(actor){
      const back=button("‹  Raid",()=>drill(0));
      const name=node("strong",actor.name,"lmName");
      name.title=actor.name;decorate(name,actor.id);
      summary.append(back,name);
    }else summary.append(node("strong",metrics[key]));
    const total=node("span",short.format(series.total)+" total");
    total.title=format.format(series.total)+" · "+metrics[key];
    summary.append(total);
    if(rate)summary.append(node("b",format.format(average(series.total))+" "+rate));
    summary.append(button("Events ›",()=>paint("events",id,{amount:key})));
    body.append(summary);
    if(key==="dispels"&&!id){
      const windows=dispelWindows(evidence);
      for(const [abilityID,applications] of windows){
        const resolved=applications.filter(x=>x.handled).length;
        const detail=node("details","","lmCoverage"),head=node("summary");
        head.append(spell(abilityID),node("b",resolved+" / "+applications.length+" dispelled"),node("small",(applications.length-resolved)+" without a dispel"));
        detail.append(head);
        for(const a of applications.filter(x=>!x.handled)){
          const text=stamp(a.time+offset)+" · "+(actors.get(a.target)?.name??"Player "+a.target);
          detail.append(replay?button(text,()=>replay(Math.max(0,a.time-1500))):node("span",text));
        }
        body.append(detail);
      }
    }
    if(actor){
      const profile=evidence.inspection;
      const build=profile?localBuild(profile,player,chapter.start):onlineBuild((raw as {playerDetails?:unknown})?.playerDetails,actor);
      if(build?.gear?.length||build?.talentTree?.length){
        const pane=node("div","","build");pane.hidden=true;
        const toggle=button("Build ▾",()=>{
          pane.hidden=!pane.hidden;
          toggle.setAttribute("aria-expanded",String(!pane.hidden));
          if(!pane.childElementCount)showBuild(pane,build,profile);
        });
        toggle.setAttribute("aria-expanded","false");toggle.title="Recorded gear and talents";
        summary.querySelector("strong")?.after(toggle);body.append(pane);
      }
    }
    if(!series.total){
      body.append(node("p","No "+metrics[key].toLowerCase()+" recorded for this pull.","lmEmpty"));
      return;
    }
    body.append(...chart(series,evidence.duration,rate,replay,undefined,undefined,offset));
    const graphNote=rate?Math.min(5,evidence.duration/1000)+"s rolling "+rate:"Running total";
    const note=node("div",graphNote+(replay?" · Click the graph to replay":""),"lmNote");
    body.append(note);
    const header=node("div","","lmRow lmHeader");
    for(const name of ["#",player?"Ability":"Player","Share",rate?"Total":"Count",rate??"First",""])header.append(node("span",name));
    body.append(header);
    const list=node("div","","lmList");
    rows.forEach(({id,series:group},i)=>{
      const first=group.hits[0].t;
      const action=player?()=>paint("events",player,{amount:key,spell:id}):()=>drill(id);
      const row=button("",action,"lmRow");
      const name=player?spell(id):node("span",actors.get(id)?.name||"Player "+id,"lmName");
      const total=node("span",short.format(group.total));
      total.title=format.format(group.total);
      if(!player){
        name.title=[name.textContent,actors.get(id)?.role].filter(Boolean).join(" · ");
        decorate(name,id);row.title="View abilities";
      }else row.title="See contributing events from "+stamp(first+offset);
      row.style.setProperty("--lmColor",tint(player||id));
      row.style.setProperty("--lmRatio",String(group.total/rows[0].series.total));
      row.append(node("span",String(i+1)),name,node("span",(group.total*100/series.total).toFixed(1)+"%"),
        total,node("b",rate?format.format(average(group.total)):stamp(first+offset)),node("span","›"));
      list.append(row);
    });
    body.append(list);
  }
  function drill(id:number){
    paint(current,id);
    if(root.getBoundingClientRect().top<0)root.scrollIntoView({block:"start"});
    body.querySelector("button")?.focus({preventScroll:true});
  }
  paint(focus.metric,actors.has(focus.player)?focus.player:0,focus.filters);
  host.replaceChildren(root);
}
