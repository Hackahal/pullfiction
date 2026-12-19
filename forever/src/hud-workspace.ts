// Store only explicit moves. Untouched tools keep the responsive default.
export type Position={x:number;y:number};
const key="forever.editor.positions.v1";
const clamp=(v:number,limit:number)=>Math.max(0,Math.min(v,limit));
export function constrain(pos:Position,w:number,h:number,screenW:number,screenH:number){
  return {x:clamp(pos.x,screenW-w),y:clamp(pos.y,screenH-h)};
}

type Area=Position&{w:number;h:number;weight?:number};
export function snapPanel(box:Area,peers:Area[],width:number,height:number){
  const {w,h}=box;
  const xs=[12,(width-w)/2,width-w-12],ys=[52,height-h-12];
  for(const p of peers){
    if(box.y+h>=p.y-16&&box.y<=p.y+p.h+16)xs.push(p.x,p.x+p.w-w,p.x+p.w+8,p.x-w-8);
    if(box.x+w>=p.x-16&&box.x<=p.x+p.w+16)ys.push(p.y,p.y+p.h-h,p.y+p.h+8,p.y-h-8);
  }
  function closest(value:number,edges:number[]){
    let best=value,distance=9;
    for(const edge of edges)if(Math.abs(edge-value)<distance){distance=Math.abs(edge-value);best=edge;}
    return best;
  }
  return constrain({x:closest(box.x,xs),y:closest(box.y,ys)},w,h,width,height);
}
export function planPeers(root:HTMLElement,except:HTMLElement){
  if(!root.classList.contains("planning"))return;
  const peers:Area[]=[];
  for(const el of root.querySelectorAll<HTMLElement>(".studioRail,.studioLibrary,.planTools,.drawingTool,.layerPanel,.transport,.mapTools,.timingEditor,.objectTool,.planNotes,.formationTool,.assignmentTool,.stepTool")){
    if(el===except||el.hidden)continue;
    const {x,y,width:w,height:h}=el.getBoundingClientRect();
    if(w&&h)peers.push({x,y,w,h});
  }
  return peers;
}
// Prefer the tool's designed position. Try the edges of existing windows
// before covering their controls. Never change a manually placed window.
export function freePosition(box:Area,occupied:Area[],width:number,height:number){
  const gap=8,top=Math.min(52,Math.max(0,height-box.h));
  const xs=new Set([box.x,gap,width-box.w-gap]),ys=new Set([box.y,top,height-box.h-gap]);
  for(const other of occupied){
    xs.add(other.x-box.w-gap);xs.add(other.x+other.w+gap);
    ys.add(other.y-box.h-gap);ys.add(other.y+other.h+gap);
  }
  let best={x:box.x,y:box.y},cost=Infinity;
  for(const left of xs)for(const y0 of ys){
    const x=clamp(left,width-box.w),y=Math.max(top,clamp(y0,height-box.h));
    let score=Math.abs(x-box.x)+Math.abs(y-box.y);
    for(const o of occupied){
      const w=Math.min(x+box.w,o.x+o.w)-Math.max(x,o.x);
      if(w<=0)continue;
      const h=Math.min(y+box.h,o.y+o.h)-Math.max(y,o.y);
      if(h<=0)continue;
      const header=Math.max(0,Math.min(y+box.h,o.y+34)-Math.max(y,o.y));
      score+=(o.weight??1)*w*(h+header*3);
    }
    if(score===0)return {x,y};
    if(score<cost){best={x,y};cost=score;}
  }
  return best;
}

// A window in the middle can leave two unusable gaps. Only when the
// preferred positions conflict, pack the tallest windows first and use
// the space below shorter windows before covering any controls.
export function placeTools(boxes:Area[],reserved:Area[],width:number,height:number){
  const occupied=reserved.slice(),placed:Area[]=[];
  const overlaps=(a:Area,b:Area)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  let blocked=false;
  for(const box of boxes){
    const rect={...box,...freePosition(box,occupied,width,height),weight:4};
    if(placed.some(p=>overlaps(p,rect)))blocked=true;
    placed.push(rect);occupied.push(rect);
  }
  if(!blocked)return placed;
  const bottom=Math.min(height,...reserved.filter(o=>o.weight===6&&o.y>=height/2).map(o=>o.y-8));
  const columns:{w:number;h:number;cells:Area[]}[]=[];
  for(const box of [...placed].sort((a,b)=>b.h-a.h)){
    const column=columns.find(c=>c.h+8+box.h<=bottom-52);
    if(column){
      column.w=Math.max(column.w,box.w);column.h+=box.h+8;column.cells.push(box);
    }else columns.push({w:box.w,h:box.h,cells:[box]});
  }
  const w=columns.reduce((sum,c)=>sum+c.w+8,-8),h=Math.max(...columns.map(c=>c.h));
  if(w>width||h>bottom-52)return placed;
  const row={x:Math.min(...placed.map(b=>b.x)),y:Math.min(...placed.map(b=>b.y)),w,h};
  const origin=freePosition(row,reserved,width,height);
  // A manually positioned tool always takes precedence.
  if(reserved.some(o=>(o.weight??1)>=4&&overlaps(o,{...row,...origin})))return placed;
  let x=origin.x;
  for(const column of columns.sort((a,b)=>a.cells[0].x-b.cells[0].x)){
    let y=origin.y;
    for(const box of column.cells.sort((a,b)=>a.y-b.y)){
      box.x=x;box.y=y;y+=box.h+8;
    }
    x+=column.w+8;
  }
  return placed;
}

// Stack automatically positioned timelines so their rulers line up.
// Manual placements and the main transport take precedence.
export function positionStrips(boxes:Area[],isStrip:boolean[],occupied:Area[],width:number,height:number):Position[]{
  const strips=boxes.filter((_,i)=>isStrip[i]);
  const fallback=()=>placeTools(boxes,occupied,width,height);
  if(strips.length<2||strips.some(b=>b.w!==strips[0].w))return fallback();
  const h=strips.reduce((n,box)=>n+box.h+8,-8);
  const bottom=Math.min(height,...occupied.filter(r=>r.weight===6&&r.y>=height/2).map(r=>r.y-8));
  if(h>bottom-52)return fallback();
  const {x,w}=strips[0];
  const pos=freePosition({x,y:bottom-h,w,h},occupied,width,bottom);
  if(occupied.some(o=>(o.weight??1)>=4&&o.x<pos.x+w&&pos.x<o.x+o.w&&o.y<pos.y+h&&pos.y<o.y+o.h))
    return fallback();
  const others=placeTools(boxes.filter((_,i)=>!isStrip[i]),[...occupied,{...pos,w,h,weight:4}],width,height);
  let y=pos.y,index=0;
  return boxes.map((box,i)=>{
    if(!isStrip[i])return others[index++];
    const point={x:pos.x,y};y+=box.h+8;
    return point;
  });
}

export function workspace(root:HTMLElement,signal:AbortSignal){
  type Placement=Position&{w?:number;h?:number};
  let layout:Record<string,Placement>={};
  try{
    const saved=JSON.parse(localStorage.getItem(key)??"{}");
    if(saved && typeof saved==="object"&&!Array.isArray(saved))
      for(const [name,p] of Object.entries(saved as Record<string,Placement>))
        if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))layout[name]={x:p.x,y:p.y,w:p.w,h:p.h};
  }catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(layout));}catch{}};
  const items=new Map<HTMLElement,string>();
  const nav=root.querySelector<HTMLElement>(".bar")!;
  const settings=root.querySelector<HTMLElement>(".settings")!;
  const windows=new Set(root.querySelectorAll<HTMLElement>(".extraPanel,.investigation"));
  function arrange(){
    const open=[...windows].filter(el=>!el.hidden&&el.offsetWidth);
    if(!open.length)return;
    const occupied:Area[]=[];
    function reserve(el:HTMLElement,weight:number){
      if(!el.offsetWidth)return;
      const r=el.getBoundingClientRect();
      occupied.push({x:r.left,y:r.top,w:r.width,h:r.height,weight});
    }
    for(const el of root.querySelectorAll<HTMLElement>(".bar,.group,.map:not(.big),.meter,.transport,.notebook,.unitCard,.planTools,.layerPanel")){
      reserve(el,el.classList.contains("transport") ? 6 : el.classList.contains("unitCard") ? .65 : 1);
    }
    for(const el of open)if(layout[items.get(el)!])reserve(el,4);
    // Keep room for the action when the viewport can comfortably fit
    // windows down either side. Give existing tools precedence over it.
    if(innerWidth>=1480)occupied.push({x:innerWidth*.4,y:innerHeight*.28,w:innerWidth*.2,h:innerHeight*.36,weight:.08});
    const auto=open.filter(el=>!layout[items.get(el)!]);
    const boxes=auto.map(el=>({x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight}));
    const positions=positionStrips(boxes,auto.map(el=>el.matches(":is(.playerStrip,.combatGraph):not(.csWide)")),occupied,innerWidth,innerHeight);
    auto.forEach((el,i)=>{
      el.style.translate=(positions[i].x-boxes[i].x)+"px "+(positions[i].y-boxes[i].y)+"px";
    });
  }
  let raised:HTMLElement|undefined;
  const raise=(el:HTMLElement)=>{
    if(el===raised)return;
    raised?.classList.remove("raised");raised=el;el.classList.add("raised");
  };
  function position(el:HTMLElement,p:Position){
    // Undocking drops the responsive size. Keep the untouched
    // dimensions when dragging a header or resizing on just one axis.
    if(el.matches(":is(.group,.meter):not(.undocked)")&&el.offsetWidth){
      el.style.width||=el.offsetWidth+"px";
      el.style.height||=el.offsetHeight+"px";
    }
    if(windows.has(el))el.style.removeProperty("translate");
    el.classList.add("undocked");
    const {x,y}=constrain(p,el.offsetWidth,el.offsetHeight,innerWidth,innerHeight);
    el.style.setProperty("--move-x",x+"px");
    el.style.setProperty("--move-y",y+"px");
    return el.matches(".subjectUnit,.group,.meter")?{x,y,w:parseFloat(el.style.width)||undefined,h:parseFloat(el.style.height)||undefined}:{x,y};
  }
  function apply(el:HTMLElement){
    const p=layout[items.get(el)!];
    if(p){
      if(el.matches(".subjectUnit,.group,.meter")){
        if(Number.isFinite(p.w))el.style.width=p.w+"px";
        if(Number.isFinite(p.h))el.style.height=p.h+"px";
      }
      position(el,p);
    }
    else{
      if(el.matches(".subjectUnit,.group,.meter"))el.style.width=el.style.height="";
      el.classList.remove("undocked");
      el.style.removeProperty("--move-x");el.style.removeProperty("--move-y");
    }
  }
  function alignMenu(){
    if(settings.hidden || layout.settings)return;
    const rect=nav.getBoundingClientRect();
    settings.style.right=Math.max(6,innerWidth-rect.right)+"px";
    settings.style.top=(rect.bottom+settings.offsetHeight+6<innerHeight?
      rect.bottom+6:Math.max(6,rect.top-settings.offsetHeight-6))+"px";
  }
  const observer=new ResizeObserver(entries=>{
    for(const entry of entries){
      const el=entry.target as HTMLElement;
      if(!entry.contentRect.width)continue;
      if(layout[items.get(el)!])apply(el);
    }
    if(entries.some(entry=>windows.has(entry.target as HTMLElement)))arrange();
    alignMenu();
  });
  const locate=()=>{for(const el of items.keys())apply(el);alignMenu();arrange();};
  function resizeHandles(el:HTMLElement,name:string){
    for(const dir of ["n","s","e","w","ne","nw","se","sw"]){
      const handle=document.createElement("i");
      handle.className="windowResize "+dir;
      handle.onpointerdown=e=>{
        if(e.button)return;
        const rect=el.getBoundingClientRect(),before=layout[name],oldW=el.style.width,oldH=el.style.height;
        const {left,top,right,bottom,width,height}=rect;
        handle.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();
        const west=dir.includes("w"),north=dir.includes("n");
        const horizontal=west||dir.includes("e"),vertical=north||dir.includes("s");
        const move=(m:PointerEvent)=>{
          if(m.pointerId!==e.pointerId)return;
          const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
          if(horizontal)el.style.width=Math.max(1,Math.min(west?right:innerWidth-left,width+(west?-dx:dx)))+"px";
          if(vertical)el.style.height=Math.max(1,Math.min(north?bottom:innerHeight-top,height+(north?-dy:dy)))+"px";
          // Use the effective minimum after CSS has applied container limits.
          layout[name]=position(el,{x:west?right-el.offsetWidth:left,y:north?bottom-el.offsetHeight:top});
        };
        const end=(m:PointerEvent)=>{
          if(m.pointerId!==e.pointerId)return;
          handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
          if(m.type==="pointerup"){move(m);persist();return;}
          el.style.width=oldW;el.style.height=oldH;
          if(before)layout[name]=before;else delete layout[name];
          apply(el);arrange();
        };
        handle.onpointermove=move;
        handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=end;
      };
      el.append(handle);
    }
  }
  function bind(el:HTMLElement,name:string,head:HTMLElement=el,grip=true){
    items.set(el,name);
    if(grip){
      const dot=document.createElement("span");
      dot.className="moveGrip";dot.title="Drag to move · Double-click to reset";
      dot.setAttribute("aria-label","Move "+name);
      dot.tabIndex=0;
      dot.onkeydown=e=>{
        if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Home"].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const rect=el.getBoundingClientRect(),step=e.shiftKey?1:12;
        if(e.key==="Home"){delete layout[name];apply(el);arrange();}
        else layout[name]=position(el,{
          x:rect.left+(Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft"))*step,
          y:rect.top+(Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp"))*step,
        });
        persist();
      };
      head.prepend(dot);
    }
    head.classList.add("moveHead");
    el.addEventListener("pointerdown",()=>raise(el),{capture:true,signal});
    el.addEventListener("revealTool",()=>{
      if(windows.delete(el))windows.add(el);
      raise(el);
    },{signal});
    el.addEventListener("raiseTool",()=>raise(el),{signal});
    const interactive=(e:Event)=>(e.target as Element).closest("button,select,input,label,textarea,a");
    head.addEventListener("dblclick",e=>{
      if(interactive(e))return;
      if(windows.has(el)||el.matches(".objectTool,.drawingTool")){el.style.width="";el.style.height="";}
      delete layout[name];apply(el);arrange();alignMenu();persist();
    },{signal});
    head.addEventListener("pointerdown",e=>{
      if(e.button || interactive(e))return;
      const rect=el.getBoundingClientRect(),before=layout[name],id=e.pointerId;
      const peers=planPeers(root,el);
      const peer=el.matches(".targetFrame,.recipientFrame")?root.querySelector<HTMLElement>(
        el.classList.contains("targetFrame")?".recipientFrame:not([hidden])":".targetFrame:not([hidden])")?.getBoundingClientRect():undefined;
      let drag=false;
      e.preventDefault();head.setPointerCapture(id);
      const move=(m:PointerEvent)=>{
        if(m.pointerId!==id)return;
        const dx=m.clientX-e.clientX,dy=m.clientY-e.clientY;
        if(!drag&&Math.hypot(dx,dy)<3)return;
        drag=true;
        el.classList.add("movingTool");
        let x=rect.left+dx,y=rect.top+dy;
        if(peers&&!m.altKey){
          ({x,y}=snapPanel({x,y,w:rect.width,h:rect.height},peers,innerWidth,innerHeight));
        }else if(peer&&!m.altKey){
          const snap=(n:number,edges:number[])=>edges.find(v=>Math.abs(v-n)<8)??n;
          x=snap(x,[peer.left,peer.right-rect.width,peer.right+8,peer.left-rect.width-8]);
          y=snap(y,[peer.top,peer.bottom-rect.height,peer.bottom+6,peer.top-rect.height-6]);
        }
        layout[name]=position(el,{x,y});
      };
      function escape(key:KeyboardEvent){
        if(key.key!=="Escape")return;
        key.preventDefault();key.stopImmediatePropagation();end(e);
      }
      function end(m:PointerEvent){
        if(m.pointerId!==id)return;
        if(m.type==="pointerup")move(m);
        else if(before)layout[name]=before;
        else delete layout[name];
        head.removeEventListener("pointermove",move);
        head.removeEventListener("pointerup",end);
        head.removeEventListener("pointercancel",end);
        head.removeEventListener("lostpointercapture",end);
        window.removeEventListener("keydown",escape,true);
        el.classList.remove("movingTool");
        if(drag){
          apply(el);if(m.type!=="pointerup")arrange();alignMenu();persist();
          if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
            el.animate([{opacity:.88},{opacity:1}],{duration:115,easing:"ease-out"});
        }
      }
      if(peers)window.addEventListener("keydown",escape,{signal,capture:true});
      head.addEventListener("pointermove",move);
      head.addEventListener("pointerup",end);
      head.addEventListener("pointercancel",end);
      head.addEventListener("lostpointercapture",end);
    },{signal});
    apply(el);observer.observe(el);
  }
  const find=(s:string)=>root.querySelector<HTMLElement>(s)!;
  for(const name of ["group","meter","secondMeter","map","investigation","notebook"]){
    const el=find("."+name);
    if(!el)continue;
    bind(el,name,el.querySelector<HTMLElement>(".head")!);
    if(windows.has(el)||name==="group"||el.matches(".meter"))resizeHandles(el,name);
  }
  root.querySelectorAll<HTMLElement>(".extraPanel").forEach(el=>{
    bind(el,el.dataset.tool!,el.querySelector<HTMLElement>(".head")!);
    resizeHandles(el,el.dataset.tool!);
  });
  root.addEventListener("registerTool",event=>{
    const el=event.target as HTMLElement;
    windows.add(el);
    bind(el,el.dataset.tool!,el.querySelector<HTMLElement>(".head")!);
    resizeHandles(el,el.dataset.tool!);
  },{signal});
  const menuHead=document.createElement("div");
  menuHead.className="menuHead";menuHead.textContent="Settings";
  settings.prepend(menuHead);
  bind(settings,"settings",menuHead);
  bind(nav,"navigation");
  const timing=find(".timingEditor");
  if(timing)bind(timing,"layer timing",timing.querySelector<HTMLElement>(".head")!);
  const assignments=find(".assignmentTool");
  const notes=find(".planNotes");
  if(notes)bind(notes,"private notes",notes.querySelector<HTMLElement>(".head")!);
  if(assignments)bind(assignments,"assignments",assignments.querySelector<HTMLElement>(".head")!);
  const formation=find(".formationTool");
  if(formation)bind(formation,"formation",formation.querySelector<HTMLElement>(".head")!);
  const live=find(".liveCall");
  if(live)bind(live,"live plan");
  const steps=find(".stepTool");
  if(steps)bind(steps,"teaching steps",steps.querySelector<HTMLElement>(".head")!);
  const drawing=find(".drawingTool");
  if(drawing)bind(drawing,"drawing",drawing.querySelector<HTMLElement>(".head")!);
  const objects=find(".objectTool");
  if(objects){
    bind(objects,"objects",objects.querySelector<HTMLElement>(".head")!);
    resizeHandles(objects,"objects");
  }
  for(const name of ["mapTools","planTools"])bind(find("."+name),name);
  const rail=find(".studioRail"),library=find(".studioLibrary");
  if(rail)bind(rail,"planning tools");
  if(library)bind(library,"asset library",library.querySelector<HTMLElement>(".head")!);
  root.querySelectorAll<HTMLElement>(".unitCard").forEach((el,i)=>{
    const name=el.classList.contains("targetFrame")?"target frame":el.classList.contains("recipientFrame")?"target of target":"boss "+(i+1);
    bind(el,name,el.querySelector<HTMLElement>(".unitTop")!);
    if(el.matches(".subjectUnit,.group,.meter"))resizeHandles(el,name);
  });
  const stats=document.getElementById("stats")!;
  bind(stats,"timings",stats,false);
  const layers=find(".layerPanel");
  if(layers)bind(layers,"layers",layers.querySelector<HTMLElement>(".head")!);
  const timeline=find(".transport");
  timeline?.addEventListener("pointerdown",()=>raise(timeline),{signal,capture:true});
  window.addEventListener("resize",locate,{signal});
  signal.addEventListener("abort",()=>{observer.disconnect();stats.classList.remove("undocked","raised","moveHead");},{once:true});
  return {alignMenu,reset(){
    layout={};raised?.classList.remove("raised");raised=undefined;
    locate();persist();
  }};
}
