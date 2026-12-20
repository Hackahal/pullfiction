import {node,action} from "./hud-evidence-list.ts";
import {glyph} from "./hud-studio.ts";
import {stamp,timecode} from "./hud-track.ts";
import {ruleLabel} from "./hud-timing.ts";
import {portablePhase} from "./plan-phases.ts";
import {eventName,hideAt,offsetText,repeatText} from "./plan-link.ts";
import {layerMoments} from "./plan-layers.ts";
import type {Layer} from "./plan-document.ts";
import {windowContains,type Rule,type Window} from "./plan-timing.ts";

type Schedule={
  active:()=>number;layers:()=>Layer[];room:boolean;duration:number;now:()=>number;route:()=>boolean;
  resolved:Map<Layer,Window[]>;seek:(at:number)=>void;timing:(i:number)=>void;link:(i:number)=>void;
  fixed:(i:number,origin:HTMLElement)=>void;always:(i:number)=>void;advanced:(i:number)=>void;
};
function recurrence(rule:Rule){
  const n=rule.occurrence,what=eventName(rule);
  if(!n)return repeatText(rule);
  const which=["","First","Second","Third","Fourth","Fifth"][n];
  return which?which+" "+what+" only":what+" #"+n+" only";
}
function explanation(rule:Rule){
  const show=offsetText(-(rule.lead??0),eventName(rule));
  const hide=rule.tail?offsetText(rule.tail,hideAt(rule).toLowerCase()):hideAt(rule);
  return show+" → "+hide;
}
export function layerSchedule(o:Schedule){
  const section=node("section","layerSchedule");
  section.setAttribute("aria-label","When the layer appears");
  const heading=node("div","scheduleHeading"),name=node("b"),title=node("span");
  const advanced=action("Advanced",()=>o.advanced(o.active()));
  advanced.dataset.tip="Advanced timing · Individual clips, phases and offsets";
  heading.append(glyph("clock"),title,name,node("span","push"),advanced);
  const modes=node("div","scheduleModes"),summary=node("div","scheduleSummary");
  const always=action("Always",()=>o.always(o.active()));
  const fixed=action("Time range",()=>o.fixed(o.active(),fixed));
  const event=action("Fight event",()=>o.link(o.active()));
  event.prepend(glyph("link"));
  modes.append(always,fixed,event);
  const go=action("",()=>o.timing(o.active()),"eventName");
  const hint=node("p","scheduleHint");
  const jumps=node("div","scheduleJumps");
  const index=node("span"),times=action("",()=>jump(0),"momentTimes");
  const prev=action("‹",()=>jump(-1)),next=action("›",()=>jump(1));
  prev.setAttribute("aria-label","Previous appearance");next.setAttribute("aria-label","Next appearance");
  const trigger=action("",()=>{if(current) o.seek(current.at);},"momentTrigger");
  jumps.append(prev,index,next,times,trigger);
  summary.append(go,hint,jumps);
  section.append(heading,modes,summary);
  let moments:ReturnType<typeof layerMoments>=[],current:typeof moments[number]|undefined;
  let layer:Layer|undefined,rule:Rule|undefined,last=-1,live=false;
  function jump(delta:number){
    const moment=moments[last+delta];
    if(moment)o.seek(moment.start);
  }
  function updateTime(){
    if(!layer||!rule||!moments.length||jumps.hidden)return;
    const time=o.now(),n=moments.length;
    const future=moments.findIndex(m=>m.start>time);
    const at=future===-1?n:future;
    let active=-1;
    for(let i=at-1;i>=0;i--){
      const m=moments[i];
      if(windowContains(m,time,o.duration)){active=i;break;}
    }
    const selected=active>=0?active:Math.min(at,n-1);
    if(selected===last&&live===(active>=0))return;
    last=selected;live=active>=0;
    current=moments[selected];
    const {start,end,at:pin,open}=current;
    prev.disabled=!selected;next.disabled=selected===n-1;
    index.textContent=(selected+1)+" / "+n;
    const interval=stamp(start)+" – "+stamp(end)+(open?"*":"");
    times.textContent=(live?"Now ":at===n?"Last ":"Next ")+interval;
    times.setAttribute("aria-label","Jump to appearance "+(selected+1)+" · "+interval);
    times.dataset.tip="Jump to layer start · "+timecode(start)+" – "+timecode(end)+(open?"\nThe end was not recorded.":"");
    times.classList.toggle("live",live);
    trigger.hidden=!portablePhase(rule);
    if(!trigger.hidden){
      const what=eventName(rule);
      trigger.textContent="◆ "+what[0].toUpperCase()+what.slice(1)+" "+stamp(pin);
      trigger.setAttribute("aria-label","Jump to "+ruleLabel(rule)+" at "+timecode(pin));
      trigger.dataset.tip="Jump to the "+eventName(rule)+" · "+timecode(pin);
    }
  }
  function render(preview?:{layer:Layer;rule:Rule;windows:Window[]}){
    layer=o.layers()[o.active()];
    if(!layer)return;
    const draft=preview?.layer===layer?preview:undefined;
    rule=draft?.rule??layer.rule;
    const kind=rule.trigger.kind,linked=portablePhase(rule),route=o.route();
    const windows=draft?.windows??o.resolved.get(layer)??[];
    title.textContent=draft?"Preview":"Show";
    name.textContent=layer.name;
    name.title=layer.name;
    const issue=!!layer.locked;
    section.classList.toggle("preview",!!draft);
    advanced.hidden=route;advanced.disabled=issue;
    fixed.hidden=o.room;event.hidden=route;
    always.disabled=fixed.disabled=event.disabled=go.disabled=issue;
    for(const [b,on] of [[always,kind==="always"],[fixed,kind==="fixed"],[event,linked]] as const)b.setAttribute("aria-pressed",String(on));
    event.dataset.tip=linked?"Change the fight event":"Show this layer during a cast, aura, phase or other event";
    fixed.dataset.tip=route?"Set a time range in the recording":"Set start and end times in this pull";
    always.dataset.tip="Keep the layer visible throughout the fight";
    go.hidden=!linked&&kind!=="clips";
    if(!go.hidden){
      const label=linked?ruleLabel(rule):"Individual clips";
      go.replaceChildren(node("span","",label),node("small","",draft?"Preview":"Edit"));
      go.dataset.tip=label+(linked?" · "+recurrence(rule):"");
      go.setAttribute("aria-label","Edit timing for "+layer.name+" · "+label);
    }
    moments=kind==="always"||o.room?[]:layerMoments({...layer,rule},windows,o.duration);
    const missing=!o.room&&kind!=="always"&&!moments.length;
    const description=kind==="always"?o.room?"Items on this layer stay visible together.":route?"Throughout this recording.":"Items appear together for the entire fight.":
      kind==="clips"?"Each drawing has its own start and end.":linked?explanation(rule):"";
    const repeat=linked&&(rule.occurrence||rule.everyOther||["cast","channel","release","debuff","buff"].includes(kind))?recurrence(rule)+" · ":"";
    hint.textContent=!layer.visible?"Hidden with the eye. Show this layer to see its items.":
      missing&&kind!=="clips"?(route?"Outside this pull.":"No match in this pull. Change the event or timing."):
      repeat+description+(o.room&&kind!=="always"?(description?" · ":"")+"Preview only without a replay":"");
    hint.hidden=!hint.textContent;
    jumps.hidden=!moments.length||!layer.visible;
    last=-1;updateTime();
  }
  function focus(){
    const active=modes.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    (active??advanced).focus({preventScroll:true});
    section.scrollIntoView({block:"nearest"});
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
      section.animate([{backgroundColor:"#87e8da24"},{backgroundColor:"#0002"}],{duration:500});
    }
  }
  return {section,render,updateTime,focus};
}
