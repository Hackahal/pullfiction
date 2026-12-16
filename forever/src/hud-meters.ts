import type {Interval} from "./hud-raid.ts";
import {combatMeter,type MeterActions} from "./hud-meter-view.ts";
import {meterIndex} from "./meter-data.ts";
import type {Evidence,Metric} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";

const state=[
  {metric:"damage",scope:"live",visible:true,width:"",height:""},
  {metric:"healing",scope:"live",visible:false,width:"",height:""}
];
let open=false;

// Both meters read the same immutable prefix sums. No second update pass is
// necessary until a second window is actually in use.
export function meters(root:HTMLElement,stats:HudData,duration:number,colors:Map<number,string>,
  actions:Omit<MeterActions,"preview">&{records:()=>Promise<Evidence>},signal:AbortSignal){
  const indices=new Map<Metric,ReturnType<typeof meterIndex>>();
  const ops:MeterActions={...actions,async preview(metric){
    if(!indices.has(metric)){
      const data=await actions.records();
      if(!indices.has(metric))indices.set(metric,meterIndex(data,metric));
    }
    return indices.get(metric)!;
  }};
  const first=root.querySelector<HTMLElement>(".meter")!,second=first.cloneNode(true) as HTMLElement;
  second.classList.add("secondMeter");first.after(second);
  const trigger=root.querySelector<HTMLButtonElement>(".meters")!;
  const panels=[first,second].map((host,i)=>{
    const metric=host.querySelector<HTMLSelectElement>(".metric")!,scope=host.querySelector<HTMLSelectElement>(".scope")!;
    const close=host.querySelector<HTMLButtonElement>(".close")!;
    const pin=document.createElement("button");
    pin.className="addMeter";pin.textContent="+";pin.title="Pin a second meter";pin.setAttribute("aria-label",pin.title);
    close.before(pin);
    if(i){
      metric.setAttribute("aria-label","Second metric");scope.setAttribute("aria-label","Second period");
      close.setAttribute("aria-label",close.title="Close second meter");
    }
    host.setAttribute("role","region");
    host.setAttribute("aria-label",i?"Second meter":"Primary meter");
    host.style.width=state[i].width;host.style.height=state[i].height;
    metric.value=state[i].metric;scope.value=state[i].scope;
    return {host,metric,scope,close,pin,draw:combatMeter(root,host,stats,duration,colors,ops,signal)};
  });
  let t=0,id=0,range:Interval|undefined,playing=false;
  function paint(time:number,player:number,selection?:Interval,on=false){
    t=time;id=player;range=selection;playing=on;
    for(const panel of panels)if(!panel.host.hidden)panel.draw(t,id,range,playing);
  }
  function sync(){
    for(const [i,p] of panels.entries()){
      p.host.hidden=!open||!state[i].visible;
      p.pin.hidden=state[1-i].visible;
      p.pin.title=state[i].visible&&i?"Restore primary meter":"Pin a second meter";
      p.pin.setAttribute("aria-label",p.pin.title);
      if(!i)p.close.setAttribute("aria-label",p.close.title=state[1].visible?"Close primary meter":"Close meters");
    }
    trigger.setAttribute("aria-pressed",String(open));for(const p of panels)p.draw(t,id,range,playing);
  }
  for(const [i,p] of panels.entries()){
    p.pin.onclick=()=>{
      const other=panels[1-i];
      if(other.metric.value===p.metric.value)other.metric.value=p.metric.value==="damage"?"healing":"damage";
      state[1-i].visible=true;sync();
      other.host.dispatchEvent(new Event("revealTool"));
    };
    p.close.onclick=()=>{
      if(!state[1-i].visible)open=false;
      else state[i].visible=false;
      sync();
    };
  }
  trigger.onclick=()=>{open=!open;sync();};
  const bar=root.querySelector<HTMLElement>(".transport")!;
  const map=root.querySelector<HTMLElement>(".map")!;
  function fit(){
    if(!open){root.style.removeProperty("--meter-inset");return;}
    const box=bar.getBoundingClientRect();
    const bottom=box.right<innerWidth-16-first.offsetWidth||box.bottom<innerHeight/2?16:Math.max(16,innerHeight-box.top+9);
    const top=map.hidden||map.matches(".big,.undocked")?55:map.offsetTop+map.offsetHeight+6;
    const space=innerHeight-bottom-top;
    // Fit default heights between the map and timeline. Explicit user sizes
    // take precedence, with side-by-side placement when stacking cannot fit.
    const both=panels.every(p=>!p.host.hidden&&!p.host.classList.contains("undocked"));
    const cap=both&&space>=202?Math.floor((space-6)/2):Math.max(98,Math.floor(space));
    root.style.setProperty("--meter-height",cap+"px");
    const tall=space>=first.offsetHeight+second.offsetHeight+6;
    const offset=first.hidden||first.classList.contains("undocked")?0:tall?first.offsetHeight+6:0;
    const inset=first.hidden||first.classList.contains("undocked")?0:tall?0:first.offsetWidth+6;
    const width=Math.max(...panels.map((p,i)=>p.host.hidden||p.host.classList.contains("undocked")?0:
      24+p.host.offsetWidth+(i?inset:0)));
    root.style.setProperty("--meter-inset",width+"px");
    root.style.setProperty("--meter-base",Math.min(bottom,Math.max(16,innerHeight-60-Math.max(first.offsetHeight,second.offsetHeight+offset)))+"px");
    second.style.setProperty("--meter-offset",offset+"px");
    second.style.setProperty("--meter-edge",Math.min(16+inset,Math.max(0,innerWidth-second.offsetWidth-6))+"px");
  }
  // Meter sizing can itself resize an observed panel. Collapse related
  // invalidations and write the new dimensions outside ResizeObserver.
  let layoutFrame=0;
  function scheduleFit(){
    if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;fit();});
  }
  const observer=new ResizeObserver(scheduleFit);
  const positions=new MutationObserver(scheduleFit);
  for(const el of [bar,first,second,map]){
    observer.observe(el);
    positions.observe(el,{attributes:true,attributeFilter:el===bar?["style","class"]:["class"]});
  }
  window.addEventListener("resize",scheduleFit,{signal});
  signal.addEventListener("abort",()=>{cancelAnimationFrame(layoutFrame);observer.disconnect();positions.disconnect();},{once:true});
  sync();
  return Object.assign(paint,{
    visible:()=>open,
    reset(){
      open=false;
      for(const [i,p] of panels.entries()){
        p.host.style.width=p.host.style.height="";state[i].visible=!i;
        p.metric.value=i?"healing":"damage";p.scope.value="live";
      }
      sync();
    },
    save(){
      for(const [i,p] of panels.entries()){
        state[i].metric=p.metric.value;state[i].scope=p.scope.value==="pull"?"pull":"live";
        state[i].width=p.host.style.width;state[i].height=p.host.style.height;
      }
    }
  });
}
