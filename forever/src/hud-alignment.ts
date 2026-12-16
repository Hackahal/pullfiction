import {Vector3,type Camera} from "three";
import type {Point} from "./plan-document.ts";
import {alignmentDrag,type Guide} from "./plan-alignment.ts";

export function dragGuides(root:HTMLElement,signal:AbortSignal,camera:Camera,start:Point,targets:Point[]){
  const namespace="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(namespace,"svg");
  svg.classList.add("dragGuides");
  svg.setAttribute("aria-hidden","true");root.append(svg);
  signal.addEventListener("abort",()=>svg.remove(),{once:true});
  const paths=Array.from({length:3},()=>{
    const path=document.createElementNS(namespace,"path");
    svg.append(path);return path;
  });
  const point=new Vector3();
  function screen(p:Point){
    point.fromArray(p).project(camera);
    if(Math.abs(point.z)>1)return;
    return {x:(1+point.x)*innerWidth/2,y:(1-point.y)*innerHeight/2};
  }
  const align=alignmentDrag(start,targets.filter(p=>{
    const xy=screen(p);
    return xy&&xy.x>=0&&xy.x<=innerWidth&&xy.y>=0&&xy.y<=innerHeight;
  }));
  function match(raw:Point,lock:boolean,bypass:boolean){
    const origin=screen(raw);
    function scale(axis:0|1){
      const offset:Point=[...raw];offset[axis]+=.25;
      const end=screen(offset);
      return origin&&end?4*Math.hypot(end.x-origin.x,end.y-origin.y):0;
    }
    return align(raw,[scale(0),scale(1)],lock,bypass);
  }
  function draw(guides:Guide[],actual?:Point){
    for(const [i,path] of paths.entries()){
      const guide=guides[i];
      const a=guide&&screen(guide.from);
      const b=guide&&actual&&screen(guide.kind==="near"?[guide.to[0],guide.to[1],actual[2]]:actual);
      if(!a||!b){path.removeAttribute("d");continue;}
      path.setAttribute("class",guide.kind);
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
      const pad=guide.kind==="delta"?0:12;
      const x=pad*dx/len,y=pad*dy/len;
      path.setAttribute("d","M"+(a.x-x)+" "+(a.y-y)+"L"+(b.x+x)+" "+(b.y+y)+
        "M"+a.x+" "+a.y+"h-3a3 3 0 1 0 6 0a3 3 0 1 0 -6 0");
    }
  }
  return {match,draw};
}
