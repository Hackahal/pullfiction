import {roleSymbol} from "./plan-roles.ts";
import {liveCalls} from "./live-plan.ts";
import {draftKey,saveDraft} from "./plan-catalog.ts";
import {raidIndex,sectionKey,type RaidIndex} from "./raid-plans.ts";
import {routeClock} from "./plan-route.ts";
import {sessionFor} from "./plan-session.ts";
import {guideReplay} from "./guide-replay.ts";
import {keepRun} from "./run-url.ts";
import {guideKey,guideSource,guideURL,bossGuide,guideMaps,readGuide} from "./hyjal-guide.ts";
import {layerPanel} from "./hud-layer-panel.ts";
import {layerPresence,layerTransfer,suggestedLayerName,eventTime} from "./plan-layers.ts";
import {node,action} from "./hud-evidence-list.ts";
import {studioTools,planBadge,glyph} from "./hud-studio.ts";
import {planInputStats} from "./plan-input-stats.ts";
import {dimension,footprint,markerArea,orientCone} from "./plan-footprints.ts";
import {groupSelection,animationFrame,animatedMark,placementRule,type Prop} from "./plan-studio.ts";
import { Vector3, type Camera } from "three";
import { actorGround, stageGround } from "./stage.ts";
import type { Scene } from "./scene.ts";
import type { Raid } from "./raid.ts";
import { timecode,stamp as shortTime } from "./hud-track.ts";
import type { Interval } from "./hud-raid.ts";

import {activeWindow,planKey,resolveTiming,trimRule,type Rule,type Window} from "./plan-timing.ts";
import {newLayer,priorLayers,readStrategy,setLayerTiming,type Layer,type Mark,type Point,type Strategy} from "./plan-document.ts";
import {timingEditor,timingLabel,ruleLabel} from "./hud-timing.ts";
import {layerLinks} from "./hud-layer-links.ts";
import {canFollow,needsPlayerAura,linkEnd,offsetText,setFollowing,eventName} from "./plan-link.ts";
import {commitPhase,discardUnused,linkPhase,portablePhase,type Phase} from "./plan-phases.ts";
import {classes,type HudData} from "./hud-data.ts";
import {capturePositions,formationMarks,beginMove,slotMarks,formationSummary,formationClips,spacingSummary,freeSlots} from "./plan-formation.ts";
import {formationTool} from "./hud-formation.ts";
import {dragGuides} from "./hud-alignment.ts";
import {clipContains,copyMarks,screenStep} from "./plan-selection.ts";
import {marquee} from "./hud-marquee.ts";
import {planEvents} from "./hud-plan-events.ts";
import {aimAtEvent,type EventAim,type FightEvent} from "./plan-events.ts";
import {planProjection} from "./plan-projection.ts";
import {inkRenderer} from "./hud-ink.ts";
import {drawingTool} from "./hud-drawing.ts";
import {paintColor,drawingName,toolOf} from "./plan-ink.ts";
import {positionCaption,type Box} from "./plan-captions.ts";
import type {Channel} from "./hud-channels.ts";
import type {PlanArena} from "./plan-arena.ts";
import {assignments,type ReviewOps} from "./hud-assignments.ts";
import {assignee,destinations,type Reading} from "./plan-review.ts";

import {adjustClip,clipTargets,clipClusters,type SnapPoint} from "./plan-clips.ts";
import {clipDrag} from "./hud-clip-drag.ts";
import {clipTimeEditor} from "./hud-clip-time.ts";
import {layerObjects,type ObjectRow} from "./hud-layer-objects.ts";
import {planObjects} from "./hud-objects.ts";
import {positionConflicts} from "./plan-conflicts.ts";
import {teaching,type Stage} from "./hud-presentation.ts";
import {preferredWave,recordedSpans,throughSpans,remapSteps,type TeachingStep} from "./plan-steps.ts";
import {conflictNotice} from "./hud-conflicts.ts";
export {adjustClip} from "./plan-clips.ts";
import {markerNames,copyBeacons} from "./world-markers.ts";
import {raidMark,type WorldOverlay} from "./hud-markers.ts";
import {anchorResolver,atCenter,densityStyle} from "./plan-anchor.ts";
import {selectedKills,selectedGuideURL,featuredLayer} from "./guide-examples.ts";
import {recordedDrawings,recordingLabels,exampleOpening} from "./plan-recording.ts";
import {anchorMenu} from "./hud-anchor.ts";
import {planNotes,bubble} from "./hud-plan-notes.ts";
import {openPlanFile,previewImport,savePlanFile,storeImport} from "./hud-plan-import.ts";

export function planLayer(root:HTMLElement,canvas:HTMLCanvasElement,scene:Scene,raid:Raid,seek:(t:number)=>void,
  range:()=>Interval|undefined,signal:AbortSignal,stats:HudData,tracks:()=>Channel[],room?:PlanArena,ops?:ReviewOps&{selected?:()=>number;displayAt:ReviewOps["at"]},
  anchors:()=>SnapPoint[]=()=>[],markers?:WorldOverlay,targets?:import("./hud-raid-targets.ts").RaidTargets,redraw?:()=>void){
  const chapter=room?{title:room.name,encounterID:room.encounter}:raid.chapters.find(c=>c.id===scene.fight)!;
  const evidence={scene,raid,stats};
  planInputStats(root,signal);
  let studio:ReturnType<typeof studioTools>|undefined,pending:{parts:Partial<Mark>[];suggestion?:Rule}|undefined;
  const props:Prop[]=[];
  let animated=false;
  let request=0;
  function requestScene(){
    if(redraw&&!request)request=requestAnimationFrame(()=>{request=0;if(!signal.aborted)redraw();});
  }
  signal.addEventListener("abort",()=>cancelAnimationFrame(request),{once:true});
  window.addEventListener("keydown",e=>presenter?.keydown(e),{signal,capture:true});
  const timing=timingEditor(root,evidence,seek,signal,room?.options);
  const suffix=[scene.map,scene.fight,raid.chapters.find(c=>c.id===scene.fight)?.start,scene.duration].join(".");
  const portable=planKey(scene.map,chapter);
  const params=new URLSearchParams(location.search);
  const encounter=chapter.encounterID??0;
  const source=scene.map===guideMaps.get(encounter)?guideSource(encounter):undefined;
  const {session,initial}=room?{session:undefined,initial:true}:sessionFor(raid,params);
  const launchGuide=initial&&!!source&&Number(params.get("guide"))===encounter;
  const liveLaunch=launchGuide&&params.get("live")==="1";
  const sessionKey=portable??"forever.plan.local."+suffix;
  const requested=Number(params.get("plan"))===encounter?params.get("draft"):null;
  let personalKey=sessionKey;
  try{if(portable)personalKey=draftKey(localStorage,portable,requested);}catch{ /* Read-only handling below. */ }
  const defaultKey=personalKey;
  function books(){
    if(!session&&!room)return [];
    try{return raidIndex(localStorage).filter(b=>b.bosses.some(id=>id===encounter||raid.chapters.some(c=>c.encounterID===id)));}
    catch{return [];}
  }
  let book=books().find(b=>b.key===(session?.book??(room?params.get("book"):null)));
  const covered=()=>!!book?.bosses.includes(encounter);
  if(book&&covered())personalKey=sectionKey(book.key,encounter);
  const offersGuides=!!session&&(!!source||raid.chapters.some(c=>c.encounterID&&guideMaps.get(c.encounterID)===scene.map));
  const route=room?undefined:routeClock(raid,scene.map,scene.fight);
  let routing=false;
  const applied=()=>routing?"mine":session?.get(sessionKey,!!source,covered());
  let demo=applied()==="guide"||launchGuide;
  let key=demo?guideKey(encounter):personalKey;
  const tools=root.querySelector<HTMLElement>(".planTools")!;
  tools.innerHTML=`
    <button class="routeMode" title="Plan a route across pulls on this map" aria-pressed="false">Route</button><button class="add" hidden>＋ Layer</button>
    <button class="objects" title="Find and select drawings, actors and markers">Objects</button>
    <button class="pick" aria-pressed="false" title="Drag a box to select · Ctrl-click adds or removes · Esc exits">Select</button><button class="pickMenu" aria-label="Selection actions">▾</button>
    <button class="place">＋ Position</button>
    <button class="arrow">Arrow</button><button class="moreDraw" title="Ring, cone, route, area and freehand" aria-label="Drawing tools">Draw ▾</button><button class="marks">Markers ▾</button>
    <button class="arrange">Formation</button><button class="fromRaid" title="Copy raid formation" aria-label="Copy raid formation">▾</button>
    <select aria-label="Position radius"><option value="0">No ring</option><option value="5">5 yd</option>
      <option value="8">8 yd</option><option value="10">10 yd</option><option value="11">11 yd</option><option value="15">15 yd</option>
      <option value="20">20 yd</option><option value="30">30 yd</option><option value="40">40 yd</option></select>
    <span class="instruction">Click the ground to mark a position</span>
    <input maxlength="72" aria-label="Instruction" placeholder="Add an instruction" hidden>
    <button class="privateNote" aria-label="Private notes for selection" hidden>${bubble}</button>
    <button class="followMark" hidden>Follow ▾</button><button class="assign" hidden>Assign</button>
    <button class="movePicked" hidden>Move to…</button><button class="transformPicked" hidden>Transform</button><button class="duplicatePicked" hidden>Duplicate</button><button class="remove" hidden>Delete</button>
    <span class="push"></span><small></small>
    <button class="undo" title="Undo (Ctrl Z)">Undo</button><button class="redo" title="Redo (Ctrl Shift Z)">Redo</button>
    <button class="files" title="Save or open a plan">Plan file ▾</button>`;
  const properties=document.createElement("div");
  properties.className="markProperties";
  const button=(name:string)=>tools.querySelector<HTMLButtonElement>("."+name)??properties.querySelector<HTMLButtonElement>("."+name)!;
  const radius=tools.querySelector("select")!;
  const layerBar=node("div","layerContext"),destination=node("button","editLayer");
  const layerName=node("span","activeName"),layerNumber=node("b","layerIndex");
  const when=node("button","when");
  destination.append(layerNumber,node("span","editingLabel","Editing"),layerName);
  destination.onclick=()=>eventAim?events.open():inspector.reveal(true);
  layerBar.append(destination,when);
  button("add").before(layerBar);
  function chooseLayer(index:number){
    if(!layers[index])return;
    const wasAiming=!!eventAim;
    const fromEvent=wasAiming||events.targeting();
    eventAim=undefined;
    if(index!==active||picked.size||wasAiming){
      active=index;
      if(fromEvent||(!drawing.creating&&!placing)||layers[active].locked||!layers[active].visible)edit();
      else {
        updateTracks();
        syncLayer();placementHint();refresh();
      }
    }
    inspector.reveal();revealTrack();
  }
  function updateTracks(){
    if(room)return;
    Array.from(lanes.children).forEach((el,i)=>{
      if(el.classList.contains("recordedTargets")||el===previewLane)return;
      el.classList.toggle("active",i===active&&!eventAim);
      (el as HTMLElement).hidden=isolated&&i!==active;
    });
  }
  function revealTrack(){
    if(!room)lanes.children[active]?.querySelector(".layerHead")?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  const previewLane=node("div","layerRow draftLayer");
  let displayedAim:EventAim|undefined;
  function showDestination(){
    if(room||displayedAim===eventAim&&(!eventAim||previewLane.isConnected))return;
    displayedAim=eventAim;
    previewLane.remove();
    lanes.classList.toggle("draftFirst",!!eventAim&&blankPlan());
    if(!eventAim)return;
    const {layer}=eventAim;
    const head=node("div","layerHead"),title=node("div","railTitle"),meta=node("div","layerTitle");
    const dot=node("span","layerIndex","+");
    const open=action(layer.name,()=>events.open(),"trackName");
    const lane=node("div","lane"),track=node("div","clips");
    meta.append(open,node("span","timing",eventAim.error?"No match":"Draw to add"));title.append(dot,meta);
    lane.append(track);head.append(title,lane);previewLane.replaceChildren(head);
    lanes.insertBefore(previewLane,lanes.querySelector(".recordedTargets"));
    drawTiming(track,layer,eventAim.windows,true);
    previewLane.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function syncLayer(){
    const layer=eventAim?.layer??layers[active];
    if(!layer||tools.hidden)return;
    historyLayer=active;
    layerName.textContent=layer.name;
    layerNumber.textContent=eventAim?"+":String(active+1);
    layerBar.querySelector(".editingLabel")!.textContent=eventAim?"Draw on":"Editing";
    destination.dataset.tip=eventAim?"Draw on "+layer.name+" · Show fight events":"Editing layer "+(active+1)+" · "+layer.name+" · Show layers";
    destination.setAttribute("aria-label",destination.dataset.tip);
    inspector.sync();studio?.destination();syncTiming();showDestination();
  }
  function syncTiming(){
    if(eventAim){
      const {event,all}=eventAim;
      layerBar.classList.remove("unavailable","preview");
      const label=event.at===undefined?event.rule.trigger.kind==="always"?"Always":"Every occurrence":
        !all?"◆ "+shortTime(event.at):event.count>1&&!eventAim.layer.rule.until?"All "+event.count:"All";
      if(when.textContent!==label)when.replaceChildren(glyph("clock"),node("span","",label));
      when.setAttribute("aria-label",when.dataset.tip=event.at===undefined?"Show fight events":"Jump to "+event.rule.title+" at "+timecode(event.at));
      when.onclick=()=>{events.open();if(event.at!==undefined)jumpTo(event.at);};
      return;
    }
    const layer=layers[active];
    const preview=draft?.layer===layer?draft:undefined;
    const rule=preview?.rule??layer.rule,t=rule.trigger;
    const state=layerPresence(preview?{...layer,rule}:layer,preview?.windows??resolved.get(layer)??[],now,duration,!!room,true,isolated);
    layerBar.classList.toggle("preview",!!preview);
    const label=!layer.visible?"Hidden · Show":layer.locked?"Locked · Unlock":preview?"Preview · "+ruleLabel(rule):
      state.at!==undefined?"Jump "+shortTime(state.at):state.kind==="missing"?"No match":
      t.kind==="fixed"?shortTime(t.start)+" – "+shortTime(t.end):t.kind==="clips"?"Per item":
      t.kind==="always"?routing?"Whole recording":"Always":ruleLabel(layer.rule);
    if(when.textContent!==label)when.replaceChildren(glyph(t.kind==="always"||t.kind==="fixed"||t.kind==="clips"?"clock":"link"),node("span","",label));
    layerBar.classList.toggle("unavailable",!!layer.locked||!layer.visible||state.kind==="missing");
    when.dataset.tip=!layer.visible?"Show "+layer.name:layer.locked?"Unlock "+layer.name:
      state.at!==undefined?"Jump to "+ruleLabel(rule)+" · "+timecode(state.at):"Edit timing · "+layer.name;
    when.setAttribute("aria-label",when.dataset.tip);
    when.onclick=()=>{
      if(!layer.visible)toggleVisibility(active);
      else if(layer.locked)toggleLock(active);
      else if(state.at!==undefined)jumpTo(state.at);
      else openTiming(active);
    };
  }
  const dragTip=document.createElement("div");
  dragTip.className="dragDistance";dragTip.hidden=true;root.append(dragTip);
  let dismissTip=0;
  signal.addEventListener("abort",()=>clearTimeout(dismissTip),{once:true});
  const input=tools.querySelector("input")!,hint=tools.querySelector<HTMLElement>(".instruction")!,status=tools.querySelector("small")!;
  const inline=document.createElement("input");
  inline.className="inkCaption";inline.hidden=true;inline.maxLength=input.maxLength;
  inline.placeholder=input.placeholder;inline.setAttribute("aria-label","Edit instruction on canvas");
  root.append(inline);
  let editingLabel:Mark|undefined;
  function writeLabel(rect:DOMRect){
    if(!selected||picked.size!==1||input.hidden||tools.hidden||shown)return;
    editingLabel=selected;
    inline.value=selected.note;inline.hidden=false;
    inline.style.left=Math.max(8,Math.min(innerWidth-inline.offsetWidth-8,rect.left+(rect.width-inline.offsetWidth)/2))+"px";
    inline.style.top=Math.max(48,Math.min(innerHeight-48,rect.top-3))+"px";
    inline.focus({preventScroll:true});inline.select();
  }
  inline.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Escape")editingLabel=undefined;
    if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();e.stopPropagation();inline.blur();}
  };
  inline.onblur=()=>{
    inline.hidden=true;
    if(editingLabel&&editingLabel===selected&&inline.value!==selected.note){
      input.value=inline.value;
      input.dispatchEvent(new Event("input"));input.dispatchEvent(new Event("change"));
    }
    editingLabel=undefined;
  };
  window.addEventListener("pointerdown",e=>{
    if(!inline.hidden&&e.target!==inline)inline.blur();
  },{signal,capture:true});
  let layers:Layer[]=[newLayer("Positions")],readOnly=false;
  let steps:TeachingStep[]=[],presenter:ReturnType<typeof teaching>|undefined;
  let shown:Set<Layer>|undefined,still=false;
  const guideSpells=new Set<number>(),noSpells=new Set<number>();
  let castPlates:readonly import("./plate-layout.ts").Obstacle[]|undefined;
  const duration=scene.duration,pct=(t:number)=>duration?100*t/duration+"%":"0%";
  const exact=clipTimeEditor(root,signal,duration,()=>now,range);
  const routeTime=route&&clipTimeEditor(root,signal,route.duration,()=>route.offset+now,()=>{
    const span=range();return span&&route.fromPull(span);
  },"recording");
  const clipRange=(t:number):Interval=>range()??[Math.max(0,Math.round(t)-5000),Math.min(duration,Math.round(t)+5000)];
  let eventAim:EventAim|undefined;
  let planName=chapter.title,phases:Phase[]=[];
  let phaseListener:((items:Phase[],saved:boolean)=>void)|undefined;
  let previousPhases="";
  let metadata:Partial<Strategy>={};
  function useDoc(doc:Strategy){
    eventAim=undefined;
    const {layers:rows,steps:pages,phases:links,...rest}=doc;
    layers=rows;steps=pages??[];phases=links??[];planName=doc.name;metadata=rest;
  }
  const documentValue=():Strategy=>({...metadata,version:3,map:scene.map,encounter,name:planName,layers,phases:phases.length?phases:undefined,steps:steps.length?steps:undefined});
  const floor=stageGround(scene.floor);
  const readPlan=(raw:string,guide:boolean)=>guide?readGuide(raw,encounter):readStrategy(raw,scene.map,encounter);
  const buildGuide=()=>bossGuide(encounter,floor,stats.combat.spells);
  // Guide edits follow the encounter across reports but never write to the
  // personal strategy or its import recovery slot.
  if(demo)useDoc(buildGuide());
  try{
    if(!demo&&((requested&&requested!==personalKey)||(room&&params.has("book")&&!covered())))throw Error("Unavailable plan");
    const stored=localStorage.getItem(key),prior=!demo&&localStorage.getItem("forever.plan.v2."+suffix);
    if(stored){
      if(portable){
        useDoc(readPlan(stored,demo));
      }else layers=JSON.parse(stored);
    }else if(demo)status.textContent="Guide copy";
    else if(prior)layers=priorLayers(prior);
    else{
      const old=JSON.parse(localStorage.getItem("forever.plan.v1."+suffix)??"[]");
      if(Array.isArray(old)&&old.length)layers=priorLayers(JSON.stringify([{name:"Positions",visible:true,marks:old.map(m=>({
        start:Math.max(0,m.t-5000),end:Math.min(duration,m.t+5000),note:m.note,point:m.point}))}]));
    }
  }catch{readOnly=true;status.textContent="Draft unreadable · original protected";}
  type HistoryEntry={doc:string;layer:number};
  const pos=new Vector3(),undo:HistoryEntry[]=[],redo:HistoryEntry[]=[];
  let active=0,selected:Mark|undefined,placing=false,now=0,cam:Camera|undefined;
  let boxMode=false,picked=new Set<Mark>(),clipboard:Mark[]=[];
  let isolated=false,scrollBeforeSolo=0;
  const snapshot=()=>JSON.stringify(documentValue());
  let previous=snapshot(),historyLayer=active;
  const resolved=new Map<Layer,Window[]>();
  const projection=planProjection();
  const expandedLayers=new WeakSet<Layer>(),objectRows=new Map<Mark,ObjectRow>();
  function cancelAim(){
    if(!eventAim)return;
    eventAim=undefined;edit();
  }
  function chooseEvent(event:FightEvent,layer?:Layer,all=false,template?:Rule){
    timing.close();exact.close();links.close();inspector.clearToast();
    if(isolated){isolated=false;lanes.classList.remove("isolated");}
    if(layer){active=layers.indexOf(layer);events.remember(event,layer);eventAim=undefined;}
    else eventAim=aimAtEvent(event,all,template,room?undefined:evidence);
    edit();
    if(event.at!==undefined){
      if(timeline&&timeline.length>100000)timeline.focus(event.at,60000);
      jumpTo(event.at);
    }
    if(layer)revealTrack();
    refresh();
  }
  function blankPlan(){
    const first=layers[0];
    return layers.length===1&&!steps.length&&!first.marks.length&&first.visible&&!first.locked&&
      first.name==="Positions"&&first.rule.trigger.kind==="always";
  }
  function placeOnEvent(){
    if(!eventAim)return;
    const {layer,event}=eventAim;
    events.remember(event,layer);eventAim=undefined;
    if(blankPlan())layers[0]=layer;
    else {active=layers.length;layers.push(layer);}
  }
  const events=planEvents(root,signal,{
    catalog:room?.options,e:evidence,now:()=>now,layers:()=>layers,phases:()=>phases,resolved,
    active:()=>layers[active],aim:()=>eventAim,route:()=>routing,choose:chooseEvent,
    whole(){
      const layer=layers.find(l=>l.rule.trigger.kind==="always"&&l.visible&&!l.locked);
      const rule=newLayer("").rule;
      chooseEvent({rule,group:"",source:"always",key:"always",count:0},layer);
    },
    open(){inspector.view("events");},
    inspect(layer){chooseLayer(layers.indexOf(layer));inspector.reveal(true);},
    cancel:cancelAim,seek:jumpTo,start(key){inspector.clearArena();studio?.use(key);}
  });
  const inspector=layerPanel(root,signal,{
    events,cancelAim,aiming:()=>!!eventAim,
    repaint(){
      studio?.destination();
      if(!eventAim)revealTrack();
      refresh();
    },
    canFollowTime:()=>!placing&&!drawing.creating&&!pending&&!builder.visible()&&!draft&&
      !root.matches(".movingDrawing,.retiming,.boxing,.drawing")&&
      !document.activeElement?.matches("input,textarea,select,[contenteditable=true]"),
    filterTrack(i,hidden){lanes.children[i]?.classList.toggle("outsideNow",hidden);},
    room:!!room,duration,now:()=>now,range,layers:()=>layers,active:()=>active,solo:()=>isolated,
    route:()=>routing,picked:()=>picked,resolved,linkedSteps:l=>steps.filter(s=>s.layers.includes(layers.indexOf(l))).length,
    activate:chooseLayer,select:selectObject,
    add:(name,move,span)=>addTimedLayer(span,name,move),
    rename(i,name){layers[i].name=name;save();render();notes.rename();},
    duplicate(i){
      const copy=structuredClone(layers[i]);
      for(const m of copy.marks)delete m.privateNotes;
      delete copy.locked;
      copy.name=copy.name.slice(0,28)+" · Copy";
      const before=layers.slice();
      active=i+1;layers.splice(active,0,copy);selected=undefined;
      remapSteps(steps,before,layers);save();render();revealTrack();
    },
    remove:i=>changeOrder(i),reorder:changeOrder,
    visibility:toggleVisibility,lock:toggleLock,isolate:solo,transfer:moveItems,
    timing:openTiming,seek:jumpTo,fixed:fixedTime,
    always(i){
      if(layers[i].rule.trigger.kind==="always")return;
      applyLink(layers[i],newLayer("").rule,false);
      inspector.say(layers[i].name+" · Always",true);
    },
    advanced(i){advancedTiming(i,true);},
    link(i){
      chooseLayer(i);
      if(room){advancedTiming(i);timing.findEvent();}
      else links.pick(layers[i]);
    },
    transform(i){
      const layer=layers[i];
      if(layer.marks.some(held)){fixedHint();return;}
      active=i;timing.close();edit(layer.marks[0]);builder.open(layer.marks);
    },
    checks(i){active=i;timing.close();edit();review.bulk(layers[i]);},
    notes:(l,m)=>notes.detail(l,m),badge,tool(key){inspector.clearArena();studio?.use(key);},
    undo(){restore(undo,redo);inspector.focusAfter(active);}
  });
  const lanes=room?inspector.list:root.querySelector<HTMLElement>(".layers")!;
  inspector.panel.hidden=tools.hidden;
  inspector.saveStatus.replaceWith(status);status.className="planStatus";status.setAttribute("role","status");
  button("movePicked").onclick=()=>inspector.moveSelection(button("movePicked"));
  const notifyConflicts=conflictNotice(root,signal,(layer,mark)=>{
    active=layers.indexOf(layer);expandedLayers.add(layer);selected=mark;picked.clear();render();
    objectRows.get(mark)?.row.scrollIntoView({block:"center"});
  });
  let conflictInterval=-1,overridden=new Set<Mark>();
  let draft:{layer:Layer;windows:Window[];rule:Rule;follow?:boolean}|undefined;
  let marker:number|undefined,stamp:number|undefined,overlay=false;
  const compare=document.createElement("button");compare.className="comparePlan";compare.textContent="Show plan";
  compare.hidden=true;root.querySelector(".team")?.before(compare);
  let frozen:Strategy|undefined;
  function syncPhases(){
    if(!phaseListener)return;
    const source=frozen?frozen.phases??[]:phases;
    const latest=JSON.stringify([!!frozen,source]);
    if(previousPhases!==latest){previousPhases=latest;phaseListener(source,!!frozen);}
  }
  let inspection:{time:number;marks:Map<Mark,Reading[]>}|undefined;
  const review=assignments(root,evidence,{document:documentValue,time:()=>now,save(){save();render();},
    rosterChanged:refresh,
    show(doc){frozen=doc;syncPhases();render();},
    jump(time,marks){inspection={time,marks};seek(time);refresh();},
    clear(){if(inspection){inspection=undefined;refresh();}},signal,ops});
  button("assign").onclick=()=>{if(selected){notes.close();builder.close();drawing.reset();refresh();timing.close();review.edit(layers[active],selected);}};
  const choices=document.createElement("section");
  choices.className="planFiles smoke";choices.hidden=true;root.append(choices);
  const card=document.createElement("section");
  card.className="liveCall smoke";card.hidden=true;
  card.innerHTML=`<div><small></small><b></b>
    <button class="loopCall" aria-label="Replay mechanic" title="Loop this recorded mechanic">↻</button>
    <button aria-label="Previous plan event" title="Previous plan event">‹</button>
    <button aria-label="Next plan event" title="Next plan event">›</button>
    <button aria-label="Hide plan" title="Hide plan">×</button></div><p></p>`;
  root.append(card);
  const [loopCall,backCall,nextCall,hideCall]=card.querySelectorAll("button");
  const phaseLabel=card.querySelector("small")!,callTitle=card.querySelector("b")!,detail=card.querySelector("p")!;
  let calls=liveCalls([],[],resolved,duration),lastCall:ReturnType<typeof calls.at>,lastActive=false;
  function showCall(){
    if(!overlay||!calls.count){if(!card.hidden)card.hidden=true;return;}
    const current=calls.at(now),next=calls.next(now),event=current??next;
    const noPrev=!calls.previous(now);
    if(loopCall.hidden!==(!event||!!frozen))loopCall.hidden=!event||!!frozen;
    if(backCall.disabled!==noPrev)backCall.disabled=noPrev;
    if(nextCall.disabled===!!next)nextCall.disabled=!next;
    if(!card.hidden&&lastCall===event&&lastActive===!!current)return;
    card.hidden=false;lastCall=event;lastActive=!!current;
    card.classList.toggle("onCue",!!current);
    phaseLabel.textContent=current?"Now":next?"Next":"Done";
    callTitle.textContent=event?.step.title??"No more plan events";
    detail.textContent=current?.step.instruction??"";
    detail.hidden=!detail.textContent;
    if(current&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
      detail.animate([{opacity:.4,transform:"translateY(3px)"},{opacity:1,transform:"none"}],{duration:140});
  }
  loopCall.onclick=()=>{
    const event=calls.at(now)??calls.next(now);
    if(event&&!frozen)presenter?.begin(steps.indexOf(event.step),event.start);
  };
  backCall.onclick=()=>{const hit=calls.previous(now);if(hit)seek(hit.start);};
  nextCall.onclick=()=>{const hit=calls.next(now);if(hit)seek(hit.start);};
  hideCall.onclick=()=>setOverlay(false);
  function canCompare(){
    hideCall.title=session?.all&&demo?"Hide for this boss":"Hide plan";
    hideCall.setAttribute("aria-label",hideCall.title);
    compare.hidden=!tools.hidden||(!offersGuides&&!source&&!review.available()&&!layers.some(l=>l.marks.length));
    compare.textContent=routing?(overlay?"Hide route":"Show route"):session?.book&&book?(overlay?"Raid plan active ▾":"Raid plan ▾"):offersGuides&&session?.all&&(overlay?demo:!source)?"Raid guides ▾":
      source||offersGuides?(overlay?"Plan active ▾":"Apply plan ▾"):overlay?"Hide plan":"Show plan";
  }
  compare.title="Hold C to temporarily hide the plan";
  window.addEventListener("keydown",ev=>{
    if(ev.code==="KeyC"&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&!room&&(overlay||!tools.hidden)&&
      !(ev.target instanceof HTMLInputElement||ev.target instanceof HTMLSelectElement||ev.target instanceof HTMLTextAreaElement))root.classList.add("actualOnly");
  },{signal});
  const reveal=()=>root.classList.remove("actualOnly");
  window.addEventListener("keyup",ev=>{if(ev.code==="KeyC")reveal();},{signal});
  window.addEventListener("blur",reveal,{signal});
  function setOverlay(on:boolean){
    props.length=0;overlay=on;frozen=undefined;syncPhases();review.overlay(on);reveal();
    root.classList.toggle("comparePlanOn",on);
    if(routing&&session)session.route=on?key:undefined;
    else session?.set(sessionKey,on?demo?"guide":"mine":"off");
    canCompare();compare.setAttribute("aria-pressed",String(on));
    art.style.display=on||!tools.hidden?"block":"none";
    if(on)render();else {notifyConflicts([]);missing.hidden=true;for(const item of items)for(const {el} of allInstances(item))el.hidden=true;}
    if(!on)card.hidden=true;
    else if(steps.length&&!calls.count)notice("No matching plan events on this pull");
    refresh();requestScene();
  }
  // Changing the active plan never imports over a draft. Keep both editable
  // documents and their undo histories isolated, even with storage disabled.
  function captureDraft(){
    return {doc:documentValue(),readOnly,undo:undo.slice(),redo:redo.slice(),active,status:status.textContent};
  }
  const drafts=new Map<string,ReturnType<typeof captureDraft>>();
  function activateDraft(target:string,guide:boolean,doc:Strategy,cached?:ReturnType<typeof captureDraft>){
    drafts.set(key,captureDraft());
    useDoc(doc);key=target;demo=guide;
    readOnly=cached?.readOnly??false;
    undo.splice(0,undo.length,...cached?.undo??[]);redo.splice(0,redo.length,...cached?.redo??[]);
    active=cached?.active??0;selected=undefined;picked.clear();isolated=false;
    previous=snapshot();historyLayer=active;inspector.close();status.textContent=cached?.status??(guide?"Guide copy":"Your plan");
  }
  const routeButton=button("routeMode");
  routeButton.hidden=!route;
  let previousPlan={key,demo};
  function toggleRoute(){
    if(!route||!session)return;
    const target=routing?previousPlan.key:route.key;
    let next=drafts.get(target);
    if(!next){
      try{
        const rows=route.load(localStorage);
        next={doc:{version:3,map:scene.map,encounter,name:"Route",layers:rows},active:0,
          readOnly:false,status:"Route · This recording",undo:[],redo:[]};
      }catch{notice("Could not open this route · current plan kept",true);return;}
    }
    if(!routing)previousPlan={key,demo};
    routing=!routing;
    session.route=routing?route.key:undefined;
    activateDraft(target,!routing&&previousPlan.demo,next.doc,next);
    routeButton.setAttribute("aria-pressed",String(routing));
    routeButton.title=routing?"Return to the pull plan":"Plan a route across pulls on this map";
    button("files").hidden=routing;
  }
  routeButton.onclick=()=>{
    files.hidden=true;drawing.reset();builder.close();objects.close();notes.close();review.close();follow.close();
    toggleRoute();presenter?.changed();presenter?.enable(!routing);syncPhases();render();requestScene();
  };
  function switchPlan(guide:boolean,all=false,target=guide?guideKey(encounter):personalKey){
    choices.hidden=true;
    if(target!==key||guide!==demo){
      try{
        const cached=drafts.get(target);
        const raw=!cached&&localStorage.getItem(target);
        const doc=cached?.doc??(raw?readPlan(raw,guide):guide?buildGuide():undefined);
        if(!doc){notice("No saved plan for this encounter");return;}
        activateDraft(target,guide,doc,cached);
        presenter?.changed();
      }catch{notice("Could not open this plan · current plan kept",true);return;}
    }
    if(all){session?.guides(true);book=undefined;personalKey=defaultKey;}
    setOverlay(true);
    return true;
  }
  function selectBook(next?:RaidIndex){
    if(!session)return;
    const assigned=next?.bosses.includes(encounter);
    const target=assigned?sectionKey(next!.key,encounter):defaultKey;
    if(assigned){
      if(!switchPlan(false,false,target))return;
    }else{
      if(key!==defaultKey){
        // Restore the original single-encounter workspace even if no draft was saved.
        if(!drafts.has(defaultKey)&&!localStorage.getItem(defaultKey)){
          drafts.set(defaultKey,{doc:{version:3,name:chapter.title,map:scene.map,encounter,layers:[newLayer("Positions")]},active:0,undo:[],redo:[],status:"",readOnly:false});
        }
        if(!switchPlan(false,false,defaultKey))return;
      }
      setOverlay(false);
    }
    personalKey=target;book=next;session.useBook(next?.key);canCompare();
  }
  compare.onclick=()=>{
    if(routing||!source&&!offersGuides){setOverlay(!overlay);return;}
    const heading=document.createElement("b");heading.textContent=chapter.title;
    choices.replaceChildren(heading);
    function option(label:string,action:()=>void){
      const b=document.createElement("button");b.textContent=label;
      b.onclick=()=>{choices.hidden=true;action();};choices.append(b);
    }
    if(session){
      for(const row of books())option("Whole raid · "+row.name+(book?.key===row.key?"  ✓":""),()=>selectBook(row));
      if(book)option("Turn off raid plan",()=>selectBook());
    }
    if(offersGuides&&session){
      if(!session.all||source&&(!overlay||!demo))option("All boss guides",()=>{
        if(source)switchPlan(true,true);
        else {session.guides(true);book=undefined;personalKey=defaultKey;canCompare();}
      });
      if(session.all)option("Turn off raid guides",()=>{
        session.guides(false);
        if(overlay&&demo)setOverlay(false);
        else canCompare();
      });
    }
    if(source&&!session?.all)option("Boss guide"+(overlay&&demo?"  ✓":""),()=>switchPlan(true));
    let mine=demo?drafts.get(personalKey)?.doc.layers.some(l=>l.marks.length):layers.some(l=>l.marks.length);
    if(demo&&!mine)try{mine=!!localStorage.getItem(personalKey);}catch{}
    if(mine||review.available()&&!demo)option((covered()?"Raid section":demo?"My plan":"My plan · "+planName)+(overlay&&!demo?"  ✓":""),()=>switchPlan(false));
    if(overlay)option(session?.all&&demo?"Hide for this boss":"Hide plan",()=>setOverlay(false));
    popup(choices,compare);
  };
  window.addEventListener("keydown",ev=>{if(ev.key==="Escape")choices.hidden=true;},{signal});
  const palette=document.createElement("div");palette.className="markPalette smoke";palette.hidden=true;root.append(palette);
  const files=document.createElement("div");files.className="planFiles smoke";files.hidden=true;root.append(files);
  const formation=document.createElement("div");formation.className="planFiles formationMenu smoke";formation.hidden=true;root.append(formation);
  const ink=inkRenderer(floor);
  const art=ink.surface;root.append(art);
  // Finishing a path returns to Select on pointerup. Only a gesture that
  // started in Select should open the label editor on the following dblclick.
  let selectDown=false;
  window.addEventListener("pointerdown",e=>{
    selectDown=!e.button&&overArena(e)&&!studio?.erasing&&!boxMode;
  },{signal,capture:true});
  // The chooser sits above both an in-progress drawing and its event draft.
  window.addEventListener("keydown",ev=>{
    if(ev.key==="Escape"&&studio?.dismissChooser()){ev.preventDefault();ev.stopImmediatePropagation();}
  },{signal,capture:true});
  const drawing=drawingTool(root,canvas,signal,ink,{
    camera:()=>cam,ground:groundAt,floor,refresh,preview:paintPlan,
    toolChanged(kind,rectangle,primitive){studio?.drawing(kind,rectangle,primitive);},
    begin(){
      if(!canPlace())return false;
      timing.close();inspector.clearArena();edit();placing=false;button("place").setAttribute("aria-pressed","false");
      hint.textContent="";return true;
    },
    create(mark){placeMark(mark,now);},
    changed(){save();render();}
  });
  const builder=formationTool(root,canvas,signal,{
    camera:()=>cam,ground:groundAt,floor,refresh,slots:()=>freeSlots(40,layers),
    changed(){save();render();},
    create(layout,positions){
      const marks=slotMarks(positions,layers);
      const layer=newLayer(layout);
      layer.marks=marks;
      if(layers.length===1&&layers[0].visible&&!layers[0].marks.length&&layers[0].name==="Positions"&&layers[0].rule.trigger.kind==="always")layers[0]=layer;
      else {active=layers.length;layers.push(layer);}
      selected=marks[0];save();render();
      lanes.children[active]?.scrollIntoView({block:"nearest"});
    }
  });
  button("arrange").onclick=()=>{
    if(builder.visible()){builder.close();return;}
    timing.close();review.close();drawing.reset();builder.open();
  };
  button("fromRaid").hidden=!ops;
  button("fromRaid").onclick=()=>{
    if(!ops)return;
    if(!formation.hidden){formation.hidden=true;return;}
    const time=Math.round(now),{spots,dead,missing}=capturePositions(evidence,ops.at,time);
    const observed=spots.filter(p=>p.observed).length;
    const title=document.createElement("b"),counts=document.createElement("small"),note=document.createElement("small");
    title.textContent="Raid formation · "+timecode(time);
    counts.textContent=observed+" recorded · "+(spots.length-observed)+" estimated · "+dead+" dead · "+missing+" missing";
    note.textContent="Only available positions are copied. Ctrl+Shift-drag to move the layer.";
    formation.replaceChildren(title,counts);
    for(const names of [false,true]){
      const b=document.createElement("button");
      b.disabled=!spots.length;
      b.textContent=names?"Copy with player names":"Copy as class slots";
      b.onclick=()=>{
        formation.hidden=true;
        const layer=newLayer("Formation "+(layers.length+1));
        layer.marks=formationMarks(spots,names);
        active=layers.length;layers.push(layer);selected=layer.marks[0];save();render();
        lanes.children[active]?.scrollIntoView({block:"nearest"});
      };
      formation.append(b);
    }
    formation.append(note);popup(formation,button("fromRaid"));
  };
  function popup(panel:HTMLElement,anchor:HTMLElement){
    panel.hidden=!panel.hidden;
    if(panel.hidden)return;
    const r=anchor.getBoundingClientRect();
    panel.style.left=Math.max(6,Math.min(innerWidth-panel.offsetWidth-6,r.left))+"px";
    panel.style.top=(r.bottom+panel.offsetHeight+6<innerHeight?r.bottom+6:Math.max(6,r.top-panel.offsetHeight-6))+"px";
  }
  window.addEventListener("pointerdown",e=>{
    if((e.target as Element).closest(".studioLibrary,.studioRail"))timing.close();
    if(!choices.contains(e.target as Node)&&!compare.contains(e.target as Node))choices.hidden=true;
    if(!palette.contains(e.target as Node)&&!(e.target as Element).closest(".marks"))palette.hidden=true;
    if(!files.contains(e.target as Node)&&!(e.target as Element).closest(".files"))files.hidden=true;
    if(!formation.contains(e.target as Node)&&!(e.target as Element).closest(".fromRaid"))formation.hidden=true;
  },{signal,capture:true});
  files.innerHTML='<b>Encounter plan</b><button class="exportPlan">Save a copy…</button><button class="importPlan">Open plan…</button><input type="file" accept=".json" hidden><small></small>';
  const message=files.querySelector("small")!,file=files.querySelector<HTMLInputElement>('input[type="file"]')!;
  const rename=document.createElement("input");
  rename.className="planName";rename.setAttribute("aria-label","Plan name");rename.maxLength=256;
  files.querySelector("b")!.after(rename);
  rename.onchange=()=>{
    const name=rename.value.trim();
    if(name&&!readOnly&&!frozen&&name!==planName){planName=name;save();}
    rename.value=planName;
  };
  rename.onkeydown=e=>{
    if(e.key==="Escape")rename.value=planName;
    if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();e.stopPropagation();rename.blur();}
  };
  if(raid.arenas?.includes(encounter)){
    const detach=document.createElement("button");detach.textContent="Open without replay";
    detach.onclick=()=>location.assign(keepRun((demo?guideURL(encounter):"/?plan="+encounter)+"&return="+scene.fight+"&ms="+Math.round(now)));
    files.prepend(detach);
  }
  if(source){
    const use=document.createElement("button");
    use.className="applyGuide";use.textContent=demo?"Reset guide copy":"Use boss guide…";
    use.onclick=()=>{
      if(!demo&&(layers.some(layer=>layer.marks.length)||steps.length||phases.length||layers.length>1)&&
        !window.confirm("Replace your current plan with this guide? You can restore the previous plan from Plan file."))return;
      try{loadCopy(buildGuide());}
      catch(e){message.textContent=e instanceof Error?e.message:String(e);}
    };
    files.prepend(use);
  }
  const notes=planNotes(root,signal,button("privateNote"),{
    layers:()=>layers,save,badge,changed:mark=>objectRows.get(mark)?.label(),
    locate(layer,mark){
      active=layers.indexOf(layer);edit(mark);
      lanes.children[active]?.scrollIntoView({block:"nearest"});
      if(room)return;
      const windows=resolved.get(layer)??[];
      if(layer.rule.trigger.kind==="clips"){
        if(!clipContains(mark,now,duration))seek(Math.min(duration,(mark.start+mark.end)/2));
      }else if(windows.length&&!activeWindow(windows,now,duration))seek(windows[0].start);
    }
  });
  const browseNotes=document.createElement("button");
  browseNotes.textContent="Private notes…";
  browseNotes.onclick=()=>{files.hidden=true;notes.browse();};
  files.insertBefore(browseNotes,files.querySelector(".exportPlan"));
  const recovery=document.createElement("button");
  recovery.textContent="Restore before import";
  files.insertBefore(recovery,message);
  const original=document.createElement("button");
  original.textContent="Save original plan…";
  original.onclick=()=>{savePlanFile(metadata.legacy?.plan,"Original plan.json");files.hidden=true;};
  files.insertBefore(original,recovery);
  button("files").onclick=()=>{
    original.hidden=!metadata.legacy?.plan;
    const annotated=!original.hidden||layers.some(l=>l.marks.some(m=>m.privateNotes));
    message.textContent=!portable?"Local draft · no encounter ID":!original.hidden?
      "Private backup includes all original pages and notes. Use Present → Share for a raid copy.":annotated?
      "Save a copy includes private notes and comments. Use Present → Share for a raid copy.":
      demo?"Guide edits are saved separately from your plan.":"Shared across attempts of "+chapter.title;
    message.classList.toggle("privateWarning",!!portable&&annotated);
    recovery.hidden=true;
    try{recovery.hidden=!portable||!localStorage.getItem(key+".backup");}catch{}
    const apply=files.querySelector(".applyGuide");
    if(apply)apply.textContent=demo?"Reset guide copy":"Use boss guide…";
    rename.value=planName;rename.disabled=readOnly||!!frozen;
    popup(files,button("files"));
  };
  const download=files.querySelector<HTMLButtonElement>(".exportPlan")!;
  const upload=files.querySelector<HTMLButtonElement>(".importPlan")!;
  download.disabled=upload.disabled=!portable;
  upload.title="Forever plans and original Pull Fiction project backups";
  download.onclick=()=>{
    savePlanFile(documentValue(),chapter.title+".forever.json");files.hidden=true;
  };
  function loadCopy(doc:Strategy){
    if(routing)throw Error("Switch off Route before importing a pull plan");
    if(!readOnly){
      try{
        const fresh=localStorage.getItem(key)===null;
        const raw=JSON.stringify(doc);
        storeImport(localStorage,key,snapshot(),raw);
        if(portable)saveDraft(localStorage,key,raw,Date.now(),fresh);
      }
      catch{throw Error("Storage full or unavailable · current plan kept");}
    }
    useDoc(doc);active=0;selected=undefined;isolated=false;
    save();render();files.hidden=true;
  }
  recovery.onclick=()=>{
    try{loadCopy(readStrategy(localStorage.getItem(key+".backup")??"",scene.map,encounter));}
    catch{message.textContent="Backup unavailable · current plan kept";}
  };
  upload.onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files?.[0];file.value="";if(!f)return;
    try{
      const current=raid.chapters.find(c=>c.id===scene.fight);
      const pull=!room&&current&&raid.recording?{...current,recording:raid.recording}:undefined;
      const result=await openPlanFile(f,{map:scene.map,encounter,floor,pull});
      if(signal.aborted)return;
      if(result.doc)loadCopy(result.doc);
      else{files.hidden=true;previewImport(root,signal,chapter.title,result,loadCopy);}
    }catch(error){message.textContent=error instanceof Error?error.message:"Could not open plan";}
  };
  function badge(mark:Pick<Mark,"marker"|"stamp"|"spell">){
    const icon=document.createElement("i");
    if(mark.marker&&raid.raidMarks)return raidMark(mark.marker);
    if(mark.stamp){
      const img=document.createElement("img");img.src="/icon/"+mark.stamp+".png";img.alt="";img.draggable=false;
      if(mark.spell)img.dataset.spell=String(mark.spell);
      icon.append(img);
    }
    return icon;
  }
  function markLabel(el:HTMLElement,m:Mark){
    el.classList.toggle("inkLabel",!!m.shape||!!m.to||!!m.ink||!!m.color);
    el.style.setProperty("--drawing-color",paintColor(m));
    if(m.token){
      const name=m.assignment?assignee(m.assignment):m.token;
      el.classList.add("formationToken");
      el.classList.toggle("slotDot",m.token==="Slot"&&!m.note&&/^Slot \d+$/.test(name));
      el.style.setProperty("--role",classes[m.token]??(m.token==="Slot"?"var(--a)":"#d0d5d9"));
      const label=document.createElement("span");label.textContent=m.note||name;
      el.replaceChildren(label);
      const symbol=roleSymbol(m.token);
      if(symbol){
        el.classList.add("roleToken");el.style.setProperty("--role",symbol.style.color);
        el.prepend(symbol);el.dataset.tip=m.token+" · Planned position";
      }
      el.dataset.short=name.match(/\d+$/)?.[0]??name.slice(0,2);
      el.setAttribute("aria-label",label.textContent);
      el.title=name+" · "+(m.estimated===undefined?"Planned slot":m.estimated?"Copied from reconstructed position":"Copied from recorded position")+" · Ctrl+Shift-drag to move layer";
      return;
    }
    el.title="Drag to move · Double-click to edit text · Ctrl+Shift-drag to move layer";
    el.classList.toggle("noCaption",!m.note&&!m.assignment&&!m.marker&&!m.stamp&&!!toolOf(m));
    if(el.classList.contains("noCaption"))el.setAttribute("aria-label","Select "+drawingName(m).toLowerCase());
    else el.removeAttribute("aria-label");
    const spell=m.spell??m.groundSpell;
    const name=spell?stats.combat.spells[spell]?.name:undefined;
    const automatic=m.marker?markerNames[m.marker-1]:name??(m.stamp?iconNames.get(m.stamp):undefined);
    const caption=m.note&&m.note!==automatic?m.note:"";
    el.textContent=m.marker||m.stamp?caption:m.note||drawingName(m);
    el.classList.toggle("marked",!!(m.marker||m.stamp));
    el.classList.toggle("planSpell",!!(m.stamp||m.groundSpell));
    el.classList.toggle("symbolOnly",!!(m.stamp||m.marker)&&!caption&&!m.assignment);
    if(m.marker||m.stamp)el.prepend(badge(m));
    if(m.stamp||m.groundSpell)el.append(planBadge());
    if(m.marker||m.stamp||m.groundSpell){
      const area=markerArea(m),native=spell?footprint(spell,scene.version):undefined;
      const label=automatic||m.note||"Marker";
      const size=area?dimension(area)+(native&&dimension(native)===dimension(area)?" · "+(native.source??"Client"):" · Custom"):"";
      el.dataset.tip=[label,m.groundSpell?"Planned effect":"Plan marker",size,caption,el.title].filter(Boolean).join("\n");
      el.setAttribute("aria-label",["Planned",label,size,caption].filter(Boolean).join(" "));
    }
    if(m.anchor?.kind==="affected"&&m.anchor.dispelFirstWith){
      const call=document.createElement("span");call.className="priorityDispel";call.hidden=true;el.append(call);
    }
    if(m.anchor?.kind==="affected"&&(m.anchor.range||m.anchor.timer)){
      const timer=document.createElement("time");timer.hidden=true;el.append(timer);
    }
    if(m.assignment){
      const who=document.createElement("small");
      who.textContent=assignee(m.assignment);el.append(who);
    }
  }
  const stamps=new Map<number,{name:string;icon:number}>();
  for(const id of room?.abilities??[]){
    const info=stats.combat.spells[id];if(info?.icon)stamps.set(id,{icon:info.icon,name:info.name});
  }
  for(const boss of stats.bosses){
    const u=stats.combat.units[boss.id];
    for(const id of [...u.casts.map(a=>a.spell),...u.releases.map(a=>a[1]),...u.auras.filter(a=>a.source===boss.id).map(a=>a.spell)]){
      const info=stats.combat.spells[id];if(id!==1&&info?.icon)stamps.set(id,{icon:info.icon,name:info.name});
    }
  }
  // Several abilities can share one icon. Only infer unambiguous stamp names.
  const iconNames=new Map<number,string|undefined>();
  for(const {icon,name} of stamps.values()){
    iconNames.set(icon,iconNames.has(icon)&&iconNames.get(icon)!==name?undefined:name);
  }
  let stampName="";
  function choice(name:string,index?:number,image?:number){
    const b=document.createElement("button");b.title=name;b.setAttribute("aria-label",name);
    b.append(badge({marker:index,stamp:image}));palette.append(b);
    b.onclick=()=>{
      palette.hidden=true;edit(undefined,[],false,true);marker=index;stamp=image;stampName=name;
      hint.textContent="Place "+name+" on the ground";
      button("marks").textContent=name+" ▾";
    };
  }
  const copyWorld=document.createElement("button");
  let markerRevision=0;
  const beacons=()=>copyBeacons(markers?.spans??[],now);
  if(markers&&raid.raidMarks){
    copyWorld.className="copyWorld";palette.append(copyWorld);
    copyWorld.title="Create a new layer from the recorded positions at the playhead";
    copyWorld.onclick=()=>{
      const marks=beacons();
      if(!marks.length||layers.length>=256)return;
      const layer=newLayer("World markers");
      layer.marks=marks;
      palette.hidden=true;active=layers.length;layers.push(layer);isolated=false;
      selected=marks[0];save();render();
    };
  }
  if(raid.raidMarks){
    const heading=document.createElement("small");heading.textContent="Plan beacons";palette.append(heading);
    markerNames.forEach((name,i)=>choice(name,i+1));
  }
  if(stamps.size){
    const heading=document.createElement("small");heading.textContent="Boss abilities";palette.append(heading);
    for(const {icon,name} of stamps.values())choice(name,undefined,icon);
  }
  button("marks").hidden=!raid.raidMarks&&!stamps.size;
  function syncCopy(){
    const count=beacons().length;
    const label=count?"Copy "+count+" from replay":"No markers here";
    if(copyWorld.textContent!==label)copyWorld.textContent=label;
    copyWorld.disabled=!count||layers.length>=256;
  }
  button("marks").onclick=()=>{if(markers)syncCopy();popup(palette,button("marks"));};
  type Instance={el:HTMLButtonElement;path:ReturnType<typeof ink.path>;display?:Mark};
  type Item=Instance&{mark:Mark;clip:HTMLButtonElement;group:Mark[];layer:Layer;copies?:Instance[]};
  const items:Item[]=[];
  const cover=Array.from(root.querySelectorAll<HTMLElement>(".bar,.units,.subjects,.planTools,.drawingTool,.layerPanel,.transport,.group,.map,.meter,.investigation,.planNotes,.liveCall"));
  let tactical:Stage["tactical"]|undefined;
  const obstacles:Box[]=[];
  let hasLabels=false,changedBounds=true;
  const invalidateBounds=()=>{
    changedBounds=true;
    if(hasLabels)projection.invalidate();
  };
  const panelSizes=new ResizeObserver(entries=>{
    // On compact screens the controls wrap. Keep the next tool immediately
    // below the last row, including when a drawing's style options expand.
    for(const entry of entries){
      const size=entry.borderBoxSize[0]?.blockSize??(entry.target as HTMLElement).offsetHeight;
      if(entry.target===tools&&size)root.style.setProperty("--control-height",size+"px");
      if(entry.target.classList.contains("drawingTool"))root.style.setProperty("--drawing-height",size?size+8+"px":"0px");
    }
    invalidateBounds();
  });
  for(const panel of cover)panelSizes.observe(panel);
  window.addEventListener("pointerup",invalidateBounds,{signal});
  window.addEventListener("resize",invalidateBounds,{signal});
  signal.addEventListener("abort",()=>panelSizes.disconnect(),{once:true});
  const recorded=ops&&recordedDrawings(evidence,ops.at,floor,ops.displayAt);
  // A visible aura must stay with its rendered player between samples.
  // Position capture, traces and assignment checks still use raw evidence.
  const locate=ops&&anchorResolver(evidence,(u,t)=>u.type==="Player"||u.type==="NPC"?ops.displayAt(u,t):ops.at(u,t));
  function opening(layer:Layer,live=false){
    if(!recorded||!locate||params.has("ms")||!["highlight","walkthrough"].includes(params.get("opening")??""))return;
    const current=(t:number)=>calls.at(t)?.layer,windows=resolved.get(layer)??[];
    const step=steps.find(s=>s.cue!==undefined&&layers[s.cue]===layer);
    return exampleOpening(layer,windows,duration,current,recorded,
      (m,t)=>locate.current(m.anchor!,t,layer,windows).filter(c=>c.point).length,live,step&&preferredWave(step,raid.recording,scene.fight));
  }
  const missing=document.createElement("div");
  missing.className="anchorGap smoke";missing.hidden=true;root.append(missing);
  const follow=anchorMenu(root,button("followMark"),evidence,room,signal,()=>ops?.selected?.()??0,popup,(m,next,here,replay)=>{
    if(!selected||m!==selected||layers[active].locked)return;
    const owner=layers[active];
    if(here&&m.anchor&&locate){
      const centers=locate.current(m.anchor,now,owner,resolved.get(owner)??[]);
      const point=centers.length===1&&centers[0].point;
      const moved=point&&atCenter(m,point,floor);
      if(!moved){notice(centers.length>1?"Several bearers · Choose a single occurrence":"No position on supported floor",true);return;}
      Object.assign(m,moved);
    }
    if(next)m.anchor=next;else delete m.anchor;
    if(replay)m.replay=replay;else delete m.replay;
    save();render();
  });
  const held=(m:Mark)=>!room&&!!m.anchor;
  const objects=planObjects(root,button("objects"),{
    layers:()=>layers,picked:()=>picked,solo:()=>isolated?layers[active]:undefined,badge,
    anchor:follow.label,markName:m=>m.stamp?iconNames.get(m.stamp):undefined,
    choose(marks){
      choose(marks,false);
      if(!marks.length)return;
      const layer=layers[active],mark=marks.at(-1)!;
      lanes.children[active]?.scrollIntoView({block:"nearest"});
      if(room)return;
      if(layer.rule.trigger.kind==="clips"){
        if(!clipContains(mark,now,duration))seek(Math.min(duration,(mark.start+mark.end)/2));
      }else{
        const windows=resolved.get(layer)??[];
        if(windows.length&&!activeWindow(windows,now,duration))seek(windows[0].start);
        else if(!windows.length)notice("Selected · No matching interval on this pull");
      }
    },
    reveal(layer){
      if(!layer.visible)layer.visible=true;
      else if(layer.locked)layer.locked=false;
      else {solo(active);return;}
      save();render();
    }
  });
  cover.push(objects.panel);panelSizes.observe(objects.panel);
  signal.addEventListener("abort",objects.close,{once:true});
  const fixedHint=()=>notice("Following a unit · Open Options → Follow to detach",true);
  function allInstances(i:Item){return i.copies?[i,...i.copies]:[i];}
  function extra(i:Item,n:number){
    const copies=i.copies??=[];
    if(!copies[n]){
      const el=i.el.cloneNode(true) as HTMLButtonElement;
      el.onclick=i.el.onclick;el.onpointerdown=i.el.onpointerdown;el.ondblclick=i.el.ondblclick;
      root.append(el);measureLabels.observe(el);
      copies[n]={el,path:ink.path()};
    }
    return copies[n];
  }
  function overArena(e:MouseEvent){
    return !tools.hidden&&!studio?.hand&&!placing&&!shown&&!builder.visible()&&
      !root.matches(".drawing,.clean,.boxing,.actualOnly")&&(e.target===canvas||(e.target as Element).matches(".tactical"));
  }
  function pickInk(e:Pick<PointerEvent,"clientX"|"clientY">){
    // Test every edge before interiors, so a large filled area can't swallow
    // thin routes, arrows or the outline of a smaller overlapping shape.
    for(const inside of [false,true])for(let i=items.length-1;i>=0;i--){
      const item=items[i];
      if(item.layer.locked)continue;
      for(const {path,el} of allInstances(item))if(!el.hidden&&path.hit(e.clientX,e.clientY,inside))return {item,el};
    }
  }
  let hovered:Layer|undefined,hoverFrame=0,hoverEvent:PointerEvent|undefined;
  function lightLayer(layer:Layer|undefined,ink=false){
    root.classList.toggle("overInk",ink);
    if(hovered===layer)return;
    for(const l of [hovered,layer]){
      if(!l)continue;
      const i=layers.indexOf(l),on=l===layer;
      lanes.children[i]?.classList.toggle("inkHover",on);
      inspector.hover(i,on);
      for(const item of items)if(item.layer===l){
        for(const v of allInstances(item))v.el.classList.toggle("inkHover",on);
      }
    }
    hovered=layer;events.trace(layer);
    if(!signal.aborted&&!tools.hidden&&!shown)paintPlan();
  }
  function clearHover(){
    if(hoverFrame)cancelAnimationFrame(hoverFrame);
    hoverFrame=0;hoverEvent=undefined;
    lightLayer(undefined);
  }
  function owner(target:EventTarget|null){
    const row=target instanceof Element?target.closest<HTMLElement>("[data-layer]"):null;
    return row?layers[Number(row.dataset.layer)-1]:undefined;
  }
  window.addEventListener("pointermove",e=>{
    if(e.buttons||tools.hidden||shown||boxMode||e.pointerType==="touch"){clearHover();return;}
    hoverEvent=e;
    if(hoverFrame)return;
    hoverFrame=requestAnimationFrame(()=>{
      hoverFrame=0;
      if(!hoverEvent)return;
      const hit=overArena(hoverEvent)?pickInk(hoverEvent):undefined;
      lightLayer(hit?.item.layer??owner(hoverEvent.target),!!hit);
      hoverEvent=undefined;
    });
  },{signal,passive:true});
  root.addEventListener("focusin",e=>{
    if(!tools.hidden&&!shown&&e.target instanceof Element&&e.target.matches(":focus-visible"))lightLayer(owner(e.target));
  },{signal});
  root.addEventListener("pointerleave",clearHover,{signal});
  window.addEventListener("blur",clearHover,{signal});
  signal.addEventListener("abort",clearHover,{once:true});
  // Keep the entire stroke in preview until release so Escape and undo
  // restore every touched object, including linked copies, together.
  const erasing=new Set<Mark>();
  function eraseStroke(e:PointerEvent){
    const events=new AbortController(),opts={signal:events.signal,capture:true};
    art.setPointerCapture(e.pointerId);
    root.classList.add("movingDrawing");
    const labels=items.filter(i=>!i.layer.locked).flatMap(item=>allInstances(item)
      .filter(v=>!v.el.hidden&&!v.el.classList.contains("noCaption"))
      .map(v=>({item,b:v.el.getBoundingClientRect()})));
    const touch=(x:number,y:number,restore:boolean)=>{
      const hit=labels.find(({b})=>x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)?.item??pickInk({clientX:x,clientY:y})?.item;
      if(!hit)return;
      if(restore)erasing.delete(hit.mark);else erasing.add(hit.mark);
    };
    let x=e.clientX,y=e.clientY;
    function trace(p:PointerEvent){
      if(p.pointerId!==e.pointerId)return;
      p.stopImmediatePropagation();
      const dx=p.clientX-x,dy=p.clientY-y,n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/6));
      for(let j=1;j<=n;j++)touch(x+dx*j/n,y+dy*j/n,p.altKey);
      x=p.clientX;y=p.clientY;paintPlan();
    }
    function finish(commit=false){
      events.abort();root.classList.remove("movingDrawing");
      if(commit&&erasing.size){
        for(const l of layers)if(!l.locked)l.marks=l.marks.filter(m=>!erasing.has(m));
        erasing.clear();selected=undefined;save();render();
        studio?.resumeErase();
      }else{erasing.clear();refresh();}
    }
    const cancel=()=>finish();
    window.addEventListener("pointermove",trace,opts);
    window.addEventListener("pointerup",p=>{if(p.pointerId===e.pointerId){trace(p);finish(true);}},opts);
    art.addEventListener("lostpointercapture",cancel,opts);
    art.addEventListener("pointercancel",cancel,opts);
    window.addEventListener("blur",cancel,opts);
    window.addEventListener("keydown",key=>{
      if(key.key==="Escape"){key.stopImmediatePropagation();key.preventDefault();cancel();}
    },opts);
    trace(e);
  }
  window.addEventListener("pointerdown",e=>{
    clearHover();
    if(e.button)return;
    if(studio?.erasing&&!tools.hidden&&!shown&&!root.matches(".clean,.movingDrawing,.actualOnly")&&
      (overArena(e)||(e.target as Element).closest?.(".flag"))){
      e.preventDefault();e.stopImmediatePropagation();eraseStroke(e);return;
    }
    if(!overArena(e))return;
    const hit=!boxMode&&pickInk(e);
    if(hit){
      e.stopImmediatePropagation();e.preventDefault();hit.el.onpointerdown?.call(hit.el,e);return;
    }
    if(cam)
      marquee(root,signal,e,cam,items.filter(i=>!i.layer.locked).flatMap(i=>allInstances(i).map(v=>({mark:i.mark,el:v.el,display:v.display}))),e.shiftKey||e.ctrlKey||e.metaKey?new Set(visibleSelection()):new Set(),marks=>choose(marks,boxMode));
  },{signal,capture:true});
  window.addEventListener("dblclick",e=>{
    if(!selectDown||!cam||e.button||!overArena(e)||studio?.erasing||boxMode||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    const hit=pickInk(e);
    if(hit){
      if(selected===hit.item.mark)writeLabel(new DOMRect(e.clientX,e.clientY,0,0));
      return;
    }
    const point=groundAt(e.clientX,e.clientY,cam);
    if(point&&canPlace())placeMark({point,start:0,end:0,note:"Instruction"},now);
  },{signal});
  function groundAt(x:number,y:number,camera:Camera):Point|undefined{
    const origin=new Vector3(2*x/innerWidth-1,1-2*y/innerHeight,-1).unproject(camera);
    const dir=new Vector3(2*x/innerWidth-1,1-2*y/innerHeight,.5).unproject(camera).sub(origin).normalize();
    if(dir.z===-1){
      const z=floor(origin.x,origin.y);
      return z===undefined?undefined:[origin.x,origin.y,z];
    }
    for(let d=0;d<=1100;d+=.35){
      pos.copy(origin).addScaledVector(dir,d);
      const z=floor(pos.x,pos.y);
      if(z!==undefined && pos.z<=z && pos.z>=z-1.5)return [pos.x,pos.y,z];
    }
  }
  function buttons(){
    button("undo").disabled=!undo.length;button("redo").disabled=!redo.length;
    button("add").disabled=button("arrange").disabled=button("fromRaid").disabled=layers.length>=256;
  }
  function save(history=true){
    const value=snapshot();
    if(history && previous!==value){
      inspector.clearToast();
      undo.push({doc:previous,layer:historyLayer});if(undo.length>80)undo.shift();
      redo.length=0;
    }
    previous=value;historyLayer=active;
    presenter?.changed();
    syncPhases();
    buttons();
    if(readOnly){status.textContent="Session only · original protected";return false;}
    try{
      if(routing&&route)route.save(localStorage,layers);
      else if(portable)saveDraft(localStorage,key,value);
      else localStorage.setItem(key,JSON.stringify(layers));
      status.textContent=routing?"Route saved":demo?"Guide copy saved":portable?"Plan saved":"Draft saved";return true;
    }
    catch{status.textContent="Session only · storage unavailable";return false;}
  }
  function restore(from:HistoryEntry[],to:HistoryEntry[]){
    const value=from.pop();
    if(!value)return;
    const doc:Strategy=JSON.parse(value.doc);
    doc.layers.forEach((layer,i)=>{
      if(layers[i]?.name===layer.name&&expandedLayers.has(layers[i]))expandedLayers.add(layer);
    });
    to.push({doc:previous,layer:active});useDoc(doc);active=Math.min(value.layer,layers.length-1);
    inspector.close();selected=undefined;isolated=false;save(false);render();inspector.reveal();revealTrack();
  }
  button("undo").onclick=()=>restore(undo,redo);
  button("redo").onclick=()=>restore(redo,undo);
  window.addEventListener("keydown",e=>{
    if(tools.hidden || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement)return;
    if((e.ctrlKey || e.metaKey) && e.code==="KeyZ"){
      e.preventDefault();button(e.shiftKey?"redo":"undo").click();
    }
  },{signal});
  function solo(index:number){
    eventAim=undefined;
    if(!isolated)scrollBeforeSolo=lanes.scrollTop;
    isolated=!(isolated&&active===index);
    active=index;
    if(selected&&!layers[active].marks.includes(selected))selected=undefined;
    render();
    if(!isolated)lanes.scrollTop=scrollBeforeSolo;
    else revealTrack();
  }
  function toggleVisibility(i:number){
    const layer=layers[i];
    layer.visible=!layer.visible;
    if(!layer.visible&&active===i){selected=undefined;isolated=false;}
    save();render();
  }
  function toggleLock(i:number){
    const layer=layers[i];
    layer.locked=!layer.locked;
    if(layer.locked&&selected&&layer.marks.includes(selected))selected=undefined;
    save();render();
  }
  function changeOrder(from:number,to?:number){
    if(layers[from].locked||layers.length===1)return;
    const before=layers.slice(),[layer]=layers.splice(from,1);
    if(to===undefined){active=Math.min(from,layers.length-1);isolated=false;}
    else {active=to;layers.splice(to,0,layer);}
    remapSteps(steps,before,layers);
    selected=undefined;save();render();revealTrack();
  }
  function selectObject(layer:Layer,mark:Mark,multi:boolean){
    if(!layer.visible||layer.locked)return;
    if(multi&&!items.find(o=>o.mark===mark)?.el.hidden){toggleMark(mark);return;}
    active=layers.indexOf(layer);edit(mark);
    if(room)return;
    if(layer.rule.trigger.kind==="clips"){
      if(!clipContains(mark,now,duration))seek(Math.min(duration,(mark.start+mark.end)/2));
    }else{
      const state=layerPresence(layer,resolved.get(layer)??[],now,duration,false,true,isolated);
      if(state.at!==undefined)seek(state.at);
      if(state.kind==="missing")notice("Selected · No matching event in this pull");
    }
  }
  function moveItems(layer:Layer,marks:Set<Mark>,commit:boolean){
    const move=layerTransfer(layers,marks,layer,room?undefined:clipRange(now));
    if(!move.move){if(commit)notice(move.error!,true);return move.error;}
    if(!commit)return;
    move.move();active=layers.indexOf(layer);selected=[...marks].at(-1);
    save();render();choose([...marks],false);revealTrack();
    const state=layerPresence(layer,resolved.get(layer)??[],now,duration,!!room,true,isolated);
    if(state.at!==undefined)seek(state.at);
    inspector.say("Moved to "+layer.name,true);
  }
  function openTiming(i:number){
    const layer=layers[i];
    if(!routing&&layer.rule.trigger.kind==="always"){
      chooseLayer(i);inspector.revealTiming();return;
    }
    if(!room&&!routing){
      if(layer.rule.trigger.kind==="fixed"){fixedTime(i);return;}
      if(portablePhase(layer.rule)){chooseLayer(i);links.edit(layer);return;}
    }
    advancedTiming(i);
  }
  function advancedTiming(i:number,adjust=false){
    const track=room?inspector.list:lanes.children[i].querySelector<HTMLElement>(".clips")!;
    editTiming(track,layers[i],layers[i].rule,adjust);
  }
  function fixedTime(i:number,origin:HTMLElement=when){
    const layer=layers[i],t=layer.rule.trigger;
    if(room||layer.locked)return;
    if(routing){openTiming(i);return;}
    chooseLayer(i);links.close();timing.close();
    exact.open(origin.getBoundingClientRect(),layer.name+" · Time range",t.kind==="fixed"?[t.start,t.end]:clipRange(now),
      ([start,end])=>applyLink(layer,{title:"Time range",trigger:{kind:"fixed",start,end}}));
  }
  function edit(mark?:Mark,marks:Mark[]=mark?[mark]:[],box=false,place=false){
    if(mark||marks.length)eventAim=undefined;
    if(!inline.hidden)inline.blur();
    closeSelectionMenu();
    builder.close();
    review.close();
    const locked=!eventAim&&(!!layers[active].locked||!layers[active].visible);
    if(locked){mark=undefined;marks=[];place=false;}
    for(const action of ["place","arrow","moreDraw","marks"])button(action).disabled=locked;
    boxMode=box;
    pending=undefined;studio?.selection(marks,box);
    picked=new Set(marks);
    const multi=picked.size>1;
    follow.edit(!multi?mark:undefined,layers[active]);
    const editable=!tools.hidden&&layers[active].visible;
    const sharedStyle=editable&&(multi||mark&&(held(mark)||!toolOf(mark)&&!mark.token));
    drawing.focus(editable&&!sharedStyle?mark:undefined,sharedStyle?marks:[]);
    button("pick").textContent=multi?picked.size+" selected":"Select";
    button("pick").setAttribute("aria-pressed",String(boxMode));
    root.classList.toggle("boxMode",boxMode);
    canvas.classList.toggle("boxMode",boxMode);
    button("transformPicked").hidden=button("duplicatePicked").hidden=!multi;
    marker=stamp=undefined;
    button("marks").textContent="Markers ▾";
    button("arrow").setAttribute("aria-pressed","false");
    radius.hidden=multi||!mark&&!place||!!(mark?.shape||mark?.to&&!mark.radius);
    if(mark){
      for(const option of radius.querySelectorAll("option.custom"))option.remove();
      if(mark.radius&&![...radius.options].some(o=>Number(o.value)===mark.radius)){
        const option=new Option(+mark.radius.toFixed(2)+" yd",String(mark.radius));option.className="custom";radius.add(option);
      }
      radius.value=String(mark.radius??0);
    }
    selected=mark;placing=place;
    properties.hidden=!picked.size;
    tools.classList.toggle("hasSelection",!!picked.size);
    if(mark&&toolOf(mark)==="ring"&&(!held(mark)||mark.anchor?.kind==="density"))properties.append(radius);
    else if(radius.parentElement!==tools)hint.before(radius);
    tools.classList.toggle("placingAsset",place);
    objects.selection();
    notes.select(multi?undefined:mark);
    hint.hidden=!!mark;
    hint.textContent=boxMode?"Drag to select · Ctrl-click to add or remove":!place?"Drag to select · Shift-click to add or remove":eventAim||layers[active].visible?"Click the ground to mark a position":"Show the layer to place a position";
    if(!place&&!boxMode&&(eventAim||!layers[active].marks.length))hint.textContent="Choose a tool to start drawing";
    if(locked&&!boxMode)hint.textContent=layers[active].visible?"Layer locked":"Layer hidden";
    input.hidden=button("assign").hidden=!mark||multi;
    button("movePicked").hidden=button("remove").hidden=!mark;
    if(mark?.anchor?.kind==="density")button("assign").hidden=true;
    button("assign").textContent=mark?.assignment?"Assigned":"Assign";
    button("assign").title=mark?.assignment?assignee(mark.assignment):"Assign a player, slot or group";
    input.value=mark?.note??"";
    button("place").setAttribute("aria-pressed",String(placing));
    for(const {clip,group,mark:m,el,layer} of items){
      if(group[0]===m)clip.classList.toggle("selected",group.some(part=>picked.has(part)));
      el.classList.toggle("pickedMark",picked.has(m)&&!tools.hidden);
      el.classList.toggle("ownerActive",layer===layers[active]&&!eventAim);
      objectRows.get(m)?.row.classList.toggle("chosen",picked.has(m));
    }
    updateTracks();syncLayer();
    if(mark&&!tools.hidden&&!shown)inspector.reveal();
    if(!room&&mark&&!tools.hidden&&!shown&&lanes.clientHeight){
      // Reveal the row that owns a canvas selection without moving the page
      // or collapsing a layer the user was inspecting.
      const row=objectRows.get(mark)?.row??lanes.children[active]?.firstElementChild;
      if(row){
        const bounds=lanes.getBoundingClientRect(),r=row.getBoundingClientRect();
        const top=bounds.top+(objectRows.has(mark)?44:0);
        if(r.top<top)lanes.scrollTop+=r.top-top;
        else if(r.bottom>bounds.bottom)lanes.scrollTop+=r.bottom-bounds.bottom;
      }
    }
    refresh();
  }
  function visibleSelection(){
    return items.filter(i=>!i.el.hidden&&!i.layer.locked&&picked.has(i.mark)).map(i=>i.mark);
  }
  function choose(marks:Mark[],box=boxMode){
    const first=marks.at(-1);
    if(first)active=layers.findIndex(l=>l.marks.includes(first));
    edit(first,marks,box);
  }
  function toggleMark(mark:Mark){
    const marks=new Set(visibleSelection());
    if(!marks.delete(mark))marks.add(mark);
    choose([...marks]);
  }
  function notice(text:string,invalid=false){
    clearTimeout(dismissTip);
    dragTip.textContent=text;dragTip.hidden=false;
    dragTip.classList.toggle("invalid",invalid);
    dragTip.style.left=Math.max(8,innerWidth/2-dragTip.offsetWidth/2)+"px";
    dragTip.style.top=Math.max(8,tools.getBoundingClientRect().bottom+6)+"px";
    dismissTip=window.setTimeout(()=>dragTip.hidden=true,1700);
  }
  function updateMoved(marks:Mark[]){
    const moved=new Set(marks);
    layers.forEach((l,i)=>{if(l.marks.some(m=>moved.has(m)))updateLabel(l,i);});
  }
  const commands=[
    ["time","Set clip times…",""],
    ["all","Select all active","Ctrl A"],["transform","Transform…",""],["duplicate","Duplicate","Ctrl D"],
    ["copy","Copy","Ctrl C"],["paste","Paste into layer","Ctrl V"],["remove","Delete","Del"],["clear","Deselect","Esc"]
  ] as const;
  type Command=typeof commands[number][0];
  const selectionMenu=document.createElement("section");
  selectionMenu.className="planFiles selectionMenu smoke";selectionMenu.hidden=true;root.append(selectionMenu);
  selectionMenu.append(properties);
  const menuButton=button("pickMenu");
  function closeSelectionMenu(){
    if(selectionMenu.hidden)return;
    selectionMenu.hidden=true;menuButton.setAttribute("aria-expanded","false");
  }
  const drawingDestination=()=>eventAim?.layer??layers[active];
  function pasteProblem(){
    if(!clipboard.length)return "Copy a drawing first";
    const dest=drawingDestination();
    const problem=placementProblem(dest);
    if(problem)return problem;
    if(dest.marks.length+clipboard.length>2000)return "Not enough room on this layer";
    if(clipboard.some(mark=>needsPlayerAura(mark,dest.rule)))return "Choose a player buff or debuff for affected-player drawings";
  }
  for(const [id,title,key] of commands){
    const b=document.createElement("button"),keys=document.createElement("kbd");
    b.dataset.action=id;b.textContent=title;keys.textContent=key;b.append(keys);
    b.onclick=()=>run(id);selectionMenu.append(b);
  }
  button("pickMenu").onclick=()=>{
    for(const b of selectionMenu.querySelectorAll<HTMLButtonElement>("button[data-action]")){
      const id=b.dataset.action;
      b.hidden=id==="time"&&(!!room||picked.size!==1||!selected||layers[active].rule.trigger.kind!=="clips");
      if(id==="paste"){
        const reason=pasteProblem();
        b.disabled=!!reason;b.title=reason??"Paste into "+drawingDestination().name;
      }else b.disabled=id!=="all"&&!picked.size;
    }
    popup(selectionMenu,button("pickMenu"));
    menuButton.setAttribute("aria-expanded",String(!selectionMenu.hidden));
  };
  selectionMenu.addEventListener("click",e=>{
    if((e.target as Element).closest(".followMark,.assign,.privateNote"))closeSelectionMenu();
  });
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!selectionMenu.hidden){
      e.stopImmediatePropagation();e.preventDefault();closeSelectionMenu();menuButton.focus();
    }
  },{signal,capture:true});
  window.addEventListener("pointerdown",e=>{
    if(!selectionMenu.contains(e.target as Node)&&!(e.target as Element).closest(".pickMenu"))closeSelectionMenu();
  },{signal,capture:true});
  button("pick").onclick=()=>choose(visibleSelection(),!boxMode);
  button("transformPicked").onclick=()=>run("transform");
  button("duplicatePicked").onclick=()=>run("duplicate");
  button("remove").onclick=()=>run("remove");
  function run(action:Command){
    closeSelectionMenu();
    if(action==="clear"){edit();return;}
    if(action==="time"&&selected){setTimes(button("pickMenu").getBoundingClientRect(),layers[active],[selected]);return;}
    const visible=items.filter(i=>!i.el.hidden&&!i.layer.locked);
    if(action==="all"){choose(visible.map(i=>i.mark));return;}
    const sources=visible.filter(i=>picked.has(i.mark));
    const marks=sources.map(i=>i.mark);
    if(action!=="paste"&&(!marks.length||marks.length!==picked.size)){
      notice("Selection out of view · Select again",true);return;
    }
    if(action==="copy"){
      clipboard=structuredClone(marks);
      notice("Copied "+marks.length+" to plan clipboard");return;
    }
    if(action==="transform"){
      if(marks.some(held)){fixedHint();return;}
      timing.close();drawing.reset();builder.open(marks,"Transform selection");return;
    }
    if(action==="remove"){
      for(const layer of layers)layer.marks=layer.marks.filter(m=>!picked.has(m));
      selected=undefined;save();render();return;
    }
    if(!cam)return;
    const paste=action==="paste",dest=drawingDestination();
    if(paste){
      const problem=pasteProblem();
      if(problem){notice(problem,true);return;}
    }
    const a=cam.matrixWorld.elements;
    const offset=screenStep(a[0],a[1],1.5,-1.5);
    if(!offset)return;
    const copies=copyMarks(paste&&eventAim?[...layers,dest]:layers,paste?clipboard.map(mark=>({mark,layer:dest})):sources,
      floor,paste?[0,0]:offset,paste?{layer:dest,span:clipRange(now)}:undefined);
    if(!copies){notice("No room on this layer or unsupported terrain",true);return;}
    if(paste)placeOnEvent();
    selected=copies.at(-1);picked=new Set(copies);
    active=layers.findIndex(l=>l.marks.includes(selected!));
    save();render();
    if(paste&&!room){
      const windows=resolved.get(dest)??[];
      if(dest.rule.trigger.kind==="clips")seek((copies[0].start+copies[0].end)/2);
      else if(windows.length&&!activeWindow(windows,now,duration))seek(windows[0].start);
      else if(!windows.length)notice("Pasted · Layer has no matching interval");
    }
  }
  let nudgeKey="";
  window.addEventListener("keyup",e=>{if(e.key===nudgeKey)nudgeKey="";},{signal});
  window.addEventListener("keydown",e=>{
    if(tools.hidden||builder.visible()||root.matches(".clean,.movingDrawing,.drawing,.boxing,.retiming")||
       (e.target as Element)?.closest?.("input,select,textarea,[contenteditable=true],.moveGrip,[role=slider],.drawingGrips,.planPopover,.linkPanel"))return;
    const mod=e.ctrlKey||e.metaKey;
    if(e.key==="Escape"&&eventAim&&!placing&&!drawing.creating){
      e.preventDefault();e.stopImmediatePropagation();cancelAim();return;
    }
    const shortcuts:Record<string,Command>={KeyA:"all",KeyC:"copy",KeyD:"duplicate",KeyV:"paste"};
    const action=mod?shortcuts[e.code]:(e.key==="Delete"||e.key==="Backspace")?"remove":e.key==="Escape"&&(picked.size||boxMode||placing||!selectionMenu.hidden)?"clear":undefined;
    if(action){
      if(!picked.size&&action!=="all"&&action!=="clear"&&action!=="paste"||action==="paste"&&!clipboard.length)return;
      e.stopImmediatePropagation();e.preventDefault();
      if(!e.repeat)run(action);
      return;
    }
    if(!picked.size||!cam||mod||!e.key.startsWith("Arrow")||(e.target as Element)?.closest?.(".layerPick"))return;
    const a=cam.matrixWorld.elements,step=e.shiftKey?1:e.altKey?.05:.25;
    const delta=screenStep(a[0],a[1],step*(Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft")),
      step*(Number(e.key==="ArrowUp")-Number(e.key==="ArrowDown")));
    if(!delta)return;
    e.stopImmediatePropagation();e.preventDefault();
    const marks=visibleSelection();
    if(marks.length!==picked.size){notice("Selection out of view · Select again",true);return;}
    if(marks.some(held)){fixedHint();return;}
    if(!beginMove(marks,floor).move(...delta)){notice("No supported floor",true);return;}
    save(!e.repeat||nudgeKey!==e.key);nudgeKey=e.key;updateMoved(marks);refresh();
  },{signal,capture:true});
  function setClip(clip:HTMLButtonElement,group:Mark[]){
    const mark=group[0];
    clip.dataset.clipStart=String(mark.start);clip.dataset.clipEnd=String(mark.end);
    clip.style.left=pct(mark.start);clip.style.width=pct(mark.end-mark.start);
    const name=spacingSummary(group)||mark.note||(mark.assignment?assignee(mark.assignment):drawingName(mark));
    const label=clip.firstElementChild??clip.appendChild(document.createElement("span"));
    label.textContent=clip.classList.contains("individual")?Number(((mark.end-mark.start)/1000).toFixed(2))+"s":name;
    const description=name+" · "+timecode(mark.start)+" – "+timecode(mark.end);
    clip.title=description+" · Right-click for exact times · Alt-drag without snapping";
    clip.setAttribute("aria-label",description);
  }
  const tokenPoints:{el:HTMLButtonElement;x:number;y:number}[]=[];
  const slots:{id:string;x:number;y:number}[]=[];
  const captions:(Box&{el:HTMLButtonElement;color:string})[]=[],occupied:Box[]=[];
  const sizes=new WeakMap<Element,{w:number;h:number}>();
  const measureLabels=new ResizeObserver(entries=>{
    let update=false;
    for(const entry of entries){
      const {inlineSize:w,blockSize:h}=entry.borderBoxSize[0],last=sizes.get(entry.target);
      if(!w||!h||last?.w===w&&last.h===h)continue;
      sizes.set(entry.target,{w,h});update=true;
    }
    if(update)refresh();
  });
  signal.addEventListener("abort",()=>{measureLabels.disconnect();canvas.classList.remove("boxMode");},{once:true});
  function refresh(){
    if(props.length||selected?.creature||selected?.groundSpell)requestScene();
    projection.invalidate();conflictInterval=-1;
    paintPlan();
  }
  function paintPlan(){
    props.length=0;
    if(!cam || tools.hidden&&!overlay)return;
    if(overlay&&!shown)showCall();
    const live=overlay?calls.at(now):undefined;
    if(!tools.hidden&&!shown&&!frozen)inspector.onFrame();
    const interval=projection.interval(now);
    if(interval!==conflictInterval){
      conflictInterval=interval;
      if(!tools.hidden&&!shown&&!frozen){inspector.updateTime();syncTiming();}
      const result=positionConflicts({layers:frozen?.layers??layers,bindings:review.bindings(),players:stats.actors,
        resolved,time:now,duration,standalone:room||still?layers[active]:undefined,solo:isolated?layers[active]:undefined,
        teaching:shown,draft:shown?undefined:draft});
      if(overridden.size||result.overridden.size)for(const {mark,el} of items){
        const dim=result.overridden.has(mark);
        el.classList.toggle("superseded",dim);
        objectRows.get(mark)?.row.classList.toggle("superseded",dim);
      }
      overridden=result.overridden;notifyConflicts(result.conflicts,overlay);
    }
    const numbers=!tools.hidden&&!shown&&inspector.atTime;
    const forming=!shown&&builder.visible();
    if(forming)builder.draw(cam);
    const editing=shown?undefined:drawing.editing();
    let editingVisible=false;
    tokenPoints.length=slots.length=captions.length=occupied.length=0;
    if(markers&&!shown)occupied.push(...markers.boxes);
    if(shown&&castPlates)for(const b of castPlates)
      occupied.push({x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,h:b.height});
    if(tactical?.camera===cam&&hasLabels){
      for(const b of tactical.boxes)occupied.push({x:b.x,y:b.y,w:b.half*2,h:b.h*2});
    }
    if(!shown&&hasLabels){
      if(changedBounds){
        changedBounds=false;obstacles.length=0;
        let warningY=49;
        for(const panel of cover){
          if(panel.hidden)continue;
          const {left,top,width,height}=panel.getBoundingClientRect();
          if(width&&height)obstacles.push({x:left+width/2,y:top+height/2,w:width,h:height});
          if(top<innerHeight*.45&&left<innerWidth/2+118&&left+width>innerWidth/2-118)
            warningY=Math.max(warningY,top+height+7);
        }
        missing.style.top=Math.round(warningY)+"px";
      }
      occupied.push(...obstacles);
    }
    if(inspection&&inspection.time!==now)inspection=undefined;
    const width=innerWidth,height=innerHeight;
    ink.begin(cam,width,height);
    let lastLayer:Layer|undefined,matched=false;
    const camera=cam;
    let gap="",gaps=0;
    for(const item of items){
      const {mark:original,layer}=item;
      if(shown?!shown.has(layer):isolated&&layer!==layers[active]||live&&!calls.include(live,layer)){
        for(const v of allInstances(item)){v.el.hidden=true;v.path.hide();}
        continue;
      }
      let mark=forming?builder.replacements.get(original)??original:editing===original?drawing.preview(original)??original:original;
      const proposed=!shown&&draft?.layer===layer?draft:undefined;
      if(proposed?.follow&&!mark.anchor&&!mark.replay&&mark.token===undefined)mark={...mark,anchor:{kind:"affected"}};
      if(proposed?.follow===false&&mark.anchor?.kind==="affected")mark={...mark,anchor:undefined};
      if(forming)item.el.classList.toggle("transforming",mark!==original);
      const inspecting=shown?undefined:inspection?.marks.get(original);
      if(lastLayer!==layer){
        lastLayer=layer;
        matched=still||(room?layer===layers[active]||layer.rule.trigger.kind==="always":
          activeWindow(!shown&&draft?.layer===layer?draft.windows:resolved.get(layer)??[],now,duration));
      }
      const visible=forming&&mark!==original||(!still&&!room&&(shown||draft?.layer!==layer)&&layer.rule.trigger.kind==="clips"?
        clipContains(mark,now,duration):matched);
      const show=shown?visible&&!overridden.has(original):layer.visible&&(visible&&(!overlay||!overridden.has(original))||!!inspecting);
      if(editing===original)editingVisible=show;
      // In an untimed walkthrough or the authoring canvas, keep the editable
      // sketch. In playback, project only the matching occurrence's evidence.
      if(show&&recorded&&mark.replay&&!still&&!room&&(shown||overlay||["caster","adds","toAdd","addAura","recipient","toRemoval","impactMove","crossing"].includes(mark.replay)&&editing!==original)&&!inspecting){
        const copies=recorded(mark,layer,resolved.get(layer)??[],now);
        for(let i=0;i<copies.length;i++){
          const v=i?extra(item,i-1):item;
          v.el.title=recordingLabels[mark.replay]+" · From this pull";
          v.el.classList.toggle("sharedAnchor",i>0);
          v.el.classList.toggle("onlyFootprint",i>0&&!!toolOf(mark)&&!mark.marker&&!mark.stamp);
          project(layer,v,original,copies[i],true,undefined,i>0,copies.length>1);
        }
        if(!copies.length){item.el.hidden=true;item.path.hide();}
        if(item.copies)for(let i=Math.max(0,copies.length-1);i<item.copies.length;i++){
          const v=item.copies[i];v.el.hidden=true;v.path.hide();
        }
        continue;
      }
      if(show&&(room||still)&&mark.anchor?.kind==="boss"){
        const [x,y,z]=mark.point;
        const height=actorGround(scene.floor,mark.anchor.entry,floor);
        if(height!==floor){
          const level=height(x,y);
          if(level!==undefined&&level!==z)mark={...mark,point:[x,y,level]};
        }
      }
      if(!show||!mark.anchor||!locate||room||still){
        if(item.copies)item.el.classList.remove("sharedAnchor");
        if(show&&item.el.classList.contains("dispelFirst")){
          item.el.classList.remove("dispelFirst");
          item.el.querySelector<HTMLElement>(".priorityDispel")!.hidden=true;
        }
        if(show&&item.el.hasAttribute("data-range")){
          delete item.el.dataset.range;
          const timer=item.el.querySelector("time");if(timer)timer.hidden=true;
          item.el.style.setProperty("--drawing-color",paintColor(mark));
        }
        project(layer,item,original,mark,show,inspecting);
        if(item.copies)for(const v of item.copies){v.el.hidden=true;v.path.hide();}
        continue;
      }
      // An inspection at the end of a mechanic must retain that occurrence's
      // bearer even if someone else gained the debuff in the same frame.
      const checked=inspecting?.find(r=>r.center)?.center;
      const centers=checked?[checked]:locate.current(mark.anchor,now,proposed?{...layer,rule:proposed.rule}:layer,
        proposed?.windows??resolved.get(layer)??[]);
      let count=0,captioned=false;
      for(const center of centers){
        const moved=center.point&&atCenter(mark,center.point,floor);
        if(!moved){
          gaps++;
          if(!gap)gap=center.name+" · "+(center.reason??"No supported floor");
          continue;
        }
        const v=count?extra(item,count-1):item;
        count++;
        if(mark.anchor.kind==="affected"&&mark.anchor.dispelFirstWith){
          const call=v.el.querySelector<HTMLElement>(".priorityDispel");
          if(call){
            const text="Dispel "+center.name+" first";
            if(center.priority&&call.textContent!==text)call.textContent=text;
            call.hidden=!center.priority;
            v.el.classList.toggle("dispelFirst",!!center.priority);
          }
        }
        const check=mark.anchor.kind==="affected"&&mark.anchor.range&&mark.radius;
        const density=mark.anchor.kind==="density"&&mark.radius?densityStyle(locate.nearby(center,now,mark.radius)):undefined;
        if(density){
          moved.color=density.color;
          moved.fill="clear";
        }
        const timed=mark.anchor.kind==="affected"&&mark.anchor.timer;
        let prefix="";
        if(check){
          const state=locate.clearance(center,now,check);
          const clear=state==="clear",unknown=state==="unknown";
          moved.color=clear?"#48f39a":unknown?"#ffcf68":"#ff605e";
          moved.fill=clear?"clear":"hatch";
          if(v.el.dataset.range!==state){
            v.el.dataset.range=state;
            v.el.style.setProperty("--drawing-color",moved.color);
          }
          prefix=clear?"✓ ":unknown?"? ":"! ";
        }else if(timed&&v.el.dataset.range!=="timer"){
          v.el.dataset.range="timer";
        }
        if(check||timed){
          const timer=v.el.querySelector("time");
          if(timer){
            const left=center.expires===undefined?"":(Math.ceil(Math.max(0,center.expires-now)/100)/10).toFixed(1)+"s";
            const text=(prefix+(center.stacks&&center.stacks>1?center.stacks+"× ":"")+left).trim();
            if(timer.textContent!==text)timer.textContent=text;
            timer.hidden=!text;
          }
        }
        const title="Following "+center.name+" · "+(center.kind==="observed"?"Recorded":"Reconstructed");
        if(v.el.title!==title)v.el.title=title;
        if(v!==item)v.el.classList.toggle("pickedMark",item.el.classList.contains("pickedMark"));
        // A raid-wide mechanic can have twenty simultaneous bearers. Keep
        // every footprint, but give the shared instruction one visible label.
        const group=centers.length>1;
        pos.fromArray(moved.point).project(camera);
        const onScreen=Math.abs(pos.x)<=1&&Math.abs(pos.y)<=1&&Math.abs(pos.z)<=1;
        const compact=!!density||group&&!check&&!timed&&!center.priority&&(!onScreen||captioned);
        if(onScreen)captioned=true;
        v.el.classList.toggle("sharedAnchor",compact);
        v.el.classList.toggle("onlyFootprint",compact&&!mark.marker&&!mark.stamp&&!!toolOf(mark));
        project(layer,v,original,moved,true,inspecting,compact,group,density?.opacity);
      }
      if(!count){item.el.hidden=true;item.path.hide();}
      if(item.copies)for(let k=Math.max(0,count-1);k<item.copies.length;k++){
        item.copies[k].el.hidden=true;item.copies[k].path.hide();
      }
    }
    const warning=gap+(gaps>1?" · +"+(gaps-1):"");
    if(missing.textContent!==warning)missing.textContent=warning;
    if(missing.hidden!==!gaps)missing.hidden=!gaps;
    function project(layer:Layer,v:Instance,original:Mark,mark:Mark,show:boolean,inspecting?:Reading[],compact=false,group=false,density?:number){
      const {el,path}=v;
      const pendingWindows=draft?.layer===layer?draft.windows:resolved.get(layer);
      const usesClips=draft?.layer!==layer&&layer.rule.trigger.kind==="clips";
      const w=(mark.motion||mark.groundSpell)&&show&&!still?(usesClips?mark:pendingWindows?.find(s=>s.start<=now&&now<s.end)):undefined;
      const frame=w&&mark.motion?animationFrame(mark.motion,now-w.start,w.end-w.start):undefined;
      if(frame)mark=animatedMark(mark,frame);
      if(show&&mark.groundSpell&&studio?.effects){
        const timing=draft?.layer===layer?draft.rule:layer.rule;
        props.push({groundSpell:mark.groundSpell,point:mark.point,elapsed:w?now-w.start:0,untimed:timing.trigger.kind==="always"});
      }
      if(show&&mark.creature)props.push({entry:mark.creature,point:mark.point,angle:(mark.facing??0)*Math.PI/180,opacity:frame?.fade??1});
      const opacity=frame?String(frame.fade.toFixed(2)):"";
      if(el.style.opacity!==opacity)el.style.opacity=opacity;
      v.display=mark;
      if(show)pos.fromArray(mark.point).project(camera);
      const hidden=!show||Math.abs(pos.z)>1;
      if(el.hidden!==hidden)el.hidden=hidden;
      el.classList.toggle("erasePreview",erasing.has(original));
      if(show&&toolOf(mark))path.draw(mark,group,erasing.has(original)?.18:frame?.fade,!shown&&!overlay&&(picked.has(original)||layer===hovered),density);
      else path.hide();
      if(hidden)return;
      if(mark.creature&&camera!==tactical?.camera){
        pos.fromArray(mark.point);pos.z+=3.8;pos.project(camera);
      }
      const x=(1+pos.x)*width/2,y=(1-pos.y)*height/2;
      if(mark.groundSpell||mark.stamp)ink.planOrigin(x,y,frame?.fade);
      if(compact){
        el.style.transform="translate3d("+x.toFixed(1)+"px,"+y.toFixed(1)+"px,0) translate(-50%,-50%)";
        occupied.push({x,y,w:18,h:18});
        return;
      }
      const dot=!!mark.token&&el.classList.contains("slotDot");
      if(dot)occupied.push({x,y,w:25,h:25});
      if(overlay&&dot)slots.push({id:el.dataset.short!,x,y});
      else if(!mark.token&&(numbers||!el.classList.contains("noCaption"))){
        const badgeOnly=el.classList.contains("noCaption");
        const {w,h}=badgeOnly?{w:23,h:18}:sizes.get(el)??{w:86,h:30};
        const pad=numbers&&!badgeOnly?12:0;
        captions.push({el,x,y,w:w+pad,h:h+pad,color:paintColor(mark)});
      }else if(!overlay||mark.token){
        el.style.transform="translate3d("+x.toFixed(1)+"px,"+y.toFixed(1)+"px,0) translate(-50%,-100%)";
        if(mark.token&&!dot)tokenPoints.push({el,x,y});
      }
      if(inspecting)for(const {position:actual} of inspecting){
        if(!actual)continue;
        pos.set(actual.x,actual.y,actual.z).project(camera);
        if(Math.abs(pos.z)<=1){
          const u=(1+pos.x)*width/2,v=(1-pos.y)*height/2;
          ink.link(x,y,u,v,actual.kind==="interpolated",actual.inside);
        }
      }
    }
    // Keep world anchors fixed. Collapse only labels that would overlap.
    for(const a of tokenPoints){
      const compact=tokenPoints.some(b=>a!==b&&Math.abs(a.x-b.x)<88&&Math.abs(a.y-b.y)<28);
      a.el.classList.toggle("condensed",compact);
      occupied.push({x:a.x,y:a.y-20,w:compact?22:84,h:22});
    }
    for(const caption of captions){
      const label=positionCaption(caption,occupied,width,height);
      caption.el.style.transform="translate3d("+label.x.toFixed(1)+"px,"+label.y.toFixed(1)+"px,0) translate(-50%,-50%)";
      ink.leader(caption.x,caption.y,label.tipX,label.tipY,caption.color);
    }
    for(const slot of slots)ink.slot(slot.id,slot.x,slot.y);
    if(!shown&&drawing.active())drawing.draw(cam,editingVisible);
  }
  let timeline:Parameters<ReturnType<typeof layerLinks>["bind"]>[0]|undefined;
  function jumpTo(at:number){timeline?.reveal(at);seek(at);}
  const links=layerLinks(root,lanes,evidence,signal,{
    layers:()=>layers,phases:()=>phases,now:()=>now,seek:jumpTo,tracks,readOnly:()=>routing||readOnly||!!frozen,
    prepare(layer){timing.close();exact.close();inspector.clearToast();if(eventAim||layers[active]!==layer)chooseLayer(layers.indexOf(layer));},
    preview(layer,rule,windows,follow){
      const track=lanes.children[layers.indexOf(layer)]?.querySelector<HTMLElement>(".clips");
      if(track)previewTiming(track,layer,windows,rule,follow);
    },
    apply:applyLink,
    create(rule){
      if(readOnly||layers.length>=256){notice("Cannot add a layer",true);return;}
      const layer=newLayer((rule.phase??rule.title).slice(0,35));
      layers.push(layer);applyLink(layer,rule);return layer;
    },
    advanced(layer,rule){
      const track=lanes.children[layers.indexOf(layer)].querySelector<HTMLElement>(".clips")!;
      editTiming(track,layer,rule,true);
    }
  });
  function applyLink(layer:Layer,rule:Rule,follow?:boolean){
    if(readOnly||layer.locked||!layers.includes(layer))return;
    eventAim=undefined;active=layers.indexOf(layer);
    if(selected&&!layer.marks.includes(selected))selected=undefined;
    setLayerTiming(layer,rule,clipRange(now));
    if(follow!==undefined)setFollowing(layer,follow);
    save();render();inspector.reveal();revealTrack();
  }
  function previewTiming(track:HTMLElement,layer:Layer,spans?:Window[],rule=layer.rule,follow?:boolean){
    if(room)return;
    draft=spans?{layer,windows:spans,rule,follow}:undefined;
    inspector.preview(draft);
    const row=track.closest(".layerRow")!;
    row.classList.toggle("timingPreview",!!spans);
    if(!routing){
      const label=row.querySelector<HTMLButtonElement>(".timing")!;
      const shownRule=spans?rule:layer.rule;
      timingLabel(label,shownRule,stats);
      const t=shownRule.trigger;
      if(t.kind==="fixed")label.textContent=shortTime(t.start)+" – "+shortTime(t.end);
      if(spans)label.prepend("Preview · ");
    }
    syncTiming();
    drawTiming(track,layer,spans??resolved.get(layer)??[],!!spans,rule);
    refresh();
  }
  function suggest(rule:Rule,index=active){
    if(rule.phase){
      const current=phases.find(p=>p.name===rule.phase);
      if(!current){notice("This phase is absent from the editable plan",true);return;}
      rule=linkPhase(current,layers[index].rule);
    }
    const row=lanes.children[index];
    row.scrollIntoView({block:"nearest"});
    editTiming(row.querySelector<HTMLElement>(".clips")!,layers[index],rule,false,true);
  }
  function editTiming(track:HTMLElement,layer:Layer,rule:Rule,adjust=false,suggestion=false){
    if(layer.locked){notice("Unlock "+layer.name+" to edit timing",true);return;}
    active=layers.indexOf(layer);
    edit(selected&&layer.marks.includes(selected)?selected:undefined);
    inspector.reveal();revealTrack();
    if(routing&&route&&routeTime){
      if(suggestion){notice("Switch off Route to link a pull event");return;}
      routeTime.open(track.closest(".layerRow")!.querySelector(".timing")!.getBoundingClientRect(),
        layer.name+" · Recording time",route.span(rule),span=>{
          layer.rule=route.rule(span);save();render();
        });
      return;
    }
    timing.open(rule,tracks(),(next,change)=>{
      if(change)next=commitPhase({layers,phases},change,next);
      setLayerTiming(layer,next,room?undefined:clipRange(now));save();render();
    },spans=>previewTiming(track,layer,spans),adjust,suggestion?{
      names:layers.map(l=>l.name),index:active,change:(index,rule)=>suggest(rule,index)
    }:undefined,portable?{layers,phases,remove(name){
      if(discardUnused({layers,phases},name)){save();render();}
    }}:undefined);
  }
  function trim(track:HTMLElement,layer:Layer,edge:"start"|"end",e:PointerEvent){
    if(e.button||tools.hidden||room)return;
    e.preventDefault();e.stopPropagation();
    links.close();timing.close();
    const windows=resolved.get(layer)??[],width=track.clientWidth;
    const clock=routing?route:undefined;
    if(!width||!clock&&!windows.length)return;
    // The parent survives replacement of the preview spans.
    track.setPointerCapture(e.pointerId);
    clearTimeout(dismissTip);
    let rule=layer.rule;
    let aiming=false;
    const events=new AbortController(),opts={signal:events.signal};
    function move(p:PointerEvent){
      if(e.pointerId!==p.pointerId)return;
      if(clock){
        const delta=Math.round((p.clientX-e.clientX)*duration/width);
        const span=adjustClip(clock.span(layer.rule),delta,edge,clock.duration);
        rule=delta?clock.rule(span):layer.rule;
        previewTiming(track,layer,clock.windows(rule),rule);
        dragTip.textContent="Recording · "+timecode(span[0])+" – "+timecode(span[1]);
        dragTip.classList.remove("invalid");dragTip.hidden=false;
        dragTip.style.left=Math.max(0,Math.min(innerWidth-dragTip.offsetWidth,p.clientX+8))+"px";
        dragTip.style.top=Math.max(0,p.clientY-45)+"px";
        return;
      }
      const overTracks=edge==="end"&&!!document.elementFromPoint(p.clientX,p.clientY)?.closest(".transport .tracks");
      if(overTracks!==aiming){aiming=overTracks;links.aim(aiming);}
      const hit=aiming&&links.candidate(p);
      const next=hit?linkEnd(layer.rule,hit.rule):aiming?layer.rule:
        trimRule(layer.rule,windows,edge,(p.clientX-e.clientX)*duration/width);
      if(!aiming&&next.lead===rule.lead&&next.tail===rule.tail&&next.until===rule.until)return;
      rule=next;
      const spans=resolveTiming(rule,evidence).windows;
      previewTiming(track,layer,spans,rule);
      const offset=edge==="start"?-(rule.lead??0):rule.tail??0;
      const missing=aiming&&hit&&spans.every(w=>w.open);
      dragTip.textContent=missing?"No later "+hit.rule.title:(aiming?hit?"Until next "+hit.rule.title:"Drop on an event":offsetText(offset,edge==="start"?eventName(rule):"end"))+" · "+spans.length+" intervals";
      dragTip.classList.toggle("invalid",!!missing);dragTip.hidden=false;
      dragTip.style.left=Math.max(0,Math.min(innerWidth-dragTip.offsetWidth,p.clientX+8))+"px";
      dragTip.style.top=Math.max(0,p.clientY-45)+"px";
    }
    function finish(apply:boolean){
      events.abort();dragTip.hidden=true;links.aim(false);
      if(track.hasPointerCapture(e.pointerId))track.releasePointerCapture(e.pointerId);
      previewTiming(track,layer);
      if(apply&&rule!==layer.rule){
        if(clock){layer.rule=rule;save();render();return;}
        const spans=resolveTiming(rule,evidence).windows;
        if(!spans.length||aiming&&spans.every(w=>w.open))notice("No matching interval for this link",true);
        else applyLink(layer,rule);
      }
    }
    track.addEventListener("pointermove",move,opts);
    track.addEventListener("pointerup",p=>{if(p.pointerId===e.pointerId){move(p);finish(true);}},opts);
    track.addEventListener("lostpointercapture",()=>finish(false),opts);
    track.addEventListener("pointercancel",()=>finish(false),opts);
    window.addEventListener("keydown",key=>{
      if(key.key==="Escape"){key.stopImmediatePropagation();finish(false);}
    },{...opts,capture:true});
    signal.addEventListener("abort",()=>events.abort(),opts);
  }
  function updateLabel(layer:Layer,index:number){
    const row=lanes.children[index];
    inspector.refreshItem(layer);
    if(room)return;
    else if(layer.rule.trigger.kind==="clips"){
      for(const item of items)if(item.layer===layer&&item.group[0]===item.mark)setClip(item.clip,item.group);
    }else drawTiming(row.querySelector<HTMLElement>(".clips")!,layer,resolved.get(layer)??[]);
  }
  function drawTiming(track:HTMLElement,layer:Layer,spans:Window[],preview=false,rule=layer.rule){
    if(room)return;
    for(const node of track.querySelectorAll(".ruleSpan,.eventPin"))node.remove();
    track.classList.toggle("linked",preview||layer.rule.trigger.kind!=="clips");
    const summary=preview?undefined:formationSummary(layer);
    if(routing&&route){
      const [a,b]=route.span(rule);
      spans=[{start:a-route.offset,end:b-route.offset}];
    }
    for(const cluster of clipClusters(spans)){
      const count=cluster.members.length;
      const w:Window=count===1?cluster.members[0]:{start:cluster.start,end:cluster.end,
        open:cluster.members.some(m=>m.open),note:count+" overlapping intervals"};
      const segment=document.createElement("button");
      segment.className="ruleSpan"+(w.open?" openEnd":"")+(preview?" preview":"");
      segment.style.left=pct(w.start);segment.style.width=pct(w.end-w.start);
      if(count===1&&(rule.lead||rule.tail)){
        const len=w.end-w.start;
        segment.style.setProperty("--pre",Math.min(100,100*Math.max(0,rule.lead??0)/len)+"%");
        segment.style.setProperty("--post",Math.max(0,100-100*Math.max(0,rule.tail??0)/len)+"%");
        segment.classList.add("withOffsets");
      }
      const mark=layer.marks[0];
      const label=document.createElement("span");
      label.textContent=preview?"Preview":!mark?"Empty layer":summary??(layer.marks.length>1?layer.name+" · "+layer.marks.length:mark&&toolOf(mark)?drawingName(mark):mark?.note||layer.name);
      if(count>1){
        label.textContent=count+" intervals";
        const total=document.createElement("b");total.textContent="×"+count;segment.append(total);
      }
      const offset=routing&&route?route.offset:0;
      const times=timecode(w.start+offset)+" – "+timecode(w.end+offset);
      segment.append(label);segment.setAttribute("aria-label",label.textContent+" · "+times);
      if(!preview&&count===1&&mark&&(mark.marker||mark.stamp))segment.prepend(badge(mark));
      segment.title=(routing?"Recording · ":"")+times+(w.note?" · "+w.note:"")+(w.open?" · End unobserved":"");
      if(!preview&&!layer.locked&&(routing||layer.rule.trigger.kind!=="always"&&layer.rule.trigger.kind!=="fixed")){
        for(const edge of ["start","end"] as const){
          const grip=document.createElement("i");grip.className="ruleEdge "+edge;
          grip.title="Drag to adjust the "+edge+(routing?" of this route layer":" of all occurrences");
          grip.onpointerdown=e=>trim(track,layer,edge,e);
          grip.onclick=e=>e.stopPropagation();
          segment.append(grip);
        }
      }
      segment.dataset.clipStart=String(w.start);segment.dataset.clipEnd=String(w.end);
      segment.onclick=()=>{
        if(preview){jumpTo(w.start);return;}
        if(count>1&&!layer.locked&&!preview){editTiming(track,layer,layer.rule);return;}
        eventAim=undefined;active=layers.indexOf(layer);edit(layer.marks.length===1?mark:undefined);
        if(routing){if(now<w.start||now>=w.end)editTiming(track,layer,rule);}
        else if(rule.trigger.kind!=="always")jumpTo(w.start);
      };
      track.append(segment);
    }
    if(!routing&&portablePhase(rule)){
      const pins=new Set<number>();
      for(const span of spans){
        const at=eventTime(rule,span);
        if(pins.has(at)||at<0||at>duration)continue;
        pins.add(at);
        const pin=action("",()=>{
          if(!preview)chooseLayer(layers.indexOf(layer));
          jumpTo(at);
        },"eventPin");
        pin.style.left=pct(at);
        pin.title="Jump to "+ruleLabel(rule)+" · "+timecode(at);
        pin.setAttribute("aria-label",pin.title);
        track.append(pin);
      }
    }
  }
  function setTimes(rect:DOMRect,layer:Layer,group:Mark[]){
    if(layer.locked||room||layer.rule.trigger.kind!=="clips")return;
    const mark=group[0],name=group.length>1?group.length+" positions":mark.note||(mark.assignment?assignee(mark.assignment):drawingName(mark));
    active=layers.indexOf(layer);edit(mark);
    exact.open(rect,name+" · Pull time",[mark.start,mark.end],([start,end])=>{
      for(const m of group){m.start=start;m.end=end;}
      save();render();
    });
  }
  function bindClip(clip:HTMLButtonElement,layer:Layer,group:Mark[]){
    const mark=group[0],index=layers.indexOf(layer);
    clip.className=clip.closest(".objectRow")?"clip individual":"clip";setClip(clip,group);
    const focus=()=>{active=index;edit(mark);};
    clip.oncontextmenu=e=>{
      if(layer.locked)return;
      e.preventDefault();setTimes(new DOMRect(e.clientX,e.clientY,0,0),layer,group);
    };
    clip.onclick=e=>{if(e.detail===0||layer.locked)focus();};
    clip.onpointerdown=e=>{
      if(layer.locked||room||tools.hidden)return;
      if(e.ctrlKey||e.metaKey){
        if(!e.button){e.preventDefault();toggleMark(mark);}
        return;
      }
      clipDrag(e,clip,[mark.start,mark.end],{
        duration,signal,click:focus,reject:message=>notice(message,true),
        select(){active=index;edit(mark);},
        points:()=>clipTargets(now,range(),anchors(),isolated?[layer]:layers,resolved,group,duration),
        preview([start,end]){
          for(const member of group){
            member.start=start;member.end=end;
            const sub=objectRows.get(member)?.clip;
            if(sub)setClip(sub,[member]);
          }
          setClip(clip,group);refresh();
        },
        destination(row){
          const next=Array.from(lanes.children).indexOf(row);
          if(next<0||next===index)return;
          const dest=layers[next];
          const error=dest.locked?"Destination layer locked":dest.marks.length+group.length>2000?"Destination layer full":undefined;
          const title=dest.name+(dest.rule.trigger.kind==="clips"?"":" · Inherits "+dest.rule.title);
          return {index:next,title,error};
        },
        commit(next){
          if(next!==undefined){
            const movedSet=new Set(group);
            layer.marks=layer.marks.filter(m=>!movedSet.has(m));layers[next].marks.push(...group);
            active=next;
          }
          save();render();
        }
      });
    };
  }
  function disclose(row:HTMLElement,layer:Layer,index:number,windows:Window[],clips:Map<Mark,HTMLButtonElement>){
    if(!layer.marks.length)return;
    const toggle=document.createElement("button");
    toggle.className="discloseObjects";
    toggle.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 3 5 5-5 5"/></svg>';
    const updateTitle=()=>{
      const open=expandedLayers.has(layer);
      toggle.setAttribute("aria-expanded",String(open));
      toggle.title=(open?"Collapse ":"Expand ")+layer.name+" · "+layer.marks.length+(layer.marks.length===1?" object":" objects");
      toggle.setAttribute("aria-label",toggle.title);
      for(const b of row.querySelectorAll(".clipBundle"))b.setAttribute("aria-expanded",String(open));
    };
    row.querySelector(".railTitle")!.prepend(toggle);
    toggle.onclick=()=>{
      timing.close();
      if(expandedLayers.has(layer)){
        expandedLayers.delete(layer);
        row.querySelector(".layerObjects")?.remove();
        for(const m of layer.marks)objectRows.delete(m);
      }else{
        expandedLayers.add(layer);populate();
        for(const m of layer.marks){
          const el=objectRows.get(m)!.row;
          el.classList.toggle("chosen",picked.has(m));
          el.classList.toggle("superseded",overridden.has(m));
        }
      }
      updateTitle();
      const head=row.firstElementChild as HTMLElement;
      const y=head.getBoundingClientRect().top-lanes.getBoundingClientRect().top;
      if(y<0||y+head.offsetHeight+(expandedLayers.has(layer)?64:0)>lanes.clientHeight)lanes.scrollTop+=y;
    };
    if(!room&&!tools.hidden&&layer.rule.trigger.kind==="clips"){
      const track=row.querySelector<HTMLElement>(".clips")!;
      for(const {start,end,members} of clipClusters([...clips.keys()])){
        if(members.length===1)continue;
        for(const m of members)clips.get(m)!.hidden=true;
        const bundle=document.createElement("button"),count=document.createElement("b"),text=document.createElement("span");
        bundle.className="clipBundle";
        bundle.style.left=pct(start);bundle.style.width=pct(end-start);
        count.textContent=String(members.length);text.textContent="clips";bundle.append(count,text);
        bundle.title=members.length+" overlapping clips · "+timecode(start)+" – "+timecode(end);
        bundle.setAttribute("aria-label",bundle.title);
        bundle.onclick=()=>toggle.click();
        track.append(bundle);
      }
    }
    updateTitle();
    if(expandedLayers.has(layer)&&!tools.hidden)populate();
    function populate(){
      layerObjects(row,layer,objectRows,{
        room:!!room,windows,duration,badge,seek,anchorName:follow.label,notes:notes.detail,
        clip:(clip,mark)=>bindClip(clip,layer,[mark]),
        choose(mark,e){
          if((e.ctrlKey||e.metaKey)&&!items.find(o=>o.mark===mark)?.el.hidden){toggleMark(mark);return;}
          active=index;edit(mark);
          if(room)return;
          if(layer.rule.trigger.kind==="clips"){
            if(!clipContains(mark,now,duration))seek((mark.start+mark.end)/2);
          }else if(windows.length&&!activeWindow(windows,now,duration))seek(windows[0].start);
        }
      });
    }
  }
  function render(){
    hovered=undefined;root.classList.remove("overInk");
    links.close();exact.close();routeTime?.close();timing.close();resolved.clear();
    animated=(frozen?.layers??layers).some(l=>l.marks.some(m=>m.motion||m.groundSpell));
    if(layers.length<2)isolated=false;
    inspector.panel.hidden=tools.hidden||!!frozen;
    lanes.classList.toggle("isolated",isolated);
    const scroll=lanes.scrollTop;
    measureLabels.disconnect();
    for(const item of items)for(const {el} of allInstances(item))el.remove();
    items.length=0;lanes.replaceChildren();objectRows.clear();
    (frozen?.layers??layers).forEach((layer,i)=>{
      const {windows,reason}=room?{windows:[],reason:undefined}:
        routing&&route?{windows:route.windows(layer.rule),reason:undefined}:resolveTiming(layer.rule,evidence);
      resolved.set(layer,windows);
      let track:HTMLElement|undefined;
      const row=node("div","layerRow");
      row.dataset.layer=String(i+1);
      if(!room){
        const head=node("div","layerHead"),title=node("div","railTitle"),meta=node("div","layerTitle");
        const choose=action(layer.name,()=>chooseLayer(i),"trackName");
        choose.title=layer.name+" · Select layer";choose.setAttribute("aria-label","Select layer "+(i+1)+" · "+layer.name);
        const timingButton=action("",()=>openTiming(i),"timing");
        timingLabel(timingButton,layer.rule,stats);
        const t=layer.rule.trigger;
        if(t.kind==="fixed")timingButton.textContent=shortTime(t.start)+" – "+shortTime(t.end);
        if(routing&&route){
          const [start,end]=route.span(layer.rule);
          timingButton.textContent=t.kind==="always"?"Whole recording":"Recording time";
          timingButton.title=timecode(start)+" – "+timecode(end);
        }
        timingButton.disabled=!!layer.locked;
        timingButton.title+=" · "+(reason??"Change timing");
        if(reason)timingButton.classList.add("unresolved");
        const index=action(String(i+1),()=>chooseLayer(i),"layerIndex");
        index.setAttribute("aria-label","Edit "+layer.name);
        meta.append(choose,timingButton);
        title.append(index,meta);
        const lane=node("div","lane");
        track=node("div","clips");lane.append(track);head.append(title,lane);row.append(head);
        lanes.append(row);
        row.classList.toggle("locked",!!layer.locked);
        row.classList.toggle("muted",!layer.visible);
        row.classList.toggle("emptyLayer",!layer.marks.length);
        if(!frozen&&!routing){
          const link=node("button","linkButton");link.append(glyph("link"));title.append(link);
          links.mount(layer,link,timingButton,windows);
        }
        drawTiming(track,layer,windows);
        if(reason)lane.append(node("span","noMatch",reason));
        track.onclick=e=>{
          if(e.target!==track)return;
          chooseLayer(i);seek(Math.round(duration*e.offsetX/track!.clientWidth));
        };
      }
      const groups=formationClips(layer),clips=new Map<Mark,HTMLButtonElement>();
      for(const mark of layer.marks){
        const group=groups.get(mark)??[mark];
        const el=document.createElement("button"),clip=clips.get(group[0])??document.createElement("button");
        const path=ink.path();
        root.append(el);items.push({mark,el,clip,group,layer,path});
        el.dataset.layer=String(i+1);
        el.setAttribute("aria-description","Layer "+(i+1)+" · "+layer.name);
        el.className="flag";markLabel(el,mark);el.hidden=true;el.tabIndex=tools.hidden?-1:0;el.style.zIndex=String(Math.min(12,(frozen?.layers??layers).length-i));
        if(layer.locked){el.tabIndex=-1;el.classList.add("fixedMark");el.title=layer.name+" · Locked";}
        if(!mark.token)measureLabels.observe(el);
        const focus=()=>{active=i;edit(mark);if(!room&&layer.rule.trigger.kind==="clips")seek((mark.start+mark.end)/2);};
        el.onclick=e=>{if(!e.detail){if(e.ctrlKey||e.metaKey)toggleMark(mark);else focus();}};
        el.ondblclick=e=>{
          if(!e.button&&!layer.locked&&mark===selected)writeLabel((e.currentTarget as HTMLElement).getBoundingClientRect());
        };
        el.onpointerdown=e=>{
          if(e.button || !cam||tools.hidden||layer.locked)return;
          const wholeLayer=e.shiftKey&&(e.ctrlKey||e.metaKey);
          if(!wholeLayer&&(e.ctrlKey||e.metaKey)){
            e.preventDefault();e.stopPropagation();toggleMark(mark);return;
          }
          const grouped=mark.group?layer.marks.filter(m=>m.group===mark.group):[mark];
          const fromSelection=!wholeLayer&&picked.has(mark)&&picked.size>1;
          const groupMove=fromSelection||grouped.length>1;
          const moving=wholeLayer?layer.marks:fromSelection?visibleSelection():grouped;
          if(fromSelection&&moving.length!==picked.size){notice("Selection out of view · Select again",true);return;}
          if(moving.some(held)){
            e.preventDefault();e.stopPropagation();if(e.shiftKey&&!wholeLayer){toggleMark(mark);return;}active=i;edit(mark);
            if(moving.length>1)fixedHint();
            return;
          }
          const target=e.currentTarget===el?el:art;
          target.setPointerCapture(e.pointerId);
          root.classList.add("movingDrawing");
          const events=new AbortController(),opts={signal:events.signal};
          events.signal.addEventListener("abort",()=>root.classList.remove("movingDrawing"),{once:true});
          const before=mark.point;
          const drag=beginMove(moving,floor);
          const duplicates=e.altKey?moving.map(m=>({mark:structuredClone(m),layer:layers.find(l=>l.marks.includes(m))!})):undefined;
          const excluded=new Set(moving);
          const targets=items.filter(o=>!o.el.hidden&&!excluded.has(o.mark)&&!held(o.mark)&&!overridden.has(o.mark));
          const guides=dragGuides(root,events.signal,cam,before,targets.map(o=>o.mark.point));
          const projected=new Vector3().fromArray(before).project(cam);
          const x=(1+projected.x)*innerWidth/2,y=(1-projected.y)*innerHeight/2;
          let moved=false,valid=true;
          clearTimeout(dismissTip);dragTip.hidden=true;
          let latest=e;
          const shift=(move:PointerEvent,keys:MouseEvent|KeyboardEvent=move)=>{
            if(!cam || move.pointerId!==e.pointerId)return;
            latest=move;
            const dx=move.clientX-e.clientX,dy=move.clientY-e.clientY;
            if(!moved && Math.hypot(dx,dy)<3)return;
            moved=true;
            const point=groundAt(x+dx,y+dy,cam);
            const lock=keys.shiftKey&&!wholeLayer;
            const match=point&&guides.match(point,lock,keys.altKey);
            const dest=match?.dest;
            valid=!!dest&&drag.move(dest[0]-before[0],dest[1]-before[1]);
            guides.draw(valid&&match?match.guides:[],mark.point);
            dragTip.hidden=false;
            dragTip.style.left=Math.max(8,Math.min(innerWidth-282,move.clientX+18))+"px";
            dragTip.style.top=Math.max(8,Math.min(innerHeight-48,move.clientY+18))+"px";
            dragTip.classList.toggle("invalid",!valid);
            dragTip.textContent=dest&&valid?(wholeLayer?"Layer · ":groupMove?moving.length+" selected · ":"")+Math.hypot(dest[0]-before[0],dest[1]-before[1]).toFixed(1)+" yd"+
              (lock?" · Axis locked":"")+(match.snapped?" · Aligned · Alt to release":""):
              (moving.length>1?"Part of selection off floor":"No supported floor")+" · Drop cancels";
            if(valid)refresh();
          };
          function cancel(){
            events.abort();dragTip.hidden=true;drag.restore();refresh();
          }
          let motionFrame=0;
          events.signal.addEventListener("abort",()=>cancelAnimationFrame(motionFrame),{once:true});
          window.addEventListener("pointermove",p=>{
            if(p.pointerId!==e.pointerId)return;
            latest=p;
            if(!motionFrame)motionFrame=requestAnimationFrame(()=>{motionFrame=0;shift(latest);});
          },opts);
          window.addEventListener("pointerup",up=>{
            if(up.pointerId!==e.pointerId)return;
            shift(up);events.abort();
            if(!valid){
              drag.restore();refresh();
              dragTip.textContent=(wholeLayer?"Layer":groupMove?"Selection":"Position")+" unchanged · No supported floor";
              dismissTip=window.setTimeout(()=>dragTip.hidden=true,1700);return;
            }
            dragTip.hidden=true;
            if(!moved&&e.shiftKey&&!wholeLayer){toggleMark(mark);return;}
            if(duplicates&&moved){
              const delta=[mark.point[0]-before[0],mark.point[1]-before[1]] as const;
              drag.restore();
              const copies=copyMarks(layers,duplicates,floor,delta);
              if(!copies){refresh();notice("Cannot duplicate here",true);return;}
              active=i;selected=copies[0];save();render();choose(copies);return;
            }
            active=i;edit(mark,groupMove&&moved?moving:grouped,boxMode);
            if(moved){save();updateMoved(moving);}
          },opts);
          target.addEventListener("pointercancel",cancel,opts);
          target.addEventListener("lostpointercapture",cancel,opts);
          window.addEventListener("blur",cancel,opts);
          const modifier=(key:KeyboardEvent)=>{
            if(moved&&(key.key==="Alt"||key.key==="Shift")){key.preventDefault();shift(latest,key);}
          };
          window.addEventListener("keyup",modifier,opts);
          window.addEventListener("keydown",key=>{
            if(key.key==="Escape"){key.stopImmediatePropagation();cancel();}
            else modifier(key);
          },{...opts,capture:true});
          signal.addEventListener("abort",cancel,opts);
        };
        if(!track||mark!==group[0])continue;
        clips.set(mark,clip);track.append(clip);
        if(!room&&layer.rule.trigger.kind==="clips")bindClip(clip,layer,group);
        else {clip.className="clip";setClip(clip,group);}
      }
      if(track)disclose(row,layer,i,windows,clips);
    });
    if(!routing)targets?.mount(lanes,isolated,layers,(layer,skipped)=>{
      if(layer.marks.length){
        active=layers.length;layers.push(layer);selected=layer.marks[0];save();render();
        lanes.children[active]?.scrollIntoView({block:"nearest"});
      }
      if(skipped.length)status.textContent="No unique anchor or position for "+[...new Set(skipped)].join(", ");
    },clip=>{seek(clip.start);ops?.select(clip.id);});
    if(!inspector.panel.hidden)inspector.render();
    else events.close();
    lanes.scrollTop=scroll;
    hasLabels=items.some(i=>i.mark.anchor||!i.mark.token);
    changedBounds=true;
    projection.rebuild(resolved);
    calls=liveCalls(frozen?.steps??(frozen?[]:steps),frozen?.layers??layers,resolved,duration);
    const keep=selected&&picked.has(selected)&&!tools.hidden&&layers[active]?.marks.includes(selected);
    const retained=keep?items.filter(i=>picked.has(i.mark)&&!i.layer.locked&&i.layer.visible&&(!isolated||i.layer===layers[active])).map(i=>i.mark):[];
    if(keep)choose(retained,boxMode);
    else edit(!tools.hidden&&layers[active]?.visible?selected:undefined);
    objects.rebuild();
    buttons();
  }
  function addTimedLayer(span?:Interval,name=suggestedLayerName(layers),move=false){
    eventAim=undefined;
    if(readOnly||layers.length>=256){notice(readOnly?"This plan is read only":"Layer limit reached",true);return;}
    const layer=newLayer(name);
    if(span)layer.rule=routing&&route?route.rule(route.fromPull(span)):{title:"Time range",trigger:{kind:"fixed",start:span[0],end:span[1]}};
    layers.push(layer);
    if(move){
      const error=moveItems(layer,new Set(picked),true);
      if(error)layers.pop();
      return;
    }
    active=layers.length-1;selected=undefined;save();render();inspector.reveal();revealTrack();
  }
  button("add").onclick=()=>inspector.addLayer(button("add"));
  button("place").onclick=()=>edit(undefined,[],false,true);
  radius.onchange=()=>{if(selected){
    selected.radius=Number(radius.value);
    if(!selected.radius&&selected.anchor?.kind==="density")delete selected.anchor;
    if(!selected.radius&&selected.assignment&&!selected.assignment.tolerance)delete selected.assignment.check;
    for(const item of items)if(item.mark===selected)for(const part of allInstances(item))markLabel(part.el,selected);
    review.close();save();edit(selected);objects.rebuild();refresh();
  }};
  input.oninput=()=>{
    if(!selected)return;
    const item=items.find(i=>i.mark===selected)!;
    selected.note=input.value;
    for(const part of allInstances(item))markLabel(part.el,selected);
    setClip(item.clip,item.group);
    const object=objectRows.get(selected);
    object?.label();if(object?.clip)setClip(object.clip,[selected]);
    if(!room&&item.layer.marks[0]===selected)drawTiming(item.clip.parentElement!,item.layer,resolved.get(item.layer)??[]);
  };
  input.onchange=()=>{save();notes.rename();objects.rebuild();inspector.refreshItem(layers[active]);};
  let noteBefore="";
  input.onfocus=()=>{noteBefore=input.value;};
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Escape"){input.value=noteBefore;input.dispatchEvent(new Event("input"));}
    if(e.key==="Enter"||e.key==="Escape")input.blur();
  };
  function placementProblem(dest:Layer){
    if(readOnly)return "This plan is read only";
    if(eventAim?.error)return eventAim.error;
    if(eventAim&&layers.length>=256)return "Layer limit reached";
    if(dest.locked)return "Unlock "+dest.name+" before placing";
    if(!dest.visible)return "Show "+dest.name+" before placing";
    if(room&&dest.rule.trigger.kind==="clips")return "Choose layer timing before placing";
  }
  function canPlace(){
    const dest=drawingDestination(),problem=placementProblem(dest);
    if(!problem)return true;
    if(room&&!readOnly&&dest.visible&&!dest.locked&&dest.rule.trigger.kind==="clips")openTiming(active);
    else notice(problem,true);
    return false;
  }
  function placeMark(mark:Mark,t:number,keepPlayhead=false){
    if(!canPlace())return;
    const targeted=!!eventAim;
    placeOnEvent();
    const [start,end]=clipRange(t);
    selected=layers[active].rule.trigger.kind==="clips"?{...mark,start,end}:{...mark,start:0,end:0};
    if(layers[active].followAffected&&canFollow(layers[active].rule)&&!selected.anchor&&selected.token===undefined)selected.anchor={kind:"affected"};
    layers[active].marks.push(selected);save();render();
    if(targeted)revealTrack();
    const matches=resolved.get(layers[active])??[];
    if(keepPlayhead){
      const visible=layers[active].rule.trigger.kind==="clips"?clipContains(selected,t,duration):activeWindow(matches,t,duration);
      if(!visible&&!room)notice("Added to "+layers[active].name+" · Outside this layer’s time");
    }else if(!room&&layers[active].rule.trigger.kind==="clips")seek(Math.min(end,Math.max(start,t)));
    else if(matches.length&&!activeWindow(matches,t,duration))seek((matches.find(w=>w.start>t)??matches[0]).start);
    if(!toolOf(mark)&&!mark.token&&!mark.stamp&&!mark.creature&&!mark.marker&&!mark.groundSpell){
      const el=items.find(item=>item.mark===selected)?.el;
      if(el&&!el.hidden)writeLabel(el.getBoundingClientRect());
      else {input.focus();input.select();}
    }
  }
  function groupPicked(){
    const marks=[...picked];
    if(!groupSelection(layers,marks)){notice("Select objects on the same unlocked layer",true);return;}
    save();render();choose(marks);
  }
  function placementHint(){
    if(!pending)return;
    const {parts,suggestion}=pending;
    const linking=!eventAim&&studio?.autoLink&&suggestion;
    hint.textContent="Place "+(parts[0].note||"selection")+" · "+(linking?"New linked layer":eventAim?.layer.name??layers[active].name);
  }
  function placeAsset(point:Point,t:number){
    const asset=pending;
    if(!asset||!canPlace())return;
    const {parts,suggestion}=asset;
    const rule=routing||eventAim?undefined:placementRule(suggestion,studio?.autoLink);
    const dest=rule?newLayer((parts[0].groundSpell?"FX · ":"").concat(rule.title).slice(0,35)):eventAim?.layer??layers[active];
    if(readOnly||rule&&layers.length>=256||dest.marks.length+parts.length>2000){
      notice("Cannot add more objects to this plan",true);return;
    }
    const marks=parts.map(part=>structuredClone({point,start:0,end:0,note:"",...part}));
    const area=parts[0].spell&&footprint(parts[0].spell,scene.version);
    if(!parts[0].point&&area&&area.angle&&!orientCone(marks[0],area,floor)){
      notice("No floor for the full cone here",true);return;
    }
    if(parts[0].point){
      const base=parts[0].point;
      if(!beginMove(marks,floor).move(point[0]-base[0],point[1]-base[1])){
        notice("Part of this asset is outside the floor",true);return;
      }
    }
    if(rule){
      dest.rule=rule;active=layers.length;layers.push(dest);
    }
    if(marks.length===1){
      if(!marks[0].shape&&marks[0].token===undefined)marks[0].radius=Number(radius.value)||undefined;
      if(marks[0].anchor?.kind==="density"&&!marks[0].radius){
        notice("Choose a radius for raid density",true);return;
      }
      placeMark(marks[0],t,!rule);
      if(parts[0].stamp||parts[0].marker||parts[0].creature||parts[0].token)input.blur();
    }else{
      const span=clipRange(t),group=crypto.randomUUID();
      for(const m of marks){
        [m.start,m.end]=dest.rule.trigger.kind==="clips"?span:[0,0];m.group=group;
        if(dest.followAffected&&canFollow(dest.rule)&&!m.token)m.anchor={kind:"affected"};
      }
      placeOnEvent();
      dest.marks.push(...marks);selected=marks[0];save();render();choose(marks);
    }
    if(rule)lanes.children[active]?.scrollIntoView({block:"nearest"});
    requestScene();
  }
  studio=studioTools(root,tools,evidence,signal,{
    now:()=>now,selection:()=>[...picked],room:room?.abilities,group:groupPicked,
    select(box){edit(undefined,[],box);},
    start:drawing.start,drawColor:drawing.color,
    change(){const marks=[...picked];save();render();choose(marks);requestScene();},
    redraw:requestScene,message:notice,effectsChanged(){refresh();requestScene();},
    placementChanged:placementHint,destination:()=>eventAim?.layer.name??layers[active].name,
    choosingEvent:()=>!!eventAim||events.targeting(),
    place(parts,suggestion,drop){
      if(!canPlace()||!parts.length)return;
      inspector.clearArena();edit(undefined,[],false,true);pending={parts,suggestion};
      radius.value=String(parts[0].radius??0);
      if(radius.selectedIndex<0)radius.add(new Option(String(parts[0].radius)+" yd",String(parts[0].radius),false,true));
      radius.hidden=!!parts[0].token||!!parts[0].shape||!!parts[0].to||parts.length>1||!!(parts[0].spell&&footprint(parts[0].spell,scene.version)?.angle);
      placementHint();
      if(drop&&cam){
        const point=groundAt(drop.clientX,drop.clientY,cam);
        if(point)placeAsset(point,now);else notice("Drop on the arena floor",true);
      }
    }
  });
  const motion=tools.querySelector<HTMLElement>(".studioMotion")!,facing=tools.querySelector<HTMLElement>(".studioFacing")!;
  const motionLabel=document.createElement("label");
  motionLabel.append("Animation",motion);
  properties.append(button("followMark"),button("assign"),button("privateNote"),motionLabel,facing);
  menuButton.dataset.tip="Selection actions\nShift-click to add or remove · Shift-drag to lock an axis · Alt-drag to duplicate\nArrow keys move ¼ yd · Shift 1 yd · Alt 0.05 yd";
  menuButton.append("Options");
  menuButton.setAttribute("aria-expanded","false");
  for(const panel of root.querySelectorAll<HTMLElement>(".studioRail,.studioLibrary")){
    cover.push(panel);panelSizes.observe(panel);
  }
  if(route&&session?.route===route.key)toggleRoute();
  return {
    initial,props,get hand(){return !!studio?.hand;},
    get cameraAllowed(){return !drawing.dragging&&!root.matches(".movingDrawing,.boxing,.retiming");},
    suggest,addTimedLayer,bindLinks(...args:Parameters<typeof links.bind>){
      timeline=args[0];links.bind(...args);events.bind(timeline);
    },
    observePhases(listener:(items:Phase[],saved:boolean)=>void){
      phaseListener=listener;syncPhases();
    },
    presenting:()=>!!shown,
    get castSpells(){return still?noSpells:guideSpells;},
    presentation(stage:Stage){
      // The map tools are mounted after the drawing tools in both editors.
      tactical=stage.tactical;
      cover.push(tactical.tools);
      panelSizes.observe(tactical.tools);
      if(!portable)return;
      const recordedPull=(step:TeachingStep)=>{
        const ex=step.example;
        if(!demo||room||!ex||ex.recording!==raid.recording||ex.fight===scene.fight)return;
        return raid.chapters.find(c=>c.id===ex.fight&&c.encounterID===encounter&&!c.pending&&!c.reason)?.id;
      };
      presenter=teaching(root,signal,stage,{
        recording:raid.recording,fight:scene.fight,
        guide:{
          boss:chapter.title,recordedPull,
          current:t=>calls.at(t),spell:id=>stats.combat.spells[id],
          replay:demo?async(i,abort)=>{
            const index=steps[i].cue;
            if(index===undefined)return;
            const selected=room&&selectedGuideURL(encounter,i);
            if(selected){
              location.assign(selected);
              return selectedKills.get(encounter)!.fight;
            }
            const fight=recordedPull(steps[i])??await guideReplay(encounter,layers[index].rule,abort,room?undefined:raid,scene.fight);
            if(fight&&!signal.aborted&&!abort.aborted)location.assign(keepRun(guideURL(encounter,fight,i)));
            return fight;
          }:undefined,
          edit(i){
            const step=steps[i];
            active=step.cue??step.layers[0]??0;
            selected=undefined;picked.clear();render();
            lanes.children[active]?.scrollIntoView({block:"nearest"});
            if(step.frame&&"eye" in step.frame)stage.restoreOrbit(step.frame,-1);
            requestScene();
          }
        },
        document:documentValue,roster:stats.actors.map(p=>p.name),hidePrivate:notes.close,
        layers:()=>layers,steps:()=>steps,active:()=>active,
        save(){
          // Editing a card alone does not rebuild the timeline's layers.
          // Refresh live calls now, before the next full-pull presentation.
          calls=liveCalls(steps,layers,resolved,duration);
          save();
        },
        preferred:demo?opening:undefined,
        spans:(layer,step)=>throughSpans(recordedSpans(layer,resolved.get(layer)??[],duration,stats),
          step,layers,resolved,duration),
        show(group,timed){
          if(group)notes.close();
          shown=group;still=!!group&&!timed;
          guideSpells.clear();
          if(timed&&group)for(const layer of layers){
            if(!layer.visible)continue;
            const trigger=layer.rule.trigger;
            if("spell" in trigger)guideSpells.add(trigger.spell);
            for(const m of layer.marks)if(m.spell||m.groundSpell)guideSpells.add((m.spell??m.groundSpell)!);
          }
          for(const {el,mark} of items){
            el.inert=!!group;
            el.classList.toggle("pickedMark",!group&&picked.has(mark));
          }
          reveal();refresh();
        }
      });
    },
    guideView(){
      if(launchGuide&&params.get("opening")==="edit")return steps[0]?.frame;
      if(!liveLaunch||!demo)return;
      const layer=featuredLayer(encounter,layers);
      const start=layer&&opening(layer,true);
      if(start!==undefined){
        seek(start);
        return calls.at(start)?.step.frame??steps[0]?.frame;
      }
      return steps[0]?.frame;
    },
    startGuide(){
      if(!demo||!steps.length)return;
      if(launchGuide&&params.get("opening")==="edit")return;
      const i=Number(params.get("step"));
      requestAnimationFrame(()=>{
        if(signal.aborted||tools.hidden)return;
        presenter?.begin(Number.isInteger(i)&&steps[i]?i:0,undefined,params.get("opening")==="walkthrough");
      });
    },
    previewOverlay(watch=false){
      if(watch&&demo&&!session?.all)session?.guides(true);
      if(!overlay)setOverlay(true);
      else canCompare();
    },
    enable(on:boolean){
      eventAim=undefined;
      studio?.reset();props.length=0;links.close();
      targets?.restore();
      notes.close();
      presenter?.enable(on&&!routing);
      builder.close();
      drawing.reset();
      isolated=false;
      frozen=undefined;syncPhases();review.overlay(false);reveal();
      follow.close();missing.hidden=true;
      exact.close();routeTime?.close();timing.close();closeSelectionMenu();palette.hidden=files.hidden=formation.hidden=true;
      if(!on){drawing.reset();objects.close();notifyConflicts([]);boxMode=false;root.classList.remove("boxMode");canvas.classList.remove("boxMode");}
      tools.hidden=lanes.hidden=inspector.panel.hidden=!on;
      if(!on)inspector.close();
      card.hidden=choices.hidden=true;
      overlay=false;root.classList.remove("comparePlanOn");compare.textContent="Show plan";compare.setAttribute("aria-pressed","false");
      canCompare();
      art.style.display=on?"block":"none";
      root.classList.toggle("planning",on);
      if(on)render();
      else if(session&&applied()!=="off")setOverlay(true);
      else for(const item of items)for(const {el} of allInstances(item))el.hidden=true;
    },
    place(e:PointerEvent,camera:Camera,t:number,name?:string){
      if(shown||studio?.hand)return true;
      if(builder.visible()||drawing.creating)return true;
      if(!placing || !eventAim&&!layers[active].visible){
        if(!tools.hidden&&picked.size)edit();
        return false;
      }
      if(!canPlace())return true;
      const point=groundAt(e.clientX,e.clientY,camera);
      if(point){
        if(pending){placeAsset(point,t);return true;}
        placeMark({start:0,end:0,marker,stamp,point,radius:Number(radius.value),
          note:marker?markerNames[marker-1]:stamp?stampName:name?name+" here":"Stack here"},t);
        return true;
      }
      hint.textContent="No floor here · click the terrain";return true;
    },
    update(t:number,camera:Camera,plates?:typeof castPlates){
      now=t;cam=camera;castPlates=plates;
      if(markers&&markers.revision!==markerRevision){
        markerRevision=markers.revision;
        projection.invalidate();
      }
      if(markers&&!palette.hidden)syncCopy();
      if(shown)presenter?.update();
      if(camera===tactical?.camera)projection.invalidate();
      else if(overlay&&!animated&&!inspection&&projection.unchanged(camera,t,innerWidth,innerHeight,devicePixelRatio))return;
      paintPlan();
    },
  };
}
