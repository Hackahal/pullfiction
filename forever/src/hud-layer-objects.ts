import type {Layer,Mark} from "./plan-document.ts";
import {assignee} from "./plan-review.ts";
import {paintColor,toolOf,drawingMeasure,drawingName} from "./plan-ink.ts";
import type {Window} from "./plan-timing.ts";
import {timecode} from "./hud-track.ts";
import {bubble} from "./hud-plan-notes.ts";

type Options={
  anchorName:(a:NonNullable<Mark["anchor"]>)=>string;
  room:boolean;windows:Window[];duration:number;badge:(m:Mark)=>HTMLElement;
  choose:(m:Mark,e:MouseEvent)=>void;
  notes:(l:Layer,m:Mark)=>void;
  clip:(button:HTMLButtonElement,m:Mark)=>void;
  seek:(t:number)=>void;
};
export type ObjectRow={row:HTMLElement;clip?:HTMLButtonElement;label:()=>void};

// A linked layer has one timing rule. Share a single set of interval stops
// across its child rows instead of creating a button per object × occurrence.
export function layerObjects(parent:HTMLElement,layer:Layer,rows:Map<Mark,ObjectRow>,ops:Options){
  const list=document.createElement("div");
  list.className="layerObjects";
  const fixed=!ops.room&&layer.rule.trigger.kind==="clips";
  if(!ops.room&&!fixed&&ops.windows.length){
    const stops=["transparent 0%"];
    let right=0;
    for(const {start,end} of [...ops.windows].sort((a,b)=>a.start-b.start)){
      if(end<=right)continue;
      const a=100*Math.max(right,start)/ops.duration,b=100*end/ops.duration;
      stops.push("transparent "+a+"%","#fff "+a+"% "+b+"%","transparent "+b+"%");
      right=end;
    }
    if(stops.length>1)list.style.setProperty("--spans","linear-gradient(90deg,"+stops.join(",")+")");
  }
  layer.marks.forEach((m,index)=>{
    const row=document.createElement("div"),pick=document.createElement("button"),title=document.createElement("span");
    row.className="objectRow";
    row.style.setProperty("--tone",paintColor(m));
    pick.className="objectName";
    pick.disabled=!!layer.locked;
    const icon=m.marker||m.stamp?ops.badge(m):document.createElement("i");
    if(!m.marker&&!m.stamp)icon.textContent=String(index+1);
    pick.append(icon,title);row.append(pick);
    pick.onclick=e=>ops.choose(m,e);
    const lane=document.createElement("div"),track=document.createElement("div");
    lane.className="lane";track.className="clips";
    row.append(lane);lane.append(track);
    const description=document.createElement("button");
    let discussion:HTMLButtonElement|undefined;
    const label=()=>{
      const who=m.assignment?assignee(m.assignment):"";
      const what=toolOf(m)?drawingName({...m,note:""})+" · "+drawingMeasure(m):m.marker?"Raid marker":m.stamp?"Ability":m.token&&m.token!=="Slot"?m.token:"Position";
      const link=m.anchor?"Following "+ops.anchorName(m.anchor)+" · ":"";
      title.textContent=m.note||who||drawingName(m);
      pick.title=(index+1)+" · "+title.textContent+" · "+link+what+(who&&m.note?" · "+who:"");
      pick.setAttribute("aria-label","Select "+(index+1)+" · "+title.textContent);
      if(m.privateNotes){
        if(!discussion){
          discussion=document.createElement("button");
          discussion.className="objectNotes";discussion.innerHTML=bubble;
          discussion.onclick=()=>ops.notes(layer,m);
          row.prepend(discussion);
        }
        const open=m.privateNotes.comments.filter(c=>!c.resolved).length;
        discussion.title="Private notes · "+title.textContent+(open?" · "+open+" open":"");
        discussion.setAttribute("aria-label",discussion.title);
        discussion.classList.toggle("unresolved",!!open);
      }else if(discussion){discussion.remove();discussion=undefined;}
      description.textContent=link+what+(who&&m.note?" · "+who:"");
    };
    label();
    const ref:ObjectRow={row,label};
    if(fixed){
      const clip=document.createElement("button");
      track.append(clip);ref.clip=clip;ops.clip(clip,m);
    }else if(ops.room){
      description.className="objectDetail";description.disabled=!!layer.locked;
      description.onclick=e=>ops.choose(m,e);
      track.append(description);
    }else{
      track.classList.add("inheritSpans");
      track.title=layer.rule.title+(ops.windows.length?" · "+ops.windows.length+(ops.windows.length===1?" interval":" intervals"):" · No match");
      if(ops.windows.length===1)track.title+=" · "+timecode(ops.windows[0].start)+" – "+timecode(ops.windows[0].end);
    }
    if(!ops.room)track.onclick=e=>{
      if(e.target!==track)return;
      const rect=track.getBoundingClientRect();
      ops.seek(Math.round(ops.duration*(e.clientX-rect.left)/rect.width));
    };
    list.append(row);rows.set(m,ref);
  });
  parent.append(list);
}
