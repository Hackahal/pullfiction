type Actions={jump:(t:number)=>void;fit:(a:number,b:number)=>void;select:(a:number,b:number)=>void;
  local:(x:number)=>number;duration:number;stopHint:()=>void};
type Option=[string,()=>void];

export function timelineClips(bar:HTMLElement,o:Actions){
  let linkOptions:(event:MouseEvent)=>Option[]=()=>[];
  const events=new AbortController();
  const options={signal:events.signal,capture:true};
  const menu=document.createElement("div");
  menu.className="trackContext smoke";menu.hidden=true;
  bar.closest("#hud")!.append(menu);
  function close(){menu.hidden=true;menu.replaceChildren();}
  function open(e:MouseEvent,a:number,b:number,extra?:Option){
    close();o.stopHint();
    const add=([name,fn]:Option)=>{
      const button=document.createElement("button");
      button.textContent=name;button.onclick=()=>{close();fn();};menu.append(button);
    };
    add(["Go to start",()=>o.jump(a)]);
    if(b>a)add(["Fit clip",()=>o.fit(a,b)]);
    if(a>=0&&b<=o.duration&&b>a)add(["Select range",()=>o.select(a,b)]);
    for(const option of linkOptions(e))add(option);
    if(extra)add(extra);
    menu.hidden=false;
    menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,e.clientX))+"px";
    menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,e.clientY))+"px";
    menu.firstElementChild?.scrollIntoView({block:"nearest"});
  }
  window.addEventListener("pointerdown",e=>{if(!menu.hidden&&!menu.contains(e.target as Node))close();},options);
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!menu.hidden){e.stopImmediatePropagation();close();}
  },options);
  const target=(e:MouseEvent)=>(e.target as Element).closest<HTMLElement>("[data-clip-start]");
  function context(e:PointerEvent,source?:HTMLElement|null){
    const clip=target(e);
    if(!clip){
      const event=(e.target as Element).closest<HTMLElement>("[data-event-at]");
      if(!event||!linkOptions(e).length)return false;
      open(e,Number(event.dataset.eventAt),Number(event.dataset.eventAt),
        source?.oncontextmenu?["Review event",()=>source.oncontextmenu?.call(source,e)]:undefined);
      return true;
    }
    const label=clip.closest(".layers")?"Edit timing":clip.closest('[data-mode="phase"]')?"Use timing in plan":"Review event";
    open(e,Number(clip.dataset.clipStart),Number(clip.dataset.clipEnd),
      source?.oncontextmenu?[label,()=>source.oncontextmenu?.call(source,e)]:undefined);
    return true;
  }
  bar.addEventListener("click",e=>{
    const clip=target(e);
    if(clip&&clip.closest(".momentLane")&&e.detail){
      e.stopPropagation();
      bar.querySelector(".momentLane .chosen")?.classList.remove("chosen");
      clip.classList.add("chosen");
      o.stopHint();
    }else if(!clip&&e.target instanceof Element&&!e.target.closest("button,canvas")){
      const lane=e.target.closest(".momentLane,.layers .lane");
      if(!lane||e.target.closest(".clips"))return;
      const rect=lane.getBoundingClientRect();
      o.jump(Math.round(o.local((e.clientX-rect.left)/rect.width)));
    }
  },options);
  bar.addEventListener("dblclick",e=>{
    const clip=target(e);
    if(!clip)return;
    e.stopPropagation();o.stopHint();
    o.fit(Number(clip.dataset.clipStart),Number(clip.dataset.clipEnd));
  },options);
  return {context,open,links(fn:typeof linkOptions){linkOptions=fn;},dispose(){events.abort();menu.remove();}};
}
