import {CameraDrive,type CameraMotion} from "./camera-drive.ts";
import {gpuVisuals} from "./skin.ts";
import {particleMode} from "./particle-sprites.ts";
import {compareGPU,compareVisibility} from "./webgpu-compare.ts";
import {createRaidGPU,raidAdapter} from "./webgpu-raid.ts";
type RaidGPU=Awaited<ReturnType<typeof createRaidGPU>>;
import * as T from "three";
import {arena,landscapeStage} from "./arena.ts";
import {miniRenderer,type MiniView} from "./minimap.ts";
import {textureLoader} from "./texture.ts";
import {combatStage,displayPasses,firstFrame,prepareWorld} from "./game-graphics.ts";
import {lighting,usesAO} from "./lighting.ts";
import {atmosphere} from "./atmosphere.ts";
import {defaults,setGraphics} from "./graphics.ts";
import {frameRecorder} from "./frame-profile.ts";
import {timings} from "./timings.ts";
import {raidFocus} from "./raid-focus.ts";
import {drawDistance,setViewRange,unlimited} from "./draw-distance.ts";
import {raidFraming} from "./replay-camera.ts";
import {loopTime} from "./playback.ts";
import type {Assets,GameChapter,GameRequest,GameReply,GameInput,ObserverView} from "./game-bridge.ts";

const reply=(data:GameReply)=>self.postMessage(data);
function error(reason:unknown){
  reply({op:"error",message:reason instanceof Error?reason.message+"\n"+reason.stack:String(reason)});
}
type Passes=ReturnType<typeof displayPasses>;
type World=ReturnType<typeof arena>;

export function renderWorker(){
  const supported=typeof requestAnimationFrame==="function"&&typeof OffscreenCanvas!=="undefined"&&typeof WebGL2RenderingContext!=="undefined";
  let adapter:GPUAdapter|undefined;
  // Negotiate on the worker that will own the canvas, before transfer.
  void (async()=>{
    if(supported)adapter=await raidAdapter().catch(()=>undefined);
    self.postMessage({op:"support",supported,webgpu:!!adapter});
  })();
  let renderer:T.WebGLRenderer,passes:Passes;
  let backend:Promise<RaidGPU>|undefined;
  let compute:"compute"|"compare"|undefined;
  const worlds=new Map<number,World>(),assets:Assets=new Map();
  const terrain=new Map<number,{files:Assets;load:ReturnType<typeof textureLoader>;land:ReturnType<typeof landscapeStage>;warm:Promise<void>}>();
  let active:ReturnType<typeof playback>|undefined;
  async function receive(msg:GameRequest){
    if(msg.op==="canvas"){
      if(msg.webgpu){
        compute=msg.compare?"compare":"compute";
        gpuVisuals(compute);
        particleMode(msg.compare?"compare":"compute");
        if(!adapter)throw Error("WebGPU requires BC textures and indirect first instance support");
        backend=createRaidGPU(msg.canvas,error,adapter);
        void backend.catch(error);
      }
      renderer=new T.WebGLRenderer({canvas:msg.webgpu?new OffscreenCanvas(1,1):msg.canvas,antialias:true});
      if(!renderer.extensions.has("WEBGL_compressed_texture_s3tc"))throw Error("S3TC textures unavailable");
      renderer.debug.onShaderError=(gl,p,vs,fs)=>{
        throw Error(gl.getShaderInfoLog(vs)||gl.getShaderInfoLog(fs)||gl.getProgramInfoLog(p)||"Shader error");
      };
      passes=displayPasses(renderer);
      return;
    }
    if(msg.op==="terrain"||msg.op==="world"){
      const {info}=msg,map=info.world.map;
      const prior=msg.op==="world"?terrain.get(map):undefined;
      const files=prior?.files??msg.files;
      if(prior){
        terrain.delete(map);
        for(const [key,bytes] of msg.files)files.set(key,bytes);
      }
      const read=(key:string)=>{
        const bytes=files.get(info.aliases?.[key]??key);
        if(!bytes)throw Error("Missing world asset "+key);
        return bytes;
      };
      const load=prior?.load??textureLoader(read,{});
      if(msg.op==="terrain"){
        const land=landscapeStage(info,read,load,false,compute);
        const warm=backend?backend.then(gpu=>gpu.warm(land.stage)):Promise.resolve();
        void warm.catch(error);
        terrain.set(map,{files,load,land,warm});
        return;
      }
      // The cover is final once terrain is built. Let the UI prepare its HUD
      // while props and shaders finish. Draw requests still wait below.
      if(prior)reply({op:"map",map,cells:prior.land.cover.cells});
      const world=arena(info,read,load,!!renderer.getContext().getContextAttributes()?.antialias,false,compute,prior?.land);
      if(prior)await prior.warm;
      if(backend)await (await backend).warm(world.stage);
      else await Promise.all([passes.transitions.prepare(),passes.outline.prepare(),
        prepareWorld(renderer,world.stage,msg.occlusion?passes.ao.color:null)]);
      worlds.set(info.world.map,world);
      if(!prior)reply({op:"map",map:info.world.map,cells:world.cover.cells});
      return;
    }
    if(msg.op==="open"){
      if(active)throw Error("Previous game still active");
      for(const [key,bytes] of msg.chapter.assets)assets.set(key,bytes);
      active=playback(msg.id,msg.chapter,assets,renderer,passes,worlds.get(msg.chapter.data.map)!,backend?await backend:undefined);
      return;
    }
    if(!active||active.id!==msg.id)return;
    switch(msg.op){
      case "minimap":active.minimap(msg.canvas);break;
      case "miniView":active.miniView(msg.view);break;
      case "motion":active.motion(msg.motion,msg.at);break;
      case "observe":active.observe(msg.pose);break;
      case "dispose":active.dispose();active=undefined;break;
      case "prepare":await active.prepare();break;
      case "pause":active.stop();break;
      case "ack":active.ack(msg.revision);break;
      case "view":active.view(msg.input,msg.play,msg.revision,msg.at);break;
    }
  }
  let building:Promise<void>|undefined;
  self.onmessage=({data}:MessageEvent<GameRequest>)=>{
    const task=building?building.then(()=>receive(data)):receive(data);
    if(data.op==="world"||data.op==="open"){
      const ready=task.finally(()=>{if(building===ready)building=undefined;});
      building=ready;
      void ready.catch(error);
    }else void task.catch(error);
  };
}

function playback(id:number,chapter:GameChapter,files:Assets,renderer:T.WebGLRenderer,passes:Passes,world:World,webgpu?:RaidGPU){
  const {data,start,actors,enemies,engagements}=chapter;
  const params=new URLSearchParams(chapter.params);
  // The conservative CPU room mask costs more on this backend than
  // drawing the extra surfaces. Retain the explicit A/B switch.
  world.setRoomCover(webgpu?params.get("roomCover")==="1":params.get("roomCover")!=="0");
  // Keep the original paths available for diagnostics and older drivers.
  if(!params.has("gpu")&&!["gpuEffects","gpuActors","gpuVisibility"].some(k=>params.has(k))&&
      renderer.extensions.has("WEBGL_multi_draw"))params.set("gpu","1");
  if(webgpu)params.set("gpu","0");
  const profile=params.get("profile")==="1"?frameRecorder():undefined;
  const bench=params.has("bench")||!!profile,pace=bench&&!profile&&params.get("pace")==="1";
  const trace=!!profile||bench&&!pace&&params.get("trace")==="1";
  const camera=new T.PerspectiveCamera(42,1,.12,65536),map=new T.OrthographicCamera();
  camera.up.set(0,0,1);
  const game=combatStage(data,files,world,renderer,passes,camera,
    {start,mechanics:chapter.mechanics,raid:{engagements},hud:{actors,enemies}},false,params,trace,!!webgpu);
  const {scene,cast,keyOf,frameAt,pipeline,shadows,heights}=game;
  let mini:ReturnType<typeof miniRenderer>|undefined,miniView:MiniView|undefined;
  const {ao,outline,transitions}=passes;
  const cost=timings(renderer,trace,true,profile?.gpu,!!webgpu);
  // Three builds the render list before sorting and issues draws afterwards.
  // Observe the existing sorter (which also runs our batching hooks).
  const releaseProbe=webgpu?undefined:profile?.observe(renderer);
  const list=profile&&!webgpu?renderer.renderLists.get(scene,0):undefined;
  if(profile&&list){
    const sort=list.sort;
    list.sort=(...args)=>{
      profile.mark("project");
      sort(...args);
      profile.mark("sort");
      profile.items(list.opaque.length,list.transparent.length);
    };
  }
  function afterScene(){profile?.mark("submit");cost.split();}
  const visibilityLevel=params.get("visibility")==="0"?0:params.get("visibility")==="1"?1:2;
  const stats=params.has("visibilityStats");
  const limited=params.get("fog")!=="0";
  let counts="";
  const verifyVisibility=visibilityLevel!==0&&params.get("compareVisibility")==="1";
  const checking=webgpu&&bench&&(verifyVisibility||params.get("compareWebGPU")==="1");
  let checked=0,checkingNow=false,nextCheck=0,changed=0,large=0,mae=0;
  const slots=new Map(data.units.map((unit,i)=>[unit,i]));
  const boss=data.units.find(u=>u.role==="Boss"),group=raidFocus(data,frameAt);
  const firstBoss=boss&&boss.track.samples[0]?.t<=3000?frameAt.displayAt(boss,boss.track.samples[0].t):undefined;
  const aim=new T.Vector3(),offset=new T.Vector3(),fit=raidFraming();
  const drive=new CameraDrive();
  const living:{x:number;y:number;z:number}[]=[];
  let input:GameInput,t=0,revision=0,playing=false,disposed=false,newView=true;
  let request=0,last=0,prev=0,queued:number|undefined;
  const submissions=bench&&params.has("stallUI")?[] as number[]:undefined;
  const previousEye=submissions&&params.has("testCamera")?new T.Vector3():undefined;
  let sequence=0,waiting=false,dirty=false,finished=false;
  let reportAt=0,slow=0,slowAt=0,summary:string|undefined;
  const intervals:number[]=[];
  function report(){
    if(!intervals.length)return;
    const sorted=intervals.slice().sort((a,b)=>a-b);
    const duration=intervals.reduce((sum,n)=>sum+n,0);
    const pct=(q:number)=>sorted[Math.ceil(q*sorted.length)-1].toFixed(1);
    summary=(intervals.length*1000/duration).toFixed(1)+" fps · "+(duration/1000).toFixed(1)+
      " s · P50 "+pct(.5)+" ms · P95 "+pct(.95)+" ms · P99 "+pct(.99)+" ms · "+
      intervals.filter(n=>n>50).length+" over 50 ms · "+renderer.info.render.calls+" draws"+cost.report()+
      (bench?"\n"+(pace?intervals.length+" frames · "+intervals.filter(n=>n>1000/60).length+" over 16.667 ms":cost.detail())+
      " · Slowest interval "+slow.toFixed(1)+" ms at "+Math.round(slowAt)+" ms · Render worker"+
      (pipeline?" · Worker frames "+pipeline.stats().hits+"/"+(pipeline.stats().hits+pipeline.stats().local):"")+
      (checking?" · Compared "+checked+" frames · Max changed "+changed+" · Max >24 "+large+" · Worst RGB MAE "+mae.toFixed(3):"")+
      (pipeline?.report()??""):" · Render worker")+counts;
  }
  // The mailbox controls notifications only. Neither WebGL nor the combat
  // worker waits for the main thread. A late reader gets the newest pose.
  function publish(){
    if(waiting){dirty=true;return;}
    waiting=true;dirty=false;
    const sizes:[number,number][]=[];
    for(const [unit,height] of heights)sizes.push([slots.get(unit)!,height]);
    reply({op:"frame",id,revision,time:t,sequence,submissions,ended:finished,report:summary,
      pose:drive.snapshot(camera.position,aim),
      profile:finished?profile?.complete():undefined,heights:sizes,seats:game.seats});
    if(submissions)submissions.length=0;
    summary=undefined;
  }
  // Timings have their own bounded, low-rate mailbox. A paused camera
  // can replace many HUD revisions before even one reaches the UI.
  const live:number[]=[];
  let flushTimer:ReturnType<typeof setTimeout>|undefined,cameraAt=0;
  function flushLive(){
    flushTimer=undefined;
    if(!disposed&&live.length)reply({op:"timing",id,samples:live});
    live.length=0;
  }
  function submitted(begin:number){
    const now=performance.now(),end=performance.timeOrigin+now;
    live.push(end,now-begin,cameraAt?end-cameraAt:0,+playing);
    cameraAt=0;
    flushTimer??=setTimeout(flushLive,40);
  }
  const observer=new T.PerspectiveCamera(42,1,.12,65536);
  let snapshot:((camera:T.PerspectiveCamera)=>void)|undefined;
  let detached:ObserverView|undefined;
  function showObserver(){
    request=0;
    if(!detached||disposed)return;
    const begin=input.measure?performance.now():0;
    observer.position.fromArray(detached.eye);
    observer.quaternion.fromArray(detached.rotation);
    observer.aspect=input.width/input.height;observer.updateProjectionMatrix();observer.updateMatrixWorld();
    if(detached.reference){
      snapshot=undefined;
      draw(undefined,true);
    }else{
      if(!snapshot)draw();
      snapshot?.(observer);
    }
    if(input.measure)submitted(begin);
  }
  function draw(next?:number,reference=false){
    const measuring=playing&&(input.measure||!!profile);
    const begin=measuring||input.measure&&!bench?performance.now():0;
    const rows=frameAt(t);
    game.terrainView(rows,t);
    // WebGL multi-draw embeds the view in its packed vertices. Capture
    // individual objects during inspection so their transforms remain live.
    if(!webgpu&&detached)game.fast(reference);
    const {width,height,ratio,mode,overhead,automatic,follow}=input;
    setGraphics(input.graphics??defaults);
    const canvas=renderer.domElement;
    if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio)||renderer.getPixelRatio()!==ratio)
      renderer.setDrawingBufferSize(width,height,ratio);
    lighting.fullbright.value=mode==="fullbright";
    if(overhead){
      const ready=measuring?performance.now():0;
      if(measuring)cost.begin();
      heights.clear();game.seats.clear();
      map.matrixAutoUpdate=false;
      map.matrix.fromArray(overhead.view);
      map.matrix.decompose(map.position,map.quaternion,map.scale);
      map.projectionMatrix.fromArray(overhead.projection);
      map.projectionMatrixInverse.copy(map.projectionMatrix).invert();
      map.updateMatrixWorld(true);
      profile?.mark("setup");
      game.tactical(map,t,input.bare,input.props,stage=>{
        if(webgpu)webgpu.draw(stage,map,canvas.width,canvas.height,false);
        else renderer.render(stage,map);
      },overhead.playerSpells);
      profile?.mark("submit");
      if(measuring)cost.end(begin,ready,ready,ready,t,0);
      if(input.measure&&!bench)submitted(begin);
      sequence++;
      return;
    }
    if(!detached)mini?.draw(miniView,mode);
    drive.advance(performance.now());
    if(drive.enabled)camera.position.copy(drive.eye);
    else camera.position.fromArray(input.eye);
    if(camera.aspect!==width/height){
      camera.aspect=width/height;camera.updateProjectionMatrix();
    }
    if(follow>=0&&!input.travel){
      if(drive.enabled)offset.copy(drive.offset);
      else offset.fromArray(input.offset);
      const target=rows.find(r=>follow?keyOf(r.unit)===follow:r.unit===boss)?.pose;
      if((automatic==="center"||automatic==="fit")&&group)group(t,aim);
      else if(target&&target.kind!=="unknown")aim.set(target.x,target.y,target.z+2);
      else if(!follow&&firstBoss&&firstBoss.kind!=="unknown"&&t<firstBoss.t)
        aim.set(firstBoss.x,firstBoss.y,firstBoss.z+2);
      else if(!boss&&!follow&&group)group(t,aim);
      if(automatic==="fit"){
        living.length=0;
        for(const {unit,pose} of rows)if(unit.type==="Player"&&pose.kind!=="unknown"&&pose.deadSince===undefined)living.push(pose);
        if(living.length)offset.normalize().multiplyScalar(fit(living,aim,offset,camera.fov,camera.aspect,t));
      }
      camera.position.copy(aim).add(offset);
    }else if(drive.enabled)aim.copy(drive.aim);
    else aim.fromArray(input.aim);
    if(drive.enabled)camera.lookAt(aim);
    else camera.quaternion.fromArray(input.rotation);
    const sight=camera.position.distanceTo(aim);
    const range=limited?drawDistance(sight,automatic==="fly"||reference,input.renderDistance):unlimited;
    if(reference){camera.position.copy(observer.position);camera.quaternion.copy(observer.quaternion);}
    const near=drive.enabled&&automatic!=="fly"?T.MathUtils.clamp(sight*.012,.12,.95):input.near;
    setViewRange(camera,near,range);
    camera.updateMatrixWorld();
    game.begin(input.subject,input.names);
    const frame=next===undefined||input.bare?undefined:pipeline?.take(t,camera.quaternion,profile);
    if(next!==undefined&&!input.bare&&t<input.end)pipeline?.submit(next,camera.quaternion);
    profile?.mark("setup");
    atmosphere.begin(mode==="atmosphere" && limited,data.origin,data.floor.vertices[0]?.[2]);
    cast.begin(frame,playing);
    if(!input.bare)for(const {unit,pose} of rows){
      if(pose.kind==="unknown")continue;
      const display=cast.show(unit,pose,camera,false,profile);
      if(display&&!lighting.fullbright.value)shadows?.cast(display,pose);
    }
    profile?.mark("actors");
    cast.finish(t,camera,input.bare);
    if(frame)pipeline!.recycle(frame);
    shadows?.finish();
    profile?.mark("effects");
    const prepared=measuring?performance.now():0;
    world.blockers.reset(camera,performance.now(),newView);
    newView=false;
    if(!params.has("solidScenery")){
      if(input.travel)world.blockers.add(aim,1);
      for(const {unit,pose} of rows){
        if(pose.kind==="unknown")continue;
        const h=heights.get(unit)??(input.bare?(unit.role==="Boss"?4:2):undefined);
        if(h)world.blockers.add(pose,pose.deadSince===undefined?h:.55);
      }
    }
    profile?.mark("blockers");
    world.update(start+t,camera,profile,game.enclosed);
    atmosphere.pack(camera,world.lamps,aim,t);
    profile?.mark("world");
    for(const prop of input.props)cast.prop(prop,t,camera);
    let ready=0;
    game.submit(()=>{
      if(measuring){ready=performance.now();cost.begin();}
      profile?.mark("pack");
      if(webgpu){
        const selected=game.selected();
        const result=webgpu.draw(scene,camera,canvas.width,canvas.height,usesAO(mode),
          world.blockers.layer.group,selected?.mesh,input.outline,ratio,measuring?cost.sample():undefined,profile,visibilityLevel,stats,
          detached&&!reference?values=>{
            if(result&&!disposed)reply({op:"visibility",id,counts:{calls:result.calls,excluded:result.excluded,stats:values}});
          }:undefined);
        if(detached&&!reference)snapshot=result?.inspect;
        if(result?.stats&&stats)counts=" · Visibility "+[result.excluded,result.prefix,...result.stats].join("/");
        if(result)Object.assign(renderer.info.render,{calls:result.calls,triangles:result.triangles});
        if(result&&checking&&playing&&!checkingNow&&t>=nextCheck&&checked<4){
          checkingNow=true;nextCheck=t+400;
          const comparison=verifyVisibility?compareVisibility(webgpu.device,result.output,()=>{
            webgpu.draw(scene,camera,canvas.width,canvas.height,usesAO(mode),
              world.blockers.layer.group,selected?.mesh,input.outline,ratio,undefined,undefined,0);
          }):(()=>{
            if(usesAO(mode))ao.draw(scene,camera);else renderer.render(scene,camera);
            const z=usesAO(mode)?ao.sceneDepth:undefined;
            transitions.draw(world.blockers.layer.group,camera,z);
            if(selected&&input.outline)outline.draw(selected.mesh,camera,input.outline,heights.get(selected.unit)??2,z);
            return compareGPU(webgpu.device,result.output,renderer.getContext() as WebGL2RenderingContext);
          })();
          void comparison.then(diff=>{
            checked++;changed=Math.max(changed,diff.changed);large=Math.max(large,diff.large);
            mae=Math.max(mae,diff.mean);checkingNow=false;
          }).catch(error);
        }
        profile?.mark("submit");
      }else if(usesAO(mode)){
        ao.draw(scene,camera,profile?afterScene:undefined);
        profile?.mark("ao");
      }else{
        renderer.render(scene,camera);
        profile?.mark("submit");
      }
    });
    const depth=usesAO(mode)?ao.sceneDepth:undefined;
    if(!webgpu)transitions.draw(world.blockers.layer.group,camera,depth);
    const chosen=game.selected();
    if(!webgpu&&chosen&&input.outline)outline.draw(chosen.mesh,camera,input.outline,heights.get(chosen.unit)??2,depth);
    if(!webgpu&&detached&&!reference){
      const list=renderer.renderLists.get(scene,0);
      // Three reuses render items. Copy them before the observer can
      // overwrite the pool, then substitute them after its traversal.
      const opaque=list.opaque.map(item=>({...item})),transparent=list.transparent.map(item=>({...item}));
      reply({op:"visibility",id,counts:{calls:opaque.length+transparent.length,excluded:0,stats:[]}});
      snapshot=view=>{
        const sort=list.sort;
        list.sort=()=>{
          list.opaque.length=list.transparent.length=0;
          for(const row of opaque)list.opaque.push(row);
          for(const row of transparent)list.transparent.push(row);
        };
        const radius=lighting.fog.value.w;
        lighting.fog.value.w=0;
        try{
          if(usesAO(mode))ao.draw(scene,view);else renderer.render(scene,view);
          transitions.draw(world.blockers.layer.group,view,depth);
          if(chosen&&input.outline)outline.draw(chosen.mesh,view,input.outline,heights.get(chosen.unit)??2,depth);
        }finally{list.sort=sort;lighting.fog.value.w=radius;}
      };
    }
    if(measuring)cost.end(begin,prepared,prepared,ready,t,0);
    if(input.measure&&!bench&&!detached)submitted(begin);
    if(previousEye&&drive.moving&&!previousEye.equals(camera.position)){
      submissions!.push(performance.timeOrigin+performance.now());
      previousEye.copy(camera.position);
    }
    sequence++;
  }
  function stop(){
    playing=false;
    cancelAnimationFrame(request);request=0;
    pipeline?.cancel();queued=undefined;
  }
  function tick(now:number,entered=profile?performance.now():0){
    request=0;
    if(disposed||!playing)return;
    if(pipeline?.pending(queued??t,()=>tick(now,entered)))return;
    if(prev&&now>prev&&(input.measure||pace||profile)){
      intervals.push(now-prev);
      if(now-prev>slow){slow=now-prev;slowAt=t;cost.markSlow();}
    }
    prev=now;
    if(queued!==undefined)t=Math.min(input.end,queued);
    const stamp=performance.now(),next=t+(stamp-last)*input.rate;
    last=stamp;
    queued=input.loop?loopTime(next,input.loop):Math.min(input.end,next);
    request=requestAnimationFrame(tick);
    profile?.begin(sequence+1,t,entered,performance.now());
    draw(queued);
    profile?.end(renderer.info);
    if(submissions&&!previousEye)submissions.push(performance.timeOrigin+performance.now());
    if(t>=input.end){finished=true;stop();}
    if(finished||input.measure&&now>=reportAt){
      report();reportAt=now+1000;
      if(!bench){intervals.length=0;slow=0;cost.clear();}
    }
    publish();
  }
  function still(){
    request=0;draw();publish();
    if(!input.overhead&&(drive.moving||world.blockers.animating))request=requestAnimationFrame(still);
  }
  return {
    id,stop,
    minimap(surface:OffscreenCanvas){mini=miniRenderer(surface,game,renderer,webgpu);},
    miniView(view?:MiniView){
      miniView=view;
      if(view&&input&&!playing&&!request&&!detached)request=requestAnimationFrame(still);
    },
    motion(event:CameraMotion,at:number){
      if(detached||!drive.enabled||disposed)return;
      drive.apply(event,performance.now());
      if(input.measure&&!cameraAt)cameraAt=at;
      if(!playing&&!request)request=requestAnimationFrame(still);
    },
    observe(pose?:ObserverView){
      if(!pose){stop();if(!webgpu)game.fast(true);snapshot=detached=undefined;newView=true;return;}
      if(!detached)stop();
      detached=pose;cameraAt=pose.cameraAt??0;
      if(!request)request=requestAnimationFrame(showObserver);
    },
    ack(version:number){if(version===revision){waiting=false;if(dirty)publish();}},
    view(state:GameInput,run:boolean,version:number,at?:number){
      if(detached)return;
      if(at!==undefined||input.follow!==state.follow||input.automatic!==state.automatic)
        aim.fromArray(state.aim);
      if(state.cameraAt)cameraAt=state.cameraAt;
      if(!state.measure)cameraAt=0;
      input=state;
      drive.sync(state,performance.now());
      if(at===undefined)return;
      // Keep the scheduled still when several pointer events arrive before
      // the same refresh. Only the most recent seek or camera pose matters.
      if(run||playing)stop();
      t=at;revision=version;waiting=dirty=finished=false;summary=undefined;
      if(!run){if(!request)request=requestAnimationFrame(still);return;}
      playing=true;profile?.reset();intervals.length=0;cost.clear();pipeline?.reset();
      if(!input.bare&&!input.overhead)pipeline?.prime(t,camera.quaternion);
      last=performance.now();prev=slow=slowAt=reportAt=0;
      request=requestAnimationFrame(tick);
    },
    async prepare(){
      const templates=cast.programs();
      templates.visible=false;scene.add(templates);
      // Compile against this chapter's actual camera and pose, including
      // any active effect batches, before submitting the first worker job.
      if(request&&!playing){cancelAnimationFrame(request);still();}
      const warm=pipeline?.warm(t,camera.quaternion);
      if(webgpu)await webgpu.warm(templates);
      else await prepareWorld(renderer,templates,usesAO(input.mode)?ao.color:null);
      if(disposed)return;
      if(request&&!playing){cancelAnimationFrame(request);still();}
      await Promise.all([webgpu?webgpu.device.queue.onSubmittedWorkDone():firstFrame(renderer),warm]);
      if(disposed)return;
      const gl=renderer.getContext(),dbg=gl.getExtension("WEBGL_debug_renderer_info");
      reply({op:"ready",id,gpu:webgpu?.name??(dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):"WebGL 2")});
    },
    dispose(){disposed=true;clearTimeout(flushTimer);stop();cost.clear();releaseProbe?.();mini?.dispose();webgpu?.reset();game.dispose(true);}
  };
}
