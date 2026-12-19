import {action,node} from "./hud-evidence-list.ts";
import {glyph} from "./hud-studio.ts";
import {atPlayhead,destinationAt,planMoments} from "./plan-events.ts";
import {clipContains} from "./plan-selection.ts";
import type {planEvents} from "./hud-plan-events.ts";
import {layerSchedule} from "./hud-layer-schedule.ts";
import {planPopover} from "./hud-plan-popover.ts";
import {stamp,timecode} from "./hud-track.ts";
import {ruleLabel} from "./hud-timing.ts";
import {drawingName,paintColor,toolOf} from "./plan-ink.ts";
import {assignee,destinations} from "./plan-review.ts";
import {layerPresence,suggestedLayerName,type Presence} from "./plan-layers.ts";
import type {Layer,Mark} from "./plan-document.ts";
import {windowContains,type Window} from "./plan-timing.ts";
import type {Interval} from "./hud-raid.ts";

type Options={
  events:ReturnType<typeof planEvents>;cancelAim:()=>void;aiming:()=>boolean;
  filterTrack:(i:number,hidden:boolean)=>void;repaint:()=>void;canFollowTime:()=>boolean;
  room:boolean;duration:number;now:()=>number;range:()=>Interval|undefined;
  layers:()=>Layer[];active:()=>number;solo:()=>boolean;route:()=>boolean;
  picked:()=>Set<Mark>;resolved:Map<Layer,Window[]>;linkedSteps:(layer:Layer)=>number;
  activate:(i:number)=>void;select:(layer:Layer,mark:Mark,multi:boolean)=>void;
  add:(name:string,move:boolean,range?:Interval)=>void;rename:(i:number,name:string)=>void;
  duplicate:(i:number)=>void;remove:(i:number)=>void;reorder:(from:number,to:number)=>void;
  visibility:(i:number)=>void;lock:(i:number)=>void;isolate:(i:number)=>void;
  transfer:(layer:Layer,marks:Set<Mark>,commit:boolean)=>string|undefined;
  timing:(i:number)=>void;link:(i:number)=>void;seek:(at:number)=>void;
  fixed:(i:number,origin:HTMLElement)=>void;always:(i:number)=>void;advanced:(i:number)=>void;
  transform:(i:number)=>void;checks:(i:number)=>void;notes:(l:Layer,m:Mark)=>void;
  badge:(m:Mark)=>HTMLElement;tool:(key:"position"|"arrow"|"markers"|"objects")=>void;
  undo:()=>void;
};
const paths={
  eye:"M2 12Q12 -3 22 12 12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hidden:"M3 3l18 18M9 5q7-2 13 7l-3 3m-3 3Q8 22 2 12l3-4m4 2a3.6 3.6 0 0 0 5 5",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",
  unlock:"M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0M12 14v3",
  focus:"M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  more:"M5 12h.2M12 12h.2M19 12h.2",
  plus:"M12 5v14M5 12h14",next:"m9 6 6 6-6 6",down:"M6 9l6 6 6-6",
  up:"M6 15l6-6 6 6",before:"M15 6l-6 6 6 6",collapse:"M5 12h14",
  rename:"m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4",
  info:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.5",
  check:"M5 12l5 5L20 6",search:"M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  move:"M3 5h14m-5-3 5 3-5 3M5 11h14v10H5z",
  grip:"M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1"
};
type Icon=keyof typeof paths|Parameters<typeof glyph>[0];
function icon(key:Icon){
  if(!(key in paths))return glyph(key as Parameters<typeof glyph>[0]);
  const svg=glyph("objects");
  svg.firstElementChild!.setAttribute("d",paths[key as keyof typeof paths]);
  if(key==="more"||key==="grip")svg.classList.add("dots");
  return svg;
}
function control(key:Icon,label:string,fn:()=>void,cls=""){
  const button=action("",fn,cls);
  button.append(icon(key));button.setAttribute("aria-label",label);button.dataset.tip=label;
  return button;
}
function labeled(key:Icon,label:string,fn:()=>void,cls=""){
  const b=action(label,fn,cls);b.prepend(icon(key));return b;
}
const count=(n:number)=>n===1?"1 item":n+" items";
function timing(layer:Layer,route:boolean){
  const t=layer.rule.trigger;
  if(t.kind==="always")return route?"Whole recording":"Always";
  if(t.kind==="clips")return "Individual clips";
  if(t.kind==="fixed")return stamp(t.start)+" – "+stamp(t.end);
  return ruleLabel(layer.rule);
}
function description(mark:Mark){
  return mark.note||(mark.assignment?assignee(mark.assignment):mark.token||drawingName(mark));
}
function markIcon(mark:Mark,badge:Options["badge"]){
  const tool=toolOf(mark);
  if(mark.stamp||mark.marker)return badge(mark);
  return icon(mark.creature?"encounter":mark.token?"players":mark.shape?.primitive??
    (tool==="route"&&mark.head!==false?"arrow":tool??"position"));
}

export function layerPanel(root:HTMLElement,signal:AbortSignal,o:Options){
  const panel=node("section","layerPanel smoke"),head=node("div","head"),list=node("div","layerList");
  panel.setAttribute("aria-label","Plan layers");
  list.setAttribute("aria-label","Layers");list.setAttribute("role","list");
  const pop=planPopover(root,signal);
  const expanded=new WeakSet<Layer>();
  const total=node("span","layerTotal");
  const add=labeled("plus","New layer",()=>nameForm(add),"newLayer");
  const help=control("info","How layers work",()=>{
    const body=node("div","layerGuide");
    for(const [key,text] of [
      ["link","Pick a fight event and draw. The first drawing creates its layer. Choose a saved event to edit it."],
      ["rename","Choose a layer to draw on it. Expand its item count to select a drawing."],
      ["eye",o.room?"The eye hides drawings. Use Show only in the layer menu to work on one layer.":"Now lists layers at the playhead. Match their numbers on the arena. Solo isolates one layer without changing the saved plan."],
      ["clock",o.room?"Always layers stay in view. Select a timed layer to preview it without a replay.":"Timing controls when drawings appear. Jump to the next or last appearance from the layer."],
      ["move","Select a drawing and choose Move to. Drag a layer number to reorder. Lower layers win conflicting assignments."]
    ] as const){const p=node("p","",text);p.prepend(icon(key));body.append(p);}
    pop.open(help,"How layers work",[body]);
  },"layerHelp");
  const fold=control("collapse","Collapse layers",()=>collapse(true),"collapseLayers");
  const show=action("",()=>collapse(false),"openLayers");
  head.append(node("b","","Fight plan"),help,node("span","push"),add,fold);
  const tabs=node("div","planViews");
  const events=action("Fight events",()=>o.events.open(true),"eventsTab");
  const layersTab=action("Layers",()=>view("layers"),"layersTab");
  layersTab.append(total);
  const nowCount=node("span","layerTotal");
  const live=action("Now",()=>view("now"),"liveTab");
  live.append(nowCount);live.hidden=o.room;live.title="Layers scheduled at the playhead, including hidden ones";
  tabs.append(events,layersTab,live);
  const navigator=node("div","overlapNav"),clock=node("b"),caption=node("span");
  const prevTime=control("before","Previous overlap",()=>jump(-1)),nextTime=control("next","Next overlap",()=>jump(1));
  navigator.append(clock,node("span","push"),prevTime,caption,nextTime);
  const empty=node("div","noLayers");
  const emptyText=node("p"),goNext=action("",()=>jump(1));
  const pickEvent=action("Pick a fight event",()=>o.events.open(true));
  empty.append(emptyText,goNext,pickEvent);
  const filter=node("input","filterLayers");
  filter.placeholder="Find layer or event";filter.type="search";
  filter.setAttribute("aria-label","Find layer or event");
  filter.oninput=()=>{list.scrollTop=0;filterRows();};
  filter.onkeydown=e=>{
    if(e.key==="Escape"&&filter.value){e.stopPropagation();e.preventDefault();filter.value="";filterRows();}
    if(e.key==="ArrowDown"||e.key==="Enter"){
      e.preventDefault();const choice=list.querySelector<HTMLButtonElement>(".layerEntry:not([hidden]) .layerPick");
      if(e.key==="Enter")choice?.click();
      choice?.focus();
    }
  };
  const intro=node("div","layerStart"),quick=node("div","startTools");
  const introText=node("p");
  for(const [key,label] of [["position","Position"],["arrow","Arrow"],["markers","Marker"]] as const){
    quick.append(labeled(key,label,()=>o.tool(key)));
  }
  intro.append(introText,quick);
  const only=node("div","onlyLayer"),exit=action("Show all layers",()=>o.isolate(o.active()));
  only.append(icon("focus"),node("span","","Showing one layer"),exit);
  const foot=node("div","layerFoot"),back=control("before","Previous layer",()=>step(-1),"before");
  const next=control("next","Next layer",()=>step(1),"after");
  const find=labeled("search","Find objects",()=>o.tool("objects"),"findObjects");
  const saveStatus=node("small","planStatus");
  saveStatus.setAttribute("role","status");
  foot.append(find,saveStatus,node("span","push"),back,next);
  const schedule=layerSchedule(o);
  panel.append(head,show,tabs,only,o.events.panel,navigator,filter,list,empty,intro,schedule.section,foot);root.append(panel);
  type View="events"|"layers"|"now";
  let mode:View=o.layers().some(l=>l.marks.length)?"layers":"events";
  let timeline=planMoments([],o.resolved,o.duration),index=-1,tick=-1;
  let hasEvents=false,lastPlayhead=-1;
  function view(requested:View,open=true){
    mode=requested==="events"&&!hasEvents?"layers":requested;
    if(mode!=="events"&&o.aiming())o.cancelAim();
    if(open){collapse(false,false);panel.dispatchEvent(new Event("revealTool"));}
    if(mode==="events")o.events.sync();
    for(const [tab,on] of [[events,"events"],[layersTab,"layers"],[live,"now"]] as const){
      tab.setAttribute("aria-pressed",String(on===mode));
    }
    panel.dataset.view=mode;
    root.classList.toggle("planNow",mode==="now");
    events.hidden=!hasEvents;tabs.hidden=o.room&&!hasEvents;
    back.hidden=next.hidden=mode!=="layers";
    navigator.hidden=mode!=="now";o.events.panel.hidden=mode!=="events";
    filter.hidden=mode!=="layers"||o.layers().length<5;
    filterRows();
    if(open&&mode==="layers"&&filter.value&&rows[o.active()]?.line.parentElement?.hidden){
      filter.value="";filterRows();
    }
    if(open&&mode==="now")align(o.now());
    if(open&&mode!=="events")reveal();
    if(open)o.repaint();
  }
  function align(at:number){
    const target=destinationAt(o.layers(),o.resolved,o.active(),at,o.duration);
    if(target===o.active())return;
    if(o.solo())o.isolate(o.active());
    if(target>=0)o.activate(target);
  }
  function visit(at:number){
    align(at);o.seek(at);
  }
  function jump(direction:number){
    const times=timeline.overlaps.length?timeline.overlaps:timeline.starts;
    const at=direction===1?times.find(at=>at>o.now()):times.findLast(at=>at<currentStart());
    if(at!==undefined)visit(at);
  }
  function filterRows(){
    const layers=o.layers(),now=o.now();
    const q=filter.hidden?"":filter.value.trim().toLowerCase();
    let count=0,displayed=0;
    for(const [i,row] of rows.entries()){
      const layer=layers[i];
      if(!layer)continue;
      const at=!o.room&&atPlayhead(layer,o.resolved.get(layer)??[],now,o.duration);
      if(at)count++;
      const matches=!q||[layer.name,layer.rule.title,layer.rule.phase??"",...layer.marks.map(m=>m.note)].some(v=>v.toLowerCase().includes(q));
      const hide=mode==="now"?!at:!matches;
      row.line.parentElement!.hidden=hide;
      if(!o.room)o.filterTrack(i,mode==="now"&&!at);
      if(layer.rule.trigger.kind==="clips"&&(mode!=="now"||at))showClipItems(layer,row);
      if(mode==="now"&&at){
        const t=layer.rule.trigger.kind;
        const spans=t==="clips"?layer.marks:o.resolved.get(layer)??[];
        const live=spans.filter(w=>t==="clips"?clipContains(w,now,o.duration):windowContains(w,now,o.duration));
        const latest=live.reduce<Window|undefined>((best,w)=>!best||w.start>best.start?w:best,undefined);
        const text=t==="always"?"Whole fight":latest?stamp(latest.start)+" – "+stamp(latest.end):"";
        row.moment.textContent=text+(live.length>1?" · "+(live.length-1)+" more active":"");
        row.moment.title=t==="always"?text:live.map(w=>timecode(w.start)+" – "+timecode(w.end)).join("\n");
        row.mechanic.textContent=t==="fixed"||t==="clips"||t==="always"?"":layer.rule.phase??layer.rule.title;
      }
      if(!hide)displayed++;
    }
    nowCount.textContent=String(count);
    list.hidden=mode==="events"||!displayed;
    empty.hidden=mode==="events"||!!displayed;
    emptyText.textContent=q?"No matching layers.":"No drawings scheduled here.";
    goNext.hidden=mode!=="now"||!timeline.starts.length;
    pickEvent.hidden=mode!=="now"||!hasEvents||!!timeline.starts.length;
    const future=timeline.starts.find(at=>at>now);
    if(!goNext.hidden){
      const to=future??timeline.starts.at(-1)!;
      goNext.textContent=(future===undefined?"Last plan · ":"Next plan · ")+stamp(to);
      goNext.onclick=()=>visit(to);
    }
    const selected=rows[o.active()]?.line.parentElement;
    schedule.section.hidden=mode!=="layers"||!selected||selected.hidden;
    const layer=layers[o.active()];
    intro.hidden=schedule.section.hidden||!!layer?.marks.length||!!layer?.locked||!layer?.visible;
    if(mode==="now"){
      const overlap=timeline.overlaps.length>0;
      const label=overlap?"overlap":"appearance";
      caption.textContent=overlap?"Overlaps":"Appearances";
      prevTime.setAttribute("aria-label",prevTime.dataset.tip="Previous "+label);
      nextTime.setAttribute("aria-label",nextTime.dataset.tip="Next "+label);
      updateClock();
    }
  }
  function currentStart(){return timeline.changes.findLast(t=>t<=o.now())??o.now();}
  function updateClock(){
    const times=timeline.overlaps.length?timeline.overlaps:timeline.starts;
    const at=o.now(),start=currentStart(),end=timeline.changes.find(t=>t>at)??o.duration;
    clock.textContent=Number(nowCount.textContent)>1?stamp(start)+" – "+stamp(end):"At "+stamp(at);
    clock.title="Playhead "+timecode(at)+" · "+nowCount.textContent+" layers scheduled";
    prevTime.disabled=!times.length||times[0]>=start;
    nextTime.disabled=!times.length||times.at(-1)!<=at;
  }
  function onFrame(){
    if(o.room)return;
    const time=o.now(),moved=lastPlayhead!==time&&lastPlayhead!==-1;
    lastPlayhead=time;
    o.events.time();
    if(tick!==Math.floor(time/1000)){
      tick=Math.floor(time/1000);
      if(mode==="now")updateClock();
    }
    if((index>=0&&timeline.boundaries[index]>time)||timeline.boundaries[index+1]<=time){
      index=timeline.boundaries.findLastIndex(t=>t<=time);
      filterRows();
      if(mode==="now"&&moved&&!pop.visible&&o.canFollowTime())align(time);
    }
  }
  const toast=node("div","layerToast smoke"),toastText=node("span");
  toastText.setAttribute("role","status");
  const undo=action("Undo",()=>{clearToast();o.undo();});
  toast.append(icon("check"),toastText,undo);toast.hidden=true;root.append(toast);
  let timer=0;
  function clearToast(){clearTimeout(timer);toast.hidden=true;}
  function say(message:string,undoable=false){
    clearToast();toastText.textContent=message;toast.hidden=false;undo.hidden=!undoable;
    timer=window.setTimeout(clearToast,undoable?6000:2600);
  }
  signal.addEventListener("abort",clearToast,{once:true});
  const compact=matchMedia("(max-width: 760px), (max-height: 540px)");
  function collapse(value:boolean,focus=true){
    panel.classList.toggle("collapsed",value);
    fold.setAttribute("aria-expanded",String(!value));
    show.setAttribute("aria-expanded",String(!value));
    if(focus){
      if(value)show.focus({preventScroll:true});
      else if(mode==="events")o.events.open();
      else reveal(true);
    }
  }
  collapse(compact.matches,false);
  compact.addEventListener("change",()=>collapse(compact.matches,false),{signal});
  function step(delta:number){
    const i=o.active()+delta;
    if(!o.layers()[i])return;
    o.activate(i);reveal(false);
  }
  function focusRow(i:number,selector=".layerPick"){
    const button=list.children[i]?.querySelector<HTMLElement>(selector);
    if(!button)return;
    button.focus({preventScroll:true});button.scrollIntoView({block:"nearest"});
  }
  function reveal(focus=false){
    if(focus){
      if(mode!=="layers")view("layers");
      if(filter.value){filter.value="";filterRows();}
      collapse(false,false);panel.dispatchEvent(new Event("revealTool"));
      focusRow(o.active());
    }else if(!panel.classList.contains("collapsed")){
      list.children[o.active()]?.querySelector(".layerLine")?.scrollIntoView({block:"nearest"});
    }
  }
  function focusAfter(i:number,selector?:string){
    if(panel.classList.contains("collapsed"))show.focus({preventScroll:true});
    else focusRow(i,selector);
  }
  function nameForm(origin:HTMLElement,index?:number,move=false){
    const current=index===undefined?undefined:o.layers()[index];
    const form=node("form","layerForm");
    const name=node("input");
    name.type="text";name.autocomplete="off";name.maxLength=35;
    name.setAttribute("aria-label","Layer name");
    name.value=current?.name??suggestedLayerName(o.layers());name.placeholder="Layer name";
    const hint=node("p","","");
    const range=!current&&!o.room?o.range():undefined;
    const chosen=node("input");chosen.type="checkbox";
    if(!current)hint.textContent=move?"The selection will move here and keep its position.":"Drawings on this layer appear together. You can change timing later.";
    form.append(name);
    if(range){
      const label=node("label","","Use selected time · "+stamp(range[0])+" – "+stamp(range[1]));
      label.prepend(chosen);form.append(label);
    }
    const cancel=action("Cancel",()=>pop.close()),ok=node("button","primary",current?"Rename":move?"Move here":"Create layer");
    cancel.type="button";ok.type="submit";
    const buttons=node("div","layerButtons");buttons.append(cancel,ok);
    if(!current)form.append(hint);
    form.append(buttons);
    name.oninput=()=>ok.disabled=!name.value.trim();
    form.onsubmit=e=>{
      e.preventDefault();
      const value=name.value.trim();if(!value)return;
      pop.close(false);
      if(index===undefined){view("layers");filter.value="";o.add(value,move,chosen.checked?range:undefined);focusAfter(o.active());}
      else {o.rename(index,value);focusAfter(index);}
    };
    pop.open(origin,current?"Rename layer":move?"Move to new layer":"New layer",[form],"name");
  }
  function moveSelection(origin:HTMLElement){
    const layers=o.layers(),marks=new Set(o.picked()),choices=node("div","moveChoices");
    if(!marks.size)return;
    for(const [i,layer] of layers.entries()){
      const reason=o.transfer(layer,marks,false);
      const b=action("",()=>{
        pop.close(false);
        o.transfer(layer,marks,true);focusAfter(o.active());
      },"moveChoice");
      const title=node("span");
      title.append(node("b","",layer.name),node("small","",reason??timing(layer,o.route())));
      b.disabled=!!reason;
      b.append(node("span","layerIndex",String(i+1)),title);
      if(reason==="Current layer")b.append(icon("check"));
      choices.append(b);
    }
    const create=labeled("plus","New layer…",()=>nameForm(origin,undefined,true),"newDestination");
    create.disabled=layers.length>=256;
    const hint=node("p","","Keeps positions and notes. Drawings follow the destination’s timing.");
    pop.open(origin,"Move "+count(marks.size)+" to",[hint,choices,create],"move");
  }
  function deleteForm(origin:HTMLElement,i:number){
    const layer=o.layers()[i],steps=o.linkedSteps(layer);
    const msg=node("p","","Remove “"+layer.name+"” and "+count(layer.marks.length)+"?"+
      (steps?" This also removes the layer from "+steps+(steps===1?" presentation step.":" presentation steps."):""));
    const buttons=node("div","layerButtons");
    const cancel=action("Cancel",()=>pop.close());
    const remove=action("Delete layer",()=>{
      pop.close(false);o.remove(i);focusAfter(o.active());say("Deleted "+layer.name,true);
    },"danger");
    buttons.append(cancel,remove);
    pop.open(origin,"Delete layer?",[msg,buttons],"confirm");
  }
  function menu(origin:HTMLElement,i:number){
    const layers=o.layers(),layer=layers[i],locked=!!layer.locked;
    const choices=node("div","layerCommands");
    function item(key:Icon,name:string,fn:()=>void,disabled=false,cls=""){
      const b=labeled(key,name,()=>{pop.close(false);fn();},cls);
      b.disabled=disabled;choices.append(b);
    }
    const single=o.solo()&&i===o.active();
    item("rename","Rename…",()=>nameForm(origin,i),locked);
    item("clock","Edit timing…",()=>o.timing(i),locked);
    if(!o.room&&!o.route())item("link","Link to mechanic…",()=>o.link(i),locked);
    item("duplicatePicked","Duplicate layer",()=>{o.duplicate(i);focusAfter(i+1);},layers.length>=256);
    choices.append(node("hr"));
    item("focus",single?"Show all layers":"Show only this layer",()=>{o.isolate(i);focusAfter(i);},!layer.visible||layers.length===1);
    item(locked?"unlock":"lock",locked?"Unlock layer":"Lock layer",()=>{o.lock(i);focusAfter(i,".layerMore");});
    if(layer.marks.length){
      item("transformPicked","Transform layer…",()=>o.transform(i),locked||!layer.visible);
      if(destinations(layer).length>1)item("check","Position checks…",()=>o.checks(i),locked);
    }
    choices.append(node("hr"));
    item("up","Move up",()=>{o.reorder(i,i-1);focusAfter(i-1);},locked||!i);
    item("down","Move down",()=>{o.reorder(i,i+1);focusAfter(i+1);},locked||i===layers.length-1);
    item("remove","Delete layer…",()=>deleteForm(origin,i),locked||layers.length===1,"destructive");
    pop.open(origin,layer.name,[choices],"actions");
  }
  function reorderHandle(handle:HTMLElement,i:number){
    handle.onpointerdown=e=>{
      if(e.button||mode==="now"||!filter.hidden&&filter.value||o.layers()[i].locked||o.layers().length<2)return;
      const row=list.children[i];
      let target=i,dragging=false,edge:Element|undefined;
      const events=new AbortController(),opts={signal:events.signal};
      handle.setPointerCapture(e.pointerId);
      function end(){
        events.abort();row.classList.remove("reordering");edge?.classList.remove("dropBefore","dropAfter");
        if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);
      }
      handle.addEventListener("pointermove",p=>{
        if(p.pointerId!==e.pointerId||!dragging&&Math.abs(p.clientY-e.clientY)<4)return;
        dragging=true;row.classList.add("reordering");
        const bounds=list.getBoundingClientRect();
        if(p.clientY<bounds.top+16)list.scrollTop-=10;
        if(p.clientY>bounds.bottom-16)list.scrollTop+=10;
        edge?.classList.remove("dropBefore","dropAfter");edge=undefined;
        target=i;
        if(p.clientX<bounds.left||p.clientX>bounds.right)return;
        for(let n=0;n<list.children.length;n++){
          const r=list.children[n].getBoundingClientRect();
          if(p.clientY<r.top+r.height/2){target=n>i?n-1:n;break;}
          target=n>=i?n:n+1;
        }
        if(target===i)return;
        edge=list.children[target];edge.classList.add(target<i?"dropBefore":"dropAfter");
      },opts);
      handle.addEventListener("pointerup",()=>{
        end();
        if(target===i)return;
        o.reorder(i,target);focusAfter(target);
      },opts);
      handle.addEventListener("lostpointercapture",end,opts);
      handle.addEventListener("pointercancel",end,opts);
      window.addEventListener("keydown",ev=>{
        if(ev.key==="Escape"){ev.stopImmediatePropagation();ev.preventDefault();end();}
      },{...opts,capture:true});
      signal.addEventListener("abort",end,opts);
    };
  }
  type Row={line:HTMLElement;focus:HTMLButtonElement;moment:HTMLElement;mechanic:HTMLElement;pick:HTMLButtonElement;state:HTMLButtonElement;toggle:HTMLButtonElement;items:HTMLElement;status?:Presence};
  const rows:Row[]=[],picks=new Map<Mark,HTMLButtonElement>();
  function showClipItems(layer:Layer,row:Row){
    const here=mode==="now";
    let n=0;
    for(const mark of layer.marks){
      const on=!here||clipContains(mark,o.now(),o.duration);
      if(on)n++;
      const child=picks.get(mark)?.parentElement;
      if(child)child.hidden=!on;
    }
    const label=here&&n!==layer.marks.length?n+" of "+count(layer.marks.length):count(layer.marks.length);
    if(layer.marks.length)row.toggle.lastChild!.textContent=label;
    row.toggle.setAttribute("aria-label",(expanded.has(layer)?"Collapse ":"Expand ")+layer.name+" · "+label);
  }
  function paintChildren(i:number){
    const layer=o.layers()[i],{toggle,items}=rows[i],open=expanded.has(layer);
    toggle.setAttribute("aria-expanded",String(open));items.hidden=!open;
    toggle.setAttribute("aria-label",(open?"Collapse ":"Expand ")+layer.name+" · "+count(layer.marks.length));
    for(const m of layer.marks)picks.delete(m);
    items.replaceChildren();
    if(!open)return;
    for(const m of layer.marks){
      const block=node("div","layerChild");
      const b=action("",()=>{},"itemPick");
      b.onclick=e=>o.select(layer,m,e.ctrlKey||e.metaKey||e.shiftKey);
      b.style.setProperty("--tone",paintColor(m));b.append(markIcon(m,o.badge),node("span","",description(m)));
      b.disabled=!!layer.locked||!layer.visible;
      b.setAttribute("aria-pressed",String(o.picked().has(m)));
      b.title=description(m)+" · "+layer.name;
      if(layer.rule.trigger.kind==="clips")b.append(node("small","",stamp(m.start)+" – "+stamp(m.end)));
      block.append(b);picks.set(m,b);
      if(m.privateNotes)block.append(control("text","Private notes for "+description(m),()=>o.notes(layer,m),"itemNotes"));
      items.append(block);
    }
    if(layer.rule.trigger.kind==="clips")showClipItems(layer,rows[i]);
  }
  function build(layer:Layer,i:number){
    const row=node("div","layerEntry"),line=node("div","layerLine");
    row.setAttribute("role","listitem");row.dataset.layer=String(i+1);
    const body=node("div","layerBody"),details=node("div","layerDetails");
    const index=node("span","layerIndex",String(i+1));
    index.title=layer.locked?"Locked":"Drag to reorder";index.append(icon("grip"));
    reorderHandle(index,i);
    const pick=action("",()=>{o.activate(i);if(compact.matches)collapse(true);},"layerPick");
    pick.append(node("span","",layer.name));
    pick.setAttribute("aria-label","Edit layer "+(i+1)+" · "+layer.name);
    pick.title=layer.name+" · Select layer · Double-click to rename";
    pick.ondblclick=()=>{if(!layer.locked)nameForm(pick,i);};
    pick.onkeydown=ev=>{
      if(ev.key==="F2"&&!layer.locked){ev.preventDefault();nameForm(pick,i);return;}
      if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){
        ev.preventDefault();ev.stopPropagation();
        if(layer.marks.length&&expanded.has(layer)!==(ev.key==="ArrowRight"))toggle.click();
        return;
      }
      const dir=ev.key==="ArrowUp"?-1:ev.key==="ArrowDown"?1:0;
      let to=dir?i+dir:undefined;
      while(to!==undefined&&(list.children[to] as HTMLElement|undefined)?.hidden)to+=dir;
      if(to===undefined)return;
      ev.stopPropagation();ev.preventDefault();
      if(!o.layers()[to])return;
      if(ev.altKey){
        if(mode==="now"||filter.value||layer.locked)return;
        o.reorder(i,to);
      }
      else o.activate(to);
      focusRow(to);
    };
    const items=node("div","layerChildren");
    const toggle=action("",()=>{
      if(expanded.has(layer))expanded.delete(layer);else expanded.add(layer);
      paintChildren(i);
      if(expanded.has(layer))items.querySelector(".layerChild:not([hidden])")?.scrollIntoView({block:"nearest"});
    },"layerItems");
    if(layer.marks.length)toggle.append(icon("next"));
    toggle.append(layer.marks.length?count(layer.marks.length):"Empty");
    toggle.disabled=!layer.marks.length;
    const state=action("",()=>{
      const status=rows[i].status;
      if(!status)return;
      if(status.kind==="hidden")o.visibility(i);
      else if(status.kind==="excluded")o.isolate(o.active());
      else if(status.at!==undefined){o.activate(i);o.seek(status.at);}
      else if(status.kind==="inactive")o.activate(i);
      else o.timing(i);
    },"layerWhen");
    const eye=control(layer.visible?"eye":"hidden",(layer.visible?"Hide ":"Show ")+layer.name,()=>{},"layerEye");
    eye.setAttribute("aria-pressed",String(layer.visible));
    eye.onclick=e=>{
      if(e.altKey&&layer.visible&&o.layers().length>1)o.isolate(i);
      else o.visibility(i);
      focusRow(i,".layerEye");
    };
    const more=control("more","Layer actions for "+layer.name,()=>menu(more,i),"layerMore");
    more.setAttribute("aria-haspopup","dialog");
    const nowDetail=node("div","nowDetail"),moment=node("span","nowPeriod"),mechanic=node("span","nowName");
    nowDetail.append(moment,mechanic);
    details.append(toggle,state);body.append(pick,nowDetail,details);
    line.append(index,body);
    if(layer.locked)line.append(control("lock","Unlock "+layer.name,()=>{o.lock(i);focusRow(i);},"layerLock"));
    const focus=action("Solo",()=>{o.isolate(i);focusRow(i,".soloLayer");},"soloLayer");
    focus.disabled=!layer.visible||o.layers().length<2;
    line.append(focus,eye,more);
    row.append(line,items);list.append(row);
    rows.push({line,pick,state,toggle,items,focus,moment,mechanic});
    paintChildren(i);
  }
  let draft:Parameters<typeof schedule.render>[0];
  function preview(next:typeof draft){
    for(const row of rows)row.status=undefined;
    draft=next;schedule.render(next);updateTime();
  }
  function updateTime(){
    schedule.updateTime();
    const layers=o.layers(),active=o.active();
    rows.forEach((row,i)=>{
      const l=layers[i];
      if(!l)return;
      const pending=draft?.layer===l?draft:undefined;
      const model=pending?{...l,rule:pending.rule}:l;
      const status=layerPresence(model,pending?.windows??o.resolved.get(l)??[],o.now(),o.duration,o.room,i===active,o.solo());
      if(row.status?.kind===status.kind&&row.status.at===status.at)return;
      row.status=status;
      const {state,line}=row,when=timing(model,o.route());
      line.classList.toggle("preview",!!pending);
      line.dataset.state=status.kind;
      const jump=status.at!==undefined;
      const [text,meaning]=({
        hidden:["Hidden · Show","Show layer"],
        excluded:["Not shown · Restore","Show all layers"],
        empty:[when,"Change timing"],
        always:[when,"Change timing"],
        now:["Now · "+when,"Visible now · Change timing"],
        preview:["Preview · "+when,"Previewing this layer · Change timing"],
        inactive:[when,"Select to preview"],
        next:["Next "+stamp(status.at??0),"Jump to next appearance"],
        past:["Last "+stamp(status.at??0),"Replay last appearance"],
        missing:[o.route()?"Outside this pull":"No match","Check timing"]
      })[status.kind];
      state.replaceChildren(icon(jump?"next":status.kind==="hidden"?"hidden":"clock"),
        node("span","",pending?"Preview · "+when:text));
      state.disabled=!!l.locked&&!jump&&!(["hidden","excluded","inactive"].includes(status.kind));
      state.dataset.tip=l.name+" · "+when+"\n"+meaning+(jump?" at "+timecode(status.at!):"");
      state.setAttribute("aria-label",meaning+" · "+l.name+" · "+text);
    });
  }
  function sync(){
    const active=o.active(),layers=o.layers(),layer=layers[active];
    if(!layer)return;
    const solo=o.solo();
    only.hidden=!solo;
    total.textContent=String(layers.length);
    add.disabled=layers.length>=256;
    show.replaceChildren(icon("objects"),node("span","","Fight plan"),node("b","",String(layers.length)),icon("down"));
    show.setAttribute("aria-label","Open fight plan · "+layer.name);
    back.disabled=active===0;next.disabled=active===layers.length-1;
    rows.forEach(({line,pick,focus},i)=>{
      focus.setAttribute("aria-pressed",String(solo&&i===active));focus.textContent=solo&&i===active?"Exit":"Solo";
      focus.setAttribute("aria-label",focus.dataset.tip=solo&&i===active?"Show all layers":"Show only "+layers[i].name);
      line.classList.toggle("editing",i===active&&!o.aiming());
      pick.setAttribute("aria-current",String(i===active&&!o.aiming()));
    });
    for(const [m,b] of picks)b.setAttribute("aria-pressed",String(o.picked().has(m)));
    intro.hidden=!!layer.marks.length||!!layer.locked||!layer.visible;
    if(!intro.hidden){
      introText.replaceChildren("Add to ",node("b","",layer.name));
    }
    schedule.render(draft);updateTime();filterRows();o.events.sync();
  }
  function render(){
    const scroll=list.scrollTop;
    pop.close(false);
    rows.length=0;picks.clear();list.replaceChildren();
    o.layers().forEach(build);
    hasEvents=o.events.render(true);
    timeline=planMoments(o.layers(),o.resolved,o.duration);index=-1;tick=-1;
    view(mode,false);sync();list.scrollTop=scroll;
  }
  function close(){pop.close(false);clearToast();o.events.close();}
  function refreshItem(layer:Layer){const i=o.layers().indexOf(layer);if(rows[i])paintChildren(i);}
  return {panel,list,render,sync,updateTime,reveal,focusAfter,close,clearToast,say,expanded,refreshItem,moveSelection,
    get atTime(){return mode==="now";},
    clearArena(){if(compact.matches)collapse(true,false);},
    onFrame,view,
    preview,revealTiming(){reveal(true);schedule.focus();},
    saveStatus,addLayer:(origin:HTMLElement)=>nameForm(origin),get popup(){return pop.visible;},
    hover(i:number,on:boolean){rows[i]?.line.classList.toggle("inkHover",on);}};
}
