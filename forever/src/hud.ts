import {hudSchedule} from "./hud-schedule.ts";
import {setLabel as show} from "./hud-text.ts";
import {launchRange,launchSubject} from "./library-launch.ts";
import {subjectFrames} from "./hud-subject.ts";
import {playbackTools} from "./hud-playback.ts";
import {cameraMenu} from "./hud-camera.ts";
import {unitMarkers} from "./plate-data.ts";
import {raidTargets} from "./hud-raid-targets.ts";
import type {CameraMode} from "./replay-camera.ts";
import {iconTooltips} from "./hud-tooltip.ts";
import {analysisPanels} from "./hud-panels.ts";
import {bookmarks} from "./hud-bookmarks.ts";
import {resolveView,subjectRef,type Orbit,type Overhead,type Viewpoint} from "./bookmarks.ts";
import {nameplates} from "./hud-plates.ts";
import {damageNumbers} from "./hud-damage-numbers.ts";
import {unitLocator} from "./hud-locator.ts";
import {unitKeys} from "./hud-hostiles.ts";
import {translatedOrbit} from "./unit-locator.ts";
import type {Unit} from "./log.ts";
import {investigation} from "./hud-review.ts";
import {meterMetrics} from "./meter-data.ts";
import {bossBands} from "./hud-health.ts";
import {channelMenu,encounterTrack,enemyOptions,trackBosses,type Channel} from "./hud-channels.ts";
import {phaseChannels} from "./hud-phase-track.ts";
import {reportLives} from "./engagements.ts";
import {workspace} from "./hud-workspace.ts";
import {unitFrames} from "./hud-unit.ts";
import { tacticalView } from "./hud-tactical.ts";
import { floatingTimeline } from "./hud-floating.ts";
import { encounterTimeline } from "./hud-encounters.ts";
import { Vector3, PerspectiveCamera } from "three";
import type { Scene } from "./scene.ts";
import {playlist,type Raid} from "./raid.ts";
import type { prepareFrame } from "./frame.ts";
import { type HudData } from "./hud-data.ts";
import { tacticalMap } from "./hud-map.ts";
import {meters} from "./hud-meters.ts";
import { raidFrames, type Interval } from "./hud-raid.ts";
import { combatTrack, stamp, timecode } from "./hud-track.ts";
import { hudStyle } from "./hud-style.ts";
import { planLayer } from "./hud-plan.ts";
import {worldOverlay} from "./hud-markers.ts";
import {classes} from "./hud-data.ts";

type Rows=ReturnType<ReturnType<typeof prepareFrame>>;
type Controls={seek:(ms:number)=>void;change:(id:number,at?:number,view?:Viewpoint,autoplay?:boolean)=>void;
  mode:()=>CameraMode;setCamera:(mode:CameraMode,id:number)=>void;
  inspectModel:import("./inspect-model.ts").InspectModel;
  fallDuration:(unit:Unit,ms:number)=>number|undefined;
  nameSeats?:ReadonlyMap<number,import("./player-names.ts").NameSeat>;
  setLoop:(span?:Interval)=>void;initialView?:Viewpoint;orbit:()=>Orbit;restoreOrbit:(orbit:Orbit,follow:number)=>void;toggle:()=>void;replay:(end:number,start?:number)=>void;
  heights:Map<Unit,number>;redraw:()=>void;reproject?:()=>void;speed:(n:number)=>void;follow:(n:number)=>void;positionAt:ReturnType<typeof prepareFrame>["positionAt"];displayAt:ReturnType<typeof prepareFrame>["displayAt"]};
const paths={
  tools:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  bookmark:"M6 3h12v18l-6-4-6 4Z M9 9h6 M12 6v6",
  log:"M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1",
  glyph:"M3 21V3h16L9 13M9 8v11L21 7",
  meters:"M4 20V9h3v11ZM11 20V4h3v16ZM18 20v-7h3v7Z",
  prev:"M15 5l-7 7 7 7",next:"M9 5l7 7-7 7",down:"M6 9l6 6 6-6",x:"M6 6l12 12M6 18L18 6",
  raid:"M13 21v-2a6 6 0 00-12 0v2m6-11a4 4 0 110-8 4 4 0 010 8M15 3a4 4 0 010 7m7 11v-2a6 6 0 00-5-6",
  map:"M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17",
  expand:"M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",collapse:"M10 4v6H4m10-6v6h6M4 14h6v6m4 0v-6h6",
  settings:"M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zm6 6h4v4h-4zm-6 6h4v4H7z",
  eye:"M2 12Q12 -3 22 12 12 27 2 12ZM9 12a3 3 0 106 0 3 3 0 10-6 0",
  play:"M6 3l14 9-14 9Z",pause:"M6 4h3v16H6zm9 0h3v16h-3z",
  back:"M10 5v14M20 5l-10 7 10 7ZM4 5v14",ahead:"M14 5v14M4 5l10 7-10 7ZM20 5v14",
  focus:"M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M9 12a3 3 0 106 0 3 3 0 10-6 0",
  repeat:"M4 12V9a3 3 0 0 1 3-3h12l-3-3m3 3-3 3M20 12v3a3 3 0 0 1-3 3H5l3 3m-3-3 3-3",
  reset:"M4 10a8 8 0 118 10 8 8 0 01-7-4M3 4v6h6",
  plan:"M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0",
};
const icon=(key:keyof typeof paths)=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+
  (key==="play"||key==="pause"?"currentColor":"none")+'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[key]+'"/></svg>';
// Keep workspace preferences across chapter mounts in the same replay tab.
const preferences={view:undefined as Channel[]|undefined,planView:[] as Channel[],map:false,planning:false,speed:1,
  player:0,events:false,plates:{enemy:true,friendly:true},
  layout:new Map<string,{width:string;height:string;hidden:boolean}>()};

function press(el:HTMLElement,value:boolean){el.setAttribute("aria-pressed",String(value));}

export function replayHud(canvas:HTMLCanvasElement,data:Scene,stats:HudData,raid:Raid,ops:Controls,signal:AbortSignal){
  const style=document.createElement("style");
  style.textContent=hudStyle;
  document.head.append(style);
  const root=document.createElement("div");
  root.id="hud";
  const btn=(name:string,key:keyof typeof paths,title:string,label="")=>
    '<button class="'+name+'" title="'+title+'" aria-label="'+title+'">'+icon(key)+(label?'<span>'+label+'</span>':'')+'</button>';
  root.innerHTML=`
    <div class="bar">
      <a class="sigil" data-library-back href="/" title="Back to Pull Fiction" aria-label="Back to Pull Fiction">${icon("glyph")}</a><span class="brand">PULL FICTION</span><i class="rule"></i>
      <div class="chapter"><b></b></div>
      <span class="kind"></span>
      <div class="cameraActions" role="group" aria-label="Camera">
        ${btn("follow","focus","Follow boss")}${btn("reset","reset","Reset camera")}
      </div>
      <span class="push"></span>
      <div class="modes">${btn("review","eye","Review","Review")}${btn("plan","plan","Plan","Plan")}</div>
      <span class="push"></span>
      <button class="studioActors" aria-pressed="true" title="Show recorded actors and effects">Actors</button>
      <button class="studioMap" aria-pressed="false" title="Switch between the arena and tactical map">2D</button>
      ${btn("team","raid","Raid","Raid")}${btn("meters","meters","Meters","Meters")}${btn("journal","log","Events","Events")}${btn("miniMap","map","Map","Map")}
      ${btn("toolbox","tools","Tools","Tools")}<i class="rule"></i>${btn("options","settings","Settings")}
    </div>
    <div class="settings smoke" hidden>
      <label>Lighting <select aria-label="Lighting"></select></label>
      <button class="enemyPlates">Enemy nameplates <span class="push"></span>V</button>
      <button class="friendlyPlates">Friendly names <span class="push"></span>Shift + V</button>
      <button class="toggleNumbers" title="Configure in Tools → Damage numbers">Damage numbers</button>
      <button class="perf">Frame timings</button>
      <button class="inspectVisibility" hidden title="Freeze the raid camera and inspect the scene from another angle">Inspect visibility</button>
      <button class="layout">Reset layout</button>
      <button class="hide">Hide interface <span class="push"></span>Alt + Z</button>
      <small>Right-drag to turn · WASD to fly<br>Wheel to zoom · Space to play outside Fly</small>
    </div>
    <div class="units"></div>
    <div class="boss smoke" hidden><span></span><i></i><div class="push"></div><b></b></div>
    <div class="raidDock"><div class="panel smoke group">
      <div class="head">${icon("raid")}<b>Raid</b>
        <span class="push"></span><span class="sub"></span>${btn("close","x","Close raid")}</div>
      <div class="roster"></div>
    </div></div>
    <div class="panel smoke meter" hidden>
      <div class="head">${icon("meters")}<select class="metric" aria-label="Meter metric">
        ${Object.entries(meterMetrics).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")}</select>
        <select class="scope" aria-label="Meter period"><option value="live">Live</option>
          <option value="pull">Full pull</option><option value="range" disabled>Selection</option></select>
        ${btn("close","x","Close meters")}</div>
      <div class="standings"></div>
      <button class="total" title="View raid breakdown"><span>Raid total</span><span class="push"></span><b class="sum"></b><b class="per"></b></button>
    </div>
    <div class="panel smoke map">
      <div class="head">Map<span class="push"></span>${btn("expand","expand","Expand map")}${btn("close","x","Close map")}</div>
      <canvas class="mapWorld" aria-hidden="true"></canvas>
      <canvas class="mapInk" aria-label="Tactical map"></canvas>
    </div>
    <div class="planTools smoke" hidden></div>
    <div class="transport smoke">
      <div class="toolbar">
        <div class="clockpair"><button class="elapsed" aria-label="Playback tools" aria-expanded="false" title="Go to time · Replay and step through events"></button><small>/ ${stamp(data.duration)}</small></div>
        <i class="rule"></i>
        <div class="bookmarkPair">${btn("markNow","bookmark","Add bookmark")}${btn("markList","down","Bookmarks")}</div>
        <button class="range" title="Select 10 seconds around playhead · Shift-drag for a custom selection">Range</button>
        <span class="push"></span>
        <div class="central">
          ${btn("step minus","back","Previous encounter")}${btn("play","play","Play")}${btn("step plus","ahead","Next encounter")}
          <select class="speed" aria-label="Speed">${[.25,.5,1,1.5,2].map(n=>'<option value="'+n+'">'+n+'×</option>').join("")}</select>
        </div>
        <span class="push"></span>
        <div class="timelineZoom">
          <button class="zoomOut" aria-label="Zoom timeline out">−</button>
          <input type="range" min="0" max="1000" class="zoomScale" aria-label="Timeline zoom">
          <button class="zoomIn" aria-label="Zoom timeline in">+</button>
          <button class="fit" aria-label="Fit pull">Pull</button><button class="fitRaid" aria-label="Fit raid">Raid</button>
        </div>
      </div>
      <div class="selectionActions smoke" hidden>
        <span class="selectionLength"></span><button class="playSelection">Play</button>
        ${btn("loopRange","repeat","Loop selected range")}<button class="zoomSelection">Zoom</button><button class="planSelection">＋ Layer</button>${btn("clearRange","x","Clear time range")}
      </div>
      <div class="runRow"><button class="railTitle runClock" aria-label="Run splits" title="Open run splits"></button>
        <div class="overviewWrap"><canvas class="overview" aria-label="Full log, drag to pan or click to seek"></canvas><i class="viewport"></i><i class="needle"></i></div></div>
      <div class="timeRow"><div class="railTitle trackActions"><button class="reference" aria-label="Timeline tracks" aria-expanded="false">＋ Add track</button><button class="autoScroll" aria-label="Follow playhead" aria-pressed="true">Follow</button></div>
        <div class="scrub" role="slider" aria-label="Combat time" tabindex="0">
          <canvas></canvas><div class="window" hidden><i data-edge="start"></i><i data-edge="end"></i></div><div class="playhead"></div><i class="ghostTime" hidden></i><div class="hoverclock" hidden></div>
        </div>
      </div>
      <div class="tracks"></div>
      <div class="lifeTip" hidden><canvas width="40" height="40"></canvas><span></span></div>
      <div class="layers" hidden></div>
    </div>
    ${btn("reveal","eye","Show interface","Show UI")}`;
  document.body.append(root);
  const plateTip=iconTooltips(root,signal);
  document.body.classList.add("replay-ui");
  function get<E extends HTMLElement=HTMLElement>(selector:string){return root.querySelector<E>(selector)!;}
  const click=(selector:string,action:()=>void)=>{get(selector).onclick=action;};
  const current=raid.chapters.find(c=>c.id===data.fight);
  get(".chapter b").textContent=data.title;
  get(".kind").classList.toggle("wipe",current?.kind==="Wipe");
  get(".kind").textContent=current?.kind??"";
  let selected=0,t=0,following=-1,playing=false,expanded=false,clean=false,planning=false;
  let rows:Rows=[];
  const schedule=hudSchedule();
  const camera=new PerspectiveCamera();
  const colors=new Map(stats.actors.map(a=>[a.id,classes[a.role]??"#d0d5d9"]));
  const enemies=new Map(stats.enemies?.map(a=>[a.id,a]));
  const followedBoss=data.units.find(u=>u.role==="Boss");
  const bossId=followedBoss?unitKeys(stats.enemies)(followedBoss):0;
  const players=new Map(stats.actors.map(a=>[a.id,a]));
  if(players.has(preferences.player))selected=preferences.player;
  const units=new Map(data.units.filter(u=>u.type==="Player").map(u=>[u.id,u]));
  const map=get(".map"),group=get(".group"),settings=get(".settings");
  let freeOrbit:Orbit|undefined,freeMap:ReturnType<ReturnType<typeof tacticalView>["snapshot"]>|undefined;
  const actions={select,inspect:(id:number)=>review.inspect(id),follow:(id:number):void=>{
    if(id<0){
      if(freeMap)tactical.resume(freeMap);
      if(freeOrbit)ops.restoreOrbit(freeOrbit,-1);
      freeOrbit=freeMap=undefined;
    }else{
      if(following<0)freeOrbit=ops.orbit();
      if(expanded){
        const view=tactical.snapshot();
        if(!view.tracking)freeMap=view;
      }
      tactical.follow();
    }
    schedule.invalidate();
    ops.follow(id);
  }};
  function redrawFrames(){schedule.invalidate();ops.redraw();}
  function center(p:{x:number;y:number},z:number){
    if(expanded){tactical.center(p.x,p.y);return;}
    ops.restoreOrbit(translatedOrbit(ops.orbit(),[p.x,p.y,z]),-1);
    freeOrbit=freeMap=undefined;
    redrawFrames();
  }
  const targets=raid.raidMarks?raidTargets(stats,data,ops.positionAt,redrawFrames):undefined;
  const roster=raidFrames(group,data,stats,colors,{...actions,select:targetUnit},signal,redrawFrames,
    raid.roleHints,(id,time)=>targets?.icon(id,time)??0);
  const plates=nameplates(root,canvas,stats,ops.heights,colors,signal,ops.reproject??redrawFrames,preferences.plates,plateTip,targets,ops.nameSeats);
  const locator=unitLocator(root,stats,{...ops,obstacles:plates.obstacles,redraw:redrawFrames,center});
  function pin(ch:Channel){
    if(encounterTrack(ch,stats)){floating.expand();channels.reveal(ch);}
    else extra.pin(ch);
  }
  const paintUnits=unitFrames(root,stats,roster.detail,(id,spell,harmful)=>review.auras(id,spell,harmful));
  let span:Interval|undefined;
  const lives=reportLives(raid.chapters,raid.engagements??[]);
  const markers=stats.worldMarkers?.length?worldOverlay(root,data,stats.worldMarkers,(index:number):void=>{void review.trackedRecord(index);}):undefined;
  const review=investigation(root,stats,data,colors,signal,{
    inspectModel:ops.inspectModel,
    selected:()=>selected,
    showPlayer:(id,tab,cooldown):void=>extra.inspect(id,tab,cooldown),
    showMelee:(key):void=>extra.melee(key),
    showStatistics:(seed):void=>extra.statistics(seed),
    showRankings:(id):void=>extra.rankings(id),
    raid,phases:()=>channels.phases,
    locateMarkers:(time:number):void=>{ops.seek(time);if(!expanded)expand(true);tactical.frameMarkers(time);},
    chapters:raid.chapters,change:ops.change,select,seek:ops.seek,replay:(end,start)=>{playback.cancel();ops.replay(end,start);},range:()=>span,time:()=>t,
    pin,
    plan:rule=>{mode(true);plan.suggest(rule);ops.redraw();}
  },lives,markers);
  // Older running replay servers expose unit markers only on event rows.
  // Share the Events request rather than requesting a second copy.
  if(raid.raidMarks&&!stats.unitMarkers){
    const resolve=unitKeys(stats.enemies);
    void review.records().then(data=>{
      if(signal.aborted)return;
      stats.unitMarkers=unitMarkers(data,(id,instance)=>players.has(id)?id:
        resolve({id,instance:typeof instance==="number"&&instance>0?instance:1,type:"NPC"}));
      targets?.refresh();
      redrawFrames();
    }).catch(err=>{if(!signal.aborted)console.warn("Nameplate markers unavailable",err);});
  }
  const paintMeter=meters(root,stats,data.duration,colors,{
    ...actions,select:targetUnit,hints:raid.roleHints,records:review.records,inspectScore:review.meter,
    death:(id,at)=>{select(id);extra.death(id,at);}
  },signal);
  get(".clearRange").hidden=get(".loopRange").hidden=true;
  const defaultTracks:Channel[]=[{mode:current?.kind==="Trash"?"trash":"boss"}];
  const forms=new Map(trackBosses(stats).map(b=>{
    const enemy=enemies.get(b.id);
    return [b.id,bossBands(stats,data.appearances,enemy?.actor??b.id,enemy?.instance??1)];
  }));
  const channels=channelMenu(root,stats,forms,signal,()=>selected,(added?:Channel):void=>{
    floating.expand();
    const kept=channels.active.map(ch=>ch.actor&&enemies.has(ch.actor)&&(ch.enemy||!enemies.get(ch.actor)!.boss||enemies.get(ch.actor)!.id!==enemies.get(ch.actor)!.actor)?{...ch,pull:data.fight}:ch);
    if(planning)preferences.planView=kept;
    else preferences.view=kept;
    timeline.refresh();
    if(added)channels.scroll(added);
  },enemyOptions(lives,data.fight));
  const timeline=encounterTimeline(root,raid,data.fight,ops.seek,ops.change,stats,channels,lives,m=>{
    const unit=stats.enemies?.find(v=>v.actor===m.id&&v.instance===m.instance);
    if(unit)select(unit.id);
  });
  const floating=floatingTimeline(get(".transport"),timeline.resize,signal);
  const playback=playbackTools(root,data.duration,stats.combat,review,timeline,{...ops,time:()=>t,playing:()=>playing},signal);
  const momentActions={moment:review.moment,trackedRecord:review.trackedRecord,phase:review.phase,
    linkPhase:(rule:Parameters<typeof plan.suggest>[0]):void=>{mode(true);plan.suggest(rule);ops.redraw();}};
  const track=combatTrack(get(".scrub"),data,stats,ops.seek,(id,at)=>{
    select(id);
    if(players.get(id)?.deaths.includes(at)){actions.follow(id);extra.death(id,at);}
  },timeline,interval=>{
    span=interval;playback.range(span);
    review.rangeChanged();
    extra.rangeChanged();
    paintMeter(t,selected,span,playing);
  },momentActions);
  const elapsed=get(".elapsed"),follow=get(".follow");
  const plan=planLayer(root,canvas,data,raid,ops.seek,()=>span,signal,stats,()=>[...channels.active,...extra.pinned()],undefined,{at:ops.positionAt,displayAt:ops.displayAt,select,colors,selected:()=>selected},()=>[...track.anchors(),...extra.anchors()],markers,targets,ops.redraw);
  let syncPins:((rows:Channel[])=>void)|undefined;
  plan.observePhases((phases,saved)=>{
    const rows=phaseChannels(phases,{scene:data,raid,stats},current?.encounterID??0,saved);
    if(channels.updatePhases(rows))timeline.refresh();
    syncPins?.(rows);
  });
  const tactical=tacticalView(root,data,stats,colors,{...ops,records:review.records,raid,plates:preferences.plates,
    toggleNames:()=>togglePlates("friendly"),follow:actions.follow,click:(event,id)=>{
    if(!planning&&event.shiftKey&&players.has(id)){review.inspect(id);return;}
    if(planning){plan.place(event,tactical.camera,t);return;}
    targetUnit(id);
  }},markers?.spans,targets);
  const drawMap=tacticalMap(get(".mapInk"),get(".mapWorld"),tactical,targetUnit,ops.redraw);
  let pulse:ReturnType<typeof schedule.sample>,mini:ReturnType<typeof drawMap>;
  function restore(view:Viewpoint){
    // Older bookmarks may also contain a manually pinned unit.
    const keys=resolveView(stats,{...view,focus:undefined},data.map);
    locator.clear();freeOrbit=freeMap=undefined;
    if(expanded!==!!view.overhead)expand(!!view.overhead);
    if(view.overhead)tactical.restore(view.overhead);
    ops.restoreOrbit(view,keys.follow);
    track.setRange(view.range);
    select(keys.selected);
  }
  click(".playSelection",()=>{
    if(!span)return;
    playback.cancel();timeline.reveal(span[0]);ops.replay(span[1],span[0]);
  });
  click(".planSelection",()=>{
    if(!span)return;
    if(!planning)mode(true);
    plan.addTimedLayer(span);
  });
  const book=bookmarks(root,raid,data.fight,timeline,{
    time:()=>t,
    capture:()=>({...ops.orbit(),map:data.map,selected:subjectRef(stats,selected),
      range:span,
      follow:following<0?"free":following===0?"raid":subjectRef(stats,following)??"free",
      overhead:expanded?tactical.snapshot():undefined}),
    jump:(fight,ms,view)=>{
      if(fight!==data.fight){ops.change(fight,ms,view);return;}
      timeline.reveal(ms);ops.seek(ms);
      if(view)restore(view);
    }
  },signal);
  get(".markNow").title="Bookmark · B   /   Include view · Shift+B";
  if(ops.initialView)queueMicrotask(()=>{
    if(signal.aborted)return;
    try{restore(ops.initialView!);}catch(error){book.warn(error);}
  });
  plan.presentation({...ops,tactical,overhead:()=>expanded,following:()=>following,
    project:on=>{expanded=on;tactical.enable(on);root.classList.toggle("overhead",on);},
    clock:{time:()=>t,playing:()=>playing,seek:ops.seek,toggle:ops.toggle,duration:data.duration,
      loop:span=>{if(span)playback.cancel();ops.setLoop(span);},
      live:()=>{mode(false);plan.previewOverlay(true);if(!playing)ops.toggle();}}});
  const point=new Vector3();
  const numbers=damageNumbers(root,stats,signal,review.records,redrawFrames,()=>selected,plates);
  const extra=analysisPanels(root,{stats,raid,scene:data,review,colors,inspectModel:ops.inspectModel,time:()=>t,range:()=>span,
    follow(id){
      // Frame the player only on explicit Replay. Keep the current viewing
      // angle and preserve any closer zoom the user already chose.
      if(!expanded){
        const view=ops.orbit(),aim=new Vector3(...view.aim);
        const offset=new Vector3(...view.eye).sub(aim);
        if(offset.length()>12){
          ops.restoreOrbit({aim:view.aim,eye:offset.setLength(12).add(aim).toArray()},id);
          actions.follow(id);
          freeOrbit=view;
          return;
        }
      }
      actions.follow(id);
    },fallDuration:ops.fallDuration,deathPoint(id){
      const unit=units.get(id),pose=unit&&rows.find(r=>r.unit===unit)?.pose;
      if(!unit||!pose||pose.kind==="unknown")return;
      point.set(pose.x,pose.y,pose.z+(expanded?0:ops.heights.get(unit)??1.8)).project(expanded?tactical.camera:camera);
      if(Math.abs(point.z)>1||Math.abs(point.x)>1||Math.abs(point.y)>1)return;
      return {x:(1+point.x)*innerWidth/2,y:(1-point.y)*innerHeight/2};
    },
    setRange:track.setRange,selected:()=>selected,select,seek:ops.seek,change:ops.change,positionAt:ops.positionAt},signal,forms,markers?.tracks??[],momentActions,numbers.mount);
  syncPins=extra.phases;
  const subjects=subjectFrames(root,data,stats,colors,{
    clock:paintUnits.clock,select:targetUnit,
    portrait:ops.inspectModel,art:raid.portraits,mark:(id,t)=>targets?.icon(id,t)??0,
    inspect:(id,tab)=>review.inspect(id,tab),locate:id=>locator.toggle(id),follow:actions.follow,
    casts:(id,n)=>review.casts(id,n),auras:(id,n,harmful)=>review.auras(id,n,harmful),
    watch:(actor,spell,mode)=>pin({actor,spell,mode}),records:review.records,seek:ops.seek,
    recap:(id,at)=>{
      select(id);
      if(players.has(id))extra.death(id,at);
      else{
        const unit=data.units.find(u=>u.type==="NPC"&&u.id===enemies.get(id)?.actor&&u.instance===enemies.get(id)?.instance);
        const fall=unit&&ops.fallDuration(unit,at);
        actions.follow(id);
        playback.cancel();ops.replay(Math.min(data.duration,at+(fall??2000)+500),Math.max(0,at-5000));
      }
    },redraw:redrawFrames,
  },signal);
  const positions=workspace(root,signal);
  if(preferences.events)get<HTMLButtonElement>(".journal").click();
  function select(id:number){
    if(id!==selected)extra.closeDeath();
    if(id!==selected)locator.clear();
    selected=id;
    schedule.invalidate();
    ops.redraw();
  }
  // Only deliberate targeting opens a recap. Playback crossing a death,
  // restoring a bookmark or scrubbing the lead-up must not pop a window.
  function targetUnit(id:number){
    select(id);
    const life=units.get(id)?.deaths?.find(d=>t>=d.start&&t<d.end);
    if(life)extra.death(id,life.start);
    else extra.closeDeath();
  }
  const play=get(".play");
  function playState(on:boolean){
    schedule.invalidate();
    playing=on;
    root.classList.toggle("running",on);
    play.innerHTML=icon(on?"pause":"play");
    play.setAttribute("aria-label",play.title=on?"Pause":"Play");
  }
  click(".play",ops.toggle);
  const {items}=playlist(raid.chapters);
  const currentPull=items.findIndex(c=>c.id===data.fight);
  for(const direction of [-1,1]){
    const button=get<HTMLButtonElement>(direction<0?".minus":".plus");
    const destination=items[currentPull+direction];
    button.disabled=!destination;
    if(destination){
      button.title+=" · "+destination.id+" · "+destination.title;
      button.onclick=()=>ops.change(destination.id,0,undefined,playing);
    }
  }
  const speed=get<HTMLSelectElement>(".speed");
  speed.value=String(preferences.speed);ops.speed(preferences.speed);
  speed.onchange=()=>ops.speed(preferences.speed=Number(speed.value));
  const followingSelection=()=>following===selected&&(expanded?tactical.tracking():
    selected!==0||ops.mode()===(bossId?"boss":"center"));
  let followSubject:number|undefined,followPressed:boolean|undefined;
  function updateFollow(){
    const tracking=followingSelection();
    if(selected===followSubject&&tracking===followPressed)return;
    followSubject=selected;followPressed=tracking;
    const label=players.get(selected)?.name.split(" ")[0]??enemies.get(selected)?.name??(stats.bosses.length?"Boss":"Raid");
    press(follow,tracking);
    follow.setAttribute("aria-label",follow.title=tracking?"Stop following "+label:"Follow "+label);
  }
  const cameraUI=cameraMenu(root,signal,!!bossId,mode=>{
    freeOrbit=freeMap=undefined;
    ops.setCamera(mode,selected);
  });
  click(".follow",()=>actions.follow(followingSelection()?-1:selected));
  click(".reset",()=>{locator.clear();freeOrbit=freeMap=undefined;tactical.home();document.getElementById("reset")!.click();});
  let hideActors=false;
  click(".studioActors",()=>{
    hideActors=!hideActors;press(get(".studioActors"),!hideActors);
    root.classList.toggle("bareArena",hideActors);ops.redraw();
  });
  click(".studioMap",()=>expand(!expanded));
  function mode(on:boolean){
    planning=on;
    if(on){settings.hidden=true;locator.clear();}
    press(get(".studioMap"),expanded);
    const source=on?preferences.planView:preferences.view??defaultTracks;
    const available=channels.restorePhases(source).filter(ch=>(!ch.pull||ch.pull===data.fight)&&(!ch.actor||ch.marks?.filteredAuras||stats.combat.units[ch.actor]));
    channels.set(!on&&source.length&&!available.length?defaultTracks:available);
    timeline.refresh();
    floating.mode(on);
    if(on && playing) ops.toggle();
    press(get(".review"),!on);press(get(".plan"),on);
    plan.enable(on);
    schedule.invalidate();
  }
  plan.bindLinks(timeline,ch=>{
    if(!planning){
      mode(true);
      if(encounterTrack(ch,stats))channels.reveal({...ch,parent:undefined});
    }
    ops.redraw();
  });
  const entry=new URLSearchParams(location.search);
  // Save a playhead only for a library-opened replay, off the frame loop.
  const library=window.opener;
  if(library&&!entry.has("guide")&&(entry.has("reviewFight")||entry.get("timeline")==="raid")){
    let last=-1;
    const checkpoint=()=>{
      const ms=Math.round(t);
      if(ms===last||library.closed)return;
      last=ms;
      library.postMessage({type:"replay-position",fight:data.fight,boss:data.title,ms},location.origin);
    };
    const interval=window.setInterval(checkpoint,2500);
    window.addEventListener("pagehide",checkpoint,{signal});
    window.addEventListener("blur",checkpoint,{signal});
    signal.addEventListener("abort",()=>clearInterval(interval),{once:true});
  }
  const fromLibrary=plan.initial&&Number(entry.get("reviewFight"))===data.fight&&!ops.initialView;
  mode(fromLibrary?entry.get("workspace")==="plan":preferences.planning);
  if(fromLibrary&&planning)plan.startGuide();
  if(fromLibrary)queueMicrotask(()=>{
    if(signal.aborted)return;
    const frame=plan.guideView();
    if(frame&&"eye" in frame)ops.restoreOrbit(frame,-1);
    const target=launchSubject(entry,stats.actors);
    const selection=launchRange(entry,data.duration);
    if(selection)track.setRange(selection);
    if(entry.get("workspace")==="map"&&!expanded)expand(true);
    if(target){
      select(target);actions.follow(target);
      if(!planning&&entry.get("graph")==="damage"&&players.has(target))extra.openGraph();
      const death=Number(entry.get("recap"));
      if(!planning&&entry.has("recap")&&players.get(target)?.deaths.includes(death)){
        extra.death(target,death);
        return;
      }
      const spell=Number(entry.get("reviewSpell")),unit=stats.combat.units[target];
      if(!spell||!unit||planning)return;
      const aura=unit.auras.find(a=>a.spell===spell&&a.start<=t+2000&&a.end>=t);
      if(aura)extra.pin({actor:target,spell,mode:aura.harmful?"debuff":"buff"});
      else if(unit.casts.some(c=>c.spell===spell)||unit.releases.some(r=>r[1]===spell))extra.pin({actor:target,spell,mode:"cast"});
    }
  });
  click(".review",()=>{mode(false);ops.redraw();});
  click(".plan",()=>{mode(true);ops.redraw();});
  // Full-screen 2D and the optional 3D inset have independent visibility.
  const savedMap=preferences.layout.get(".miniMap");
  let showMini=savedMap?!savedMap.hidden:entry.get("minimap")!=="0";
  function expand(on:boolean){
    expanded=on;press(get(".studioMap"),on);
    tactical.enable(on);
    root.classList.toggle("overhead",on);
    map.classList.toggle("big",on);
    map.hidden=!on&&!showMini;
    press(get(".miniMap"),!map.hidden);
    const b=get(".expand");
    b.innerHTML=icon(on?"collapse":"expand");
    b.setAttribute("aria-label",b.title=on?"Shrink map":"Expand map");
    schedule.invalidate();
    ops.redraw();
  }
  click(".expand",()=>expand(!expanded));
  for(const [el,selector] of [[group,".team"],[map,".miniMap"]] as const){
    const button=get(selector);
    const saved=preferences.layout.get(selector);
    if(saved){el.style.width=saved.width;el.style.height=saved.height;el.hidden=saved.hidden;}
    if(el===map)el.hidden=!showMini&&!expanded;
    press(button,!el.hidden);
    button.onclick=()=>{
      if(el===map){
        showMini=!!el.hidden;
        if(expanded)expand(false);
        el.hidden=!showMini;
      }else el.hidden=!el.hidden;
      press(button,!el.hidden);redrawFrames();
    };
    el.querySelector<HTMLButtonElement>(".close")!.onclick=()=>button.click();
  }
  if(preferences.map)expand(true);
  function hide(on:boolean){
    clean=on;settings.hidden=true;extra.dismiss();
    root.classList.toggle("clean",on);get(".reveal").hidden=!on;
    schedule.invalidate();
    ops.redraw();
  }
  get(".reveal").hidden=true;
  click(".hide",()=>hide(true));click(".reveal",()=>hide(false));
  click(".options",()=>{
    const inspect=get<HTMLButtonElement>(".inspectVisibility");
    inspect.disabled=expanded;
    inspect.title=expanded?"Switch to 3D to inspect visibility":"Freeze the raid camera and inspect the scene from another angle";
    settings.hidden=!settings.hidden;positions.alignMenu();
  });
  click(".layout",()=>{
    review.reset();book.close();get(".notebook").removeAttribute("style");
    floating.reset();extra.reset();
    positions.reset();
    channels.resetSizes();preferences.view=undefined;preferences.planView=[];channels.set(planning?[]:defaultTracks);timeline.refresh();
    showMini=true;
    if(expanded)expand(false);
    for(const el of [map,group]){el.removeAttribute("style");el.hidden=false;}
    press(get(".miniMap"),true);press(get(".team"),true);paintMeter.reset();
    settings.hidden=true;redrawFrames();
  });
  const old=document.getElementById("lighting") as HTMLSelectElement,light=get<HTMLSelectElement>(".settings select");
  for(const o of old.options)light.add(new Option(o.text,o.value));
  light.value=old.value;
  light.onchange=()=>{old.value=light.value;old.dispatchEvent(new Event("change"));};
  const measure=document.getElementById("measure")!;
  function togglePlates(which:"friendly"|"enemy"|"both"){
    const pref=preferences.plates;
    if(which==="both")pref.enemy=pref.friendly=!(pref.enemy&&pref.friendly);
    else pref[which]=!pref[which];
    syncPlates();ops.redraw();
  }
  function syncPlates(){
    tactical.syncNames();
    press(get(".friendlyPlates"),preferences.plates.friendly);
    press(get(".enemyPlates"),preferences.plates.enemy);
  }
  syncPlates();
  click(".friendlyPlates",()=>togglePlates("friendly"));
  click(".enemyPlates",()=>togglePlates("enemy"));
  press(get(".perf"),measure.getAttribute("aria-pressed")==="true");
  click(".perf",()=>{measure.click();press(get(".perf"),measure.getAttribute("aria-pressed")==="true");});
  window.addEventListener("pointerdown",e=>{
    if(!(e.target as Element).closest(".settings,.options"))settings.hidden=true;
  },{signal});
  root.addEventListener("click",e=>{if(e.detail)(e.target as Element).closest("button")?.blur();});
  window.addEventListener("keydown",e=>{
    if(e.repeat || e.defaultPrevented || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLElement&&e.target.isContentEditable)return;
    if(e.altKey && e.code==="KeyZ"){e.preventDefault();hide(!clean);}
    if(e.key==="Escape"){
      if(clean)hide(false);
      else if(!settings.hidden) settings.hidden=true;
      else if(locator.active()){locator.clear();redrawFrames();}
      else if(review.visible()) review.close();
      else if(expanded) expand(false);
      else if(!planning)select(0);
    }
    if(!planning&&!clean && !e.ctrlKey && !e.altKey && !e.metaKey && e.code==="KeyM")expand(!expanded);
    if(!planning&&e.code==="KeyV"&&!clean&&!plan.presenting()&&!e.altKey&&!e.metaKey){
      e.preventDefault();togglePlates(e.ctrlKey?"both":e.shiftKey?"friendly":"enemy");
    }
    if(!planning&&!clean&&!plan.presenting()&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.code==="KeyF"){
      const id=e.shiftKey?subjects.recipient():selected;
      if(id){e.preventDefault();locator.toggle(id);}
    }
  },{signal});
  let startX=0,startY=0,downUnit=0,clickedUnit=0,downShift=false;
  canvas.addEventListener("pointerdown",e=>{startX=e.clientX;startY=e.clientY;
    if(!e.button){downShift=e.shiftKey;downUnit=plates.pick(startX,startY);}},{signal});
  canvas.addEventListener("pointerup",e=>{
    if(e.button || clean || Math.hypot(startX-e.clientX,startY-e.clientY)>4) return;
    if(planning){plan.place(e,camera,t);return;}
    if((downShift||e.shiftKey)&&players.has(downUnit)){clickedUnit=0;review.inspect(downUnit);return;}
    clickedUnit=downUnit;targetUnit(clickedUnit);
  },{signal});
  canvas.addEventListener("dblclick",e=>{
    if(!clean&&!planning&&!expanded){
      if(clickedUnit)review.inspect(clickedUnit);
    }
  },{signal});
  return {
    settings,playState,
    mapView:()=>expanded?tactical.snapshot():undefined,
    carryMap:(view:Overhead)=>{if(expanded)tactical.restore({...view,tracking:true});},
    get subject(){return selected;},
    get props(){return clean?[]:plan.props;},
    get hand(){return planning&&plan.hand;},
    get bareArena(){return planning&&hideActors;},
    get mapPlayerSpells(){return tactical.playerSpells();},
    get playerNames(){return planning||clean||expanded||plan.presenting()?undefined:preferences.plates.friendly;},
    get planning(){return planning;},get flightAllowed(){return plan.cameraAllowed;},
    get panMap(){return expanded&&!clean?tactical.pan:undefined;},
    get outline(){return !planning&&!clean&&!expanded&&!plan.presenting()&&selected?colors.get(selected)??(enemies.get(selected)?.boss?"#ffb456":"#ff655e"):undefined;},
    async prepareReview(spell:number,cast=false,overlay=false,phase?:string,locate=false,watch=false,tables=false,ranks=false){
      if(watch||tables||ranks){
        if(watch)await extra.prepareWatch();
        if(tables)await extra.prepareTables();
        if(ranks)await extra.prepareRanks();
        if(!spell&&!overlay)return;
      }
      if(overlay){
        if(planning)mode(false);
        plan.previewOverlay();
        if(phase){
          const track=channels.planPhase(phase);
          if(!track?.marks?.items.length)throw Error("No matching interval for benchmark phase "+phase);
          pin(track);
        }
        if(!spell)return;
      }
      if(cast){
        const entry=Object.entries(stats.combat.units).find(([,unit])=>unit.channels?.some(r=>r.spell===spell));
        if(!entry)throw Error("No channel found in this pull for "+spell);
        const actor=Number(entry[0]);
        select(actor);
        if(locate)locator.toggle(actor);
        if(!paintMeter.visible())get<HTMLButtonElement>(".meters").click();
        extra.pin({actor,spell,mode:"cast"});
        extra.pin({actor,spell,mode:"channel"});
        await review.casts(actor,spell);
        if(!signal.aborted&&!root.querySelector(".castFilters ~ .evList .evRow"))throw Error("No cast records loaded for the review benchmark");
        return;
      }
      const actor=stats.actors.find(a=>stats.combat.units[a.id].auras.some(r=>r.spell===spell));
      if(!actor)throw Error("No matching player aura in this pull for "+spell);
      const entry=stats.combat.units[actor.id].auras.find(r=>r.spell===spell)!;
      select(actor.id);
      if(locate)locator.toggle(actor.id);
      if(!paintMeter.visible())get<HTMLButtonElement>(".meters").click();
      extra.pin({actor:actor.id,spell,mode:entry.harmful?"debuff":"buff"});
      await review.auras(actor.id,spell,entry.harmful);
      if(!signal.aborted&&!root.querySelector(".auraRow"))throw Error("No aura rows loaded for the review benchmark");
    },
    get overhead(){return expanded && !clean?tactical.camera:undefined;},
    miniCanvas:get<HTMLCanvasElement>(".mapWorld"),
    prepareMap(time:number,frame:Rows,focus:Vector3,on:boolean,destination?:Vector3,projection=false){
      pulse=schedule.sample(performance.now(),time,on,projection);
      if(expanded||map.hidden||clean||plan.presenting())mini=undefined;
      else if(!mini||pulse.map||destination)
        mini=drawMap(planning&&hideActors?[]:frame,focus,plates.marked()||selected,subjects.resolve(time,selected),time,
          ["boss","fit","center"].includes(ops.mode()),destination);
      return mini;
    },
    update(time:number,frame:Rows,cam:PerspectiveCamera,focus:Vector3,on:boolean,target:number){
      const now=performance.now();
      rows=frame;t=time;following=target;
      if(clean)return;
      const other=subjects.resolve(t,selected);
      cameraUI(ops.mode(),selected,expanded,planning);
      updateFollow();
      camera.matrixWorld.copy(cam.matrixWorld);camera.matrixWorldInverse.copy(cam.matrixWorldInverse);
      camera.projectionMatrix.copy(cam.projectionMatrix);camera.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      camera.near=cam.near;camera.position.copy(cam.position);
      if(!plan.presenting()){
        if(pulse.motion){playback.move(t,on);track.move(t,on);}
        if(pulse.statistics)show(elapsed,timecode(t));
      }
      if(plan.presenting()||planning){
        if(expanded)tactical.draw(hideActors?[]:frame,focus,0,t);
        if(!hideActors)markers?.project(t,expanded?tactical.camera:camera);
        const view=expanded?tactical.camera:camera;
        const casts=plan.presenting()?plates.draw(frame,view,t,0,0,paintUnits.clock,on,pulse,plan.castSpells):undefined;
        plan.update(t,view,casts);
        return;
      }
      if(expanded)tactical.draw(frame,focus,selected,t,other,plates.marked()||locator.active());
      if(pulse.motion)extra.frame(t,on);
      const tracked=expanded&&!tactical.tracking()?-1:following===0?bossId:following;
      locator.draw(frame,expanded?tactical.camera:camera,t,tracked,expanded,on);
      markers?.project(t,expanded?tactical.camera:camera);
      plan.update(t,expanded?tactical.camera:camera);
      if(!expanded){
        const placed=plates.draw(rows,camera,t,selected,other,paintUnits.clock,on,pulse);
        numbers.draw(t,placed,extra.recapOpen());
      }
      if(!on&&!pulse.full)return;
      if(pulse.log)review.updateLog(t);
      if(!group.hidden){
        paintUnits.update(t,now,pulse.full);
        if(pulse.motion)paintUnits.tick(t);
        if(pulse.health||pulse.statistics)roster.paint(t,selected,pulse.statistics);
      }
      subjects.draw(t,selected,pulse);
      if(pulse.statistics)paintMeter(t,selected,span,on);
      if(pulse.panels){
        review.update(t);
        extra.update(t);
      }
    },
    dispose(){
      preferences.map=expanded;preferences.planning=planning;
      preferences.player=players.has(selected)?selected:0;
      preferences.events=review.visible();
      paintMeter.save();
      extra.dispose();
      for(const [el,selector] of [[group,".team"],[map,".miniMap"]] as const)
        preferences.layout.set(selector,{width:el.style.width,height:el.style.height,hidden:el===map?!showMini:!!el.hidden});
      tactical.dispose();track.dispose();drawMap.dispose();timeline.dispose();root.remove();style.remove();document.body.classList.remove("replay-ui");
    },
  };
}
