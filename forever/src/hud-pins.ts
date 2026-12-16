import {channelMenu,type Channel} from "./hud-channels.ts";
import {momentTrack,type ReviewMoment} from "./hud-moments.ts";
import {action,node} from "./hud-evidence-list.ts";
import type {PanelContext} from "./hud-panels.ts";
import {stamp} from "./hud-track.ts";

// Explicit comparisons stay pinned when the replay target changes. Their
// scale is local to this pull and never changes the full-log editor.
export function pinnedTracks(root:HTMLElement,body:HTMLElement,ctx:PanelContext,
  state:{rows:Channel[]},forms:Parameters<typeof channelMenu>[2],markers:Channel[],review:ReviewMoment){
  const controller=new AbortController();
  const bar=node("div","pinRuler"),add=node("button","reference"),stack=node("div","tracks");
  const empty=action("Choose casts, auras or health to compare",()=>add.click(),"evEmpty");
  const ruler=action("",()=>{},"pinScale"),tip=node("div","pinHint"),cursor=node("i","pinTime");
  const timer=node("span","pinClock");
  ruler.setAttribute("aria-label","Seek pinned tracks");
  bar.append(add,ruler);body.append(bar,stack,empty,tip);tip.hidden=true;
  const tracks=channelMenu(root,ctx.stats,forms,controller.signal,ctx.selected,ch=>{
    state.rows=tracks.active;
    paint();if(ch)tracks.scroll(ch);
  },[],markers,body);
  const duration=Math.max(1,ctx.scene.duration);
  let from=0,length=duration,width=1;
  const x=(t:number)=>(t-from)*width/length;
  const local=(ratio:number)=>from+length*ratio;
  const at=(e:MouseEvent)=>Math.max(0,Math.min(1,(e.clientX-ruler.getBoundingClientRect().left)/width));
  function wheel(e:WheelEvent){
    e.preventDefault();e.stopPropagation();
    const ratio=at(e),time=local(ratio);
    length=Math.min(duration,Math.max(3000,length*(e.deltaY>0?1.33:1/1.33)));
    from=Math.min(duration-length,Math.max(0,time-length*ratio));paint();
  }
  const moments=momentTrack(body,ctx.stats,{
    tracks,x,local,wheel,jump:ctx.seek,engagementEdges:()=>[],
    sizeFor:ch=>tracks.height(ch)??(ch.spell?50:68),
    hint:(left,message)=>{
      tip.textContent=message;tip.hidden=false;
      tip.style.left=Math.max(0,Math.min(body.clientWidth-tip.offsetWidth,left-body.getBoundingClientRect().left))+"px";
    },hideHint:()=>{tip.hidden=true;}
  },ctx.seek,id=>ctx.select(id),review);
  function frame(t:number){
    cursor.hidden=t<from||t>from+length;
    cursor.style.transform="translateX("+x(t)+"px)";
    const time=stamp(t);if(timer.textContent!==time)timer.textContent=time;
  }
  function paint(){
    bar.style.setProperty("--pin-height",body.clientHeight+"px");
    bar.style.paddingRight=(stack.offsetWidth-stack.clientWidth)+"px";
    width=Math.max(1,ruler.clientWidth);
    tip.hidden=true;empty.hidden=!!tracks.active.length;
    ruler.replaceChildren(node("span","",stamp(from)),timer,node("span","",stamp(from+length)),cursor);
    moments(width);frame(ctx.time());moments.move(ctx.time());
  }
  ruler.title="Click to seek · Scroll to zoom · Right-click to fit the pull";
  ruler.onclick=e=>ctx.seek(Math.round(local(at(e))));
  ruler.onwheel=wheel;
  ruler.oncontextmenu=e=>{e.preventDefault();length=duration;from=0;paint();};
  stack.onclick=e=>{if((e.target as Element).matches(".momentLane"))ctx.seek(Math.round(local(at(e))));};
  tracks.updatePhases(ctx.review.phases());
  tracks.set(tracks.restorePhases(state.rows));
  const observer=new ResizeObserver(paint);observer.observe(stack);
  paint();
  return {tracks,frame,anchors:moments.anchors,update:moments.move,
    phases(rows:Channel[]){if(tracks.updatePhases(rows))paint();state.rows=tracks.active;},
    dispose(){observer.disconnect();controller.abort();}};
}
