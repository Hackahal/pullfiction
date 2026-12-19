import {planPeers,snapPanel} from "./hud-workspace.ts";
// The timeline can stay bottom-anchored as tracks appear or be placed freely.
// Keep its geometry independent from the report camera and from data updates.
type Layout={width?:number;left?:number;bottom:number;extra:number;compact:boolean};
const defaults=():Layout=>({bottom:16,extra:0,compact:false});
const key="forever.timeline.layout.v1";
export function planBounds(width:number,height:number){
  // Leave the vertical tool rail and its resize gap clear on compact screens.
  const rail=height<=650?105:width<=970||height<=660?70:width<=1280||height<=740?140:154;
  const inset=Math.min(rail,Math.max(8,width-588));
  const available=width-inset-12;
  const w=Math.min(available,Math.max(820,Math.min(1680,width*.82)));
  return {inset,available,w,left:Math.max(inset,(width-w)/2),rows:height<810?2:height<1050?3:4};
}
export function floatingTimeline(bar:HTMLElement,size:(extra:number)=>void,signal:AbortSignal){
  const toolbar=bar.querySelector<HTMLElement>(".toolbar")!;
  const handle=document.createElement("span");
  handle.className="grip";
  handle.title="Drag to move · Double-click to reset";
  handle.innerHTML='<svg viewBox="0 0 16 16" fill="currentColor">'+
    [3,8,13].map(y=>'<circle cx="5" cy="'+y+'" r="1.25"/><circle cx="10" cy="'+y+'" r="1.25"/>').join("")+'</svg>';
  toolbar.prepend(handle);
  const fold=document.createElement("button");
  fold.className="fold";toolbar.append(fold);
  let planning=false;
  const storage=()=>planning?key+".plan":key;
  function read():Layout{
    try{
      const data=JSON.parse(localStorage.getItem(storage())??"null");
      if(data && Number.isFinite(data.extra) && Number.isFinite(data.bottom) &&
        (data.width===undefined||Number.isFinite(data.width)) && (data.left===undefined||Number.isFinite(data.left)))
        return data;
    }catch{}
    return defaults();
  }
  let frame=read();
  const clamp=(n:number,lo:number,hi:number)=>Math.min(Math.max(lo,hi),Math.max(lo,n));
  function save(){try{localStorage.setItem(storage(),JSON.stringify(frame));}catch{}}
  function apply(){
    const plan=planning?planBounds(innerWidth,innerHeight):undefined;
    bar.classList.toggle("customPlanHeight",planning&&frame.extra>0);
    const w=clamp(frame.width??plan?.w??Math.min(2100,Math.max(820,innerWidth*.85)),Math.min(580,innerWidth-16),innerWidth-16);
    const left=clamp(frame.left??plan?.left??(innerWidth-w)/2,8,innerWidth-8-w);
    if(plan)bar.style.setProperty("--plan-space",clamp(plan.rows*47+frame.extra,47,innerHeight*.55)+"px");
    bar.style.width=w+"px";bar.style.left=left+"px";
    bar.style.bottom=clamp(frame.bottom,6,innerHeight-100)+"px";
    bar.classList.toggle("compact",frame.compact);
    bar.classList.toggle("autoHeight",frame.bottom===16&&!frame.extra);
    bar.classList.toggle("autoPosition",frame.width===undefined&&frame.left===undefined&&frame.bottom===16);
    fold.title=frame.compact?"Expand timeline":"Collapse timeline";
    fold.setAttribute("aria-label",fold.title);
    fold.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="'+
      (frame.compact?"M4 13l6-6 6 6":"M4 7l6 6 6-6")+'"/></svg>';
    size(planning?0:clamp(frame.extra,-24,innerHeight*.45));
    ensureVisible();
  }
  function reset(){frame=defaults();apply();save();}
  toolbar.ondblclick=e=>{
    if(!(e.target as Element).closest("button,select,input"))reset();
  };
  fold.onclick=()=>{frame.compact=!frame.compact;apply();save();};
  let raf=0;
  function drag(grip:HTMLElement,edge:string){
    grip.onpointerdown=e=>{
      if(e.button || (e.target as Element).closest("button,select,input"))return;
      e.preventDefault();
      const {x,y,width,height}=bar.getBoundingClientRect(),initial={...frame},bottom=innerHeight-y-height;
      const peers=!edge&&planPeers(bar.parentElement!,bar);
      grip.setPointerCapture(e.pointerId);
      bar.classList.add("dragging");
      const move=(event:PointerEvent)=>{
        const dx=event.clientX-e.clientX,dy=event.clientY-e.clientY;
        if(!dx && !dy && !bar.classList.contains("moving"))return;
        bar.classList.add("moving");
        // A temporary side tool can constrain the default footprint. Start a
        // manual drag at the visible width, without jumping under the pointer.
        if(initial.width===undefined&&width<parseFloat(bar.style.width)-1)frame.width=width;
        if(!edge){
          const pos=peers&&!event.altKey?snapPanel({x:x+dx,y:y+dy,w:width,h:height},peers,innerWidth,innerHeight):{x:x+dx,y:y+dy};
          frame.left=clamp(pos.x,8,innerWidth-8-width);
          frame.bottom=clamp(innerHeight-pos.y-height,6,innerHeight-height-48);
        }else{
          frame.left=x;
          if(edge.includes("w")){
            frame.left=clamp(x+dx,8,x+width-580);
            frame.width=x+width-frame.left;
          }else if(edge.includes("e"))frame.width=clamp(width+dx,580,innerWidth-x-8);
          if(edge.includes("n") || edge.includes("s")){
            frame.compact=false;
            const delta=edge.includes("n")?-dy:dy;
            const base=planBounds(innerWidth,innerHeight).rows*47;
            frame.extra=clamp(initial.extra+delta,planning?47-base:-24,Math.min(planning?innerHeight*.55-base:innerHeight*.45,initial.extra+(edge.includes("n")?y-48:bottom-6)));
            if(edge.includes("s"))frame.bottom=bottom-(frame.extra-initial.extra);
          }
        }
        if(!raf)raf=requestAnimationFrame(()=>{raf=0;apply();});
      };
      const finish=()=>{
        window.removeEventListener("keydown",cancel,true);
        cancelAnimationFrame(raf);raf=0;bar.classList.remove("dragging","moving");
        grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
        apply();ensureVisible();save();
      };
      function cancel(event:KeyboardEvent){
        if(event.key!=="Escape")return;
        event.preventDefault();event.stopImmediatePropagation();frame=initial;finish();
      }
      if(planning)window.addEventListener("keydown",cancel,{capture:true,signal});
      grip.onpointermove=move;
      grip.onpointerup=event=>{move(event);finish();};
      grip.onpointercancel=grip.onlostpointercapture=()=>{frame=initial;finish();};
    };
  }
  drag(toolbar,"");
  for(const edge of ["n","s","e","w","ne","nw","se","sw"]){
    const grip=document.createElement("div");
    grip.className="sizer "+edge;bar.append(grip);drag(grip,edge);
  }
  const ensureVisible=()=>{
    const rect=bar.getBoundingClientRect();
    if(rect.top<48)bar.style.bottom=Math.max(6,innerHeight-rect.height-48)+"px";
    // Let docked frames use spare height. A manually positioned timeline
    // can sit anywhere on the canvas and shouldn't force them to follow.
    bar.parentElement!.style.setProperty("--dock-edge",frame.bottom===16||planning&&rect.bottom>=innerHeight-35?rect.top-8+"px":"calc(100vh - 16px)");
    bar.parentElement!.style.setProperty("--bottom-timeline",rect.bottom>=innerHeight-32?rect.top-8+"px":"100vh");
  };
  const observer=new ResizeObserver(ensureVisible);
  observer.observe(bar);
  window.addEventListener("resize",apply,{signal});
  signal.addEventListener("abort",()=>{observer.disconnect();cancelAnimationFrame(raf);},{once:true});
  apply();
  return {reset,mode(on:boolean){
    if(planning===on)return;
    planning=on;frame=read();apply();
  },expand(){if(frame.compact){frame.compact=false;apply();save();}}};
}
