import {guideCards} from "./hud-guide-cards.ts";
import type {Orbit} from "./bookmarks.ts";
import type {tacticalView} from "./hud-tactical.ts";
import type {Layer,Strategy} from "./plan-document.ts";
import {handoutPreview} from "./hud-handout.ts";
import {preferredWave,mechanicClip,type Framing,type TeachingStep} from "./plan-steps.ts";
import {timecode} from "./hud-track.ts";
import {ruleLabel} from "./hud-timing.ts";

export type StageView={orbit:()=>Orbit;restoreOrbit:(v:Orbit,follow:number)=>void};
export type Stage=StageView&{
  tactical:ReturnType<typeof tacticalView>;overhead:()=>boolean;following:()=>number;
  project:(on:boolean)=>void;redraw:()=>void;
  clock?:{time:()=>number;playing:()=>boolean;seek:(ms:number)=>void;toggle:()=>void;duration:number;loop:(range?:[number,number])=>void;live:()=>void};
};
type Span={start:number;end:number;outcome?:string;releasedAt?:number;castStart?:number;application?:boolean;bearers?:string};
type Plan={
  recording?:string;fight:number;
  guide:{boss:string;current:(time:number)=>{step:TeachingStep;start:number}|undefined;
    recordedPull?:(step:TeachingStep)=>number|undefined;
    spell:(id:number)=>import("./hud-combat.ts").SpellInfo|undefined;replay?:(i:number,abort:AbortSignal)=>Promise<number|undefined>;edit:(i:number)=>void};
  document:()=>Strategy;roster:string[];hidePrivate:()=>void;
  layers:()=>Layer[];steps:()=>TeachingStep[];active:()=>number;save:()=>void;
  preferred?:(l:Layer)=>number|undefined;
  show:(layers?:Set<Layer>,timed?:boolean)=>void;spans:(l:Layer,step:TeachingStep)=>Span[];
};

function capture(stage:Stage):Framing{
  if(!stage.overhead())return stage.orbit();
  const {x,y,span}=stage.tactical.snapshot();
  return {x,y,span};
}

function remember(stage:Stage){
  const {clock,tactical}=stage;
  const orbit=stage.orbit(),follow=stage.following(),map=tactical.snapshot(),overhead=stage.overhead();
  const time=clock?.time()??0,playing=clock?.playing();
  if(playing)clock!.toggle();
  return ()=>{
    stage.project(overhead);tactical.restore(map);
    stage.restoreOrbit(orbit,follow);
    if(clock){clock.seek(time);if(playing)clock.toggle();}
    else stage.redraw();
  };
}

export function teaching(root:HTMLElement,signal:AbortSignal,stage:Stage,plan:Plan){
  const {clock}=stage;
  const launch=document.createElement("button");
  launch.textContent="Present";launch.className="openSteps";launch.hidden=true;
  root.querySelector(".bar .team,.bar .attach")!.before(launch);
  const panel=document.createElement("section");
  panel.className="stepTool smoke";panel.hidden=true;
  panel.innerHTML=`
    <div class="head"><b>Teaching steps</b><span class="push"></span><button aria-label="Close teaching steps">×</button></div>
    <div class="stepIndex">
      <div class="stepRows"></div>
      <div class="stepActions"><button class="newStep">＋ Step</button><span class="push"></span><button class="shareSteps">Share…</button><button class="accent startShow">Present from start</button></div>
    </div>
    <form hidden>
      <label>Step name<input required maxlength="80" autocomplete="off"></label>
      <label>Instruction<input maxlength="256" placeholder="What should the raid do?" autocomplete="off"></label>
      <b>Show layers</b><div class="stepLayers"></div>
      <label>Replay cue<select class="cue"></select></label>
      <label>Play through<select class="through"></select></label>
      <label>Example on this pull<select class="wave"></select></label>
      <label>Camera<select class="framing"></select></label>
      <div class="stepActions"><button type="button" class="cancelStep">Cancel</button><span class="push"></span><button class="accent">Save step</button></div>
    </form>`;
  const controls=document.createElement("div");
  controls.className="stageControls smoke guideControls";controls.hidden=true;
  controls.innerHTML=`<button title="Previous step (←)" aria-label="Previous step">‹</button>
    <button title="Next step (→)" aria-label="Next step">›</button>
    <select aria-label="Mechanic occurrence"></select><button title="Replay or pause (Space)">Replay mechanic</button>
    <button title="Return to editor (Esc)">Exit</button>`;
  root.append(panel,controls);
  const [back,next,play,exit]=controls.querySelectorAll("button"),occurrence=controls.querySelector("select")!;
  let example:HTMLButtonElement|undefined,lookup:AbortController|undefined;
  signal.addEventListener("abort",()=>lookup?.abort(),{once:true});
  if(clock){
    const live=document.createElement("button");
    live.textContent="Watch live";live.title="Keep playing with the plan in the editor";
    live.onclick=()=>{end(true);clock.live();};
    exit.before(live);
  }
  const findPull=plan.guide.replay;
  if(findPull){
    const all=document.createElement("a");
    all.href="/#showcases";all.textContent="All guides";
    controls.prepend(all);
    const replay=example=document.createElement("button");
    replay.onclick=async()=>{
      const controller=lookup=new AbortController();
      replay.disabled=true;replay.textContent="Finding pull…";
      try{
        const match=await findPull(current,controller.signal);
        if(!controller.signal.aborted&&!match)replay.textContent="No matching pull";
      }catch{
        if(controller.signal.aborted)return;
        replay.disabled=false;replay.textContent="Retry replay";
      }
    };
    exit.before(replay);
    exit.textContent="Edit plan";exit.title="Edit this guide in the planner (Esc)";
  }
  const cards=guideCards(root,plan.guide.boss,plan.guide.spell,i=>goto(i));
  const run=document.createElement("button"),reset=document.createElement("button");
  if(clock){
    run.title="Switch between a single mechanic and the full pull";
    run.onclick=()=>{if(continuous)goto(current);else playThrough(false);};
    play.after(run);
  }
  reset.textContent="Reset camera";reset.onclick=()=>{frameStep(current);stage.redraw();};
  exit.before(reset);
  const index=panel.querySelector<HTMLElement>(".stepIndex")!,form=panel.querySelector("form")!;
  const [title,instruction]=form.querySelectorAll("input"),[cue,through,wave,framing]=form.querySelectorAll("select");
  const rows=panel.querySelector<HTMLElement>(".stepRows")!,checks=panel.querySelector<HTMLElement>(".stepLayers")!;
  const button=(name:string)=>panel.querySelector<HTMLButtonElement>(name)!;
  const handout=handoutPreview(panel,plan.document,plan.roster,render);
  button(".shareSteps").onclick=()=>{plan.hidePrivate();index.hidden=true;handout.open();};
  let current=0,editIndex=-1,spans:Span[]=[],restore:(()=>void)|undefined;
  let stepDraft:TeachingStep|undefined,draftLayers:Layer[]=[];
  function render(){
    handout.close();
    index.hidden=false;form.hidden=true;stepDraft=undefined;
    const steps=plan.steps();
    button(".newStep").disabled=steps.length>=256;button(".startShow").hidden=!steps.length;
    button(".shareSteps").hidden=!steps.length;
    button(".startShow").textContent=clock&&steps.some(s=>s.cue!==undefined)?"Play full pull":"Present from start";
    rows.replaceChildren();
    if(!steps.length){
      const empty=document.createElement("p");
      empty.textContent="Start with one raid call. Choose the layers to show and optionally save this camera angle.";
      rows.append(empty);
    }
    steps.forEach((s,i)=>{
      const row=document.createElement("div");
      row.innerHTML=`<button class="goStep" title="Present from here"><small></small><span><b></b><small></small></span></button>
        <button>Edit</button><button>↑</button><button>↓</button><button>×</button>`;
      row.querySelector("b")!.textContent=s.title;
      const [count,meta]=row.querySelectorAll("small");
      count.textContent=String(i+1).padStart(2,"0");
      meta.textContent=[s.layers.length===1?"1 layer":s.layers.length+" layers",s.frame&&("eye" in s.frame?"3D":"2D"),s.cue!==undefined&&"Cue"].filter(Boolean).join(" · ");
      const [go,edit,up,down,remove]=row.querySelectorAll("button");
      go.onclick=()=>begin(i);edit.onclick=()=>editor(i);
      for(const [b,action] of [[go,"Present"],[edit,"Edit"],[up,"Move up"],[down,"Move down"],[remove,"Delete"]] as const){
        b.setAttribute("aria-label",action+" step "+(i+1)+" · "+s.title);
        if(!b.title)b.title=action+" step";
      }
      up.disabled=!i;down.disabled=i===steps.length-1;
      function move(to?:number){
        steps.splice(i,1);
        if(to!==undefined)steps.splice(to,0,s);
        plan.save();render();
        rows.children[to??i]?.scrollIntoView({block:"nearest"});
      }
      up.onclick=()=>move(i-1);down.onclick=()=>move(i+1);remove.onclick=()=>move();
      rows.append(row);
    });
  }
  function editor(i:number){
    const layers=plan.layers(),s=plan.steps()[i],active=plan.active();
    draftLayers=layers.slice();editIndex=i;stepDraft=s;
    index.hidden=true;form.hidden=false;
    title.value=s?.title??layers[active].name.slice(0,80);instruction.value=s?.instruction??"";
    framing.replaceChildren(new Option("Keep presenter’s view","free"),new Option("Save current view","capture"));
    if(s?.frame)framing.add(new Option("Use saved "+("eye" in s.frame?"3D":"2D")+" view","saved",true,true));
    checks.replaceChildren();
    layers.forEach((l,n)=>{
      const label=document.createElement("label"),check=document.createElement("input");
      check.type="checkbox";check.checked=s?s.layers.includes(n):n===active||l.visible&&l.rule.trigger.kind==="always";
      check.onchange=()=>cues(Number(cue.value));
      label.append(check,l.name);label.title=ruleLabel(l.rule);checks.append(label);
    });
    cues(s?s.cue??-1:active,s?.through??-1,s?.example?"saved":"auto");title.focus();title.select();
  }
  function chosen(){
    return Array.from(checks.querySelectorAll("input")).flatMap((b,i)=>b.checked?[i]:[]);
  }
  function endings(selected:number){
    through.replaceChildren(new Option("End with replay cue","-1"));
    for(const n of chosen()){
      const layer=plan.layers()[n];
      if(n!==Number(cue.value)&&layer.rule.trigger.kind!=="always")
        through.add(new Option(layer.name,String(n),false,n===selected));
    }
    through.parentElement!.hidden=cue.value==="-1"||through.options.length===1;
  }
  function examples(value:string){
    wave.replaceChildren(new Option("Automatic","auto"));
    const n=Number(cue.value),saved=stepDraft?.example;
    const here=stepDraft&&preferredWave(stepDraft,plan.recording,plan.fight);
    if(n>=0&&saved&&stepDraft?.cue===n&&here===undefined)
      wave.add(new Option("Keep example from another pull","saved"));
    if(n>=0&&clock&&plan.recording&&/^[a-f0-9]{64}$/.test(plan.recording)){
      const spans=plan.spans(plan.layers()[n],{title:"",instruction:"",layers:chosen(),cue:n});
      spans.forEach((s,i)=>wave.add(new Option("#"+(i+1)+" · "+timecode(s.start),String(i+1))));
    }
    wave.value=value==="saved"&&here?String(here):value;
    if(wave.selectedIndex<0)wave.selectedIndex=0;
    wave.parentElement!.hidden=wave.options.length<3&&!saved;
  }
  cue.onchange=()=>{endings(-1);examples("auto");};
  function cues(selected:number,end=Number(through.value||-1),example=wave.value){
    cue.replaceChildren(new Option("Still · show all chosen layers","-1"));
    for(const n of chosen()){
      const layer=plan.layers()[n];
      if(layer.rule.trigger.kind!=="always")cue.add(new Option(layer.name+" · "+ruleLabel(layer.rule),String(n),false,n===selected));
    }
    cue.parentElement!.hidden=cue.options.length===1;
    endings(end);examples(example);
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if(!title.value.trim()){title.focus();return;}
    const s:TeachingStep={title:title.value.trim(),instruction:instruction.value.trim(),layers:chosen()};
    if(Number(cue.value)>=0)s.cue=Number(cue.value);
    if(s.cue!==undefined&&Number(through.value)>=0)s.through=Number(through.value);
    if(s.cue!==undefined){
      if(wave.value==="saved")s.example=stepDraft?.example;
      else if(Number(wave.value)>0&&plan.recording)s.example={recording:plan.recording,fight:plan.fight,wave:Number(wave.value)};
    }
    if(framing.value==="capture")s.frame=capture(stage);
    else if(framing.value==="saved")s.frame=stepDraft!.frame;
    plan.steps()[editIndex]=s;
    plan.save();render();rows.children[editIndex]?.scrollIntoView({block:"nearest"});
  };
  button(".newStep").onclick=()=>editor(plan.steps().length);
  button(".cancelStep").onclick=render;
  button(".startShow").onclick=()=>begin(0,undefined,plan.steps().some(s=>s.cue!==undefined));
  function open(on:boolean){
    if(on)plan.hidePrivate();
    panel.hidden=!on;
    launch.setAttribute("aria-pressed",String(on));
    if(on)render();else handout.close();
  }
  launch.onclick=()=>open(!!panel.hidden);
  button(".head button").onclick=()=>open(false);

  let fromLive=false,continuous=false;
  let activeStart=-1;
  function frameStep(i:number){
    const frame=plan.steps()[i]?.frame;
    if(!frame)return;
    if("eye" in frame){stage.project(false);stage.restoreOrbit(frame,-1);}
    else{stage.project(true);stage.tactical.restore({...stage.tactical.snapshot(),...frame,tracking:false});}
  }
  function playThrough(start:boolean){
    if(!clock)return;
    stopLoop();
    continuous=true;activeStart=-1;
    clock.loop([0,clock.duration]);
    run.textContent="Loop mechanic";
    if(start)clock.seek(0);
    if(!clock.playing())clock.toggle();
  }
  function begin(i:number,loopAt?:number,full=false){
    if(restore||!plan.steps()[i])return;
    restore=remember(stage);
    fromLive=loopAt!==undefined;
    exit.textContent=fromLive?"Return to review":"Edit plan";
    exit.title=fromLive?"Restore live view (Esc)":"Return to editor (Esc)";
    root.classList.add("presenting");controls.hidden=false;
    cards.open(plan.steps(),plan.layers());
    current=i;frameStep(i);
    if(clock&&full&&!fromLive){
      plan.show(new Set(),true);
      playThrough(true);
      return;
    }
    goto(i,false,loopAt!==undefined);
    if(loopAt!==undefined){
      const index=spans.findIndex(s=>s.start===loopAt);
      if(index!==-1){occurrence.selectedIndex=index;toggle();}
    }
  }
  let looping=false;
  function stopLoop(){
    if(!clock||!looping&&!continuous)return;
    continuous=false;
    if(clock.playing())clock.toggle();
    clock.loop();looping=false;
  }
  function goto(i:number,tracking=false,defer=false){
    const step=plan.steps()[i];
    if(!step)return;
    if(!tracking){stopLoop();if(current!==i)frameStep(i);}
    current=i;back.disabled=i===0;next.disabled=i===plan.steps().length-1;
    cards.focus(i);
    const layer=step.cue===undefined?undefined:plan.layers()[step.cue];
    spans=layer&&clock?plan.spans(layer,step):[];
    if(example){
      lookup?.abort();
      example.hidden=!layer||!!spans.length;
      example.disabled=false;
      example.textContent=clock?"Find another pull":"See in replay";
      // Only a walkthrough card with no local example may leave this pull.
      // A continuous replay always follows the current recording.
      if(clock&&layer&&!spans.length&&!tracking&&!defer&&!fromLive&&plan.guide.recordedPull?.(step)){
        example.click();
        return;
      }
    }
    occurrence.replaceChildren(...spans.map((s,n)=>new Option("#"+(n+1)+" · "+timecode(s.start),String(n))));
    occurrence.hidden=tracking||spans.length<2;play.hidden=!tracking&&!spans.length;
    run.disabled=tracking&&!spans.length;
    if(!tracking)run.textContent="Play full pull";
    plan.show(new Set(step.layers.map(n=>plan.layers()[n])),!!spans.length);
    if(tracking){
      const index=spans.findIndex(s=>s.start===activeStart);
      occurrence.selectedIndex=Math.max(0,index);
      return;
    }
    if(clock){
      const selected=preferredWave(step,plan.recording,plan.fight);
      const preferred=layer&&spans.length>1?plan.preferred?.(layer):undefined;
      const index=selected&&spans[selected-1]?selected-1:preferred===undefined?0:Math.max(0,spans.findIndex(s=>s.start===preferred));
      if(spans.length)occurrence.selectedIndex=index;
      if(spans.length&&!defer)toggle();
      else clock.seek(spans[index]?.start??clock.time());
    }else stage.redraw();
  }
  occurrence.onchange=()=>{
    stopLoop();
    clock!.seek(spans[occurrence.selectedIndex].start);
    occurrence.blur();
    toggle();
  };
  function toggle(){
    if(continuous&&clock){clock.toggle();return;}
    const span=spans[occurrence.selectedIndex];
    if(!clock||!span)return;
    if(!looping){
      const clip=mechanicClip(span,clock.duration);
      looping=true;
      clock.seek(clip[0]);
      clock.loop(clip);
    }
    clock.toggle();
  }
  back.onclick=()=>goto(current-1);next.onclick=()=>goto(current+1);
  play.onclick=toggle;
  function end(live=false){
    if(!restore)return;
    stopLoop();
    const resume=restore;restore=undefined;
    cards.close();
    root.classList.remove("presenting");controls.hidden=true;
    lookup?.abort();
    plan.show();
    if(!fromLive||live){
      // Keep the occurrence the presenter selected, even after it played out.
      const span=spans[occurrence.selectedIndex];
      if(clock)clock.seek(span&&(clock.time()>=span.end||clock.time()<span.start)?span.start:clock.time());
      if(!live)plan.guide.edit(current);
    }else resume();
    fromLive=false;
  }
  exit.onclick=()=>end();
  // A click is a transient screen-space pointer. Drags still control the camera.
  let down:PointerEvent|undefined;
  window.addEventListener("pointerdown",e=>{
    down=restore&&!e.button&&e.target instanceof HTMLCanvasElement?e:undefined;
  },{signal,capture:true});
  window.addEventListener("pointerup",e=>{
    const start=down;down=undefined;
    if(!restore||!start||start.pointerId!==e.pointerId||Math.hypot(start.clientX-e.clientX,start.clientY-e.clientY)>4)return;
    const ping=document.createElement("i");
    ping.className="stagePing";ping.style.left=e.clientX+"px";ping.style.top=e.clientY+"px";
    root.append(ping);
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    ping.animate([{opacity:1,transform:"scale(1)"},{opacity:0,transform:reduced?"scale(1)":"scale(3)"}],
      {duration:850,easing:"ease-out"}).onfinish=()=>ping.remove();
  },{signal,capture:true});
  function keydown(e:KeyboardEvent){
    if(!restore){
      if(!panel.hidden&&e.key==="Escape"){
        e.stopImmediatePropagation();e.preventDefault();
        if(index.hidden)render();else open(false);
      }
      return;
    }
    // Fly input is installed after the presentation capture listener.
    if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&["KeyW","KeyA","KeyS","KeyD","KeyC","ShiftLeft","ShiftRight"].includes(e.code))return;
    e.stopImmediatePropagation();
    if(e.key==="Escape"){e.preventDefault();end();return;}
    if(e.target===occurrence||e.key==="Tab"||e.key==="Enter")return;
    if(e.code==="Space"||e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();
      if(!e.repeat){
        if(e.code==="Space")toggle();else goto(current+(e.key==="ArrowLeft"?-1:1));
      }
    }
  }
  return {
    keydown,begin,
    enable(on:boolean){launch.hidden=!on;if(!on)open(false);},
    changed(){
      if(panel.hidden)return;
      if(form.hidden||stepDraft!==plan.steps()[editIndex]||draftLayers.length!==plan.layers().length||
        draftLayers.some((l,i)=>l!==plan.layers()[i]))render();
      else cues(Number(cue.value));
    },
    update(){
      if(!restore||!clock)return;
      if(continuous){
        const hit=plan.guide.current(clock.time());
        if(hit&&(activeStart!==hit.start||plan.steps()[current]!==hit.step)){
          activeStart=hit.start;goto(plan.steps().indexOf(hit.step),true);
        }else if(!hit&&activeStart!==-2){
          activeStart=-2;cards.focus(-1);
          occurrence.hidden=true;play.hidden=false;run.disabled=true;
          plan.show(new Set(),true);
        }
        const label=clock.playing()?"Pause":"Play";
        if(play.textContent!==label)play.textContent=label;
        if(!hit)return;
      }
      if(!spans.length){cards.status(plan.steps()[current].cue===undefined?"":example?.disabled?example.textContent!:"No matching cue · planned positions");return;}
      const event=spans[occurrence.selectedIndex],cue=plan.steps()[current].cue;
      cards.progress((clock.time()-event.start)/(event.end-event.start));
      const prefix=clock.time()<event.start?"Coming up":clock.time()>=(event.releasedAt??event.end)?event.outcome??"After":"Now";
      const rule=cue===undefined?undefined:plan.layers()[cue].rule;
      const castStart=rule?.trigger.kind==="cast"?event.start+(rule.lead??0):event.start;
      const state=clock.time()>=event.start&&clock.time()<castStart?"Get ready":prefix;
      cards.status([state,timecode(castStart),clock.time()>=event.start&&event.bearers].filter(Boolean).join(" · "));
      if(continuous)return;
      const label=clock.playing()?"Pause loop":looping?"Resume loop":"Replay mechanic";
      if(play.textContent!==label)play.textContent=label;
    }
  };
}
