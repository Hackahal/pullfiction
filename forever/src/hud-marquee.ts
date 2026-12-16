import {Vector3,type Camera} from "three";
import type {Mark} from "./plan-document.ts";
import {verticesOf} from "./plan-ink.ts";

type Item={el:HTMLButtonElement;mark:Mark;display?:Mark};
// Take one projection snapshot for the gesture. No per-frame DOM measurements
// or changes to the document until release.
export function marquee(root:HTMLElement,signal:AbortSignal,e:PointerEvent,cam:Camera,items:Item[],
  base:Set<Mark>,commit:(picked:Mark[])=>void){
  const target=e.target as HTMLElement;
  e.stopImmediatePropagation();e.preventDefault();
  target.setPointerCapture(e.pointerId);
  const box=document.createElement("div"),pos=new Vector3();
  box.className="selectionBox";box.hidden=true;root.append(box);
  const visible=items.filter(i=>!i.el.hidden).map(({mark,el,display})=>{
    const points=verticesOf(display??mark).map(p=>{
      pos.fromArray(p).project(cam);
      return {x:(1+pos.x)*innerWidth/2,y:(1-pos.y)*innerHeight/2,z:pos.z};
    });
    if(!el.classList.contains("noCaption")){
      const r=el.getBoundingClientRect();
      points.push({x:r.left+r.width/2,y:r.top+r.height/2,z:0});
    }
    return {mark,el,points};
  });
  const events=new AbortController(),opts={signal:events.signal,capture:true};
  const picks=new Set(base);
  root.classList.add("boxing");
  function move(p:PointerEvent){
    if(p.pointerId!==e.pointerId)return;
    p.stopImmediatePropagation();
    const x=Math.min(p.clientX,e.clientX),y=Math.min(p.clientY,e.clientY);
    const w=Math.abs(p.clientX-e.clientX),h=Math.abs(p.clientY-e.clientY);
    box.hidden=Math.max(w,h)<4;
    Object.assign(box.style,{left:x+"px",top:y+"px",width:w+"px",height:h+"px"});
    picks.clear();
    for(const {mark,points} of visible){
      if(base.has(mark)||!box.hidden&&points.some(a=>Math.abs(a.z)<=1&&a.x>=x&&a.x<=x+w&&a.y>=y&&a.y<=y+h))picks.add(mark);
    }
    for(const {mark,el} of visible)el.classList.toggle("inBox",picks.has(mark));
    box.dataset.count=String(picks.size);
  }
  function stop(){
    events.abort();box.remove();root.classList.remove("boxing");
    for(const {el} of visible)el.classList.remove("inBox");
    if(target.hasPointerCapture(e.pointerId))target.releasePointerCapture(e.pointerId);
  }
  window.addEventListener("pointermove",move,opts);
  window.addEventListener("pointerup",p=>{
    if(p.pointerId!==e.pointerId)return;
    move(p);stop();commit([...picks]);
  },opts);
  window.addEventListener("keydown",key=>{
    if(key.key==="Escape"){key.stopImmediatePropagation();key.preventDefault();stop();}
  },opts);
  for(const type of ["pointercancel","lostpointercapture"] as const)target.addEventListener(type,p=>{
    if(p.pointerId===e.pointerId)stop();
  },opts);
  window.addEventListener("blur",stop,opts);
  signal.addEventListener("abort",stop,opts);
}
