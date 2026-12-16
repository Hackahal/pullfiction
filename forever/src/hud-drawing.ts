import type {Camera} from "three";
import {validShape,type DrawingStyle,type Shape,type Mark,type Point} from "./plan-document.ts";
import {bendPoint,boxCorners,boxOutline,insertPoint,resizeStroke,snapDirection,arcArea,distance,drawingMeasure,heading,inks,makeDrawing,polar,reach,toolOf,verticesOf,type Drawing,type Floor} from "./plan-ink.ts";
import {styleMarks} from "./plan-style.ts";
import {inkStyle} from "./hud-ink-style.ts";
import {projection,type inkRenderer} from "./hud-ink.ts";

const actions:Record<Drawing,[string,string]>={
  arrow:["Arrow","M4 20L20 4 M8 4H20V16"],
  ring:["Ring","M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 12h9"],
  cone:["Cone","M3 5L21 12L3 19Q0 12 3 5Z"],
  route:["Route","M3 18H14Q21 18 21 12T14 6H5 M9 2L5 6L9 10"],
  area:["Area","M3 7L13 3L21 10L16 21L3 17Z M4 13L12 5 M6 18L18 6 M11 20L20 11"],
  freehand:["Freehand","M3 18Q10 1 10 6T9 17Q10 19 14 12T16 15Q15 20 21 14"]
};
type Ops={
  ground:(x:number,y:number,camera:Camera)=>Point|undefined;
  floor:Floor;camera:()=>Camera|undefined;
  begin:()=>boolean;create:(mark:Mark)=>void;changed:()=>void;refresh:()=>void;preview:()=>void;
  toolChanged:(kind?:Drawing,rectangle?:boolean,primitive?:Shape["primitive"])=>void;
};
type Drag={id:number;x:number;y:number;moved:boolean;index?:number;edge?:number;finish?:boolean;cx:number;cy:number};
const linear=(tool:Drawing)=>tool==="route"||tool==="arrow";
const multi=(tool:Drawing)=>tool==="area"||linear(tool);
const sized=(tool:Drawing)=>tool==="ring"||tool==="arrow"||tool==="cone";
export function drawingTool(root:HTMLElement,canvas:HTMLCanvasElement,signal:AbortSignal,ink:ReturnType<typeof inkRenderer>,ops:Ops){
  const panel=document.createElement("section"),grips=document.createElement("div");
  panel.className="drawingTool smoke";grips.className="drawingGrips";
  panel.hidden=grips.hidden=true;
  panel.innerHTML=`
    <div class="head"><b>Draw</b><span class="push"></span><button class="repeatInk" aria-pressed="false" aria-keyshortcuts="Q" title="Keep this tool active after placing a drawing · Q">Repeat</button><button class="close" aria-label="Close drawing tools">×</button></div>
    <div class="drawingChoices"></div>
    <div class="inkControls"><div class="inkColors"></div><output></output></div>
    <div class="inkMeasures"><label><span>Length</span><input type="number" step="any" min=".1" max="1000" placeholder="Drag" aria-label="Distance in yards"></label>
    <label>Angle (°)<input type="number" step="1" min="5" max="355" value="90" aria-label="Cone angle"></label>
    <label>Inner (yd)<input type="number" step="any" min="0" max="1000" placeholder="0" aria-label="Inner radius in yards" title="Leave the center clear to draw an arc"></label></div>
    <small></small>
    <div class="inkFinish"><button class="back">Remove last</button><button class="finish">Finish</button></div>`;
  const readout=document.createElement("div");
  readout.className="inkReadout";readout.hidden=true;
  root.append(grips,panel,readout);
  const title=panel.querySelector("b")!,measure=panel.querySelector("output")!,hint=panel.querySelector("small")!;
  const [length,angle,inner]=panel.querySelectorAll("input");
  const controls=panel.querySelector<HTMLElement>(".inkControls")!,palette=panel.querySelector<HTMLElement>(".inkColors")!;
  const choices=panel.querySelector<HTMLElement>(".drawingChoices")!,finishLine=panel.querySelector<HTMLElement>(".inkFinish")!;
  const back=panel.querySelector<HTMLButtonElement>(".back")!,finish=panel.querySelector<HTMLButtonElement>(".finish")!;
  const repeat=panel.querySelector<HTMLButtonElement>(".repeatInk")!;
  repeat.onclick=()=>repeat.setAttribute("aria-pressed",String(repeat.getAttribute("aria-pressed")!=="true"));
  const preview=ink.path(),project=projection(),handles:HTMLButtonElement[]=[],splits:HTMLButtonElement[]=[];
  let chosen=-1,fromCenter=false,constrain=false;
  const defaults=new Map<Drawing,DrawingStyle>();
  let rectangle=false,primitive:Shape["primitive"],foreground:string|undefined;
  let selected:Mark|undefined,kind:Drawing|undefined,style:DrawingStyle={},drag:Drag|undefined;
  let batch:Mark[]=[];
  const showStyle=inkStyle(panel,changeStyle);
  function changeStyle(change:DrawingStyle){
    if(selected||batch.length){
      styleMarks(selected?[selected]:batch,change);
      ops.changed();return;
    }
    if(!kind)return;
    if(change.color)delete style.ink;
    if(change.ink)delete style.color;
    Object.assign(style,change);defaults.set(kind,style);paint();update();
  }
  let points:Point[]=[],draft:Mark|undefined,hover:Point|undefined,editPreview:Mark|undefined;
  let visible=false,unsupported=false,lock=false,valid=true;
  const arrow=root.querySelector<HTMLButtonElement>(".planTools .arrow")!,open=root.querySelector<HTMLButtonElement>(".planTools .moreDraw")!;
  const elevated=()=>panel.dispatchEvent(new Event("revealTool"));
  const stylePanel=panel.querySelector("details")!;
  stylePanel.ontoggle=()=>{
    if(stylePanel.open)panel.classList.toggle("flipStyle",panel.getBoundingClientRect().bottom+stylePanel.offsetHeight>innerHeight-8);
  };
  function showReadout(e:PointerEvent){
    const invalid=hint.classList.contains("invalid");
    const text=invalid?hint.textContent:editPreview?drawingMeasure(editPreview):draft?drawingMeasure(draft):
      points.length?(kind==="area"&&!rectangle?"Click to add corners":kind==="route"?"Click to add waypoints":"Choose endpoint"):"";
    if(!text){readout.hidden=true;return;}
    readout.textContent=text;readout.classList.toggle("invalid",invalid);
    readout.hidden=false;
    readout.style.left=Math.max(8,Math.min(innerWidth-(invalid?242:156),e.clientX+17))+"px";
    readout.style.top=(e.clientY<105?e.clientY+22:e.clientY-45)+"px";
  }
  let pending:PointerEvent|undefined,request=0;
  function stopMove(){
    cancelAnimationFrame(request);request=0;pending=undefined;readout.hidden=true;
  }
  signal.addEventListener("abort",stopMove,{once:true});
  function reset(){
    stopMove();
    panel.hidden=grips.hidden=true;preview.hide();root.classList.remove("drawing");
    chosen=-1;fromCenter=constrain=false;drag=undefined;selected=draft=editPreview=kind=hover=undefined;points=[];batch=[];unsupported=lock=false;
    arrow.setAttribute("aria-pressed","false");open.setAttribute("aria-pressed","false");
  }
  function apply(m:Mark){
    if(!selected)return;
    Object.assign(selected,m);ops.changed();
  }
  function format(m:Mark){
    const t=toolOf(m)!;
    title.textContent=actions[t][0];
    measure.textContent=drawingMeasure(m);
    if(ink.sample(m).gap){hint.textContent="Floor data missing · gaps are left open.";hint.className="invalid";}
  }
  function paint(){
    const working=!!kind&&!selected;
    root.classList.toggle("drawing",working);
    arrow.setAttribute("aria-pressed",String(working&&kind==="arrow"));
    open.setAttribute("aria-pressed",String(!panel.hidden));
    controls.hidden=!kind&&!batch.length;choices.hidden=!!selected||!!batch.length;repeat.hidden=!working;
    for(const b of choices.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.tool===kind));
    const color=showStyle(selected?[selected]:batch,kind,style);
    for(const b of palette.querySelectorAll("button"))b.setAttribute("aria-pressed",String(inks[b.dataset.ink as keyof typeof inks]===color));
    length.parentElement!.hidden=!kind||!sized(kind);
    length.parentElement!.querySelector("span")!.textContent=kind==="ring"?"Radius (yd)":"Length (yd)";
    angle.parentElement!.hidden=kind!=="cone";
    inner.parentElement!.hidden=kind!=="cone"||!!selected;
    length.parentElement!.parentElement!.hidden=!kind||!sized(kind);
    finishLine.hidden=!working||!multi(kind!);
    title.textContent=selected?actions[kind!][0]:kind?"Draw "+actions[kind][0].toLowerCase():"Drawing tools";
    hint.className="";measure.textContent="";
    hint.textContent=!kind?"Choose a tool, then draw on the ground.":selected?
      (kind==="freehand"?"Drag the stroke to move it.":multi(kind)?"Drag a midpoint to add a point. Select a point and press Delete to remove it.":kind==="cone"?"Drag the diamond for angle, the round tip for direction and reach.":"Drag a grip to resize. Drag the outline to move.") :
      multi(kind)?"Click to add points. Enter finishes. Escape cancels.":kind==="freehand"?"Drag on the ground to draw. Escape cancels.":"Drag on the ground or click the start and end. Escape cancels.";
    if(selected)format(selected);
    if(batch.length){
      title.textContent="Properties";
      measure.textContent=batch.length+" selected";
      hint.textContent=batch.some(toolOf)?"Stroke applies to paths. Fill applies to closed shapes.":"Color applies to labels and marker outlines.";
    }
  }
  function focus(m?:Mark,marks:Mark[]=[]){
    reset();
    if(marks.length){
      batch=marks.filter(x=>!x.token||toolOf(x));
      if(batch.length){panel.hidden=false;paint();}
      return;
    }
    if(!m||!toolOf(m))return;
    panel.hidden=false;selected=m;kind=toolOf(m);primitive=m.shape?.primitive;rectangle=!!primitive||boxOutline(m);
    angle.value=String(m.shape?.angle??90);length.value=String(+reach(m).toFixed(2));
    paint();
  }
  function start(tool?:Drawing,box=false,shape?:Shape["primitive"]){
    if(!ops.begin())return;
    reset();panel.hidden=false;kind=tool;rectangle=box;primitive=shape;
    ops.toolChanged(tool,box,shape);
    length.value="";angle.value="90";inner.value="";
    style={roughness:1,stroke:2,...(tool&&multi(tool)||tool==="freehand"?{curved:true}:{}),
      ...(tool==="area"||tool==="ring"?{fill:"clear"}:{}),...(tool==="route"?{head:false}:{}),
      ink:tool==="area"||tool==="cone"?"coral":"mint",...tool&&defaults.get(tool)};
    if(foreground){delete style.ink;style.color=foreground;}
    paint();elevated();update();
  }
  function close(){reset();stylePanel.open=false;ops.toolChanged();repeat.setAttribute("aria-pressed","false");ops.refresh();}
  function make(vertices:Point[]){
    if(!kind)return;
    const mark=kind==="cone"&&inner.valueAsNumber>0&&vertices.length>=2?
      arcArea(vertices[0],vertices[1],angle.valueAsNumber,inner.valueAsNumber,ops.floor):
      makeDrawing(kind,vertices,angle.valueAsNumber);
    if(!mark)return;
    if(rectangle&&primitive&&mark.shape)mark.shape.primitive=primitive;
    mark.note="";
    return Object.assign(mark,style);
  }
  function candidate(){
    const p=points.slice();
    if(rectangle&&hover&&p.length){
      return boxCorners(p[0],hover,ops.floor,constrain,fromCenter)??[];
    }
    if(kind==="ring"&&hover&&p.length&&!lock&&!fromCenter){
      const a=p[0],dx=hover[0]-a[0],dy=hover[1]-a[1],radius=Math.max(Math.abs(dx),Math.abs(dy))/2;
      const x=a[0]+(dx<0?-radius:radius),y=a[1]+(dy<0?-radius:radius),z=ops.floor(x,y);
      return z===undefined?[]:[[x,y,z] as Point,[x+radius,y,z] as Point];
    }
    if(hover&&p.length&&distance(p.at(-1)!,hover)>.05&&p.length<256)p.push(hover);
    if(kind&&sized(kind)&&p.length===2&&lock){
      const tip=polar(p[0],heading(p[0],p[1]),length.valueAsNumber,ops.floor);
      if(!tip)return [];
      p[1]=tip;
    }
    return p;
  }
  function update(){
    if(!kind||selected){ops.refresh();return;}
    const v=candidate();
    valid=!unsupported&&(!lock||length.value!==""&&length.validity.valid)&&(kind!=="cone"||angle.value!==""&&angle.validity.valid&&inner.validity.valid);
    draft=valid?make(v):undefined;
    if(kind==="cone"&&inner.valueAsNumber>0&&v.length>=2&&!draft)valid=false;
    finish.disabled=!make(points);back.disabled=!points.length;
    measure.textContent=draft?drawingMeasure(draft):points.length?points.length+" points":kind==="area"&&!rectangle?"Click to add corners":"";
    const gap=draft&&ink.sample(draft).gap;
    const badArea=kind==="area"&&v.length>=3&&!draft;
    if(rectangle){finishLine.hidden=true;title.textContent=primitive==="diamond"?"Diamond":primitive==="ellipse"?"Ellipse":"Rectangle";if(badArea)valid=false;}
    if(!draft&&v.length>=2&&valid&&kind==="area")draft={point:v[0],shape:{kind:"freehand",points:v.slice(1)},start:0,end:0,note:"",...style};
    hint.className=!valid||gap||badArea?"invalid":"";
    hint.textContent=!valid?unsupported?"No floor here. Choose a supported point.":"Check the measurement.":
      gap?"Floor data missing · gaps are left open.":badArea?"Keep the area boundary from crossing itself.":rectangle?"Drag between corners. Shift locks proportions. Alt draws from the center.":
      kind==="cone"&&inner.valueAsNumber>0?"Draw an arc from its center. The outer radius must exceed the inner radius.":
      kind==="area"?"Click the first point or press Enter to close the area.":multi(kind)?"Drag or click to add points. Double-click or Enter finishes.":kind==="freehand"?"Drag on the ground to draw. Escape cancels.":
      points.length?"Choose the endpoint. Escape cancels.":"Drag on the ground or click the start and end.";
    ops.preview();
  }
  function place(mark:Mark){
    const tool=kind,keep=repeat.getAttribute("aria-pressed")==="true";
    const exact=lock?length.value:"",degrees=angle.value,hole=inner.value;
    reset();ops.create(mark);
    if(keep){
      (document.activeElement as HTMLElement)?.blur();
      start(tool,rectangle,primitive);
      length.value=exact;lock=!!exact;angle.value=degrees;inner.value=hole;paint();update();
    }
  }
  function closePath(){
    if(kind==="area"){complete();return;}
    if(kind!=="route"||points.length<3)return;
    const mark=makeDrawing("area",points);
    if(mark)place({...mark,fill:"clear",...style,note:""});
    else{hint.className="invalid";hint.textContent="Keep the area boundary from crossing itself.";}
  }
  function complete(){
    const mark=make(points);
    if(mark)place(mark);
  }
  function pop(){points.pop();hover=undefined;unsupported=false;update();}
  for(const [key,[name,d]] of Object.entries(actions)){
    const b=document.createElement("button");b.dataset.tool=key;b.setAttribute("aria-label","Draw "+name.toLowerCase());
    b.innerHTML='<svg viewBox="0 0 24 24"><path d="'+d+'"/></svg>'+name;
    b.onclick=()=>start(key as Drawing);choices.append(b);
  }
  for(const [key,color] of Object.entries(inks)){
    const b=document.createElement("button");b.dataset.ink=key;
    b.setAttribute("aria-label","Ink "+key);b.title=key;b.style.setProperty("--tone",color);
    b.onclick=()=>changeStyle({ink:key as Mark["ink"]});
    palette.append(b);
  }
  arrow.onclick=()=>start("arrow");
  open.onclick=()=>{if(!panel.hidden&&!selected&&!batch.length)close();else start();};
  panel.querySelector<HTMLButtonElement>(".close")!.onclick=close;
  finish.onclick=complete;back.onclick=pop;
  length.oninput=()=>{lock=length.value!=="";if(!selected)update();};
  inner.oninput=angle.oninput=()=>{if(!selected)update();};
  for(const field of [angle,length]){
    field.onkeydown=e=>{
      if(e.key==="Enter"){e.preventDefault();field.blur();}
      if(e.key==="Escape"&&selected){field.value=String(field===angle?selected.shape?.angle:+reach(selected).toFixed(2));field.blur();}
    };
    field.onchange=()=>{
      if(!selected||!kind)return;
      if(!field.validity.valid||field.value===""){focus(selected);ops.refresh();return;}
      if(field===angle&&selected.shape)apply({...selected,shape:{...selected.shape,angle:angle.valueAsNumber}});
      else if(kind==="ring")apply({...selected,radius:length.valueAsNumber});
      else{
        const tip=polar(selected.point,heading(selected.point,verticesOf(selected)[1]),length.valueAsNumber,ops.floor);
        if(tip)apply({...selected,...(selected.to?{to:tip}:{shape:{...selected.shape!,points:[tip]}})});
        else {length.value=String(+reach(selected).toFixed(2));hint.className="invalid";hint.textContent="No floor at that distance. Length unchanged.";}
      }
    };
  }
  function remove(index:number){
    if(!selected||!kind||!multi(kind))return;
    if(kind==="arrow"||selected.shape?.primitive)return;
    const p=verticesOf(selected);p.splice(index,1);
    const next=make(p);
    if(next)apply({...selected,point:next.point,shape:next.shape,to:next.to});
    else{hint.className="invalid";hint.textContent="That point is needed to keep the shape valid.";}
  }
  function handle(index:number){
    const b=document.createElement("button");
    b.dataset.index=String(index);b.title="Drag to reshape";
    if(index===0)b.onclick=()=>{if(!selected&&!rectangle)closePath();};
    b.oncontextmenu=e=>{e.preventDefault();remove(index);};
    b.onkeydown=e=>{
      if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();e.stopPropagation();remove(index);}
    };
    grips.append(b);handles.push(b);return b;
  }
  function anchors(m:Mark):(Point|undefined)[]{
    if(m.shape?.kind==="freehand"){
      const v=verticesOf(m),x=v.map(p=>p[0]),y=v.map(p=>p[1]);
      const a=Math.min(...x),b=Math.min(...y),u=Math.max(...x),w=Math.max(...y);
      return boxCorners([a,b,0],[Math.max(a+.1,u),Math.max(b+.1,w),0],ops.floor)??[];
    }
    if(kind==="ring")return [m.point,polar(m.point,-Math.PI/2,m.radius!,ops.floor)];
    const p=verticesOf(m);
    if(kind==="cone")p.push(polar(m.point,heading(m.point,p[1])+m.shape!.angle!*Math.PI/360,reach(m),ops.floor)!);
    return p;
  }
  function splitGrip(edge:number){
    const b=document.createElement("button");
    b.className="insertGrip";b.dataset.edge=String(edge);
    b.title="Drag to add a point";
    b.setAttribute("aria-label","Insert point after "+(edge+1));
    b.onkeydown=e=>{
      if(!selected||(e.key!=="Enter"&&e.key!==" "))return;
      e.stopPropagation();e.preventDefault();
      const p=midpoints[edge],next=p&&insertPoint(selected,edge,p);
      if(next)apply(next);
    };
    b.oncontextmenu=e=>e.preventDefault();
    grips.append(b);splits.push(b);return b;
  }
  let midpoints:(Point|undefined)[]=[],source:Mark|undefined;
  function drawSplits(m:Mark|undefined,cam:Camera){
    if(m&&!m.shape?.primitive&&(m.shape?.kind==="area"||m.shape?.kind==="route"||m.to&&!m.radius)&&
        (m.shape?.points.length??1)<255){
      if(!source||source.point!==m.point||source.shape!==m.shape||source.to!==m.to||source.curved!==m.curved){
        const v=verticesOf(m),closed=m.shape?.kind==="area",curve=m.curved&&(v.length>2||m.to&&m.replay!=="facing")&&!boxOutline(m);
        midpoints=v.slice(closed?0:1).map((_,i)=>{
          const a=v[i],b=v[(i+1)%v.length];
          const [x,y]=curve?bendPoint(v,i,.5,closed):[(a[0]+b[0])/2,(a[1]+b[1])/2];
          const z=ops.floor(x,y);
          return z===undefined?undefined:[x,y,z];
        });
        source={...m};
      }
    }else{source=undefined;midpoints=[];}
    for(let i=0;i<Math.max(midpoints.length,splits.length);i++){
      const b=splits[i]??splitGrip(i),p=midpoints[i],xy=p&&project(p,cam);
      if(!p){b.hidden=true;continue;}
      const a=m&&(i?m.shape!.points[i-1]:m.point),end=m&&(m.to??m.shape!.points[i]??m.point);
      const left=a&&project(a,cam),right=end&&project(end,cam);
      b.hidden=!xy||!left||!right||Math.min(Math.hypot(xy.x-left.x,xy.y-left.y),Math.hypot(xy.x-right.x,xy.y-right.y))<22;
      if(xy&&!b.hidden)b.style.transform="translate("+xy.x+"px,"+xy.y+"px) translate(-50%,-50%)";
    }
  }
  function draw(cam:Camera,show:boolean){
    visible=show;
    if(panel.hidden)return;
    if(draft)preview.draw(draft);else preview.hide();
    const m=editPreview??selected;
    const nodes=m&&visible?anchors(m):selected?[]:points;
    grips.hidden=!nodes.length;
    // Keep the captured grip mounted until pointerup, including in a WebView.
    if(!drag)drawSplits(visible?selected:undefined,cam);
    grips.classList.toggle("editingPoint",!!drag);
    for(let i=0;i<Math.max(nodes.length,handles.length);i++){
      const b=handles[i]??handle(i),p=nodes[i],xy=p&&project(p,cam);
      b.hidden=!xy;
      if(!xy)continue;
      const closeArea=i===0&&!selected&&(kind==="area"||kind==="route"&&points.length>=3)&&!rectangle&&!finish.disabled;
      b.disabled=!selected&&!closeArea;
      b.classList.toggle("closeArea",closeArea);
      b.title=closeArea?"Close area":rectangle||kind==="freehand"?"Resize · Shift to lock proportions · Alt from center":kind==="cone"&&i===2?"Drag to adjust angle":kind==="ring"&&i===1?"Drag to adjust radius":multi(kind!)?"Drag to reshape · Right-click to remove":"Drag to reshape";
      b.setAttribute("aria-label",closeArea?"Close area":kind==="cone"&&i===2?"Adjust cone angle":kind==="ring"&&i===1?"Adjust radius":"Drawing point "+(i+1));
      b.classList.toggle("resizeGrip",rectangle||kind==="freehand");
      b.classList.toggle("chosenPoint",!!selected&&chosen===i);
      b.classList.toggle("angleGrip",kind==="cone"&&i===2);
      b.style.transform="translate("+xy.x+"px,"+xy.y+"px) translate(-50%,-50%)";
    }
  }
  function editVertex(index:number,p:Point,e:PointerEvent){
    const m=selected!;
    if(rectangle||kind==="freehand"){
      const next=resizeStroke(m,anchors(m) as Point[],index,p,ops.floor,e.shiftKey,e.altKey);
      return next&&validShape(next)?next:undefined;
    }
    if(kind==="ring"){
      const radius=distance(m.point,p);
      return index===0?{...m,point:p}:radius>=.1&&radius<=1000?{...m,radius}:undefined;
    }
    if(kind==="cone"&&index===2){
      const delta=heading(m.point,p)-heading(m.point,m.shape!.points[0]);
      const degrees=Math.round(Math.acos(Math.cos(delta))*360/Math.PI);
      return {...m,shape:{...m.shape!,angle:Math.min(355,Math.max(5,degrees))}};
    }
    const v=verticesOf(m);
    if(e.shiftKey&&v.length>1){
      const q=snapDirection(v[index?index-1:1],p,ops.floor);
      if(!q)return;
      p=q;
    }
    v[index]=p;
    const next=m.to?{...m,point:v[0],to:v[1]}:{...m,point:v[0],shape:{...m.shape!,points:v.slice(1)}};
    if(validShape(next)&&v.every((q,i)=>!i||distance(q,v[i-1])>.05))return next;
  }
  const capture={signal,capture:true};
  const surface=(el:HTMLElement)=>el===canvas||el.matches(".tactical");
  window.addEventListener("pointerdown",e=>{
    if(panel.hidden||!kind||drag||e.button||root.matches(".clean,.presenting"))return;
    const target=e.target as HTMLElement,cam=ops.camera();
    if(!cam)return;
    const grip=selected&&grips.contains(target);
    const edge=grip&&target.dataset.edge!==undefined?Number(target.dataset.edge):undefined;
    const index=edge!==undefined?edge+1:grip&&target.dataset.index!==undefined?Number(target.dataset.index):undefined;
    if(selected?index===undefined:!surface(target))return;
    stopMove();stylePanel.open=false;
    e.stopImmediatePropagation();e.preventDefault();target.setPointerCapture(e.pointerId);
    const anchor=edge!==undefined?midpoints[edge]:index!==undefined&&selected?anchors(selected)[index]:undefined;
    const screen=anchor&&project(anchor,cam);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,index,edge,cx:screen?.x??e.clientX,cy:screen?.y??e.clientY};
    if(selected){
      chosen=!primitive&&edge===undefined&&multi(kind)&&kind!=="arrow"?index!:-1;
      ops.preview();return;
    }
    hover=undefined;
    let p=ops.ground(e.clientX,e.clientY,cam);unsupported=!p;
    const last=points.length&&project(points.at(-1)!,cam);
    if(multi(kind)&&!rectangle&&last&&points.length>=2&&Math.hypot(last.x-e.clientX,last.y-e.clientY)<6){
      drag.finish=true;return;
    }
    if(p&&e.shiftKey&&points.length&&(multi(kind)||kind==="cone")&&!rectangle)p=snapDirection(points.at(-1)!,p,ops.floor);
    fromCenter=e.altKey;constrain=e.shiftKey;
    if(p){
      if(!points.length||kind==="freehand")points=[p];
      else if(multi(kind)&&!rectangle){
        if(points.length<256&&distance(p,points.at(-1)!)>.1)points.push(p);
      }else hover=p;
    }
    update();showReadout(e);
  },capture);
  function move(e:PointerEvent){
    const d=drag,cam=ops.camera();
    if(d&&d.id===e.pointerId)e.stopImmediatePropagation();
    if(!cam||!kind||panel.hidden||root.classList.contains("presenting")||d&&d.id!==e.pointerId)return;
    if(!d&&(selected||!points.length||e.buttons||kind==="freehand"||!surface(e.target as HTMLElement)))return;
    const dx=d?e.clientX-d.x:0,dy=d?e.clientY-d.y:0;
    if(d&&!d.moved&&Math.hypot(dx,dy)<3)return;
    if(d?.finish)return;
    if(d)d.moved=true;
    let p=ops.ground(d?d.cx+dx:e.clientX,d?d.cy+dy:e.clientY,cam);
    constrain=e.shiftKey;fromCenter=e.altKey;
    if(constrain&&p&&points.length&&!selected&&!rectangle&&kind!=="ring"&&kind!=="freehand")
      p=snapDirection(points.at(-1)!,p,ops.floor);
    if(d?.index!==undefined&&selected){
      editPreview=p&&(d.edge!==undefined?insertPoint(selected,d.edge,p):editVertex(d.index,p,e));
      hint.className=editPreview?"":"invalid";
      hint.textContent=editPreview?"Release to apply. Escape cancels.":"Unsupported edit · release to cancel.";
      if(editPreview)format(editPreview);
      ops.preview();showReadout(e);return;
    }
    unsupported=!p;
    if(kind==="freehand"){
      if(p&&points.length&&distance(points.at(-1)!,p)>=.22){
        if(points.length>=256)points=points.filter((_,i)=>!(i%2));
        points.push(p);
      }
    }else hover=p;
    update();showReadout(e);
  }
  // Sample pointer motion once per display frame. The brush still needs all
  // intermediate vertices, and pointerup always applies the exact endpoint.
  window.addEventListener("pointermove",e=>{
    if(panel.hidden||!kind||drag&&drag.id!==e.pointerId)return;
    if(!drag&&(selected||!points.length||e.buttons||!surface(e.target as HTMLElement))){
      stopMove();return;
    }
    if(drag)e.stopImmediatePropagation();
    if(kind==="freehand")return move(e);
    pending=e;
    if(!request)request=requestAnimationFrame(()=>{
      request=0;
      if(pending)move(pending);
      pending=undefined;
    });
  },capture);
  window.addEventListener("pointerup",e=>{
    const d=drag;
    if(!d||e.pointerId!==d.id)return;
    stopMove();move(e);drag=undefined;readout.hidden=true;
    if(panel.hidden||!kind)return;
    if(selected){
      const next=editPreview;editPreview=undefined;
      if(next){
        apply(next);
        if(!primitive&&kind&&multi(kind)&&kind!=="arrow"&&selected)chosen=d.index!;
      }else{paint();ops.refresh();}
    }else if(kind==="freehand"){
      if(points.length>1)complete();else{points=[];update();}
    }else if(d.finish)complete();
    else if(linear(kind)&&points.length===1&&d.moved&&draft&&valid)place(draft);
    else if(rectangle){
      if(draft&&valid)place(draft);else{points=[];hover=undefined;update();}
    }else if(multi(kind)){
      hover=undefined;update();
    }else if(draft&&valid)place(draft);
  },capture);
  function cancel(e:PointerEvent){
    if(drag?.id!==e.pointerId)return;
    drag=undefined;close();
  }
  window.addEventListener("lostpointercapture",cancel,capture);
  window.addEventListener("pointercancel",cancel,capture);
  window.addEventListener("keydown",e=>{
    if(panel.hidden||root.classList.contains("movingDrawing"))return;
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement)return;
    if(e.key==="Escape"&&stylePanel.open){e.preventDefault();e.stopImmediatePropagation();stylePanel.open=false;return;}
    if(e.key==="Escape"&&drag){
      e.preventDefault();e.stopImmediatePropagation();stopMove();drag=editPreview=hover=draft=undefined;points=[];
      paint();ops.refresh();return;
    }
    if(!drag&&selected&&chosen>=0&&kind&&multi(kind)){
      if(e.key==="Delete"||e.key==="Backspace"){
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&!drag)remove(chosen);return;
      }
      if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();chosen=-1;ops.preview();return;}
    }
    if(e.code==="KeyQ"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
      repeat.click();e.preventDefault();e.stopImmediatePropagation();return;
    }
    if(selected||batch.length)return;
    if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(!kind)return;
    if(e.key==="Enter"&&multi(kind)){e.preventDefault();e.stopImmediatePropagation();complete();}
    else if(e.key==="Backspace"||e.key==="Delete"||points.length&&(e.ctrlKey||e.metaKey)&&e.code==="KeyZ"){
      e.preventDefault();e.stopImmediatePropagation();pop();
    }
  },capture);
  return {draw,reset,focus,start,get dragging(){return !!drag;},get creating(){return !!kind&&!selected;},
    color(value:string){foreground=value;changeStyle({color:value});},active:()=>!panel.hidden,editing:()=>selected,preview:(m:Mark)=>selected===m?editPreview:undefined};
}
