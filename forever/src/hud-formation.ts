import {Vector3,type Camera} from "three";
import {arrange,beginMove,spacingFactor,type Layout} from "./plan-formation.ts";
import type {Mark,Point} from "./plan-document.ts";
import {verticesOf} from "./plan-ink.ts";
import {lineLayout,type Line} from "./plan-alignment.ts";
import {planProjection} from "./plan-projection.ts";

const radians=Math.PI/180;
type Options={
  ground:(x:number,y:number,camera:Camera)=>Point|undefined;
  floor:(x:number,y:number)=>number|undefined;
  camera:()=>Camera|undefined;
  create:(layout:Layout,points:Point[])=>void;
  slots:()=>number[];
  changed:()=>void;
  refresh:()=>void;
};
export function formationTool(root:HTMLElement,canvas:HTMLCanvasElement,signal:AbortSignal,ops:Options){
  const panel=document.createElement("div"),preview=document.createElement("div");
  panel.className="formationTool smoke";
  preview.className="formationPreview";
  preview.innerHTML='<svg><path/></svg><button class="pivot" aria-label="Move center" title="Drag to move"></button><button class="aim" aria-label="Adjust direction and spread" title="Drag to rotate and spread · Shift locks spacing"></button>';
  panel.innerHTML=`
    <div class="head"><b></b><span class="push"></span><button class="close" aria-label="Cancel preview">×</button></div>
    <div class="arrangeMode">
      <button value="move">Free</button>
      <button value="row" title="Align east to west on the map">Row</button>
      <button value="column" title="Align north to south on the map">Column</button>
    </div>
    <div class="shapes">
      <button><svg viewBox="0 0 32 22"><path d="M4 11h24"/><circle cx="4" cy="11"/><circle cx="16" cy="11"/><circle cx="28" cy="11"/></svg>Line</button>
      <button><svg viewBox="0 0 32 22"><path d="M4 17A12 12 0 0 1 28 17"/><circle cx="4" cy="17"/><circle cx="16" cy="5"/><circle cx="28" cy="17"/></svg>Fan</button>
      <button><svg viewBox="0 0 32 22"><path d="M8 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0"/><circle cx="8" cy="11"/><circle cx="16" cy="3"/><circle cx="24" cy="11"/><circle cx="16" cy="19"/></svg>Circle</button>
    </div>
    <div class="dimensions">
      <label>Slots<input type="number" step="1" min="2" max="40" value="5"></label>
      <label>Gap (yd)<input type="number" step="0.1" min="0.5" max="100" value="5"></label>
      <label>Spread (%)<input type="number" step="1" min="10" max="500" value="100"></label>
      <label>Turn (°)<input type="number" step="1" min="-360" max="360" value="0"></label>
    </div>
    <div class="lineSpacing">
      <button>Even gaps</button>
      <label>Gap (yd)<input aria-label="Alignment gap in yards" type="number" placeholder="Auto" min="0.05" max="200" step="0.05"></label>
    </div>
    <small></small>
    <div class="formationFoot"><output></output><button class="apply"></button></div>`;
  panel.hidden=preview.hidden=true;
  root.append(preview,panel);
  const title=panel.querySelector("b")!,shapes=panel.querySelector<HTMLElement>(".shapes")!;
  const [count,gap,spread,turn]=panel.querySelectorAll("input");
  const apply=panel.querySelector<HTMLButtonElement>(".apply")!,note=panel.querySelector("small")!,size=panel.querySelector("output")!;
  const path=preview.querySelector("path")!,pivot=preview.querySelector<HTMLButtonElement>(".pivot")!,aim=preview.querySelector<HTMLButtonElement>(".aim")!;
  const dots:HTMLElement[]=[],vec=new Vector3();
  let layout:Layout="Line",center:Point|undefined,edge:Point|undefined,points:Point[]=[];
  let transform:{marks:Mark[];copies:Mark[];group:ReturnType<typeof beginMove>;radius:number;angle:number}|undefined;
  const replacements=new Map<Mark,Mark>();
  const modes=panel.querySelector<HTMLElement>(".arrangeMode")!,lineControls=panel.querySelector<HTMLElement>(".lineSpacing")!;
  const dimensions=panel.querySelector<HTMLElement>(".dimensions")!;
  const even=lineControls.querySelector("button")!,distance=lineControls.querySelector("input")!;
  let align:Line|undefined,linePoints:Point[]=[];
  const guideView=planProjection();
  let dragging:{id:number;x:number;y:number;cx:number;cy:number;mode:"center"|"angle"|"draw";moved:boolean}|undefined;
  let slots:number[]=[];
  let invalid=false;

  function project(p:Point,cam:Camera){
    vec.fromArray(p).project(cam);
    if(Math.abs(vec.z)>1)return;
    return {x:(1+vec.x)*innerWidth/2,y:(1-vec.y)*innerHeight/2};
  }
  function draw(cam:Camera){
    if(panel.hidden)return;
    if(align&&transform){
      // Re-project only after an edit, viewport change, or camera motion.
      if(guideView.unchanged(cam,0,innerWidth,innerHeight,devicePixelRatio))return;
      let line="",prior=false;
      for(const point of linePoints){
        const p=project(point,cam);
        if(p)line+=(prior?"L":"M")+p.x+" "+p.y;
        prior=!!p;
      }
      for(const [mark,copy] of replacements){
        const a=project(mark.point,cam),b=project(copy.point,cam);
        if(!a||!b||Math.hypot(a.x-b.x,a.y-b.y)<3)continue;
        line+="M"+a.x+" "+a.y+"h-3a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M"+a.x+" "+a.y+"L"+b.x+" "+b.y;
      }
      path.setAttribute("d",line);
      return;
    }
    function put(node:HTMLElement,p:Point|undefined){
      const xy=p&&project(p,cam);
      node.hidden=!xy;
      if(xy)node.style.transform="translate("+xy.x+"px,"+xy.y+"px) translate(-50%,-50%)";
      return xy;
    }
    const a=put(pivot,center),b=put(aim,edge);
    let line=a&&b?"M"+a.x+" "+a.y+"L"+b.x+" "+b.y:"";
    let move=true;
    for(let i=0;i<dots.length;i++){
      const xy=put(dots[i],points[i]);
      if(xy)line+=(move?"M":"L")+xy.x+" "+xy.y;
      move=!xy;
    }
    if(layout==="Circle"&&points.length&&points.every((_,i)=>!dots[i].hidden))line+="Z";
    path.setAttribute("d",line);
  }
  function update(offFloor=false){
    guideView.invalidate();
    preview.classList.toggle("lineGuide",!!align);
    const t=transform,n=count.valueAsNumber,yd=gap.valueAsNumber,scale=spread.valueAsNumber/100;
    modes.hidden=!t||t.marks.length<2;
    lineControls.hidden=!align;dimensions.hidden=!!align;
    for(const b of modes.querySelectorAll("button"))b.setAttribute("aria-pressed",String((align??"move")===b.value));
    if(t&&align){
      aim.hidden=pivot.hidden=true;
      for(const dot of dots)dot.hidden=true;
      replacements.clear();
      const uniform=even.getAttribute("aria-pressed")==="true";
      distance.parentElement!.hidden=!uniform;
      const value=!uniform?"keep":distance.value===""?"even":distance.valueAsNumber;
      const layout=(!uniform||distance.validity.valid)&&lineLayout(t.marks,align,value,ops.floor);
      if(layout){
        t.copies=layout.copies;
        t.marks.forEach((m,i)=>replacements.set(m,t.copies[i]));
      }
      linePoints=layout?layout.linePoints:[];
      invalid=apply.disabled=!layout;
      const overlap=layout&&layout.minimum<.05;
      note.classList.toggle("invalid",invalid||!!overlap);
      const direction=align==="row"?"East–west row. ":"North–south column. ";
      note.textContent=!layout?uniform&&!distance.validity.valid?"Use a gap of 0.05–200 yd.":"Part of the selection is off the floor.":
        overlap?"Positions overlap. Use Even gaps to separate them.":
        direction+(typeof value==="number"?"Centered on the selection.":layout.turning?
          "Uses the original line’s span.":layout.stacked?"Stacked positions start 5 yd apart.":
          uniform?"Auto preserves the span along this axis.":"Keeps spacing along this axis.");
      size.textContent=layout?(+layout.minimum.toFixed(2)+" yd "+(uniform?"gap":"minimum")):"";
      ops.refresh();return;
    }
    const valid=(input:HTMLInputElement)=>input.value!==""&&input.validity.valid;
    const ready=valid(turn)&&(t?valid(spread):valid(count)&&valid(gap));
    const radius=ready?t?t.radius*scale:yd/spacingFactor(layout,n):0;
    const angle=(t?.angle??0)-turn.valueAsNumber*radians;
    points=[];edge=undefined;replacements.clear();
    let ok=false;
    if(center&&ready&&!offFloor){
      const [x,y,z]=center;
      const ex=x+radius*Math.cos(angle),ey=y+radius*Math.sin(angle);
      edge=[ex,ey,ops.floor(ex,ey)??z];
      if(t){
        ok=t.group.move(x-t.group.cx,y-t.group.cy,angle-t.angle,scale);
        if(ok)t.marks.forEach((m,i)=>replacements.set(m,t.copies[i]));
      }else{
        points=arrange(layout,n,yd,center,angle,ops.floor)??[];
        ok=points.length===n;
      }
    }
    while(dots.length<points.length){
      const dot=document.createElement("span");dot.textContent=String(slots[dots.length]);dots.push(dot);preview.append(dot);
    }
    invalid=apply.disabled=!ok;
    preview.classList.toggle("invalid",invalid);
    note.classList.toggle("invalid",invalid);
    note.textContent=!ready?"Check the values above.":!center||offFloor?"Choose a center on the floor.":
      !ok?"Part of the layout is off the floor. Move closer or reduce the spread.":
      "Click to place the center. Drag the diamond to turn and spread. Hold Shift to keep spacing.";
    size.textContent=ok?(t?t.marks.length+" items":(layout==="Line"?"Width ":"Radius ")+(radius*(layout==="Line"?2:1)).toFixed(1)+" yd"):"";
    ops.refresh();
  }
  function choose(shape:Layout){
    layout=shape;
    for(const b of shapes.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.textContent===shape));
    update();
  }
  function close(){
    if(panel.hidden)return;
    panel.hidden=preview.hidden=true;
    root.classList.remove("forming");
    replacements.clear();transform=undefined;center=edge=undefined;points=[];align=undefined;linePoints=[];
    ops.refresh();
  }
  function open(marks?:Mark[],label="Transform layer"){
    const cam=ops.camera();
    if(!cam)return;
    close();
    slots=ops.slots();
    for(let i=0;i<dots.length;i++)dots[i].textContent=String(slots[i]);
    if(marks){
      const copies=marks.map(m=>({...m})),group=beginMove(copies,ops.floor);
      const {cx,cy}=group;
      const vertices=copies.flatMap(verticesOf);
      const radius=vertices.reduce((r,[x,y])=>Math.max(r,Math.hypot(x-cx,y-cy)),2);
      center=[cx,cy,ops.floor(cx,cy)??vertices[0][2]];
      transform={copies,group,marks,radius,angle:-Math.PI/2};
      distance.value="";even.setAttribute("aria-pressed","false");
    }else center=ops.ground(innerWidth/2,innerHeight/2,cam);
    panel.hidden=preview.hidden=false;
    root.classList.add("forming");
    shapes.hidden=count.parentElement!.hidden=gap.parentElement!.hidden=!!marks;
    spread.parentElement!.hidden=!marks;
    spread.value="100";turn.value=marks?"0":layout==="Line"?"90":"0";
    title.textContent=marks?label:"New formation";
    apply.textContent=marks?"Apply":"Place formation";
    panel.dispatchEvent(new Event("revealTool"));
    choose(layout);
  }
  function commit(){
    if(invalid||panel.hidden)return;
    if(transform){
      const {marks,copies}=transform;
      marks.forEach((m,i)=>{m.point=copies[i].point;m.to=copies[i].to;m.shape=copies[i].shape;});
      close();ops.changed();
    }else{
      const positions=points;
      close();ops.create(layout,positions);
    }
  }
  apply.onclick=commit;
  for(const b of modes.querySelectorAll("button"))b.onclick=()=>{
    if(!transform)return;
    align=b.value==="row"||b.value==="column"?b.value:undefined;
    if(!align){
      transform.copies=transform.marks.map(m=>({...m}));
      transform.group=beginMove(transform.copies,ops.floor);
    }
    update();
  };
  even.onclick=()=>{even.setAttribute("aria-pressed",String(even.getAttribute("aria-pressed")!=="true"));update();};
  panel.querySelector<HTMLButtonElement>(".close")!.onclick=close;
  for(const b of shapes.querySelectorAll("button"))b.onclick=()=>{
    turn.value=b.textContent==="Line"?"90":"0";
    choose(b.textContent as Layout);
  };
  panel.oninput=()=>update();
  panel.onkeydown=e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement){e.preventDefault();commit();}};
  const capture={signal,capture:true};
  window.addEventListener("keydown",e=>{
    if(panel.hidden||e.key!=="Escape")return;
    e.stopImmediatePropagation();e.preventDefault();close();
  },capture);
  window.addEventListener("pointerdown",e=>{
    if(panel.hidden||align||e.button||dragging||root.matches(".clean,.presenting"))return;
    const target=e.target as HTMLElement,cam=ops.camera();
    if(!cam||target!==canvas&&target!==pivot&&target!==aim&&!target.matches(".tactical"))return;
    e.stopImmediatePropagation();e.preventDefault();
    target.setPointerCapture(e.pointerId);
    const mode=target===pivot?"center":target===aim?"angle":"draw";
    const anchor=mode==="center"?center:mode==="angle"?edge:undefined;
    const screen=anchor&&project(anchor,cam);
    dragging={id:e.pointerId,x:e.clientX,y:e.clientY,cx:screen?.x??e.clientX,cy:screen?.y??e.clientY,mode,moved:false};
    if(mode==="draw"){
      center=ops.ground(e.clientX,e.clientY,cam);update();
    }
  },capture);
  function drag(e:PointerEvent){
    const d=dragging,cam=ops.camera();
    if(!d||e.pointerId!==d.id)return;
    e.stopImmediatePropagation();
    if(!cam||panel.hidden)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved&&Math.hypot(dx,dy)<(d.mode==="draw"?5:3))return;
    d.moved=true;
    const p=ops.ground(d.cx+dx,d.cy+dy,cam);
    if(!p){update(true);return;}
    if(d.mode==="center")center=p;
    else if(center){
      const x=p[0]-center[0],y=p[1]-center[1],radius=Math.hypot(x,y);
      const degrees=((transform?.angle??0)-Math.atan2(y,x))/radians;
      turn.value=String(Math.round((degrees+540)%360-180));
      if(!e.shiftKey){
        if(transform)spread.value=String(Math.min(500,Math.max(10,Math.round(radius*100/transform.radius))));
        else if(count.validity.valid&&count.value)gap.value=Math.min(100,Math.max(.5,radius*spacingFactor(layout,count.valueAsNumber))).toFixed(1);
      }
    }
    update();
  }
  window.addEventListener("pointermove",drag,capture);
  window.addEventListener("pointerup",e=>{
    if(e.pointerId!==dragging?.id)return;
    drag(e);dragging=undefined;
  },capture);
  function cancel(e:PointerEvent){
    if(e.pointerId!==dragging?.id)return;
    dragging=undefined;close();
  }
  window.addEventListener("lostpointercapture",cancel,capture);
  window.addEventListener("pointercancel",cancel,capture);
  return {open,close,draw,replacements,visible:()=>!panel.hidden};
}
