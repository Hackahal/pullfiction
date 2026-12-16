import type {Interval} from "./hud-raid.ts";
import {timecode} from "./hud-track.ts";
import {snapClip,type SnapPoint} from "./plan-clips.ts";

type Destination={index:number;title:string;error?:string};
type Gesture={
  duration:number;signal:AbortSignal;points:()=>SnapPoint[];
  select:()=>void;click:()=>void;
  preview:(span:Interval)=>void;
  destination:(row:Element)=>Destination|undefined;
  commit:(index?:number)=>void;
  reject:(message:string)=>void;
};

export function clipDrag(e:PointerEvent,clip:HTMLButtonElement,span:Interval,g:Gesture){
  if(e.button)return;
  e.stopPropagation();
  const track=clip.parentElement!,lane=track.parentElement!;
  const scale=track.getBoundingClientRect(),bounds=lane.getBoundingClientRect();
  if(!scale.width||!g.duration)return;
  const rect=clip.getBoundingClientRect(),edge=Math.min(7,rect.width*.25);
  const mode=e.clientX-rect.left<edge?"start":rect.right-e.clientX<edge?"end":"move";
  const msPerPixel=g.duration/scale.width;
  const events=new AbortController(),opts={signal:events.signal};
  const root=clip.closest<HTMLElement>("#hud")!,bar=clip.closest<HTMLElement>(".transport")!;
  const tip=document.createElement("div"),guide=document.createElement("div");
  let targets:SnapPoint[]|undefined,dest:Destination|undefined,over:Element|undefined;
  clip.setPointerCapture(e.pointerId);
  root.classList.add("retiming");
  g.select();
  function move(p:PointerEvent){
    if(p.pointerId!==e.pointerId)return;
    const dx=p.clientX-e.clientX;
    if(!targets){
      if(Math.hypot(dx,p.clientY-e.clientY)<3)return;
      targets=g.points();
      clip.classList.add("retimeActive");
      tip.className="dragDistance clipTime";guide.className="snapGuide";root.append(guide,tip);
      const frame=bar.getBoundingClientRect();
      guide.style.top=frame.top+"px";guide.style.height=frame.height+"px";
    }
    const result=snapClip(span,Math.round(dx*msPerPixel),mode,g.duration,p.altKey?[]:targets,msPerPixel);
    const [a,b]=result.span;
    g.preview(result.span);
    const next=mode==="move"?document.elementFromPoint(p.clientX,p.clientY)?.closest(".layerRow")??undefined:undefined;
    if(next!==over){
      over?.classList.remove("clipTarget","clipRejected");
      over=next;dest=next?g.destination(next):undefined;
      if(dest)over?.classList.add(dest.error?"clipRejected":"clipTarget");
    }
    const x=result.anchor?scale.left+result.anchor.t/msPerPixel:NaN;
    guide.hidden=!result.anchor||x<bounds.left||x>bounds.right||!!dest?.error;
    if(!guide.hidden){
      guide.style.left=x+"px";
    }
    tip.classList.toggle("invalid",!!dest?.error);
    const label=result.anchor?result.anchor.label+" · "+timecode(result.anchor.t):timecode(a)+" – "+timecode(b);
    tip.textContent=dest?.error??((dest?"→ "+dest.title+" · ":"")+label+" · "+((b-a)/1000).toFixed(3)+" s");
    tip.style.left=Math.max(6,Math.min(innerWidth-346,p.clientX-116))+"px";
    tip.style.top=Math.max(6,p.clientY-52)+"px";
  }
  function finish(){
    events.abort();tip.remove();guide.remove();root.classList.remove("retiming");
    over?.classList.remove("clipTarget","clipRejected");clip.classList.remove("retimeActive");
    if(clip.hasPointerCapture(e.pointerId))clip.releasePointerCapture(e.pointerId);
  }
  function cancel(){finish();if(targets)g.preview(span);}
  clip.addEventListener("pointermove",move,opts);
  clip.addEventListener("pointerup",up=>{
    if(up.pointerId!==e.pointerId)return;
    move(up);finish();
    if(!targets){g.click();return;}
    if(dest?.error){g.preview(span);g.reject(dest.error);return;}
    g.commit(dest?.index);
  },opts);
  clip.addEventListener("pointercancel",cancel,opts);
  clip.addEventListener("lostpointercapture",cancel,opts);
  window.addEventListener("blur",cancel,opts);
  window.addEventListener("keydown",key=>{
    if(key.key==="Escape"){key.stopImmediatePropagation();key.preventDefault();cancel();}
  },{...opts,capture:true});
  g.signal.addEventListener("abort",finish,opts);
}
