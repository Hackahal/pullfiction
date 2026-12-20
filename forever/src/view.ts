import {textureLanes} from "./texture-lanes.ts";
import {selectBodies,type ReplayBodies} from "./replay-bodies.ts";
declare const REPLAY_BODIES:ReplayBodies|undefined;
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { arena, type WorldData } from "./arena.ts";
import { raidFocus } from "./raid-focus.ts";
import {encounterSpells} from "./tactical-effects.ts";
import {miniRenderer} from "./minimap.ts";
import {emblem,landscape,seals} from "./library-art.ts";
import {flightFocus,raidFraming,type CameraMode} from "./replay-camera.ts";
import {arrivalOffset,pullCamera,type Departure} from "./pull-camera.ts";
import {visibilityInspector} from "./visibility-inspector.ts";
import {flyInput} from "./fly-input.ts";
import {combatStage,prepareWorld,firstFrame,displayPasses} from "./game-graphics.ts";
import {inspectModel} from "./inspect-model.ts";
import { measureReference, pixelChanges, referenceReview, type Reference } from "./reference.ts";
import {returnToLibrary} from "./editor-return.ts";
import { textureLoader } from "./texture.ts";
import type { Scene } from "./scene.ts";
import { playlist, type Raid } from "./raid.ts";
import {defaultRange,fogWidth,drawDistance,setViewRange,unlimited} from "./draw-distance.ts";
import {frameMonitor} from "./frame-monitor.ts";
import { timings } from "./timings.ts";
import {lighting,usesAO} from "./lighting.ts";
import {graphics,defaults as graphicsDefaults,setGraphics} from "./graphics.ts";
import {graphicsMenu} from "./graphics-menu.ts";
import {atmosphere} from "./atmosphere.ts";
import { checkOcclusion } from "./occlusion-check.ts";
import { replayHud } from "./hud.ts";
import { emptyRoom,type PlanArena } from "./plan-arena.ts";
import { planRoomHud } from "./hud-room.ts";
import type {StageView} from "./hud-presentation.ts";
import { restoreRicochet } from "./ricochet.ts";
import { restoreEncounterBoss, type HudData } from "./hud-data.ts";
import type { Viewpoint } from "./bookmarks.ts";
import {loopTime} from "./playback.ts";
import {prefetchChapter} from "./chapter-prefetch.ts";
import {runURL} from "./run-url.ts";
import {ensureChapter,subscribeRun} from "./run-stream.ts";
import type {Capture,Span} from "./frame-profile.ts";
import {showProfile} from "./profile-panel.ts";
import {connectRenderer,gameBridge,type GameBridge,type GameSnapshot,type Assets} from "./game-bridge.ts";
import type {TerrainCover} from "./terrain-cover.ts";

document.addEventListener("click",event=>{
  if(event.defaultPrevented||event.button!==0||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey)return;
  if(!(event.target instanceof Element)||!event.target.closest("a[data-library-back]"))return;
  if(returnToLibrary(window))event.preventDefault();
});
const reviewing=location.pathname==="/reference";
const params=new URLSearchParams(location.search);
const profiling=!reviewing&&params.get("profile")==="1";
const benchmark=reviewing?0:T.MathUtils.clamp(Number(params.get("bench"))||(profiling?8:0),profiling?1:0,120)*1000;

const ui = (id: string) => document.getElementById(id)!;
let arrival:HTMLElement|null=ui("arrival"),percent=0;
function preparing(value:number,text:string){
  if(!arrival)return;
  percent=Math.max(percent,Math.round(value));
  ui("arrivalProgress").style.setProperty("--arrival-progress",String(percent));
  ui("arrivalTrack").setAttribute("aria-valuenow",String(percent));
  ui("arrivalText").textContent=text;
}
function destination(map:number,name:string,encounter:number|undefined,detail:string){
  if(!arrival)return;
  arrival.dataset.map=String(map);
  ui("arrivalArt").innerHTML=map===249?landscape(3001):map===3052?landscape(3003):"";
  ui("arrivalZone").textContent=map===249?"Onyxia’s Lair":map===3052?"Barrow Deeps":map===2981?"Hyjal Summit":"World of Warcraft Forever";
  ui("arrivalName").textContent=name;
  ui("arrivalIcon").innerHTML=encounter && seals[encounter]?emblem(encounter):"";
  ui("arrivalInfo").textContent=detail;
}
function reveal(immediate=false){
  if(!arrival)return;
  preparing(100,"Ready");
  const cover=arrival;arrival=null;
  document.body.classList.remove("starting");
  if(immediate||benchmark||reviewing||matchMedia("(prefers-reduced-motion: reduce)").matches){cover.remove();return;}
  cover.style.pointerEvents="none";
  cover.animate([{opacity:1},{opacity:0}],{delay:230,duration:350,easing:"ease-out",fill:"forwards"}).onfinish=()=>cover.remove();
}
const time = (ms: number) => Math.floor(ms/60000) + ":" + String(Math.floor(ms/1000)%60).padStart(2,"0");

type LoadedWorld={local?:ReturnType<typeof arena>;thread?:GameBridge;cover:TerrainCover};
type Hooks = {start:number; progress:(t:number)=>void; done:()=>void; prefetch:()=>void;room?:PlanArena;
  nextStatus?:()=>string; stay?:()=>void;
  departure?:Departure;quick?:boolean;
  hud?:HudData; raid?:Raid; initialView?:Viewpoint; change?:(id:number,at?:number,view?:Viewpoint,autoplay?:boolean)=>void};

function mount(data:Scene,files:Assets,loaded:LoadedWorld,renderer:T.WebGLRenderer,
               passes:ReturnType<typeof displayPasses>,start:number|undefined,hooks:Hooks) {
  const events=new AbortController();
  // Measure ordinary playback separately from detailed GPU profiling.
  // Keep the exact same HUD as normal Play and collect only RAF intervals.
  const pace=!!benchmark && params.get("pace")==="1";
  const trace=!!benchmark&&!pace&&params.get("trace")==="1";
  const cost=timings(renderer,trace);
  const signal=events.signal;
  ui("view").textContent="";
  const mode=ui("lighting") as HTMLSelectElement;
  if (benchmark) {
    ui("stats").hidden=pace||profiling;
    ui("measure").setAttribute("aria-pressed",String(!pace));
  }
  const {ao,outline,transitions}=passes;
  let newView=true;
  lighting.fullbright.value=!reviewing && mode.value==="fullbright";
  const graph=!benchmark&&!reviewing&&!params.has("coverCheck")?frameMonitor(ui("stats"),signal):undefined;
  const statsText=graph?.report??ui("stats");
  if(!graph)statsText.textContent="Press Play to measure frame times";
  let cameraAt=0;
  ui("status").hidden=false;
  const camera=new T.PerspectiveCamera(42,1,.12,unlimited);
  let renderDistance=defaultRange;
  const limited=!reviewing&&params.get("fog")!=="0";
  setGraphics(graphicsDefaults);
  const world=loaded.local!;
  world?.setRoomCover(params.get("roomCover")!=="0");
  const surface=loaded.thread?.canvas??renderer.domElement;
  const mechanics=encounterSpells(hooks.hud);
  const game=combatStage(data,files,world,renderer,passes,camera,{...hooks,mechanics},reviewing,params,trace);
  const {scene,combat,heights,keyOf,read,textures,drawn,frameAt,pipeline,shadows,seats,gpu}=game;
  camera.up.set(0,0,1);
  const controls = new OrbitControls(camera, surface);
  controls.mouseButtons.LEFT = hooks.hud?null:T.MOUSE.PAN;
  controls.mouseButtons.RIGHT = T.MOUSE.ROTATE;
  controls.enablePan=!hooks.hud;
  controls.minDistance = 5;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.screenSpacePanning = false;
  const [ox, oy, oz] = data.origin;
  const trackGroup=raidFocus(data,frameAt);
  const axis = new T.Vector3(-0.65,0,0.76).normalize();
  if(benchmark&&params.has("pitch")){
    const pitch=T.MathUtils.degToRad(T.MathUtils.clamp(Number(params.get("pitch"))||0,-85,85));
    axis.set(-Math.cos(pitch),0,Math.sin(pitch));
  }
  controls.target.set(ox,oy,oz);
  trackGroup?.(0,controls.target);
  controls.maxDistance = 400;
  const distance=benchmark ? T.MathUtils.clamp(Number(params.get("distance"))||59,5,400) : 59;
  camera.position.copy(controls.target).addScaledVector(axis,distance);
  controls.update();
  controls.saveState();
  const estimated = data.appearances.filter(a => a.base?.source === "estimate").length;
  const defaults = data.appearances.filter(a => a.base?.fallbackRace).length;
  if (estimated) {
    ui("view").textContent = defaults ? defaults + " race defaults" :
      estimated + " estimated appearances";
    ui("view").title = "Bodies and faces use client defaults. " + defaults +
      " players use a compatible race for their faction and class. Gear comes from the log.";
  }
  const disc = new T.CircleGeometry(1, 24);
  const arrow = new T.ShapeGeometry(new T.Shape([
    new T.Vector2(1.45,0), new T.Vector2(-0.65,0.72),
    new T.Vector2(-0.28,0), new T.Vector2(-0.65,-0.72),
  ]));
  // Markers are a diagnostic layer. Do not inject a character when the
  // observation is missing, off the selected floor or in another life.
  const markers = [disc, arrow].map((geometry, index) => {
    const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({
      depthTest: true, depthWrite: false, side: T.DoubleSide,
    }), data.units.length);
    mesh.renderOrder = 10 + index;
    mesh.frustumCulled = false;
    combat.add(mesh);
    return mesh;
  });
  const marker = new T.Object3D();
  const playerColor = new T.Color(0x78e1dd), enemyColor = new T.Color(0xff8b67);
  const dark = new T.Color(0x081318);
  const seek = ui("seek") as HTMLInputElement;
  const play = ui("play") as HTMLButtonElement;
  seek.max = String(data.duration);
  ui("title").textContent = data.title;
  ui("build").textContent = `Pull ${data.fight}  ·  Forever ${data.version}`;
  ui("end").textContent = time(data.duration);
  // Open on the earliest well-observed second in the first ten seconds.
  let t = 0, best = 0, last = 0, playing = false, request = 0;
  let preparingCombat=false;
  for (let ms = 0; ms <= Math.min(10000, data.duration); ms += 1000) {
    const count = frameAt(ms).filter(row => row.pose.kind !== "unknown").length;
    if (count > best) { best = count; t = ms; }
  }
  const boss = data.units.find(unit => unit.role === "Boss");
  const firstBoss=boss&&boss.track.samples[0]?.t<=3000?frameAt.displayAt(boss,boss.track.samples[0].t):undefined;
  const forms = data.appearances.find(a => a.id === boss?.id && a.instance === boss?.instance)?.forms ?? [];
  const phases = ui("phases") as HTMLSelectElement;
  phases.length=1;
  for (const form of forms) {
    const option = new Option(time(form.start) + " · " + (data.spellNames[form.spell] ?? form.spell), String(form.start));
    phases.add(option);
  }
  phases.hidden = !forms.length;
  const first = forms.find(form => form.display && form.end - form.start > 1000);
  if (first) t = first.start + 1000;
  if (start!==undefined) t=Math.max(0,Math.min(start,data.duration));
  let follow = !!boss || !!trackGroup, showTracks = ui("players").getAttribute("aria-pressed") === "true";
  ui("follow").hidden = !boss && !trackGroup;
  ui("follow").textContent = boss ? "Follow boss" : "Follow raid";
  const focus = new T.Vector3(), desiredEye=new T.Vector3();
  // Keep the orbit offset independent of the order in which the user
  // visits boss positions, including repeated seeks near a form boundary.
  const followOffset = new T.Vector3();
  const fitRaid=raidFraming(),flyFocus=flightFocus(),boom=new T.Vector3();
  const living:{x:number;y:number;z:number}[]=[];
  let automatic:CameraMode|undefined;
  // Only an explicit camera edit can replace the worker's live pose.
  // Seeks, overlays and HUD acknowledgements leave the driver running.
  let cameraEpoch=0;
  let departure=hooks.departure;
  let journey:ReturnType<typeof pullCamera>|undefined,travelStart=0,travelRequest=0;
  let dissolve:HTMLCanvasElement|undefined;
  let stopFlight:(()=>void)|undefined;
  function changeRig(next?:CameraMode){
    if(automatic==="fly"&&next!=="fly")stopFlight?.();
    cameraEpoch++;
    automatic=next;
    controls.enabled=next!=="fly";
    controls.maxPolarAngle=next==="orbit"?Math.PI-Math.PI/180:Math.PI/2-.05;
  }
  let followId=0, rate=1;
  let hud:ReturnType<typeof replayHud>|ReturnType<typeof planRoomHud>|undefined;
  let localMap:ReturnType<typeof miniRenderer>|undefined;
  let mapAttached=false;
  let started=false;
  const remote=loaded.thread?.open({
    data,mechanics,start:hooks.start,engagements:hooks.raid?.engagements?.filter(e=>e.fight===data.fight),
    actors:hooks.hud!.actors.map(({id,name,guild})=>({id,name,guild})),enemies:hooks.hud!.enemies,
    params:location.search
  },files,present,graph?.receive);
  const driven=!!remote&&(!benchmark||params.has("testCamera"));
  const projectionOnly=driven&&params.get("testDrag")!=="full";
  if(driven)controls.mouseButtons.RIGHT=null;
  const sweep=benchmark && params.get("orbit")==="1";
  let adjusted=false;
  function rememberOrbit() { cameraEpoch++;followOffset.subVectors(camera.position, controls.target); }
  function finishTravel(keepPosition=false){
    dissolve?.remove();dissolve=undefined;
    if(!journey)return;
    cancelAnimationFrame(travelRequest);
    if(!keepPosition)journey.sample(journey.duration,camera.position,controls.target);
    journey=undefined;
    camera.lookAt(controls.target);
    rememberOrbit();
    if(playing){
      prev=0;
      last=performance.now();
      if(!preparingCombat)beginFrames();
    }
  }
  function travel(now:number){
    if(!journey)return;
    if(!travelStart)travelStart=now;
    const done=journey.sample(now-travelStart,camera.position,controls.target);
    camera.lookAt(controls.target);
    if(done)finishTravel();
    else travelRequest=requestAnimationFrame(travel);
    draw();
  }
  function takeControl(){
    if(!journey)return;
    finishTravel(true);
    changeRig("orbit");follow=false;followId=0;
  }
  function setCamera(next:CameraMode,id:number){
    finishTravel(next==="fly"||next==="orbit");
    changeRig(next);
    follow=next!=="orbit"&&next!=="fly";
    followId=next==="target"?id:0;
    if(next!=="fly"){
      const direction=boom.subVectors(camera.position,controls.target);
      if(direction.z<=0&&follow){
        direction.z=Math.max(.15*direction.length(),-direction.z);
        camera.position.copy(controls.target).add(direction);
      }
      controls.update();
    }
    rememberOrbit();
    if(driven&&next==="fly")sendView(.12);
    else draw();
  }
  const compareRoom=params.get("checkFrames")==="room";
  const checkFrames=benchmark&&(params.get("checkFrames")==="1"||compareRoom);
  const checkGPU=benchmark&&params.has("checkGPU")&&!checkFrames;
  let checked=0,verifying=false;
  let maxChanged=0,control=0;
  function readPixels(){
    const gl=renderer.getContext();
    const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()!==gl.NO_ERROR)throw Error("Combat readback failed");
    return pixels;
  }
  function sendView(near:number){
    if(!remote||!hud)return;
    const overhead=hud.overhead;
    const running=playing&&!journey&&!preparingCombat;
    const at=running&&started?undefined:t;
    remote.view({
      width:innerWidth,height:innerHeight,ratio:Math.min(devicePixelRatio,2),mode:mode.value,renderDistance,cameraAt,graphics,
      cameraEpoch:driven&&!journey&&!overhead?cameraEpoch:undefined,
      rotation:camera.quaternion.toArray(),eye:camera.position.toArray(),aim:controls.target.toArray(),offset:followOffset.toArray(),near,
      follow:follow?followId:-1,automatic,subject:"subject" in hud?hud.subject:0,
      outline:"outline" in hud?hud.outline:undefined,names:"playerNames" in hud?hud.playerNames:undefined,
      props:hud.props,bare:!!hud.bareArena,travel:!!journey,rate,loop:reviewEnd===Infinity?loop:undefined,
      end:Math.min(data.duration,reviewEnd,benchmark?until:Infinity),measure:!ui("stats").hidden,
      overhead:overhead?{view:overhead.matrixWorld.toArray(),projection:overhead.projectionMatrix.toArray(),playerSpells:hud.mapPlayerSpells}:undefined,
    },at,running);
    cameraAt=0;started=running;
  }
  function draw(prepare?:number,received=false,mirrored=false) {
    const measure=playing && !ui("stats").hidden;
    const localGraph=!remote&&graph&&!ui("stats").hidden?graph:undefined;
    const start=measure||localGraph ? performance.now() : 0;
    let tracks = 0, models = 0;
    const rows = frameAt(t);
    game.terrainView(rows,t);
    if(automatic==="target"&&hud&&"subject" in hud){
      if(hud.subject)followId=hud.subject;
      else{changeRig();follow=false;followId=0;}
    }
    const target = rows.find(row => followId ? keyOf(row.unit)===followId : row.unit===boss)?.pose;
    if (follow&&!journey&&!mirrored) {
      if (sweep && playing && !adjusted)
        followOffset.copy(axis).multiplyScalar(distance).applyAxisAngle(camera.up,(t-benchStart)*Math.PI*2/benchmark);
      if((automatic==="center"||automatic==="fit")&&trackGroup)trackGroup(t,focus);
      else if (target && target.kind!=="unknown") focus.set(target.x,target.y,target.z+2);
      else if(!followId&&firstBoss&&firstBoss.kind!=="unknown"&&t<firstBoss.t)
        focus.set(firstBoss.x,firstBoss.y,firstBoss.z+2);
      // Only a raid-follow camera may switch to the group's center.
      // A boss position gap holds the current orbit, just like a player gap.
      else if (!followId && !boss && trackGroup) trackGroup(t,focus);
      else focus.copy(controls.target);
      if(automatic==="fit"){
        living.length=0;
        for(const {unit,pose} of rows)if(unit.type==="Player"&&pose.kind!=="unknown"&&pose.deadSince===undefined)living.push(pose);
        boom.copy(followOffset).normalize();
        if(living.length)followOffset.copy(boom).multiplyScalar(fitRaid(living,focus,boom,camera.fov,camera.aspect,t));
      }
      camera.position.copy(focus).add(followOffset);
      controls.target.copy(focus);
      if(sweep&&!adjusted)camera.lookAt(focus);
    }
    if(departure){
      const path=pullCamera(departure,data.map,controls.target,followOffset,loaded.cover.rangeAt,hooks.quick);
      departure=undefined;
      if(path.duration){
        journey=path;
        journey.sample(0,camera.position,controls.target);
        travelRequest=requestAnimationFrame(travel);
      }
      camera.lookAt(controls.target);
    }
    if(hud&&"prepareMap" in hud){
      const mini=hud.prepareMap(t,rows,controls.target,playing,journey?.destination,projectionOnly&&(mirrored||!!journey));
      if(mini&&!mapAttached){
        if(remote)remote.minimap(hud.miniCanvas);
        else localMap=miniRenderer(hud.miniCanvas,game,renderer);
        mapAttached=true;
      }
      if(mapAttached)remote?.miniView(mini);
      localMap?.draw(mini,mode.value);
    }
    if(remote&&hud){
      controls.enablePan=hud.hand;
      controls.mouseButtons.LEFT=hud.hand?T.MOUSE.PAN:null;
      const sight=camera.position.distanceTo(controls.target);
      if(automatic==="fly"){
        living.length=0;
        for(const {pose} of rows)if(pose.kind!=="unknown")living.push(pose);
        const pivot=flyFocus(camera,living);
        controls.target.sub(camera.position).setLength(Math.max(5,pivot.distance)).add(camera.position);
      }
      const near=automatic==="fly"?.12:T.MathUtils.clamp(sight*.012,.12,.95);
      setViewRange(camera,near,limited?drawDistance(sight,automatic==="fly",renderDistance):unlimited);
      camera.updateMatrixWorld();
      hud.update(t,rows,camera,controls.target,playing,follow?followId:-1);
      if(!received||started)sendView(near);
      return;
    }
    if(hud?.overhead){
      const prepared=measure?performance.now():0;
      hud.update(t,rows,camera,controls.target,playing,follow?followId:-1);
      const ready=measure?performance.now():0;
      if(measure)cost.begin();
      for(const mesh of markers)mesh.count=0;
      const map=hud.overhead;
      game.tactical(map,t,!!hud.bareArena,hud.props,stage=>renderer.render(stage,map),hud.mapPlayerSpells);
      if(measure)cost.end(start,prepared,prepared,ready,t,ready-prepared);
      if(localGraph)recordLocal(start);
      return;
    }
    const cast=game.cast;
    game.begin(hud&&"subject" in hud?hud.subject:0,hud&&"playerNames" in hud?hud.playerNames:undefined);
    controls.enablePan=!hud||hud.hand;
    controls.mouseButtons.LEFT=controls.enablePan?T.MOUSE.PAN:null;
    const queued=pipeline&&prepare!==undefined&&!hud?.bareArena?pipeline:undefined;
    const frame=queued?.take(t,camera.quaternion);
    if(queued&&t<Math.min(data.duration,benchmark?until:Infinity))queued.submit(prepare!,camera.quaternion);
    if(frame&&verifying)frame.verify=true;
    atmosphere.begin(!reviewing && mode.value==="atmosphere" && limited,data.origin,data.floor.vertices[0]?.[2]);
    cast.begin(frame,playing);
    for (const mesh of markers) mesh.count = 0;
    if(!hud?.bareArena)for (const { unit, pose } of rows) {
      if (pose.kind === "unknown") continue;
      const player = unit.type === "Player", color = player ? playerColor : enemyColor;
      const display=cast.show(unit,pose,camera);
      if (display===null) continue;
      if (display) {
        if(!lighting.fullbright.value) shadows?.cast(display,pose);
        models++;
        continue;
      }
      tracks++;
      if (!showTracks) continue;
      marker.scale.setScalar(unit.role === "Boss" ? 1.85 : 0.55);
      marker.position.set(pose.x-ox,pose.y-oy,pose.z-oz+0.12);
      marker.rotation.z = pose.facing ?? 0;
      marker.updateMatrix();
      const [base, heading] = markers;
      base.setMatrixAt(base.count, marker.matrix);
      base.setColorAt(base.count++, pose.facing === null ? color : dark);
      if (pose.facing !== null) {
        heading.setMatrixAt(heading.count, marker.matrix);
        heading.setColorAt(heading.count++, color);
      }
    }
    cast.finish(t,camera,hud?.bareArena);
    if(frame)queued!.recycle(frame);
    shadows?.finish();
    for (const mesh of markers) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if(!hud){
      const label = (id: string, value: string) => {
        if (ui(id).textContent !== value) ui(id).textContent = value;
      };
      label("players", tracks + (tracks === 1 ? " missing model" : " missing models"));
      label("enemies", models + (models === 1 ? " model" : " models"));
      const names = [...cast.activeEffects].map(id => (data.spellNames[id] ?? String(id)) +
        (cast.estimatedGround.has(id) ? " (estimated)" : "")).join(" · ");
      label("effects", names);
      if (ui("effects").hidden === !!names) ui("effects").hidden = !names;
      if (ui("follow").getAttribute("aria-pressed") !== String(follow))
        ui("follow").setAttribute("aria-pressed", String(follow));
      const phase = String(forms.find(f => f.start <= t && t < f.end)?.start ?? 0);
      if (phases.value !== phase) phases.value = phase;
      label("clock", time(t));
      seek.value = String(t);
      hooks.progress(t);
    }
    const prepared=measure ? performance.now() : 0;
    if(reviewing){
      desiredEye.copy(camera.position);
      world.clip!(controls.target,desiredEye,camera.position);
    }
    const clipped=measure ? performance.now() : 0;
    let sight=camera.position.distanceTo(controls.target);
    if(automatic==="fly"){
      living.length=0;
      for(const {pose} of rows)if(pose.kind!=="unknown")living.push(pose);
      const pivot=flyFocus(camera,living);
      sight=pivot.distance;
      controls.target.sub(camera.position).setLength(Math.max(5,sight)).add(camera.position);
    }
    const near=automatic==="fly" ? .12 : T.MathUtils.clamp(sight*.012,.12,.95);
    setViewRange(camera,near,limited?drawDistance(sight,automatic==="fly",renderDistance):unlimited);
    camera.updateMatrixWorld();
    world.blockers.reset(camera,checkFrames?t:performance.now(),newView||reviewing);
    newView=false;
    if(!reviewing&&!params.has("solidScenery")){
      if(journey)world.blockers.add(controls.target,1);
      for(const {unit,pose} of rows){
        if(pose.kind==="unknown")continue;
        const height=heights.get(unit)??(hud?.bareArena?(unit.role==="Boss"?4:2):undefined);
        if(height){
          world.blockers.add(pose,pose.deadSince===undefined ? height : .55);
        }
      }
    }
    world.update(hooks.start+t,camera,undefined,game.enclosed);
    atmosphere.pack(camera,world.lamps,controls.target,t);
    const hudStart=measure&&hud?performance.now():0;
    hud?.update(t,rows,camera,controls.target,playing,follow ? followId : -1);
    const hudMs=measure&&hud?performance.now()-hudStart:0;
    if(hud)for(const prop of hud.props)cast.prop(prop,t,camera);
    let ready=0;
    function renderScene(){
      if (!reviewing && usesAO(mode.value)) ao.draw(scene,camera);
      else renderer.render(scene, camera);
    }
    game.submit(()=>{if(measure){ready=performance.now();cost.begin();}renderScene();});
    if(checkGPU&&playing&&gpu&&t>=benchStart+checked*500&&checked<4){
      const fast=readPixels();
      game.fast(false);
      renderScene();
      const original=readPixels();
      renderScene();
      const controlFrame=readPixels();
      game.fast(true);
      maxChanged=Math.max(maxChanged,pixelChanges(original,fast,controlFrame));
      control=Math.max(control,pixelChanges(original,controlFrame));
      checked++;
    }
    const sceneDepth=!reviewing&&usesAO(mode.value)?ao.sceneDepth:undefined;
    transitions.draw(world.blockers.layer.group,camera,sceneDepth);
    if(!playing&&!journey&&world.blockers.animating)cameraChanged();
    const chosen=game.selected();
    const color=hud&&"outline" in hud?hud.outline:undefined;
    if(chosen&&color)outline.draw(chosen.mesh,camera,color,heights.get(chosen.unit)??2,sceneDepth);
    if (measure) cost.end(start,prepared,clipped,ready,t,hudMs);
    if(localGraph)recordLocal(start);
    if(reviewing){
      camera.position.copy(desiredEye);
      camera.updateMatrixWorld();
    }
  }
  const intervals: number[] = [];
  function recordLocal(start:number){
    const now=performance.now();
    graph!.record(now,now-start,cameraAt?performance.timeOrigin+now-cameraAt:0,playing);
    cameraAt=0;
  }
  let reportAt = 0, prev = 0, until=0, slowest=0,slowAt=0;
  const benchStart=t;
  let cold="";
  // Measure the optional inset in the same worker, on the same replay
  // interval. Warm both surfaces before the four timed passes.
  const miniPasses=benchmark&&params.get("compareMini")==="1"?[false,true,true,false]:undefined;
  let miniPass=0;
  function report() {
    if ((pace ? playing : ui("stats").hidden) || !intervals.length) return;
    const sorted = [...intervals].sort((a,b) => a-b);
    const duration = intervals.reduce((a,b) => a+b, 0);
    const percentile = (q: number) => sorted[Math.ceil(sorted.length * q)-1].toFixed(1);
    const detail=pace ? intervals.length+" frames · "+intervals.filter(ms=>ms>1000/60).length+" over 16.667 ms"
      : benchmark&&!playing ? cost.detail() : "";
    statsText.textContent = (cold ? cold+"\nWarm · " : benchmark ? "Cold · " : "")+
      (intervals.length * 1000 / duration).toFixed(1) + " fps · " +
      (duration / 1000).toFixed(1) + " s · P50 " + percentile(.5) + " ms · P95 " +
      percentile(.95) + " ms · P99 " + percentile(.99) + " ms · " +
      intervals.filter(ms => ms > 50).length + " over 50 ms · " + renderer.info.render.calls + " draws"+cost.report()+
      (benchmark && !playing ? "\n"+detail+" · Slowest interval "+slowest.toFixed(1)+" ms at "+Math.round(slowAt)+" ms"+
        (checkFrames||checkGPU?" · Checked "+checked+" frames, changed "+maxChanged+", control "+control:"")+
        (pipeline?" · Worker frames "+pipeline.stats().hits+"/"+(pipeline.stats().hits+pipeline.stats().local):"")+
        (pipeline?.report()??"")+
        (adjusted ? " · Camera changed manually" : sweep ? " · Full orbit" : " · Fixed orbit")+(hooks.nextStatus?.()??"") : "");
  }
  let reviewEnd=Infinity;
  let loop:readonly [number,number]|undefined;
  let queuedTime:number|undefined,sampledAt=0;
  // Opt-in isolation diagnostic. Count completed submissions before the
  // main thread recovered, excluding any catch-up render after the stall.
  let hudTime=0,hudSamples=0;
  const samples=profiling?new Map<number,Span>():undefined;
  const captures:Capture[]=[];
  function captured(frame:GameSnapshot){
    if(!frame.profile)return;
    for(const row of frame.profile)row.hud=samples?.get(row.seq);
    const capture:Capture={title:data.title,fight:data.fight,pass:cold?"Repeat":"First",
      mode:(sweep?"Orbit":"Replay")+" · "+mode.value,size:surface.width+" × "+surface.height,
      renderer:surface.dataset.gpu??"WebGL 2",frames:frame.profile};
    captures.push(capture);
    window.dispatchEvent(new CustomEvent("replay-profile",{detail:capture}));
  }
  let blockedUntil=0,blockedAt=0,through=0,blockedStart=0;
  let pausedProbe=false;
  const stall=benchmark?Math.min(1000,Math.max(0,Number(params.get("stallUI"))||0)):0;
  function present(frame:GameSnapshot){
    if(signal.aborted)return;
    const begin=profiling||!ui("stats").hidden?performance.now():undefined;
    heights.clear();
    for(const [index,height] of frame.heights)heights.set(data.units[index],height);
    seats.clear();
    for(const [id,seat] of frame.seats)seats.set(id,seat);
    t=frame.time;
    if(stall&&(playing||pausedProbe)){
      if(!blockedUntil&&t>=benchStart+500){
        if(driven&&params.get("testCamera")==="paused"){
          pausedProbe=true;pause();draw();
        }
        if(driven)window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD",cancelable:true}));
        blockedAt=performance.timeOrigin+performance.now();blockedStart=t;
        const until=performance.now()+stall;
        while(performance.now()<until){/* simulate an expensive synchronous panel */}
        blockedUntil=performance.timeOrigin+performance.now();
        if(driven)window.dispatchEvent(new KeyboardEvent("keyup",{code:"KeyD",cancelable:true}));
      }else if(blockedUntil&&frame.submissions){
        for(const at of frame.submissions)if(at>=blockedAt&&at<=blockedUntil)through++;
        if(pausedProbe){
          if(t!==blockedStart)throw Error("Paused flight advanced the replay clock");
          if(through||performance.timeOrigin+performance.now()>blockedUntil+500){
            pausedProbe=false;resume();return;
          }
        }
      }
    }
    const pose=frame.pose;
    const mirrored=!!pose&&pose.epoch===cameraEpoch&&!journey&&!hud?.overhead;
    if(mirrored){
      camera.position.fromArray(pose.eye);
      controls.target.fromArray(pose.aim);
      followOffset.subVectors(camera.position,controls.target);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    }
    draw(undefined,true,mirrored);
    if(begin!==undefined){
      const ms=performance.now()-begin;
      hudTime+=ms;hudSamples++;
      samples?.set(frame.sequence,{start:performance.timeOrigin+begin,ms});
    }
    if(frame.ended&&profiling)captured(frame);
    if(frame.report&&(!benchmark||frame.ended)){
      const measured=frame.report+(hudSamples?" · HUD "+(hudTime/hudSamples).toFixed(1)+" ms (parallel)":"");
      hudTime=hudSamples=0;
      const label=miniPasses&&miniPass?"Minimap "+(miniPasses[miniPass-1]?"on":"off"):"Warm";
      statsText.textContent=(cold?cold+"\n"+label+" · ":benchmark?"Cold · ":"")+measured+
        (stall?" · "+through+(driven?" moving camera frames during ":" worker draws during ")+stall+" ms UI stall at "+Math.round(blockedStart)+" ms":"")+
        (sweep?" · Full orbit":" · Fixed orbit")+(hooks.nextStatus?.()??"");
    }
    if(!frame.ended||!playing)return;
    const complete=t>=data.duration&&reviewEnd===Infinity;
    pause();
    if(miniPasses&&miniPass<miniPasses.length){
      cold=statsText.textContent??"";
      const button=document.querySelector<HTMLButtonElement>("#hud .miniMap")!;
      if((button.getAttribute("aria-pressed")==="true")!==miniPasses[miniPass++])button.click();
      t=benchStart;draw();resume();
    }else if(benchmark&&!cold&&params.get("repeat")==="1"){
      cold=ui("stats").textContent??"";
      t=benchStart;draw();resume();
    }else{
      draw();
      if(profiling&&!params.has("exportProfile"))showProfile(captures,location.href);
      if(complete&&!benchmark)hooks.done();
    }
  }
  function beginFrames(){
    if(remote)draw();
    else request=requestAnimationFrame(tick);
  }
  function tick(now: number) {
    if (!playing) return;
    // A callback queued during map construction can be stamped several
    // seconds before Play. Never wind the playback clock back into loading.
    if (now<last) { request=requestAnimationFrame(tick); return; }
    if(pipeline?.pending(queuedTime??t,()=>tick(now)))return;
    if (prev && now > prev) {
      intervals.push(now-prev);
      if (now-prev>slowest) {slowest=now-prev;slowAt=t;cost.markSlow();}
    }
    // A worker reply may resume this callback well after the RAF timestamp.
    // Sample elapsed time at submission so a late callback cannot produce
    // alternating short and long replay steps. Keep the RAF metrics above.
    if(queuedTime!==undefined)t=queuedTime;
    const stamp=pipeline?performance.now():now;
    const next=t+(stamp-(prev?sampledAt:last))*rate;
    sampledAt=stamp;
    const nextTime=loop&&reviewEnd===Infinity?loopTime(next,loop):Math.min(data.duration,reviewEnd,benchmark?until:Infinity,next);
    if(pipeline)queuedTime=nextTime;
    else if(prev)t=nextTime;
    prev = last = now;
    if(t>=reviewEnd){pause();draw();return;}
    if(checkFrames&&pipeline&&t>=benchStart+checked*500&&checked<4){
      world.setRoomCover(!compareRoom);
      game.fast(compareRoom);
      draw();
      const local=readPixels(),hits=pipeline.stats().hits;
      world.setRoomCover(true);
      game.fast(true);
      verifying=true;
      draw(queuedTime);
      verifying=false;
      const worker=readPixels();
      world.setRoomCover(!compareRoom);
      game.fast(compareRoom);
      draw();
      game.fast(true);
      const again=readPixels();
      world.setRoomCover(true);
      if(pipeline.stats().hits>hits){
        const changed=pixelChanges(local,worker,again);
        maxChanged=Math.max(changed,maxChanged);control=Math.max(control,pixelChanges(local,again));
        checked++;
      }
    }else draw(queuedTime);
    if (now >= reportAt) { report(); reportAt = now + 1000; }
    if (benchmark && t>=until) {
      pause();
      if (!cold && params.get("repeat")==="1") {
        cold=ui("stats").textContent ?? "";
        t=benchStart;
        draw();
        resume();
      }else draw();
    }
    else if (t >= data.duration) { pause(); draw(); hooks.done(); }
    else request = requestAnimationFrame(tick);
  }
  function pause() { started=false;remote?.pause();pipeline?.cancel();queuedTime=undefined;cancelAnimationFrame(request); reviewEnd=Infinity; playing = false; play.textContent = "Play"; hud?.playState(false); report(); }
  ui("measure").onclick = () => {
    ui("stats").hidden = !ui("stats").hidden;
    ui("measure").setAttribute("aria-pressed", String(!ui("stats").hidden));
    graph?.toggle();
    if(remote&&graph)sendView(camera.near);
    report();
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden && playing) pause(); },{signal});
  function resume() {
    hooks.stay?.();
    // The running HUD batches text and meter updates. Flush the exact
    // stopped frame before a user reads the clock or drops a bookmark.
    if (playing) {pause();t=Math.floor(t);draw();return;}
    if (loop&&reviewEnd===Infinity&&(t<loop[0]||t>=loop[1]))t=loop[0];
    else if (t >= data.duration) t = 0;
    playing = true;
    hudTime=hudSamples=0;
    samples?.clear();
    hud?.playState(true);
    until=Math.min(data.duration,t+benchmark);
    hooks.prefetch();
    intervals.length = 0;
    pipeline?.reset();
    cost.clear();
    prev = reportAt = slowest = slowAt = 0;
    last = performance.now();
    play.textContent = "Pause";
    if(!journey&&!preparingCombat)beginFrames();
  };
  play.onclick=resume;
  function seekTo(value:number) {
    hooks.stay?.();
    finishTravel();
    // Scrubbing can request a new time every frame. Stop the clock and
    // summarize frame timings just once when leaving playback.
    if(playing)pause();
    t=Math.floor(value);
    draw();
  }
  seek.oninput = () => seekTo(seek.valueAsNumber);
  phases.onchange = () => { pause(); t = Number(phases.value); draw(); };
  ui("players").onclick = () => {
    showTracks = !showTracks;
    ui("players").setAttribute("aria-pressed", String(showTracks));
    draw();
  };
  mode.onchange=()=>{
    lighting.fullbright.value=mode.value==="fullbright";
    try { localStorage.setItem("forever.lighting",mode.value); } catch {}
    draw();
  };
  ui("reset").onclick = () => { finishTravel();changeRig();followId=0; follow = !!boss || !!trackGroup; controls.reset(); rememberOrbit(); draw(); };
  ui("follow").onclick = () => { follow = !follow; rememberOrbit(); draw(); };
  surface.addEventListener("pointerdown", e => {
    if (e.button === 0 && !hud) follow = false;
    if(e.button===0&&hud?.hand&&automatic==="fly")setCamera("orbit",0);
  },{signal,capture:true});
  controls.addEventListener("start",takeControl);
  surface.addEventListener("wheel",()=>{
    if(automatic==="fit"&&!hud?.overhead){
      changeRig("center");
      if(driven)sendView(camera.near);
    }
  },{signal,capture:true});
  window.onkeydown = event => {
    if (!event.defaultPrevented&&!hooks.room && event.code === "Space" && !event.repeat && !(event.target instanceof HTMLButtonElement ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement)) {
      event.preventDefault();
      play.click();
    }
  };
  let orbitRequest=0;
  function cameraChanged(){
    if(journey)return;
    if(graph&&!ui("stats").hidden&&!cameraAt)cameraAt=performance.timeOrigin+performance.now();
    if (playing && benchmark) adjusted=true;
    rememberOrbit();
    if(driven&&hud&&!hud.overhead){
      sendView(automatic==="fly"?.12:T.MathUtils.clamp(camera.position.distanceTo(controls.target)*.012,.12,.95));
      return;
    }
    // Pointer devices can deliver multiple changes per refresh. Present
    // the latest camera once, keeping the coalesced input in OrbitControls.
    if ((!playing||remote) && !orbitRequest) orbitRequest=requestAnimationFrame(()=>{
      orbitRequest=0;
      // Forward input to a running worker even if the previous HUD snapshot
      // is still in transit. A stationary camera needs no additional RAF.
      if(!playing)draw();
      else if(started&&!hud?.overhead)sendView(automatic==="fly"?.12:
        T.MathUtils.clamp(camera.position.distanceTo(controls.target)*.012,.12,.95));
    });
  }
  controls.addEventListener("change",cameraChanged);
  function resize() {
    const ratio=reviewing?1:Math.min(window.devicePixelRatio,2);
    const width=reviewing?960:innerWidth,height=reviewing?540:innerHeight;
    const size=renderer.getSize(new T.Vector2());
    // Reassigning even an unchanged canvas size resets the drawing buffer.
    if(!remote&&(size.x!==width||size.y!==height||renderer.getPixelRatio()!==ratio))
      renderer.setDrawingBufferSize(width,height,ratio);
    camera.aspect = reviewing ? 16/9 : innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    draw();
  }
  window.addEventListener("resize", resize,{signal});
  rememberOrbit();
  const stage:StageView={
    orbit:()=>({eye:camera.position.toArray(),aim:controls.target.toArray()}),
    restoreOrbit:({eye,aim},id)=>{
      finishTravel();
      changeRig();
      follow=id>=0;followId=Math.max(0,id);
      controls.target.fromArray(aim);camera.position.fromArray(eye);
      controls.update();rememberOrbit();
    },
  };
  if(hooks.room)hud=planRoomHud(surface,data,hooks.room,draw,signal,stage);
  else if (hooks.hud && hooks.raid && hooks.change) hud=replayHud(surface,data,hooks.hud,hooks.raid,{
    mode:()=>automatic??(!follow?"orbit":followId?"target":boss?"boss":"center"),setCamera,
    inspectModel:inspectModel(renderer,data,read,textures,!!remote),
    fallDuration:(unit,time)=>game.cast.fallDuration(unit,time),
    nameSeats:seats,
    // Restoring HUD preferences can request a repaint before replayHud
    // returns. resize() draws the first frame with the installed HUD.
    // During playback the pending tick already renders the latest state.
    redraw:()=>{if(hud&&!playing)draw();},
    reproject:projectionOnly?()=>{if(hud&&!playing&&!journey&&!inspecting?.())draw(undefined,true,true);}:undefined,
    seek:seekTo, change:hooks.change, toggle:resume,positionAt:frameAt.positionAt,displayAt:frameAt.displayAt,heights,
    initialView:hooks.initialView,setLoop:span=>{loop=span;if(span)reviewEnd=Infinity;},
    ...stage,
    replay:(end,start)=>{seekTo(Math.max(0,start??end-5000));reviewEnd=end;resume();},
    speed:value=>{rate=value;}, follow:id=>{
      finishTravel();
      changeRig(id>0&&hud&&"subject" in hud&&hud.subject===id?"target":undefined);
      follow=id>=0;followId=Math.max(0,id);rememberOrbit();draw();
    },
  },signal);
  if(hud&&limited){
    const label=document.createElement("label");
    label.textContent="Render distance ";
    label.title="The distance cutoff fades over the last "+fogWidth+" yards. Zooming out extends the range to keep the focus clear.";
    const select=document.createElement("select");
    label.append(select);
    hud.settings.querySelector(".menuHead")!.after(label);
    const key="forever.renderDistance";
    const distances=[200,defaultRange,320,400,600,800,1200];
    try{
      const saved=Number(localStorage.getItem(key));
      if(distances.includes(saved))renderDistance=saved;
    }catch{}
    for(const yards of distances)select.add(new Option(yards+" yd",String(yards)));
    select.value=String(renderDistance);
    select.onchange=()=>{
      renderDistance=Number(select.value);
      try{localStorage.setItem(key,select.value);}catch{}
      draw();
    };
    if(!benchmark){
      graphicsMenu(hud.settings,mode,select,()=>draw(),signal);
      const label=document.createElement("label"),angle=document.createElement("select");
      label.append("Camera angle",angle);
      angle.setAttribute("aria-label","Camera angle");
      for(const [name,value] of [["Current",""],["Gameplay","24"],["Raid","49"],["Overhead","75"]])angle.add(new Option(name,value));
      angle.onchange=()=>{
        if(!angle.value)return;
        finishTravel();changeRig();
        const off=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target).applyAxisAngle(new T.Vector3(1,0,0),-Math.PI/2));
        off.phi=T.MathUtils.degToRad(90-Number(angle.value));
        camera.position.setFromSpherical(off).applyAxisAngle(new T.Vector3(1,0,0),Math.PI/2).add(controls.target);
        controls.update();rememberOrbit();draw();
        angle.value="";
      };
      hud.settings.querySelector(".cameraOptions")!.append(label);
      const timings=hud.settings.querySelector<HTMLElement>(".perf");
      if(timings)timings.hidden=!profiling;
    }
  }
  // Register the observer before flyInput. Both use window capture, and
  // the normal camera consumes movement keys before they reach the HUD.
  let inspecting:(()=>boolean)|undefined;
  if(remote&&hud&&!benchmark){
    let wasPlaying=false;
    const inspector=visibilityInspector(camera,controls.target,remote.observe,signal,()=>{
      if(preparingCombat||hud?.overhead||journey)return false;
      wasPlaying=playing;
      stopFlight?.();pause();draw();
      return true;
    },()=>{draw();if(wasPlaying)resume();});
    inspecting=inspector.active;
    const button=hud.settings.querySelector<HTMLButtonElement>(".inspectVisibility");
    if(button){
      button.hidden=limited&&!profiling;
      button.addEventListener("click",inspector.open,{signal});
    }
  }
  if(hud)stopFlight=flyInput(surface,camera,controls.target,signal,{
    motion:driven?(event,timeStamp)=>{
      if(timeStamp!==undefined)graph?.dispatched(timeStamp);
      remote.motion(event,timeStamp);
    }:undefined,
    interrupt:driven?()=>{if(journey){takeControl();sendView(camera.near);}}:undefined,
    allowed:()=>!inspecting?.()&&!!hud?.flightAllowed,planning:()=>!!hud?.planning,map:()=>hud?.panMap,
    active:()=>automatic==="fly",start:()=>setCamera("fly",0),stop:()=>setCamera("orbit",0),
    toggle:()=>{if(!hooks.room)resume();},changed:cameraChanged,
  });
  if(departure){
    if(departure.overhead&&hud&&"carryMap" in hud)hud.carryMap(departure.overhead);
    if(trackGroup&&(departure.mode==="center"||departure.mode==="fit"))changeRig(departure.mode);
    followOffset.copy(arrivalOffset(departure));
    camera.position.copy(controls.target).add(followOffset);
  }
  resize();
  if (!reviewing && params.get("coverCheck")==="1") {
    const gl=renderer.getContext();
    function sample(enabled:boolean) {
      world.cover.enabled=enabled;
      draw();
      const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if (gl.getError()!==gl.NO_ERROR) throw Error("Cover readback failed");
      return {pixels,tri:renderer.info.render.triangles};
    }
    const results=[];
    for (const [radius,angle] of [[59,0],[400,0],[90,1.3],[250,-1.7]]) {
      followOffset.copy(axis).multiplyScalar(radius).applyAxisAngle(camera.up,angle);
      const full=sample(false),cut=sample(true),again=sample(false);
      results.push(radius+" yd · "+full.tri+" → "+cut.tri+" triangles · "+
        pixelChanges(full.pixels,cut.pixels,again.pixels)+" changed pixels · "+
        pixelChanges(full.pixels,again.pixels)+" control drift");
    }
    world.cover.enabled=true;
    ui("stats").hidden=false;
    ui("stats").textContent=results.join("\n");
    controls.reset();
    rememberOrbit();
    draw();
  }
  play.disabled = false;
  ui("status").hidden = true;
  function dispose(replacing=false) {
    pause();
    finishTravel();
    cancelAnimationFrame(orbitRequest);
    hud?.dispose();
    events.abort();
    cost.clear();
    controls.dispose();
    remote?.dispose();
    localMap?.dispose();
    game.dispose(replacing);
    play.onclick=seek.oninput=phases.onchange=mode.onchange=window.onkeydown=null;
    for (const id of ["measure","players","reset","follow"]) ui(id).onclick=null;
  }
  function capture(p:Reference,canvas:HTMLCanvasElement) {
    seekTo(p.at);
    world.clip!(controls.target,desiredEye,camera.position);
    try {
      return measureReference(p,data,drawn,combat,renderer,()=>renderer.render(scene,camera),canvas);
    } finally {
      camera.position.copy(desiredEye);
      camera.updateMatrixWorld();
    }
  }
  async function prepareReview(spell:number,cast:boolean){
    if(!hud||!("prepareReview" in hud))throw Error("Review benchmark requires a recording and the editor");
    await hud.prepareReview(spell,cast,params.get("benchPlan")==="1",params.get("benchPhase")??undefined,params.get("benchLocate")==="1",params.get("benchWatch")==="1",params.get("benchTables")==="1",params.get("benchRanks")==="1");
  }
  function depart(){
    // The WebGL backbuffer is transient. Copy just the world before the
    // swap, keeping the editor interactive above the short dissolve.
    const canvas=surface;
    const still=document.createElement("canvas");
    still.width=canvas.width;still.height=canvas.height;
    still.style.pointerEvents="none";
    draw();
    still.getContext("2d")?.drawImage(canvas,0,0);
    const view:Departure={eye:camera.position.clone(),aim:controls.target.clone(),map:data.map,mode:automatic,
      overhead:hud&&"mapView" in hud?hud.mapView():undefined};
    return {view,still};
  }
  function blend(still:HTMLCanvasElement){
    dissolve=still;
    surface.after(still);
    const animation=still.animate([{opacity:1},{opacity:0}],{duration:journey?.remote?410:150,easing:"ease-out",fill:"forwards"});
    animation.onfinish=()=>{still.remove();if(dissolve===still)dissolve=undefined;};
  }
  async function prepareCombat(){
    preparingCombat=true;
    if(remote){
      await remote.prepare();
      if(signal.aborted)return;
      preparingCombat=false;
      if(playing&&!journey)beginFrames();
      return;
    }
    const warmed=pipeline?.warm(t,camera.quaternion);
    const templates=game.cast.programs();
    // Program references live until their last material is disposed.
    // The scene's existing teardown frees these along with replay assets.
    templates.visible=false;
    scene.add(templates);
    await prepareWorld(renderer,templates,usesAO(mode.value)?ao.color:null);
    if(signal.aborted)return;
    await Promise.all([firstFrame(renderer),warmed]);
    if(signal.aborted)return;
    preparingCombat=false;
    // The incoming camera, UI and buffering stay live while the graphics
    // queue clears. Start at the requested instant, even on a large jump.
    if(playing&&!journey){
      last=performance.now();
      request=requestAnimationFrame(tick);
    }
  }
  return {dispose,resume,pause,seekTo,capture,prepareReview,depart,blend,prepareCombat};
}

async function json<T>(url:string):Promise<T> {
  const response=await fetch(url);
  if (response.status===404&&url.startsWith("/run/")) throw Error("Imported replay unavailable. Reopen this pull from Raid logs.");
  if (response.status===422) throw Error(await response.text());
  if (!response.ok) throw Error("Failed to load "+url);
  return response.json();
}

function fail(error:unknown) {
  reveal(true);
  ui("status").hidden=false;
  ui("status").textContent=String(error);
  ui("status").classList.add("failed");
}

async function boot() {
  const studio=window.frameElement?.getAttribute("data-studio");
  if(studio)return (await import("./library-model.ts")).libraryModel(new URLSearchParams(studio));
  if(reviewing||benchmark||params.has("aoCheck"))reveal(true);
  if(arrival){
    for(let i=0;i<18;i++){
      const mote=document.createElement("i");mote.className="mote";
      mote.style.cssText=`left:${i*31%97}%;animation-delay:-${i*2.7%13}s;animation-duration:${8+i%7}s`;
      arrival.append(mote);
    }
    preparing(3,"Starting…");
  }
  if(params.has("loadingRun")){
    destination(Number(params.get("loadingRun")),params.has("single")?"Opening replay":"Full run",Number(params.get("single"))||undefined,"");
    const text=ui("arrivalText");
    ui("arrivalTrack").removeAttribute("aria-valuenow");
    ui("arrivalPercent").hidden=true;
    ui("arrivalProgress").classList.add("waiting");
    text.setAttribute("role","status");
    text.textContent="Reading Warcraft Logs…";
    const library=window.opener;
    const stopped=()=>{
      text.textContent="The report tab closed. Open the report again to load this run.";
      ui("arrivalTrack").hidden=true;
    };
    if(!library||library.closed){stopped();return;}
    const poll=window.setInterval(()=>{
      if(library.closed){clearInterval(poll);stopped();}
    },1500);
    window.addEventListener("message",e=>{
      if(e.origin!==location.origin||e.source!==library||typeof e.data?.text!=="string")return;
      text.textContent=e.data.text;
      if(e.data.failed){clearInterval(poll);ui("arrivalTrack").hidden=true;}
    });
    library.postMessage("run-ready",location.origin);
    return;
  }
  const output=document.querySelector("canvas")!;
  const reportData=params.has("plan")||params.get("aoCheck")==="1"?undefined:await json<Raid>(runURL("/raid.json"));
  const canIsolate=!!reportData?.hud&&!reviewing&&params.get("threaded")!=="0"&&params.get("hud")!=="0"&&
    !["plan","aoCheck","coverCheck","checkGPU","checkFrames"].some(k=>params.has(k))&&
    typeof Worker!=="undefined"&&typeof output.transferControlToOffscreen==="function";
  // Start the first chapter and its map while WebGPU support is probed.
  const firstID=Number(params.get("fight")??reportData?.initial);
  let opening:Promise<Scene>|undefined,manifest:Promise<WorldData>|undefined;
  const firstChapter=reportData?.chapters.find(c=>c.id===firstID);
  if(canIsolate&&firstChapter&&!firstChapter.pending&&!firstChapter.reason){
    opening=json<Scene>(runURL("/chapter/"+firstID));
    manifest=opening.then(scene=>json<WorldData>("/world/"+scene.map));
    void manifest.catch(()=>{});
  }
  const renderWorker=canIsolate?await connectRenderer():undefined;
  const isolated=!!renderWorker;
  if(params.get("webgpu")==="1"&&!isolated)throw Error("WebGPU requires the threaded raid editor.");
  if(profiling&&!isolated)throw Error("Frame profiling requires the threaded raid editor.");
  let thread:GameBridge|undefined;
  const renderer = new T.WebGLRenderer({canvas:isolated?document.createElement("canvas"):output,antialias:true,alpha:isolated,premultipliedAlpha:!isolated});
  if (!renderer.extensions.has("WEBGL_compressed_texture_s3tc")) throw Error("S3TC textures unavailable");
  renderer.debug.onShaderError=(gl,p,vs,fs)=>{
    throw Error(gl.getShaderInfoLog(vs) || gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || "Shader error");
  };
  if (params.get("aoCheck")==="1") {
    ui("status").style.whiteSpace="pre";
    ui("status").textContent=checkOcclusion(renderer);
    return;
  }
  const status=ui("status"),play=ui("play") as HTMLButtonElement;
  // AO buffers and programs belong to the renderer across chapter changes.
  // Compile map materials against the same target used by the first draw.
  const passes=displayPasses(renderer);
  const {ao,transitions,outline}=passes;
  const overlays=reviewing||isolated?undefined:Promise.all([transitions.prepare(),outline.prepare()]);
  const mode=ui("lighting") as HTMLSelectElement;
  try {
    const saved=localStorage.getItem("forever.lighting");
    if (saved && [...mode.options].some(o=>o.value===saved)) mode.value=saved;
  } catch {}
  if(benchmark){
    const preset=params.get("shading");
    if(preset&&[...mode.options].some(o=>o.value===preset))mode.value=preset;
  }
  const assets:Assets=new Map();
  preparing(7,params.has("plan")?"Reading plan…":"Reading combat log…");
  if(params.has("plan")){
    const id=Number(params.get("plan"));
    if(!Number.isSafeInteger(id)||id<1)throw Error("Invalid encounter");
    const room=await json<PlanArena>(runURL("/arena/"+id));
    if(room.encounter!==id)throw Error("Mismatched planning arena");
    destination(room.map,room.name,room.encounter,"Plan");
    preparing(15,"Preparing the arena…");
    status.textContent="Preparing "+room.name;
    const [world]=await Promise.all([loadWorld(room.map),...room.resources.map(fetchAsset)]);
    mount(emptyRoom(room),assets,world,renderer,passes,0,{room,start:0,progress(){},prefetch(){},done(){}});
    reveal();
    return;
  }
  const raid=reportData!;
  if(renderWorker)thread=gameBridge(output,fail,renderWorker);
  preparing(12,"Reading encounters…");
  const {items,length,locate}=playlist(raid.chapters);
  if (raid.strict) {
    window.addEventListener("error",event=>fail(event.error ?? event.message));
    window.addEventListener("unhandledrejection",event=>fail(event.reason));
  }
  const nav=ui("chapters") as HTMLSelectElement;
  const bar=ui("raidSeek") as HTMLInputElement;
  const clock=ui("raidClock");
  const prev=ui("prev") as HTMLButtonElement, next=ui("next") as HTMLButtonElement;
  for (const c of raid.chapters) {
    const option=new Option(c.id+" · "+c.kind+" · "+c.title+"  "+time(c.duration),String(c.id));
    if (c.reason) { option.disabled=true; option.label+=" · "+c.reason; }
    nav.add(option);
  }
  const short=items.length===1;
  const run=params.get("run");
  if(run)subscribeRun(raid,run,()=>{
    for(const c of raid.chapters){
      const option=nav.querySelector<HTMLOptionElement>('option[value="'+c.id+'"]');
      if(option&&c.reason){option.disabled=true;option.label=option.text+" · "+c.reason;}
    }
    window.dispatchEvent(new Event("raid-section"));
  });
  ui("run").hidden=bar.hidden=clock.hidden=short;
  bar.max=String(length);
  const worlds=new Map<number,Promise<LoadedWorld>>();
  function environment(map:number,alongside?:()=>Promise<void>) {
    const ready=worlds.get(map);
    if (ready) return ready;
    const pending=loadWorld(map,alongside).catch(error=>{worlds.delete(map);throw error;});
    worlds.set(map,pending);
    return pending;
  }
  async function loadWorld(map:number,alongside?:()=>Promise<void>):Promise<LoadedWorld> {
    preparing(alongside?15:49,"Reading the raid map…");
    const path="/world/"+map;
    const info=await (manifest&&map===(await opening)?.map?manifest:json<WorldData>(path));
    manifest=opening=undefined;
    if (info.world.map!==map) throw Error("Map changed during load");
    const files:Assets=new Map();
    const read=(key:string)=>{
      const bytes=files.get(info.aliases?.[key]??key);
      if (!bytes) throw Error("Missing world asset "+key);
      return bytes;
    };
    let next=0, received=0;
    const early=thread&&alongside?info.terrainBlocks??0:0;
    const terrain:Assets=new Map();
    let remaining=early;
    async function worker() {
      while (next<info.blocks.length) {
        const i=next++;
        if(i>8&&i===info.blocks.length-3&&alongside){
          actors=alongside();
          void actors.catch(()=>{});
        }
        const response=await fetch(path+"/"+i);
        if (!response.ok) throw Error("Could not load map block "+i);
        const block=new Uint8Array(await response.arrayBuffer());
        let offset=0;
        for (const [key,size] of info.blocks[i]) {
          (i<early?terrain:files).set(key,textureLanes(block.subarray(offset,offset+size),false));
          offset+=size;
        }
        if (offset!==block.length) throw Error("Truncated map data");
        if(i<early&&--remaining===0)thread!.terrain(info,terrain);
        received++;
        if(actors)continue;
        status.textContent="Loading the raid map · "+received+" / "+info.blocks.length;
        preparing((alongside?15:49)+29*received/info.blocks.length,status.textContent);
      }
    }
    let actors:Promise<void>|undefined;
    await Promise.all(Array.from({length:8},worker));
    status.textContent="Building terrain and "+info.world.doodads.length.toLocaleString()+" props…";
    if(!actors)preparing(alongside?46:80,"Building the landscape…");
    if(thread){
      const [cover]=await Promise.all([thread.world(info,files,usesAO(mode.value)),actors??alongside?.()]);
      return {thread,cover};
    }
    const world=arena(info,read,textureLoader(read,{}),!!renderer.getContext().getContextAttributes()?.antialias,reviewing);
    status.textContent="Preparing map shaders and textures…";
    preparing(87,"Preparing light and textures…");
    await Promise.all([overlays,prepareWorld(renderer,world.stage,!reviewing&&usesAO(mode.value)?ao.color:null)]);
    return {local:world,cover:world.cover};
  }
  const pending=new Map<string,Promise<void>>();
  const initialHud=new WeakMap<Scene,HudData>();
  const buffered=new Map<number,Promise<Scene>>();
  const warming=new Map<number,ReturnType<typeof prefetchChapter>>();
  let active:ReturnType<typeof mount>|undefined, current=-1, mounted=-1, ticket=0;
  async function fetchAsset(key:string) {
    let response=await fetch("/asset/"+encodeURIComponent(key));
    // A previous service worker may still control this tab during an update.
    if(response.status===404&&key.startsWith("actor:"))
      response=await fetch("/asset/"+encodeURIComponent(key.slice(key.indexOf(":",6)+1)));
    if (!response.ok) throw Error("Failed to load "+key);
    assets.set(key,new Uint8Array(await response.arrayBuffer()));
  }
  async function load(i:number) {
    const id=items[i].id;
    await ensureChapter(id,current===i);
    if(raid.chapters.find(c=>c.id===id)?.reason)throw Error("Unavailable pull "+id);
    let scene:Scene;
    if(current===i)scene=await (opening&&firstID===id?opening:json<Scene>(runURL("/chapter/"+id)));
    else{
      const task=prefetchChapter(id);
      warming.set(i,task);
      try{scene=await task.promise;}
      finally{if(warming.get(i)===task)warming.delete(i);}
    }
    if (scene.fight!==id) throw Error("Chapter changed during load");
    restoreRicochet(scene);
    if(typeof REPLAY_BODIES!=="undefined"&&REPLAY_BODIES)selectBodies(scene,REPLAY_BODIES);
    if(current===i && arrival){
      const {encounterID,kind,duration}=items[i];
      destination(scene.map,scene.title,encounterID,kind+" · "+time(duration));
    }
    // Start the large actors while the last map requests are in flight.
    // Keep the worker busy with terrain during the smaller equipment reads.
    const overlap=!!(thread&&arrival&&current===i&&!worlds.has(scene.map));
    const queue=scene.resources.filter(key=>!assets.has(key));
    if(overlap)queue.sort((a,b)=>Number(a.startsWith("actor:"))-Number(b.startsWith("actor:")));
    const total=queue.length;
    let completed=0;
    async function worker() {
      while(queue.length && buffered.has(i)){
        const key=queue.pop()!;
        const promise=pending.get(key) ?? fetchAsset(key).finally(()=>pending.delete(key));
        pending.set(key,promise);
        await promise;
        completed++;
        if (current===i && (completed%16===0||completed===total)){
          status.textContent="Loading "+scene.title+" · "+completed+" / "+total;
          preparing((overlap?46:15)+32*completed/total,"Loading models and effects · "+completed+" / "+total);
        }
      }
    }
    async function models(){
      await Promise.all(Array.from({length:i===current?32:3},worker));
      if(overlap)preparing(80,"Preparing light and textures…");
    }
    if(overlap){
      const [,hud]=await Promise.all([environment(scene.map,models),
        raid.hud&&params.get("hud")!=="0"?json<HudData>(runURL("/hud/"+scene.fight)):undefined]);
      if(hud)initialHud.set(scene,hud);
    }
    else await models();
    return scene;
  }
  function buffer(i:number) {
    let promise=buffered.get(i);
    if (!promise) {
      promise=load(i);
      buffered.set(i,promise);
    }
    return promise;
  }
  function navigate(i:number){
    current=i;
    nav.value=String(items[i].id);
    prev.disabled=i===0;
    next.disabled=i===items.length-1;
  }
  // A new seek in the still-mounted pull supersedes a pending transition.
  function stay(){
    if(!active||mounted===current)return;
    ++ticket;
    navigate(mounted);
    status.hidden=true;
    play.disabled=false;
  }
  function visit(i:number, at?:number, autoplay=false,initialView?:Viewpoint) {
    if (!items[i]) return;
    const direction=i<mounted?-1:1;
    if(raid.chapters.find(c=>c.id===items[i].id)?.reason){
      if(items[i+direction])visit(i+direction,0,autoplay,initialView);
      return;
    }
    if (mounted===i && active && at!==undefined) { active.seekTo(at); return; }
    const token=++ticket;
    const item=items[i];
    navigate(i);
    active?.pause();
    status.hidden=false;
    status.classList.remove("failed");
    status.textContent=(raid.strict ? "Validating " : "Loading ")+item.title+"…";
    play.disabled=!active;
    for (const k of buffered.keys()) if (k!==i && k!==i+1){
      warming.get(k)?.cancel();
      buffered.delete(k);
    }
    warming.get(i)?.promote();
    if(buffered.has(i))void ensureChapter(item.id)?.catch(()=>{});
    let nextStatus="";
    const prefetch=()=>{
      if (!raid.strict && items[i+1]){
        nextStatus=" · Preparing pull "+items[i+1].id;
        const request=buffer(i+1);
        request.then(scene=>{nextStatus=" · Buffered pull "+scene.fight;},error=>{
          if(buffered.get(i+1)!==request)return;
          buffered.delete(i+1);
          nextStatus=" · Next pull unavailable";
          console.warn("Could not buffer pull "+items[i+1].id,error);
        });
      }
    };
    buffer(i).then(async data=>{
      if (token!==ticket) return;
      const [world,hud]=await Promise.all([environment(data.map),raid.hud && params.get("hud")!=="0"
        ? initialHud.get(data)??json<HudData>(runURL("/hud/"+data.fight)) : undefined]);
      if (token!==ticket) return;
      initialHud.delete(data);
      if(hud)restoreEncounterBoss(hud,item);
      const progress=(local:number)=>{
        if (short) return;
        const t=item.at+local;
        bar.value=String(t);
        bar.style.setProperty("--fill",(t/length*100)+"%");
        const text=time(t)+" / "+time(length);
        if (clock.textContent!==text) clock.textContent=text;
        clock.title="Report time "+time(item.start+local);
      };
      // No await or canvas clear between removing the previous UI and the
      // new pull's first draw. Keep the prior frame during all asset I/O.
      const replacing=!!active;
      preparing(95,"Placing the raid…");
      const transfer=!initialView&&!benchmark&&!document.hidden&&!matchMedia("(prefers-reduced-motion: reduce)").matches
        ?active?.depart():undefined;
      active?.dispose(true);
      active=undefined;
      mounted=i;
      active=mount(data,assets,world,renderer,passes,at,{
        hud,raid,initialView,stay,departure:transfer?.view,quick:!autoplay,
        change:(id,at=0,view,playOn=false)=>visit(items.findIndex(c=>c.id===id),at,playOn,view),
        start:item.start, progress, prefetch,nextStatus:()=>nextStatus,done:()=>{if (items[i+1]) visit(i+1,0,true);},
      });
      if(!reviewing){
        // Submit compilation before playback on chapter switches as well.
        // Leave the travel animation free to run while the driver compiles.
        const compiled=active.prepareCombat();
        if(!replacing){
          await compiled;
          if(token!==ticket)return;
        }else void compiled.catch(error=>{if(token===ticket)fail(error);});
      }
      reveal();
      if(transfer)active.blend(transfer.still);
      if(replacing){
        // The surrounding workspace should not fade back in on each seek.
        for(const animation of ui("hud")?.getAnimations({subtree:true})??[]){
          if(animation instanceof CSSAnimation&&["rise","lift"].includes(animation.animationName))animation.finish();
        }
      }
      if((benchmark||params.has("testDrag"))&&(params.has("benchAura")||params.has("benchCast")||params.get("benchPlan")==="1"||params.get("benchWatch")==="1"||params.get("benchTables")==="1"||params.get("benchRanks")==="1")){
        await active.prepareReview(Number(params.get("benchCast")??params.get("benchAura")),params.has("benchCast"));
        if(token!==ticket)return;
      }
      if ((autoplay || benchmark) && !document.hidden) active.resume();
    }).catch(error=>{
      if(token!==ticket)return;
      buffered.delete(i);
      if(raid.chapters.find(c=>c.id===item.id)?.reason&&items[i+direction]){
        visit(i+direction,0,autoplay,initialView);
        return;
      }
      if(active)navigate(mounted);
      fail(error);
      if(raid.strict)throw error;
    });
  }
  nav.onchange=()=>visit(items.findIndex(c=>c.id===Number(nav.value)),0);
  prev.onclick=()=>visit(current-1,0);
  next.onclick=()=>visit(current+1,0);
  bar.oninput=()=>{
    active?.pause();
    const {item,local}=locate(bar.valueAsNumber);
    if (item.id===items[mounted]?.id && active) active.seekTo(local);
  };
  bar.onchange=()=>{
    const {item,local}=locate(bar.valueAsNumber);
    visit(items.indexOf(item),local);
  };
  if (reviewing) {
    document.body.classList.add("reviewing");
    const wanted=new URLSearchParams(location.search).get("fight");
    const references=(await json<Reference[]>("/reference.json")).filter(p=>!wanted || p.fight===Number(wanted));
    if (!references.length) throw Error("No matching recording");
    try {
      await referenceReview(references,async (p,canvas)=>{
        const i=items.findIndex(c=>c.id===p.fight);
        if (i<0) throw Error("Missing chapter");
        if (i!==current || !active) {
          active?.dispose();
          active=undefined;
          buffered.clear();
          current=i;
          const data=await buffer(i);
          active=mount(data,assets,await environment(data.map),renderer,passes,p.at,
            {start:items[i].start,progress:()=>{},prefetch:()=>{},done:()=>{}});
        }
        return active.capture(p,canvas);
      });
    } finally {active?.dispose();passes.dispose();}
    return;
  }
  const query=new URLSearchParams(location.search);
  const first=items.findIndex(c=>c.id===Number(query.get("fight") ?? raid.initial));
  if (first<0) throw Error("No playable chapter for this fight");
  const ms=Number(query.get("ms"));
  if (!Number.isFinite(ms) || ms<0 || ms>items[first].duration) throw Error("Invalid chapter clock");
  visit(first,query.has("ms") ? ms : first===0 && !short ? 0 : undefined,query.get("live")==="1"&&Number(query.get("guide"))===items[first].encounterID);
}

boot().catch(fail);
