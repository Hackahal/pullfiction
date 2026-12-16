import type {Camera} from "three";
import type {prepareFrame,Positioned} from "./frame.ts";
import type {Unit} from "./log.ts";
import type {Obstacle} from "./plate-layout.ts";
import type {HudData} from "./hud-data.ts";
import {unitKeys} from "./hud-hostiles.ts";
import {timecode} from "./hud-track.ts";
import {centerHeight,gapLabel,nextPosition,openSpace,screenTarget} from "./unit-locator.ts";

type Frame=ReturnType<ReturnType<typeof prepareFrame>>;
type Actions={
  redraw:()=>void;
  seek:(ms:number)=>void;
  center:(p:Positioned,z:number)=>void;
  positionAt:ReturnType<typeof prepareFrame>["positionAt"];
  heights:Map<Unit,number>;
  obstacles:()=>readonly Obstacle[];
};
export function unitLocator(root:HTMLElement,stats:HudData,actions:Actions){
  const keyOf=unitKeys(stats.enemies);
  const names=new Map([...stats.actors,...stats.enemies??[]].map(a=>[a.id,a.name]));
  const badge=document.createElement("button");
  badge.hidden=true;badge.className="unitLocator";
  badge.innerHTML='<i><svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 3l18 9L4 21l3-9Z"/></svg></i><span><b></b><small></small></span>';
  const arrow=badge.querySelector("i")!,name=badge.querySelector("b")!,detail=badge.querySelector("small")!;
  root.append(badge);
  let requested=0,displayed=0,lastText="",next:number|undefined,from=0;
  let previous:readonly Obstacle[]|undefined,w=0,h=0;
  let fit:ReturnType<typeof openSpace>,wide:typeof fit,notice:typeof fit;
  let current:Positioned|undefined,z=0,lost=0,lostAt=0;
  const clear=()=>{requested=0;badge.hidden=true;};
  const toggle=(id:number)=>{
    requested=requested===id?0:id;
    actions.redraw();
  };
  badge.onclick=()=>{
    if(current){actions.center(current,z);return;}
    if(next!==undefined){actions.seek(next);return;}
    clear();actions.redraw();
  };
  function draw(rows:Frame,camera:Camera,time:number,following:number,map:boolean,playing:boolean){
    // Following silently holds the last view in a gap. Explain it even
    // when the user hadn't explicitly asked for a directional cue.
    const id=requested||following;
    if(id<=0){lost=0;if(!badge.hidden)badge.hidden=true;return;}
    const row=rows.find(r=>keyOf(r.unit)===id),p=row?.pose;
    if(p&&p.kind!=="unknown"){
      lost=0;
      if(!requested){if(!badge.hidden)badge.hidden=true;return;}
    }else{
      if(lost!==id||time<lostAt){lostAt=time;lost=id;}
      // Avoid flashing an automatic notice between closely spaced samples.
      // Explicit locates and paused inspection always answer immediately.
      if(!requested&&playing&&time-lostAt<500){if(!badge.hidden)badge.hidden=true;return;}
    }
    const obstacles=actions.obstacles();
    if(previous!==obstacles||w!==innerWidth||h!==innerHeight){
      previous=obstacles;w=innerWidth;h=innerHeight;
      fit=openSpace(w,h,34,34,obstacles);
      wide=openSpace(w,h,144,38,obstacles);
      notice=openSpace(w,h,198,44,obstacles);
    }
    const label=names.get(id)??"Unit",short=row?.unit.type==="Player"?label.split(" ")[0]:label;
    let x:number,y:number,title:string,info:string,style:string;
    if(!p||p.kind==="unknown"){
      if(displayed!==id||current||time<from||next!==undefined&&time>=next){
        next=row&&nextPosition(row.unit,time,actions.positionAt);
        from=time;
      }
      current=undefined;
      const place=notice({x:w/2,y:88})??wide({x:w/2,y:88})??{x:w/2,y:88};
      x=place.x;y=place.y;
      style="gap";
      const why=gapLabel(p);
      info=next!==undefined?"Jump to position · "+timecode(next):"No later position";
      title=label+" · "+why+" · "+(next!==undefined?"Seek to "+timecode(next):"No later recorded position");
      if(following===id)title+=" · Camera held";
      const heading=short+" · "+(following===id?"Camera held":why);
      if(name.textContent!==heading)name.textContent=heading;
    }else{
      current=p;next=undefined;
      z=centerHeight(p,actions.heights.get(row!.unit));
      const target=screenTarget(camera,{x:p.x,y:p.y,z:map?p.z:z},w,h);
      const dx=target.x-w/2,dy=target.y-h/2;
      const ratio=Math.max(1,Math.abs(dx)/(w/2),Math.abs(dy)/(h/2));
      const edge={x:w/2+dx/ratio,y:h/2+dy/ratio};
      const small=fit(edge);
      const directly=small&&Math.hypot(small.x-target.x,small.y-target.y)<1;
      const box=directly?undefined:wide(edge);
      const place=box??small??edge;
      x=place.x;y=place.y;
      style=directly?"here":box?"edge":"compact";
      info=target.behind?"Behind camera":ratio>1?"Off screen":"Behind UI";
      title="Center on "+label+" · "+(p.deadSince!==undefined?"Dead":p.kind==="observed"?"Recorded position":
        p.continuity==="held"?"Position held during log gap":p.continuity==="inferred"?"Estimated movement during log gap":"Reconstructed position");
      if(!directly){
        const angle=Math.atan2(target.y-y,target.x-(x-(box?52:0)));
        arrow.style.transform="rotate("+angle+"rad)";
      }
      if(name.textContent!==label)name.textContent=label;
    }
    displayed=id;
    const text=style+title+info;
    if(text!==lastText){
      lastText=text;
      badge.disabled=!current&&next===undefined;
      badge.className="unitLocator "+style;
      badge.title=title;badge.setAttribute("aria-label",title);
      detail.textContent=info;
    }
    badge.style.transform="translate3d("+Math.round(x)+"px,"+Math.round(y)+"px,0) translate(-50%,-50%)";
    if(badge.hidden)badge.hidden=false;
  }
  return {draw,clear,toggle,active:()=>requested};
}
