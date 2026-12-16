import type {Aura} from "./hud-combat.ts";
import {atTime} from "./hud-data.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import {timecode} from "./hud-track.ts";

// For open auras the playback model carries a sentinel beyond the pull.
// The evidence track can only show coverage through the last observation.
export function observedEnd(a:Aura){
  return a.last==="unknown"?Math.min(a.end,a.changes.at(-1)?.[0]??a.start):a.end;
}

// Separate applications from different sources even when they have the same
// spell and target. Never add their stack counts or infer an earlier start.
export function auraBands(auras:readonly Aura[]){
  const sources:{id:number;end:number}[]=[];
  const bands=auras.map(aura=>{
    // Unknown sources can share an ID. Keep simultaneous evidence apart.
    let row=sources.findIndex(s=>s.id===aura.source&&s.end<=aura.start);
    if(row<0)row=sources.length;
    sources[row]={id:aura.source,end:aura.end};
    const steps:[number,number][]=[];
    for(const [t,n] of aura.changes){
      if(t>=aura.end)continue;
      if(steps.at(-1)?.[0]===t)steps.pop();
      if(steps.at(-1)?.[1]!==n)steps.push([t,n]);
    }
    return {aura,row,steps};
  });
  return {bands,rows:sources.length};
}

type Timeline=Pick<ReturnType<typeof encounterTimeline>,"x"|"local"|"hint"|"hideHint">;
export function paintAuraTrack(lane:HTMLElement,auras:Aura[],names:Record<number,string>,timeline:Timeline,
  height:number,width:number,seek:(t:number)=>void,review:(a:Aura)=>void,sourceName?:string){
  const visible=auras.filter(a=>timeline.x(observedEnd(a))>=0&&timeline.x(a.start)<=width);
  if(!visible.length){lane.textContent="No applications in view";return;}
  const {bands,rows}=auraBands(visible);
  const h=Math.min(54,Math.floor(height/Math.min(rows,Math.max(1,Math.floor(height/20)))));
  const pad=Math.max(0,(height-h*rows)/2);
  const scroll=document.createElement("div");
  scroll.className="auraHistory";
  scroll.onwheel=e=>{
    if(!e.ctrlKey&&!e.shiftKey&&scroll.scrollHeight>height)e.stopPropagation();
  };
  let peak=1;
  for(const a of auras)for(const [,n] of a.changes)peak=Math.max(peak,n);
  for(const {aura:a,row,steps} of bands){
    const until=observedEnd(a),open=a.last==="unknown"&&timeline.x(until)<=width;
    const l=Math.max(0,timeline.x(a.start)),r=Math.min(width,timeline.x(until));
    if(r<l)continue;
    const source=sourceName??names[a.source]??"Unknown source";
    const start=a.first==="apply"?"Applied":a.first==="refresh"?"First refresh":"First stack seen";
    const stop=a.last==="unknown"?"Last seen "+timecode(until)+" · End unknown":(a.last==="death"?"Death":a.last==="reapply"?"Reapplied":"Removed")+" "+timecode(a.end);
    const label=source+" · "+start+" "+timecode(a.start)+" · "+stop;
    const button=document.createElement("button");
    button.className="auraBand";
    button.style.cssText="left:"+l+"px;width:"+Math.max(2,r-l+(open?14:0))+"px;top:"+(pad+row*h+2)+"px;height:"+(h-4)+"px";
    button.setAttribute("aria-label",label+" · Right-click to review");
    if(open)button.classList.add("openEnd");
    if(a.first!=="apply")button.classList.add("openStart");
    let tagLeft=0,space=0;
    for(const [i,[t,n]] of steps.entries()){
      const x=Math.max(l,timeline.x(t)),end=Math.min(r,timeline.x(steps[i+1]?.[0]??a.end));
      if(x>=end)continue;
      const step=document.createElement("span");
      step.style.cssText="left:"+(x-l)+"px;width:"+(end-x)+"px;--level:"+(100*n/peak)+"%";
      if(end-x>space){space=end-x;tagLeft=x-l;}
      if(peak>1&&end-x>=26)step.textContent="×"+n;
      button.append(step);
    }
    if(space>74){
      const tag=document.createElement("strong");
      tag.style.left=tagLeft+"px";
      tag.style.maxWidth=(space-35)+"px";
      tag.textContent=space>220?source:source.split(" ")[0];
      if(space>156 && a.first==="apply" && a.last!=="unknown")tag.textContent+=" · "+((a.end-a.start)/1000).toFixed(1)+"s";
      button.append(tag);
    }
    function under(e:MouseEvent){
      const ms=timeline.local((e.clientX-lane.getBoundingClientRect().left)/width);
      return atTime(steps,Math.min(a.end-1,Math.max(a.start,ms)));
    }
    button.dataset.clipStart=String(a.start);button.dataset.clipEnd=String(until);
    button.onpointermove=e=>{
      const step=under(e);
      timeline.hint(e.clientX,source+(step?" · ×"+step[1]+" at "+timecode(step[0]):"")+"\n"+
        start+" "+timecode(a.start)+" · "+stop+"\nRight-click to review");
    };
    button.onpointerleave=timeline.hideHint;
    button.onclick=e=>{timeline.hideHint();seek(e.detail?under(e)?.[0]??a.start:a.start);};
    button.oncontextmenu=e=>{e.preventDefault();timeline.hideHint();review(a);};
    scroll.append(button);
  }
  lane.append(scroll);
}
