import type {Channel,EventMarks} from "./hud-channels.ts";
import {ruleLabel} from "./hud-timing.ts";
import {linkPhase,type Phase} from "./plan-phases.ts";
import {resolveTiming,type Evidence,type Rule} from "./plan-timing.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import {timecode} from "./hud-track.ts";

export function phaseChannels(phases:Phase[],evidence:Evidence,encounter:number,saved=false):Channel[]{
  return phases.map(p=>{
    const {trigger}=p.rule;
    const {reason,windows}=resolveTiming(p.rule,evidence);
    const spell="spell" in trigger?trigger.spell:undefined;
    const subtitle=saved?"Saved phase":"Plan phase";
    const marks:EventMarks={key:"phase/"+encounter+"/"+p.name,title:p.name,subtitle,
      description:subtitle+" · "+p.name+" · "+ruleLabel(p.rule),phase:saved?p.rule:linkPhase(p),reason,
      items:windows.map(w=>({t:w.start,end:w.end,name:p.name,spell,note:w.note??"",open:w.open||w.clippedEnd}))};
    if(trigger.kind==="marker")marks.marker=trigger.icon;
    return {mode:"event",marks,spell};
  });
}

// Keep every boundary for snapping and review. Paint simultaneous occurrences
// as one continuous interval since the layer is visible if any match is active.
export function phaseBands(items:EventMarks["items"]){
  const result:{t:number;end:number;count:number;open:boolean;note?:string}[]=[];
  for(const item of items){
    const last=result.at(-1);
    if(last&&item.t<last.end){
      last.count++;
      if(item.end>last.end){last.end=item.end;last.open=!!item.open;}
      else if(item.end===last.end)last.open&&=!!item.open;
    }else result.push({t:item.t,end:item.end,count:1,open:!!item.open,note:item.note});
  }
  return result;
}

export function paintPhase(lane:HTMLElement,marks:EventMarks,timeline:Pick<ReturnType<typeof encounterTimeline>,"x"|"hint"|"hideHint">,
  width:number,seek:(t:number)=>void,use:(rule:Rule)=>void){
  const rule=marks.phase!;
  lane.dataset.mode="phase";
  lane.oncontextmenu=e=>{e.preventDefault();timeline.hideHint();use(rule);};
  for(const span of phaseBands(marks.items)){
    const left=Math.max(0,timeline.x(span.t)),right=Math.min(width,timeline.x(span.end));
    if(right<=left)continue;
    const b=document.createElement("button");
    const length=((span.end-span.t)/1000).toFixed(1)+"s";
    const times=timecode(span.t)+" – "+timecode(span.end)+(span.open?" · Open end":"");
    const detail=span.count>1?span.count+" overlapping matches":span.note;
    b.style.left=left+"px";b.style.width=Math.max(2,right-left)+"px";
    b.classList.toggle("openPhase",span.open);
    b.textContent=right-left>140?marks.title+" · "+length:right-left>58?length:"";
    b.setAttribute("aria-label",marks.title+" · "+times);
    b.dataset.clipStart=String(span.t);b.dataset.clipEnd=String(span.end);
    b.onpointermove=e=>timeline.hint(e.clientX,[marks.description,times,detail,rule.phase?"Right-click to link a layer":"Right-click to copy timing"].filter(Boolean).join("\n"));
    b.onpointerleave=timeline.hideHint;
    b.onclick=()=>{timeline.hideHint();seek(span.t);};
    lane.append(b);
  }
  if(!lane.childElementCount)lane.textContent=marks.reason??"No phase in view";
}
