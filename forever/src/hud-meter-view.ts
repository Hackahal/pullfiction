import type {HudData} from "./hud-data.ts";
import type {Metric} from "./evidence.ts";
import {node,action} from "./hud-evidence-list.ts";
import {roleGlyph,type Interval,type PickPlayer} from "./hud-raid.ts";
import {raidRole} from "./raid-layout.ts";
import {gameIcon} from "./hud-unit.ts";
import {stamp,timecode} from "./hud-track.ts";
import {meterDeaths,meterEase,meterMetrics,meterRange,standings,type MeterMetric,type MeterScope,type Member,type meterIndex} from "./meter-data.ts";

export type MeterActions=PickPlayer&{
  inspectScore:(metric:Metric,range:Interval,id?:number)=>void;
  preview:(metric:Metric)=>Promise<ReturnType<typeof meterIndex>>;
  death:(id:number,t:number)=>void;
  hints?:Record<number,string[]>;
};

const compact=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
function put(el:Element,label:string){if(el.textContent!==label)el.textContent=label;}
const format=(n:number)=>n<1000?String(Math.round(n)):n<999950?(n/1000).toFixed(1)+"K":(n/1000000).toFixed(2)+"M";
const formatRate=(n:number)=>n<100000?String(Math.round(n)).replace(/(\d)(\d{3})$/,"$1,$2"):format(n);
const rateName={damage:"DPS",healing:"HPS",taken:"DTPS",overheal:"OHPS",shields:"APS",casts:"",interrupts:"",dispels:"",deaths:""};

export function combatMeter(root:HTMLElement,host:HTMLElement,stats:HudData,duration:number,colors:Map<number,string>,ops:MeterActions,signal:AbortSignal){
  const metric=host.querySelector<HTMLSelectElement>(".metric")!,scope=host.querySelector<HTMLSelectElement>(".scope")!;
  const selection=scope.querySelector<HTMLOptionElement>('[value="range"]')!;
  const list=host.querySelector<HTMLElement>(".standings")!,total=host.querySelector<HTMLButtonElement>(".total")!;
  const table=node("div","meterTable"),empty=node("div","meterEmpty"),header=node("div","meterLabels");
  const rate=node("span","meterRate"),period=node("span","meterTime");
  header.append(period,node("span","meterValue","Total"),rate,node("span","meterShare","Share"));
  list.before(header);list.append(table,empty);
  const summary=total.querySelector(".sum")!,per=total.querySelector(".per")!;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const tip=node("div","meterPreview smoke");
  tip.hidden=true;root.append(tip);
  let hover:Member|undefined,delay=0,request=0,previewAt=-Infinity;
  let time=0,selected=0,range:Interval|undefined,shown:Interval=[0,0],channel:MeterMetric="damage",lastScope="",last="",sum=0;
  let running=false,raf=0,scrollStart=0,viewport=0,hostHeight=0;
  function dismiss(){
    ++request;clearTimeout(delay);tip.hidden=true;hover=undefined;tip.classList.remove("deathMenu");
  }
  function place(){
    const rect=host.getBoundingClientRect(),width=tip.offsetWidth;
    const left=rect.left>width+14?rect.left-width-7:rect.right+7;
    const row=hover?rows.get(hover.id)?.entry:undefined;
    tip.style.left=Math.max(6,Math.min(innerWidth-width-6,left))+"px";
    tip.style.top=Math.max(6,Math.min(innerHeight-tip.offsetHeight-6,(row??total).getBoundingClientRect().top-6))+"px";
  }
  function breakdown(id?:number){
    dismiss();
    if(channel!=="deaths")return ops.inspectScore(channel,shown,id);
    const deaths=meterDeaths(stats.actors,shown,id);
    if(deaths.length===1)return ops.death(deaths[0].actor.id,deaths[0].t);
    if(!deaths.length)return;
    tip.replaceChildren(node("strong","","Death recaps · "+deaths.length));
    for(const {actor,t} of deaths){
      const open=action("",()=>{dismiss();ops.death(actor.id,t);});
      const name=node("span","",actor.name);name.style.color=colors.get(actor.id)!;
      open.append(name,node("small","",timecode(t)));tip.append(open);
    }
    tip.classList.add("deathMenu");tip.hidden=false;place();
  }
  async function preview(actor:Member){
    const ticket=++request;
    previewAt=performance.now();
    const card=document.createDocumentFragment(),title=node("strong","",actor.name),line=node("div","previewHeading");
    title.style.setProperty("--c",colors.get(actor.id)!);
    const n=rows.get(actor.id)!.n;
    line.append(title,node("b","",n.toLocaleString("en-US")));card.append(line);
    if(channel==="deaths"){
      card.append(node("small","","Deaths · "+meterDeaths([actor],shown).map(d=>timecode(d.t)).join("   ")));
    }else{
      const key=channel;
      try{
        const read=await ops.preview(key);
        if(ticket!==request||signal.aborted||hover!==actor||host.hidden)return;
        const {spells,targets}=read(actor.id,shown);
        function item(name:string,value:number,icon?:HTMLElement){
          const row=node("div","previewItem");
          if(icon)row.append(icon);
          row.append(node("span","",name),node("b","",compact.format(value)),node("small","",Math.round(100*value/n)+"%"));
          card.append(row);
        }
        if(spells.length)card.append(node("small","previewLabel","Abilities"));
        for(const [id,value] of spells)item(stats.combat.spells[id]?.name??(id?"Spell "+id:"Unattributed"),value,gameIcon(stats.combat,id));
        if(targets.length)card.append(node("small","previewLabel",key==="taken"?"Attackers":"Targets"));
        for(const [other,value] of targets){
          const [id,instance]=other.split("/").map(Number);
          const enemy=stats.enemies?.find(e=>e.actor===id&&e.instance===instance);
          item(enemy?.name??stats.combat.names[id]??"Unit "+id,value);
        }
      }catch{
        if(ticket!==request||signal.aborted)return;
        card.append(node("small","","Combat records unavailable"));
      }
    }
    card.append(node("small","previewHint",channel==="deaths"?"Click the count for death recaps":"Click the numbers for a breakdown"));
    tip.replaceChildren(card);tip.hidden=false;place();
  }
  function enter(actor:Member){
    if(tip.classList.contains("deathMenu"))return;
    dismiss();hover=actor;
    delay=window.setTimeout(()=>void preview(actor),160);
  }
  function viewportChanged(){scrollStart=list.scrollTop;viewport=list.clientHeight;hostHeight=host.clientHeight;dismiss();}
  const observer=new ResizeObserver(viewportChanged);
  observer.observe(list);
  list.addEventListener("scroll",viewportChanged,{signal});
  root.addEventListener("pointerdown",e=>{if(!tip.contains(e.target as Node))dismiss();},{signal,capture:true});
  window.addEventListener("keydown",e=>{if(e.key==="Escape")dismiss();},{signal});
  window.addEventListener("blur",dismiss,{signal});
  total.onclick=()=>breakdown();
  function createRow(actor:Member){
    const {id,name}=actor;
    const entry=node("div","meterEntry"),rank=node("em"),label=node("span","",name),gain=node("i","meterGain");
    const person=action("",()=>ops.select(id),"meterPerson"),amount=action("",()=>breakdown(id),"amount");
    const value=node("b","meterValue"),speed=node("span","meterRate"),share=node("span","meterShare");
    const {role}=raidRole(id,ops.hints?.[id]??[],stats.bosses,stats.combat);
    person.append(rank,roleGlyph(role),label);amount.append(value,speed,share);
    person.setAttribute("aria-label","Target "+name+(role?" · "+role:""));
    amount.setAttribute("aria-label","Breakdown for "+name);
    person.ondblclick=()=>ops.follow(id);
    entry.oncontextmenu=e=>{e.preventDefault();ops.inspect(id);};
    entry.onpointerenter=()=>enter(actor);
    entry.onpointerleave=()=>{if(hover===actor)dismiss();};
    entry.dataset.inspectPlayer=String(id);entry.style.setProperty("--c",colors.get(id)!);
    entry.append(gain,person,amount);entry.hidden=true;table.append(entry);
    return {entry,rank,value,speed,share,gain,n:0,position:-1,from:0,displayed:0,rate:0,fromRate:0,shownRate:0};
  }
  const rows=new Map(stats.actors.map(actor=>[actor.id,createRow(actor)]));
  let fromSum=0,displaySum=0,seconds=0,started=0,priorFrame=0;
  const rolling:ReturnType<typeof createRow>[]=[];
  function roll(now:number){
    raf=0;
    const p=meterEase(now-started);
    if(p<1&&!host.hidden)raf=requestAnimationFrame(roll);
    if(p<1&&now-priorFrame<30)return;
    priorFrame=now;
    for(const row of rolling){
      row.displayed=row.from+(row.n-row.from)*p;
      row.shownRate=row.fromRate+(row.rate-row.fromRate)*p;
      put(row.value,format(row.displayed));put(row.speed,formatRate(row.shownRate));
    }
    displaySum=fromSum+(sum-fromSum)*p;
    put(summary,format(displaySum));
    put(per,seconds?formatRate(displaySum/seconds):"—");
  }
  function paint(force=false){
    const next=metric.value as MeterMetric,scopeKey=scope.value as MeterScope;
    const interval=meterRange(scopeKey,time,duration,range);
    const key=[next,scopeKey,...interval,selected,running].join("/");
    if(!force&&last===key)return;
    const changed=!last||next!==channel||lastScope!==scopeKey;
    const animate=!!last&&!changed&&running&&scopeKey==="live"&&interval[1]>=shown[1]&&interval[1]-shown[1]<=950&&!reduced.matches;
    if(changed||interval[1]<shown[1])dismiss();
    shown=interval;channel=next;lastScope=scopeKey;last=key;
    const scores=standings(stats.actors,channel,shown),max=scores.rows[0]?.n||1;
    seconds=scores.seconds;sum=scores.sum;
    host.classList.toggle("counts",scores.count);
    host.classList.toggle("meterMotion",animate);
    host.classList.toggle("isLive",running&&scopeKey==="live");
    put(period,scopeKey==="range"?stamp(shown[0])+" – "+stamp(shown[1]):stamp(shown[1]));
    put(rate,rateName[channel]);
    total.disabled=!sum;
    total.title=meterMetrics[channel]+" · "+sum.toLocaleString("en-US")+" · "+timecode(shown[0])+" – "+timecode(shown[1]);
    empty.hidden=!!sum;
    if(!sum)put(empty,"No "+meterMetrics[channel].toLowerCase()+" in this period");
    table.style.height="calc("+scores.rows.length+" * var(--pitch))";
    cancelAnimationFrame(raf);raf=0;rolling.length=0;
    const active=new Set<number>();
    const pitch=hostHeight>=222?27:22;
    for(const [index,{actor,n}] of scores.rows.entries()){
      active.add(actor.id);
      const row=rows.get(actor.id)!,{entry,position}=row;
      const y=index*pitch,visible=y+pitch>=scrollStart&&y<scrollStart+viewport;
      const tween=animate&&position>=0&&visible;
      if(position!==index){
        entry.style.transform="translateY(calc("+index+" * var(--pitch)))";
        if(tween&&position>index){
          row.rank.animate([{color:"#96f9d1",transform:"translateY(3px)"},{color:"#fff",transform:"translateY(0)"},{}],{duration:480});
        }
        row.position=index;put(row.rank,String(index+1));
      }
      entry.hidden=false;
      if(!reduced.matches&&((changed&&index<16)||(animate&&position===-1&&visible))){
        entry.animate([{opacity:0,translate:"-10px 0"},{opacity:1,translate:"0 0"}],
          {duration:230,delay:changed?index*13:0,fill:"backwards",easing:"cubic-bezier(.16,.85,.25,1)"});
      }
      if(tween&&n>row.n){
        const strength=Math.min(.31,.09+4*(n-row.n)/n);
        row.gain.animate([{opacity:strength},{opacity:0}],{duration:380,easing:"ease-out"});
      }
      entry.style.setProperty("--fill",String(n/max));
      entry.classList.toggle("isSelected",selected===actor.id);
      row.from=row.displayed;row.fromRate=row.shownRate;
      row.n=n;row.rate=seconds?n/seconds:0;
      put(row.share,(100*n/sum).toFixed(1)+"%");
      if(tween&&!scores.count&&(n!==row.displayed||row.rate!==row.shownRate))rolling.push(row);
      else{
        row.displayed=n;row.shownRate=row.rate;
        put(row.value,format(n));put(row.speed,seconds?formatRate(row.rate):"—");
      }
    }
    for(const [id,row] of rows)if(row.position>=0&&!active.has(id)){
      if(hover?.id===id)dismiss();
      row.position=-1;row.entry.hidden=true;
    }
    fromSum=displaySum;
    started=performance.now();
    if(rolling.length){raf=requestAnimationFrame(roll);}
    else roll(started+190);
    if(hover&&!tip.hidden&&started-previewAt>360)void preview(hover);
  }
  function refresh(){
    dismiss();list.scrollTop=0;paint(true);
  }
  metric.onchange=scope.onchange=refresh;
  signal.addEventListener("abort",()=>{cancelAnimationFrame(raf);observer.disconnect();dismiss();},{once:true});
  return (t:number,id:number,span?:Interval,playing=false)=>{
    if(host.hidden){dismiss();cancelAnimationFrame(raf);last="";return;}
    time=t;selected=id;running=playing;
    if(span!==range){
      selection.disabled=!span;
      if(span&&!range&&scope.value==="live")scope.value="range";
      if(!span&&scope.value==="range")scope.value="live";
      range=span;
    }
    paint();
  };
}
