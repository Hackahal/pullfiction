import type {investigation} from "./hud-review.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import type {Interval} from "./hud-raid.ts";
import {timecode} from "./hud-track.ts";
import {parseTime,stepRecord} from "./playback.ts";
import {ability} from "./evidence.ts";
import {gameIcon} from "./hud-unit.ts";
import type {Combat} from "./hud-combat.ts";
import {node} from "./hud-evidence-list.ts";

type Controls={time:()=>number;playing:()=>boolean;seek:(t:number)=>void;toggle:()=>void;
  replay:(end:number)=>void;setLoop:(span?:Interval)=>void};
export function playbackTools(root:HTMLElement,duration:number,combat:Combat,review:ReturnType<typeof investigation>,
  timeline:ReturnType<typeof encounterTimeline>,ops:Controls,signal:AbortSignal){
  const button=(name:string)=>root.querySelector<HTMLButtonElement>("."+name)!;
  const trigger=button("elapsed"),loop=button("loopRange");
  const box=node("section","playTools smoke");
  box.hidden=true;
  box.innerHTML=`
    <div class="jumpLine">
      <select aria-label="Time relative to"><option>Pull</option><option>Report</option></select>
      <input type="text" aria-label="Go to time" spellcheck="false" autocomplete="off">
      <button class="goTime">Go</button>
    </div>
    <div class="stepLine"><button class="pastTime" aria-label="Back 100 milliseconds">−100 ms</button>
      <button class="replayTime">Replay last 5s</button>
      <button class="futureTime" aria-label="Forward 100 milliseconds">+100 ms</button></div>
    <div class="stepLine"><button class="pastRecord">‹ Previous event</button>
      <button class="futureRecord">Next event ›</button></div>
    <button class="recordDetail" hidden></button><small role="status"></small>`;
  root.append(box);
  const input=box.querySelector("input")!,base=box.querySelector("select")!,help=box.querySelector("small")!;
  const detail=button("recordDetail"),replay=button("replayTime");
  let range:Interval|undefined,looping=false,cursor=-1,last=-1,request=0;
  function setLoop(on:boolean){
    looping=on&&!!range;
    ops.setLoop(looping?range:undefined);
    loop.setAttribute("aria-pressed",String(looping));
    loop.setAttribute("aria-label",loop.title=looping?"Exit loop":"Loop selected range");
  }
  function toggleLoop(){
    if(!range)return;
    setLoop(!looping);
    if(!looping)return;
    const t=ops.time();
    if(t<range[0]||t>=range[1]){timeline.reveal(range[0]);ops.seek(range[0]);}
    if(!ops.playing())ops.toggle();
  }
  loop.onclick=toggleLoop;
  function align(){
    if(box.hidden)return;
    const r=trigger.getBoundingClientRect();
    box.style.left=Math.max(6,Math.min(innerWidth-box.offsetWidth-6,r.left))+"px";
    box.style.top=(r.top>=box.offsetHeight+12?r.top-box.offsetHeight-6:Math.min(innerHeight-box.offsetHeight-6,r.bottom+6))+"px";
  }
  function read(){
    const t=Math.floor(ops.time());
    input.value=base.selectedIndex?timeline.time(t)+"."+String((t+timeline.origin)%1000).padStart(3,"0"):timecode(t);
    replay.disabled=t<=0;
    help.textContent=base.selectedIndex?"Report time includes gaps between pulls.":"Pull time · minutes:seconds.milliseconds";
  }
  function close(){
    box.hidden=true;trigger.setAttribute("aria-expanded","false");request++;
  }
  trigger.onclick=()=>{
    if(!box.hidden){close();return;}
    if(ops.playing())ops.seek(ops.time());
    box.hidden=false;trigger.setAttribute("aria-expanded","true");
    cursor=-1;detail.hidden=true;
    read();align();input.focus();input.select();
  };
  base.onchange=()=>{read();input.focus();input.select();};
  function go(){
    const ms=parseTime(input.value);
    const bound=base.selectedIndex?timeline.duration:duration;
    if(ms===undefined||ms>bound){
      help.textContent="Enter a time from zero to "+(base.selectedIndex?timeline.time(bound-timeline.origin):timecode(bound));
      return;
    }
    close();setLoop(false);
    if(base.selectedIndex)timeline.jump(ms-timeline.origin);
    else{timeline.reveal(ms);ops.seek(ms);}
  }
  input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();go();}};
  button("goTime").onclick=go;
  function step(delta:number){
    request++;cursor=-1;detail.hidden=true;
    const at=Math.max(0,Math.min(duration,Math.round(ops.time())+delta));
    timeline.reveal(at);ops.seek(at);read();
  }
  button("pastTime").onclick=()=>step(-100);
  button("futureTime").onclick=()=>step(100);
  replay.onclick=()=>{close();setLoop(false);ops.replay(ops.time());};
  async function record(dir:1|-1){
    const token=++request;
    const at=ops.time();
    if(ops.playing())ops.seek(at);
    help.textContent="Reading events…";
    try{
      const data=await review.records();
      if(signal.aborted||token!==request||ops.time()!==at)return;
      const i=stepRecord(data.events,data.start+at,dir,cursor);
      const event=data.events[i];
      if(!event){help.textContent=dir>0?"No later event in this pull":"No earlier event in this pull";return;}
      cursor=i;last=event.timestamp-data.start;
      timeline.reveal(last);ops.seek(last);read();
      detail.hidden=false;
      const spell=ability(event);
      detail.replaceChildren();
      if(combat.spells[spell]?.icon)detail.append(gameIcon(combat,spell));
      detail.append(node("span","",review.describe(event)));
      detail.onclick=()=>{close();review.record(event);};
      help.textContent="Event "+(i+1).toLocaleString()+" of "+data.events.length.toLocaleString()+" · Open for details";
      align();
    }catch(error){if(!signal.aborted)help.textContent=String(error);}
  }
  button("pastRecord").onclick=()=>void record(-1);
  button("futureRecord").onclick=()=>void record(1);
  window.addEventListener("pointerdown",e=>{
    if(!box.hidden&&!box.contains(e.target as Node)&&e.target!==trigger)close();
  },{signal,capture:true});
  window.addEventListener("resize",align,{signal});
  window.addEventListener("keydown",e=>{
    if(root.classList.contains("presenting"))return;
    if(e.key==="Escape"&&!box.hidden){e.preventDefault();e.stopImmediatePropagation();close();trigger.focus();return;}
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||root.classList.contains("clean")||
      (e.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]"))return;
    if(e.code==="KeyL"&&range){e.preventDefault();toggleLoop();}
  },{signal,capture:true});
  setLoop(false);
  return {
    range(span?:Interval){range=span;loop.hidden=!range;setLoop(false);},
    move(t:number,on:boolean){
      if(looping&&!on&&range&&(t<range[0]||t>=range[1]))setLoop(false);
      if(!box.hidden&&on)close();
      if(cursor>=0&&last!==t){cursor=-1;detail.hidden=true;}
    },
    cancel:()=>setLoop(false)
  };
}
