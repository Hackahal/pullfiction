import {snapBoundary} from "./timeline-view.ts";
import {momentTrack,type ReviewMoment} from "./hud-moments.ts";
import type { encounterTimeline } from "./hud-encounters.ts";
import type { Scene } from "./scene.ts";
import type { HudData } from "./hud-data.ts";
import type { Interval } from "./hud-raid.ts";

export const stamp=(ms:number)=>Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");
export const timecode=(ms:number)=>stamp(ms).padStart(5,"0")+"."+String(Math.floor(ms)%1000).padStart(3,"0");
export function combatTrack(root:HTMLElement,scene:Scene,stats:HudData,seek:(t:number)=>void,
  select:(id:number,t:number)=>void,timeline:ReturnType<typeof encounterTimeline>,change:(span?:Interval)=>void,review:ReviewMoment) {
  const canvas=root.querySelector("canvas")!,ctx=canvas.getContext("2d")!,bar=root.closest<HTMLElement>('.transport')!;
  const cursor=root.querySelector<HTMLElement>(".playhead")!,tip=root.querySelector<HTMLElement>(".hoverclock")!;
  const duration=scene.duration;
  const clear=bar.querySelector<HTMLButtonElement>(".clearRange")!,range=bar.querySelector<HTMLButtonElement>(".range")!;
  const windowEl=root.querySelector<HTMLElement>(".window")!;
  const layers=bar.querySelector<HTMLElement>(".layers")!;
  const layerSize=new ResizeObserver(([entry])=>{
    bar.style.setProperty("--layer-height",entry.contentRect.height+"px");
    layers.style.marginRight=(layers.clientWidth-layers.offsetWidth)+"px";
  });
  layerSize.observe(layers);
  const moments=momentTrack(bar,stats,timeline,seek,select,review);
  let width=0,at=0,interval:Interval|undefined,anchor:number|undefined;
  function render() {
    if (!width) return;
    const ratio=Math.min(2,devicePixelRatio);
    if(canvas.width!==Math.round(width*ratio))canvas.width=Math.round(width*ratio);
    if(canvas.height!==Math.round(26*ratio))canvas.height=Math.round(26*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,26);
    const x=timeline.x;
    ctx.font="11px Consolas, monospace";
    // Keep the pull's zero while zooming through its edges. Only switch
    // clocks when the user has actually moved out into the wider raid.
    const pull=timeline.length<=3*duration&&timeline.local(0)<duration&&timeline.local(1)>0;
    const step=[100,200,500,1000,2000,5000,10000,15000,30000,60000,120000,300000,600000,1200000,1800000,3600000].find(n=>n*width/timeline.length>=(pull?64:82))??7200000;
    ctx.fillStyle="#87e8da0a";ctx.fillRect(x(0),0,x(duration)-x(0),26);
    const offset=pull?timeline.local(0):timeline.offset;
    for(let i=Math.ceil(offset*5/step);i*step/5<offset+timeline.length;i++){
      const t=i*step/5-(pull?0:timeline.origin),u=Math.round(x(t));
      ctx.fillStyle=i%5?"#b9d1da38":"#b9d1da75";
      ctx.fillRect(u,0,1,i%5?4:11);
      if(i%5===0 && u+56<width){
        ctx.fillStyle=pull&&(t<0||t>duration)?"#94a2b3":"#d3dfe7";
        const label=(t<0?"−":"")+(step<1000?timecode(Math.abs(t)).slice(0,-2):stamp(Math.abs(t)));
        ctx.fillText(pull?label:timeline.time(t),u+5,19);
      }
    }
    moments(width);
  }

  function position(){
    const x=timeline.x(at);
    const hidden=x<0||x>width;
    if(cursor.hidden!==hidden)cursor.hidden=hidden;
    cursor.style.transform="translateX("+x+"px)";
    if(interval&&anchor===undefined)preview(...interval);
  }
  timeline.onChange(()=>{render();position();});
  const observer=new ResizeObserver(([entry])=>{width=entry.contentRect.width;render();position();});
  observer.observe(root);
  function time(e:PointerEvent) {
    const rect=root.getBoundingClientRect();
    const t=Math.round(timeline.local(Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))));
    tip.hidden=false;
    tip.style.left=Math.max(80,Math.min(width-80,timeline.x(t)))+"px";
    tip.textContent=t>=0&&t<=duration?timecode(t):timeline.time(t);
    return t;
  }
  const actions=bar.querySelector<HTMLElement>(".selectionActions")!;
  const lengthLabel=actions.querySelector<HTMLElement>(".selectionLength")!;
  let lastLeft=-1,lastRight=-1;
  function preview(a:number,b:number){
    const x=timeline.x(Math.min(a,b)),end=timeline.x(Math.max(a,b));
    const left=Math.max(0,x),right=Math.min(width,end);
    if(left===lastLeft&&right===lastRight&&!windowEl.hidden)return;
    lastLeft=left;lastRight=right;
    windowEl.style.left=left+"px";
    windowEl.style.width=Math.max(0,right-left)+"px";
    windowEl.classList.toggle("before",x<0);
    windowEl.classList.toggle("after",end>width);
    windowEl.hidden=right<=left;
  }
  function commit(span?:Interval){
    interval=span;
    actions.hidden=clear.hidden=!span;
    range.textContent=span?stamp(span[0])+" – "+stamp(span[1]):"Range";
    range.setAttribute("aria-pressed",String(!!span));
    range.title=span?"Go to selection start":"Select 10 seconds around playhead · Shift-drag to select";
    if(span){
      lengthLabel.textContent=((span[1]-span[0])/1000).toFixed(2)+"s";
      lengthLabel.title=timecode(span[0])+" – "+timecode(span[1]);
      preview(...span);
      actions.classList.toggle("below",bar.getBoundingClientRect().top<80);
    }else windowEl.hidden=true;
    change(interval);
  }
  timeline.onRange((a,b)=>commit([a,b]));
  range.onclick=()=>{
    if(interval){timeline.reveal(interval[0]);seek(interval[0]);}
    else commit([Math.max(0,Math.floor(at)-5000),Math.min(duration,Math.floor(at)+5000)]);
  };
  clear.onclick=()=>commit();
  actions.querySelector<HTMLButtonElement>(".zoomSelection")!.onclick=()=>{
    if(interval)timeline.fitClip(...interval);
  };
  const clamp=(t:number)=>Math.min(duration,Math.max(0,t));
  let pending=0,request=0,points:number[]=[],movingEdge=false;
  let beforePress=0,beforeDoubleClick:number|undefined;
  const events=new AbortController();
  const options={signal:events.signal,capture:true};
  function edgeTime(e:PointerEvent){
    const t=clamp(time(e));
    const result=e.altKey?t:snapBoundary(t,points,Math.min(350,5*timeline.length/width));
    tip.textContent=timecode(result);
    return result;
  }
  function finish(){
    bar.classList.remove("timeScrubbing","choosingTime");
    anchor=undefined;points=[];movingEdge=false;
    cancelAnimationFrame(request);request=0;tip.hidden=true;
  }
  bar.addEventListener("pointerdown",e=>{
    if(e.button||!(e.target instanceof Element)||!width)return;
    const edge=e.target.closest<HTMLElement>("[data-edge]")?.dataset.edge;
    const select=!!edge||e.shiftKey&&!!e.target.closest(".scrub,.bossLane,.trashLane,.momentLane,.layers .lane");
    if(!select&&(!root.contains(e.target)||e.target.closest("button")))return;
    beforePress=at;
    e.preventDefault();e.stopPropagation();
    root.setPointerCapture(e.pointerId);
    bar.classList.add("timeScrubbing");
    if(select){
      bar.classList.add("choosingTime");
      points=[0,duration,...moments.anchors().map(p=>p.t)];
      movingEdge=!!edge;
      anchor=edge&&interval?interval[edge==="start"?1:0]:edgeTime(e);
      preview(anchor,edgeTime(e));
    }else{
      pending=time(e);if(pending===clamp(pending))seek(pending);
    }
  },options);
  root.onpointermove=e=>{
    if(anchor!==undefined){preview(anchor,edgeTime(e));return;}
    pending=time(e);
    if(root.hasPointerCapture(e.pointerId)&&!request)request=requestAnimationFrame(()=>{
      request=0;
      if(pending===clamp(pending))seek(pending);
    });
  };
  root.onpointerup=e=>{
    if(!root.hasPointerCapture(e.pointerId))return;
    if(anchor!==undefined){
      const end=edgeTime(e);
      commit(Math.abs(anchor-end)>100?[Math.min(anchor,end),Math.max(anchor,end)]:movingEdge?interval:undefined);
    }else timeline.jump(time(e));
    finish();
    root.releasePointerCapture(e.pointerId);
  };
  root.onpointercancel=root.onlostpointercapture=()=>{
    if(!bar.classList.contains("timeScrubbing"))return;
    finish();
    if(interval)preview(...interval);else windowEl.hidden=true;
  };
  root.onclick=e=>{
    if(e.detail===1)beforeDoubleClick=e.shiftKey?undefined:beforePress;
  };
  root.ondblclick=e=>{
    if(e.shiftKey||(e.target as Element).closest("button,[data-edge]"))return;
    timeline.pull();
    if(beforeDoubleClick!==undefined)seek(beforeDoubleClick);
    beforeDoubleClick=undefined;
  };
  root.onpointerleave=()=>{tip.hidden=true;};
  root.onkeydown=e=>{
    const dir=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0;
    if (dir) {e.preventDefault();seek(Math.max(0,Math.min(duration,at+dir*(e.shiftKey?5000:1000))));}
  };
  root.setAttribute("aria-valuemax",String(duration));
  return {
    setRange:commit,anchors:moments.anchors,
    move(t:number,playing:boolean) {
      timeline.move(t,playing);moments.move(t);
      if (!playing || Math.floor(t/1000)!==Math.floor(at/1000) || !at) {
        root.setAttribute("aria-valuenow",String(Math.floor(t)));
        root.setAttribute("aria-valuetext",timecode(t));
      }
      at=t;position();
    },
    dispose(){events.abort();observer.disconnect();layerSize.disconnect();cancelAnimationFrame(request);},
  };
}
