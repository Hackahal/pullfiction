import type {PanelContext} from "./hud-panels.ts";
import {metrics,type Evidence} from "./evidence.ts";
import {outcome} from "./incoming.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {stamp,timecode} from "./hud-track.ts";
import type {Interval} from "./hud-raid.ts";
import {bindTimelineDrag,panOrigin} from "./timeline-scrub.ts";
import {graphAverage,graphHits,graphPoints,graphRange,graphSlice,rates,peakColumns,
  type GraphMetric,type GraphMode,type GraphSeries,type GraphSettings,type GraphHit} from "./combat-graph.ts";

const fmt=new Intl.NumberFormat("en",{maximumFractionDigits:1});
const compact=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
const num=(n:number)=>fmt.format(n);
const short=(n:number)=>compact.format(n);
const colors=["#8dc6ff","#ffc778","#d5a4ff","#8fe0a2","#ff9298","#ffe48a","#7bdcdb","#ed9dd2"];
const shade={damage:"#76ddcc",taken:"#ff9685",healing:"#8edb98",shields:"#acbfff",overheal:"#dfb1ec"};
const paths={
  add:"M5 12h14M12 5v14",fit:"M4 5v14M20 5v14M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4",
  pin:"M9 4h6M10 4l-1 8-3 3h12l-3-3-1-8M12 15v6",
  expand:"M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"
};
function button(icon:keyof typeof paths,title:string,fn:()=>void){
  const b=action("",fn,"cgIcon");
  b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[icon]+'"/></svg>';
  b.dataset.tip=title;b.setAttribute("aria-label",title);
  return b;
}

export function combatGraph(body:HTMLElement,data:Evidence,ctx:PanelContext,prefs:GraphSettings,add:()=>void){
  const el=body.parentElement!,head=el.querySelector<HTMLElement>(".head")!;
  const hud=ctx.stats,{names,spells}=hud.combat;
  const players=new Map(hud.actors.map(p=>[p.id,p]));
  const enemies=new Map(hud.enemies?.map(e=>[e.actor+"/"+e.instance,e.name]));
  const unit=(id:number)=>names[id]??(id>0?"Unit "+id:"Environment");
  const actor=(key:string)=>enemies.get(key)??unit(Number(key.split("/")[0]));
  const selected=()=>players.has(ctx.selected())?ctx.selected():0;
  let player=selected(),pinned=false,other="",span:Interval=ctx.range()??[0,data.duration];
  let slice:ReturnType<typeof graphSlice>,width=0,height=0,clock=ctx.time();
  const picks=new Set<number>();
  const label=(id:number)=>player?(spells[id]?.name??"Spell "+id):unit(id);
  const controls=node("div","cgControls");
  const metric=choice("Graph metric",Object.keys(rates).map(k=>[k,metrics[k as GraphMetric]]),prefs.metric,v=>{
    prefs.metric=v as GraphMetric;other="";picks.clear();refresh();
  });
  const scope=action("",()=>{if(player){if(!pinned)ctx.select(0);focus(0);}},"cgScope");
  const lock=button("pin","Keep this subject when selection changes",()=>{
    pinned=!pinned;
    lock.setAttribute("aria-pressed",String(pinned));
    lock.dataset.tip=pinned?"Follow player selection":"Keep this subject when selection changes";
    if(!pinned)focus(selected());
  });
  lock.setAttribute("aria-pressed","false");
  const target=choice("Filter graph by target",[],"",id=>{other=id;refresh();});
  const fit=button("fit","Reset range to full pull",()=>ctx.setRange());
  const expand=button("expand","Expand or restore graph",()=>{
    el.classList.toggle("csWide");el.dispatchEvent(new Event("raiseTool"));
  });
  controls.append(metric,scope,lock,target,node("span","push"),fit,button("add","Open another graph",add),expand);
  head.querySelector(".push")!.before(controls);
  const chart=node("div","cgChart"),top=node("div","cgSummary"),stats=node("div","cgNumbers");
  const modes=node("div","cgModes"),period=choice("Trailing average",[["1000","1s"],["5000","5s"],["10000","10s"],["30000","30s"]],String(prefs.window),v=>{
    prefs.window=Number(v);draw();
  });
  const options=(["rate","total","hits"] as const).map(mode=>{
    const b=action("",()=>{prefs.mode=mode;display();});
    b.dataset.tip={rate:"Rolling rate over the previous seconds",total:"Cumulative amount since the range started",hits:"Individual events · tallest hit per pixel"}[mode];
    modes.append(b);return b;
  });
  top.append(stats,modes,period);
  const plot=node("div","cgPlot"),canvas=node("canvas"),needle=node("i","cgNeedle"),hover=node("i","cgHover"),
    drag=node("div","cgDrag"),tip=node("div","cgTip"),empty=node("span","cgEmpty","No events in this range");
  const sidebar=node("div","cgSide"),legend=node("div","cgLegend"),list=node("div","cgList");
  const all=action("",()=>{picks.clear();display();});
  const timeLabel=node("span","cgRange");
  const hint=node("small","cgHint","Drag to select  ·  Click to replay");
  legend.append(all,node("span","push"),node("small","","Total"),node("small"));
  sidebar.append(legend,list);
  canvas.setAttribute("role","img");
  plot.append(canvas,needle,hover,drag,empty);
  const foot=node("div","cgFoot");foot.append(timeLabel,hint);
  chart.append(top,plot,foot);
  body.append(chart,sidebar,tip);
  const g=canvas.getContext("2d")!;
  let lines:{name:string;color:string;series:GraphSeries;peaks?:ReturnType<typeof peakColumns>}[]=[];
  let checks:{id:number;toggle:HTMLButtonElement;line:HTMLElement;color:string}[]=[];
  const rate=()=>rates[prefs.metric];
  const serial=(n:number)=>num(graphAverage(n,span));
  const colorFor=(id:number,i:number)=>player?colors[i%colors.length]:ctx.colors.get(id)??colors[i%colors.length];
  function focus(id:number){
    if(id===player)return;
    player=id;picks.clear();other="";list.scrollTop=0;refresh();
  }
  function refresh(){
    span=ctx.range()??[0,data.duration];
    const hits=graphHits(data,prefs.metric);
    slice=graphSlice(hits,span,player,other);
    if(other&&!slice.targets.includes(other)){other="";slice=graphSlice(hits,span,player,other);}
    const incoming=prefs.metric==="taken";
    target.setAttribute("aria-label",incoming?"Filter graph by source":"Filter graph by target");
    target.replaceChildren(new Option(incoming?"All sources":"All targets",""));
    for(const key of slice.targets)target.add(new Option(actor(key),key));
    target.value=other;target.disabled=!slice.targets.length;
    scope.textContent=player?unit(player)+"  ×":"All players";scope.disabled=!player;
    scope.style.color=ctx.colors.get(player)??"";
    scope.dataset.tip=player?"Show all players":"Select a player to see their spells";
    fit.disabled=!ctx.range();
    timeLabel.textContent=(ctx.range()?timecode(span[0])+" – "+timecode(span[1]):"Full pull  ·  "+stamp(span[1]));
    legend.lastElementChild!.textContent=rate();
    el.style.setProperty("--graph",shade[prefs.metric]);
    const scroll=list.scrollTop;
    list.replaceChildren();
    checks=slice.rows.map(({id,series},i)=>{
      const line=node("div","cgRow"),color=colorFor(id,i);
      if(!player)line.dataset.inspectPlayer=String(id);
      line.style.setProperty("--series",color);
      line.style.setProperty("--share",100*series.total/(slice.rows[0]?.series.total||1)+"%");
      const toggle=action("",()=>{if(picks.has(id))picks.delete(id);else picks.add(id);display();},"cgCheck");
      toggle.setAttribute("aria-label","Compare "+label(id));toggle.dataset.tip="Compare "+label(id)+" on the graph";
      const item=action("",()=>{
        if(player){
          const reset=picks.size===1&&picks.has(id);
          picks.clear();if(!reset)picks.add(id);display();
        }else{if(!pinned)ctx.select(id);focus(id);}
      },"cgDetail");
      if(player){
        const art=gameIcon(hud.combat,id);
        art.setAttribute("aria-hidden","true");item.append(art);
      }
      item.append(node("span","",label(id)),node("small","",short(series.total)),node("b","",short(graphAverage(series.total,span))));
      item.dataset.tip=label(id)+"\n"+num(series.total)+"  ·  "+serial(series.total)+" "+rate()+"  ·  "+
        num(100*series.total/slice.series.total)+"%\n"+(player?"Isolate spell":"Show abilities");
      line.append(toggle,item);list.append(line);
      return {id,toggle,line,color};
    });
    list.scrollTop=scroll;
    display();
  }
  function display(){
    const totalName=player?"All spells":"All players";
    all.textContent=picks.size?"Reset ("+picks.size+")":totalName;
    all.disabled=!picks.size;all.dataset.tip="Clear comparisons";
    const palette=new Map(Array.from(picks,(id,i)=>[id,colors[i]??("hsl("+((i*137)%360)+" 80% 75%)")]));
    for(const {toggle,line,id,color} of checks){
      line.style.setProperty("--series",palette.get(id)??color);
      toggle.setAttribute("aria-pressed",String(picks.has(id)));
      line.classList.toggle("cgDim",picks.size>0&&!picks.has(id));
    }
    lines=picks.size?slice.rows.flatMap(({id,series})=>picks.has(id)?[{name:label(id),color:palette.get(id)!,series}]:[]):
      [{name:player?unit(player):"Raid",color:shade[prefs.metric],series:slice.series}];
    const value=lines.reduce((n,l)=>n+l.series.total,0);
    stats.replaceChildren(node("b","",num(value)),node("span","","total"),node("b","",serial(value)),node("span","",rate()));
    stats.dataset.tip="Selected amount and average "+rate()+"\n"+num(value)+" over "+num((span[1]-span[0])/1000)+"s";
    options.forEach((b,i)=>{
      b.textContent=[rate(),"Total","Hits"][i];
      b.setAttribute("aria-pressed",String(["rate","total","hits"][i]===prefs.mode));
    });
    period.hidden=prefs.mode!=="rate";
    empty.hidden=value>0;
    canvas.setAttribute("aria-label",metrics[prefs.metric]+" · "+num(value)+" total · "+serial(value)+" "+rate());
    draw();
  }
  function frame(t:number){
    clock=t;
    if(!pinned&&player!==selected())focus(selected());
    const pos=(t-span[0])/Math.max(1,span[1]-span[0]);
    needle.hidden=pos<0||pos>1;
    needle.style.transform="translateX("+Math.round(pos*width)+"px)";
  }
  function clear(){tip.hidden=hover.hidden=drag.hidden=true;}
  function draw(){
    clear();
    width=plot.clientWidth;height=plot.clientHeight;
    if(!width||!height)return;
    const dpr=Math.min(2,devicePixelRatio);
    canvas.width=Math.round((width+52)*dpr);canvas.height=Math.round((height+25)*dpr);
    g.scale(dpr,dpr);g.translate(46,4);
    const plots=lines.map(line=>{
      const curve=graphPoints(line.series,span,prefs.mode,prefs.window,width);
      line.peaks=curve.peaks;
      return {...curve,color:line.color};
    });
    const peak=Math.max(1,...plots.map(p=>p.peak));
    const steps=Math.max(2,Math.min(6,Math.floor(height/34)));
    const power=10**Math.floor(Math.log10(peak/steps));
    const tick=Math.ceil(peak/steps/power)*power,max=steps*tick;
    g.font="11px Segoe UI";g.fillStyle="#a6b6c8";g.textAlign="right";
    for(let i=0;i<=steps;i++){
      const y=Math.round(height*(1-i/steps));
      g.fillStyle="#a6b6c8";g.fillText(short(i*tick),-8,y+4);
      g.fillStyle="#bed1ea20";g.fillRect(0,y,width,1);
    }
    const length=Math.max(1,span[1]-span[0]);
    const step=[50,100,200,500,1000,2000,5000,10000,15000,30000,60000,120000,300000,600000].find(n=>n*width/length>65)??1200000;
    g.textAlign="center";
    for(let t=Math.ceil(span[0]/step)*step;t<=span[1];t+=step){
      const x=Math.round((t-span[0])*width/length);
      g.fillStyle="#bed1ea14";g.fillRect(x,0,1,height);
      g.fillStyle="#acbbcd";
      if(x<width-23)g.fillText(step<1000?timecode(t).slice(0,-1):stamp(t),x,height+17);
    }
    g.save();g.beginPath();g.rect(0,-2,width+1,height+2);g.clip();
    for(const {color,points} of plots){
      if(!points.length)continue;
      g.beginPath();g.moveTo(0,height);
      for(const [x,value] of points){
        if(prefs.mode==="hits")g.moveTo(x,height);
        g.lineTo(x,height-height*value/max);
      }
      g.strokeStyle=color;g.lineWidth=prefs.mode==="hits"?2:1.55;g.stroke();
      if(prefs.mode!=="hits"&&plots.length===1){
        g.lineTo(width,height);g.closePath();
        const gradient=g.createLinearGradient(0,0,0,height);
        gradient.addColorStop(0,color);gradient.addColorStop(1,"transparent");
        g.globalAlpha=.32;g.fillStyle=gradient;g.fill();g.globalAlpha=1;
      }
    }
    g.restore();frame(clock);
  }
  const timeAt=(x:number)=>Math.round(span[0]+Math.min(1,Math.max(0,x/width))*(span[1]-span[0]));
  const local=(e:PointerEvent)=>e.clientX-plot.getBoundingClientRect().left;
  function sample(t:number,x:number){
    let closest:GraphHit|undefined;
    const values=lines.map(({series,name,color,peaks})=>{
      const column=Math.max(0,Math.min(width-1,Math.floor(x)));
      const peak=peaks?.[column]??peaks?.[column-1]??peaks?.[column+1];
      const event=peaks?peak:series.nearest(t);
      if(event&&(!closest||(peaks?event.value>closest.value:Math.abs(event.t-t)<Math.abs(closest.t-t))))closest=event;
      const value=prefs.mode==="total"?series.at(t):prefs.mode==="hits"?event?.value??0:series.rate(t,prefs.window);
      return {name,color,value};
    });
    if(closest&&prefs.mode!=="hits"&&Math.abs(closest.t-t)>Math.max(200,6*(span[1]-span[0])/width))closest=undefined;
    return {closest,values};
  }
  function show(e:PointerEvent){
    const x=local(e),t=timeAt(x),{closest,values}=sample(t,x);
    hover.hidden=tip.hidden=false;
    hover.style.transform="translateX("+x+"px)";
    const unitLabel=prefs.mode==="rate"?rate()+" · "+prefs.window/1000+"s":prefs.mode==="hits"?"Hit":"Total";
    tip.replaceChildren(node("b","",timecode(t)+"   ·   "+unitLabel));
    for(const {name,color,value} of values.sort((a,b)=>b.value-a.value).slice(0,5)){
      const row=node("div","",name+"   "+num(value));row.style.color=color;tip.append(row);
    }
    if(values.length>5)tip.append(node("div","","+"+(values.length-5)+" more"));
    if(closest){
      const hit=closest.event,spell=closest.spell;
      const record=node("div","cgEvent");
      record.append(gameIcon(hud.combat,spell),node("b","",(spells[spell]?.name??"Spell "+spell)+"   "+num(closest.value)));
      const details=[timecode(closest.t),hit.type==="absorbed"?"Shield":outcome(hit),
        hit.absorbed?num(hit.absorbed)+" absorbed":"",hit.overheal?num(hit.overheal)+" overheal":""].filter(Boolean).join(" · ");
      const source=prefs.metric==="taken"?actor(closest.other):unit(hit.sourceID??0);
      const recipient=prefs.metric==="taken"?unit(hit.targetID??0):actor(closest.other);
      tip.append(record,node("div","",source+" → "+recipient),node("div","",details));
    }
    const rect=body.getBoundingClientRect();
    const left=e.clientX-rect.left,w=tip.offsetWidth;
    tip.style.left=Math.max(2,left+w+16>rect.width?left-w-12:left+12)+"px";
    tip.style.top=Math.max(2,Math.min(rect.height-tip.offsetHeight-3,e.clientY-rect.top-40))+"px";
  }
  let down:number|undefined;
  plot.onpointerdown=e=>{
    if(e.button||!e.isPrimary)return;
    clear();down=local(e);plot.setPointerCapture(e.pointerId);
  };
  plot.onpointermove=e=>{
    if(down===undefined){if(!e.buttons)show(e);return;}
    const x=Math.min(width,Math.max(0,local(e)));
    drag.hidden=false;drag.style.left=Math.min(down,x)+"px";drag.style.width=Math.abs(x-down)+"px";
    const [a,b]=graphRange(timeAt(x),timeAt(down),data.duration);
    hint.textContent=timecode(a)+" – "+timecode(b);
  };
  const cancel=()=>{down=undefined;clear();hint.textContent="Drag to select  ·  Click to replay";};
  plot.onpointercancel=plot.onlostpointercapture=cancel;
  plot.onpointerleave=()=>{if(down===undefined)clear();};
  plot.onpointerup=e=>{
    if(down===undefined||e.button)return;
    const start=down,x=local(e),t=timeAt(x);cancel();
    if(Math.abs(x-start)<4){
      const event=sample(t,x).closest;ctx.seek(Math.max(0,event?event.t-1000:t));
    }else{
      const range=graphRange(timeAt(start),t,data.duration);
      if(range[1]>range[0])ctx.setRange(range);
    }
  };
  const unbind=bindTimelineDrag(plot,(_,x)=>{
    const start=span[0],length=span[1]-start,scale=length/width;
    return pointer=>{
      if(length>=data.duration)return;
      const left=Math.round(panOrigin(start,pointer-x,scale,data.duration,length));
      if(left!==span[0])ctx.setRange([left,left+length]);
    };
  });
  const observer=new ResizeObserver(draw);observer.observe(plot);
  refresh();
  return {frame,rangeChanged:refresh,dispose(){
    unbind();observer.disconnect();controls.remove();el.classList.remove("csWide");
  }};
}
