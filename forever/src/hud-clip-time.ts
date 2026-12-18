import type {Interval} from "./hud-raid.ts";
import {timecode} from "./hud-track.ts";
import {parseTime} from "./playback.ts";

// A fixed clip uses pull time. Typing, choosing a range or sampling the
// playhead only changes this draft until the author applies it.
export function clipTimeEditor(root:HTMLElement,signal:AbortSignal,duration:number,now:()=>number,range:()=>Interval|undefined,clock="pull"){
  const form=document.createElement("form");
  form.className="planFiles exactClip smoke";form.hidden=true;
  form.innerHTML=`<b></b>
    <div><label>Start<input aria-label="Clip start" autocomplete="off" spellcheck="false"></label><button type="button" aria-label="Set start to playhead">Now</button></div>
    <div><label>End<input aria-label="Clip end" autocomplete="off" spellcheck="false"></label><button type="button" aria-label="Set end to playhead">Now</button></div>
    <small role="status"></small>
    <div><button type="button">Use range</button><button type="button">Cancel</button><button type="submit">Apply</button></div>`;
  root.append(form);
  const title=form.querySelector("b")!,status=form.querySelector("small")!;
  const [start,end]=form.querySelectorAll("input");
  const [inPoint,outPoint,selection,cancel,apply]=form.querySelectorAll("button");
  let commit:((span:Interval)=>void)|undefined;
  function validate():Interval|undefined{
    const a=parseTime(start.value),b=parseTime(end.value);
    const invalid=(msg:string)=>{apply.disabled=true;status.textContent=msg;};
    if(a===undefined||b===undefined){invalid("Enter seconds or mm:ss.sss");return;}
    if(b<=a){invalid("End must be after start");return;}
    if(b>duration){invalid("The "+clock+" ends at "+timecode(duration));return;}
    apply.disabled=false;status.textContent="Duration "+timecode(b-a);return [a,b];
  }
  function show(span:Interval){start.value=timecode(span[0]);end.value=timecode(span[1]);validate();}
  function close(){form.hidden=true;commit=undefined;}
  inPoint.onclick=()=>{start.value=timecode(now());validate();};
  outPoint.onclick=()=>{end.value=timecode(now());validate();};
  selection.onclick=()=>{const span=range();if(span)show(span);};
  form.oninput=validate;
  cancel.onclick=close;
  form.onsubmit=e=>{
    e.preventDefault();const span=validate();
    if(span&&commit){const save=commit;close();save(span);}
  };
  window.addEventListener("pointerdown",e=>{if(!form.hidden&&!form.contains(e.target as Node))close();},{capture:true,signal});
  window.addEventListener("keydown",e=>{
    if(form.hidden)return;
    if(e.key==="Escape"){e.preventDefault();close();}
    e.stopImmediatePropagation();
  },{capture:true,signal});
  return {close,open(rect:DOMRect,name:string,span:Interval,save:(span:Interval)=>void){
    title.textContent=name;commit=save;selection.hidden=!range();show(span);form.hidden=false;
    form.style.left=Math.max(6,Math.min(innerWidth-form.offsetWidth-6,rect.left))+"px";
    form.style.top=(rect.top>form.offsetHeight+12?rect.top-form.offsetHeight-6:Math.max(6,Math.min(innerHeight-form.offsetHeight-6,rect.bottom+6)))+"px";
    start.focus({preventScroll:true});start.select();
  }};
}
