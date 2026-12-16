// Capture the time scale at pointer-down. The viewport moves in the
// opposite direction to the pointer so the grabbed content follows it.
export function panOrigin(origin:number,dx:number,msPerPixel:number,duration:number,span:number){
  return Math.max(0,Math.min(duration-span,origin-dx*msPerPixel));
}

type Gesture={
  at:(x:number)=>void;
  context?:HTMLElement|null;
};

// Right drags pan. A stationary secondary click can still open a clip's
// context menu. A primary drag is only claimed on an explicit scrub surface.
export function bindTimelineDrag(host:HTMLElement,pan:(target:Element,x:number)=>Gesture["at"]|undefined,
  scrub?:(target:Element)=>Gesture["at"]|undefined,
  menu?:(event:PointerEvent,context?:HTMLElement|null)=>boolean){
  const events=new AbortController();
  const options={signal:events.signal,capture:true};
  let active:(Gesture & {down:PointerEvent;moving:boolean})|undefined;
  let request=0,pending=0,previous:number|undefined;
  function flush(){
    request=0;
    if(active&&previous!==pending){
      previous=pending;
      active.at(pending);
    }
  }
  function queue(x:number){
    pending=x;
    if(!request)request=requestAnimationFrame(flush);
  }
  function release(){
    cancelAnimationFrame(request);request=0;
    const drag=active;
    active=undefined;
    host.classList.remove("timeScrubbing","timePanning");
    if(drag&&host.hasPointerCapture(drag.down.pointerId))host.releasePointerCapture(drag.down.pointerId);
  }
  host.addEventListener("pointerdown",e=>{
    if(active||!e.isPrimary||!(e.target instanceof Element))return;
    const right=e.button===2;
    const at=right?pan(e.target,e.clientX):e.button===0?scrub?.(e.target):undefined;
    if(!at)return;
    const context=right?e.composedPath().find((node):node is HTMLElement=>
      node instanceof HTMLElement&&host.contains(node)&&!!node.oncontextmenu):undefined;
    active={down:e,at,context,moving:!right};
    previous=undefined;
    e.stopPropagation();e.preventDefault();
    host.setPointerCapture(e.pointerId);
    if(!right){host.classList.add("timeScrubbing");queue(e.clientX);}
  },options);
  host.addEventListener("pointermove",e=>{
    if(!active||active.down.pointerId!==e.pointerId)return;
    e.stopPropagation();
    if(!active.moving){
      if(Math.abs(e.clientX-active.down.clientX)<3)return;
      active.moving=true;
      host.classList.add("timePanning");
    }
    queue(e.clientX);
  },options);
  host.addEventListener("pointerup",e=>{
    if(!active||active.down.pointerId!==e.pointerId)return;
    e.stopPropagation();e.preventDefault();
    const drag=active;
    if(!drag.moving&&Math.abs(e.clientX-drag.down.clientX)<3){
      release();
      if(!menu?.(drag.down,drag.context))drag.context?.oncontextmenu?.call(drag.context,drag.down);
      return;
    }
    pending=e.clientX;
    cancelAnimationFrame(request);
    flush();
    release();
  },options);
  // Contextmenu may arrive on press or on release, depending on platform.
  host.addEventListener("contextmenu",e=>{
    if(!active&&(e.button!==2||!(e.target instanceof Element)||e.target!==host&&!pan(e.target,e.clientX)))return;
    e.preventDefault();e.stopPropagation();
  },options);
  for(const name of ["pointercancel","lostpointercapture"] as const)host.addEventListener(name,e=>{
    if(active?.down.pointerId===e.pointerId)release();
  },options);
  window.addEventListener("blur",release,options);
  return ()=>{events.abort();release();};
}
