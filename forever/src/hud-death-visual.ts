import {deathCues} from "./death-review.ts";
import type {RecordEvent} from "./evidence.ts";
import type {PanelContext} from "./hud-panels.ts";
import {node} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {timecode} from "./hud-track.ts";

export function deathVisual(detail:HTMLElement,ctx:PanelContext,id:number,start:number,end:number,events:RecordEvent[],origin:number,lifeStart:number,stop:number){
  const span=Math.max(1,end-start);
  const x=(t:number)=>Math.max(0,Math.min(1,(t-start)/span));
  const actor=ctx.stats.actors.find(a=>a.id===id)!;
  const samples=actor.hp.filter(([t,,max])=>t>=start&&t<=end&&max>0);
  const before=actor.hp.findLast(([t,,max])=>t>=lifeStart&&t<start&&max>0);
  if(before)samples.unshift(before);
  const graph=node("button","deathCurve"),cursor=node("i"),label=node("span");
  graph.setAttribute("aria-label","Health before death · Click to seek");
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 1000 100");svg.setAttribute("preserveAspectRatio","none");
  const trace=document.createElementNS(svg.namespaceURI,"path");
  // Carry the last observed value forward only within the same life.
  if(samples.length){
    const points=samples.map(([ms,hp,max],i)=>(i?"H":"M")+x(ms)*1000+(i?"V":" ")+(98-96*hp/max));
    trace.setAttribute("d",points.join(" ")+" H1000");
    const fill=document.createElementNS(svg.namespaceURI,"path");
    fill.setAttribute("d",points.join(" ")+" H1000 V100 H"+x(samples[0][0])*1000+" Z");
    fill.setAttribute("class","area");svg.append(fill);
    trace.setAttribute("vector-effect","non-scaling-stroke");svg.append(trace);
  }
  graph.append(svg,cursor,label);
  graph.dataset.tip="Health before death · Click to seek";
  const at=(e:MouseEvent)=>{
    const r=graph.getBoundingClientRect();
    return Math.max(start,Math.min(end,Math.round(start+span*(e.clientX-r.left)/r.width)));
  };
  graph.onpointermove=e=>{
    const t=at(e),sample=samples.findLast(s=>s[0]<=t);
    graph.dataset.tip=sample?"Health · "+sample[1].toLocaleString("en")+" / "+sample[2].toLocaleString("en")+"\nRecorded "+timecode(sample[0]):"No earlier health sample";
  };
  graph.onclick=e=>ctx.seek(e.detail?at(e):start);
  detail.append(graph);

  const layer=node("div","recapHits");
  layer.setAttribute("aria-hidden","true");detail.closest("#hud")!.append(layer);
  const cues=deathCues(events,id,origin);
  const peak=Math.max(1,...cues.map(c=>c.amount));
  const hits=cues.map(cue=>{
    const bar=node("em",cue.kind);
    bar.style.left="clamp(2px,"+x(cue.at)*100+"%,100% - 3px)";
    bar.style.height=Math.max(8,78*cue.amount/peak)+"%";
    graph.append(bar);
    const el=node("span",cue.kind);
    const prefix=cue.kind==="damage"?"−":cue.kind==="heal"?"+":"";
    const text=prefix+cue.amount.toLocaleString("en")+(cue.kind==="absorbed"?" absorbed":"");
    if(ctx.stats.combat.spells[cue.spell]?.icon)el.append(gameIcon(ctx.stats.combat,cue.spell));
    el.append(text);
    el.classList.toggle("benefit",!!cue.side);el.hidden=true;layer.append(el);
    return {cue,el};
  });
  let prior=-1;
  function frame(t:number){
    const active=t>=start&&t<=stop;
    cursor.hidden=!active;
    if(active)cursor.style.left=x(t)*100+"%";
    const sample=samples.findLast(s=>s[0]<=Math.min(end,Math.max(start,t)));
    const hp=sample?Math.round(100*sample[1]/sample[2]):-1;
    if(prior!==hp||!label.textContent){
      prior=hp;label.textContent=hp>=0?hp+"% HP":"Health";
    }
    const p=active?ctx.deathPoint(id):undefined;
    layer.hidden=!p;
    if(!p)return;
    layer.style.transform="translate3d("+p.x+"px,"+p.y+"px,0)";
    for(const {cue,el} of hits){
      const show=t>=cue.at&&t<cue.end;
      if(el.hidden===show)el.hidden=!show;
      if(!show)continue;
      const age=(t-cue.at)/(cue.end-cue.at);
      el.style.opacity=String(Math.min(1,(1-age)*4));
      el.style.transform="translateY("+(-42-26*cue.lane-22*age)+"px) scale("+(1+.16*Math.max(0,1-age*6))+")";
    }
  }
  frame(ctx.time());
  return {frame,dispose:()=>layer.remove()};
}
