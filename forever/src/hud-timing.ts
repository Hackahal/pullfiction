import {linkPhase,portablePhase,phaseProblem,type PhaseBook,type PhaseEdit} from "./plan-phases.ts";
import {validRule} from "./plan-document.ts";
import {bossEntry,hostileSources,linkedOutcome,pairedByUnit,resolveTiming,type Condition,type Evidence,type Rule,type Subject,type Trigger,type Window} from "./plan-timing.ts";
import {gameIcon} from "./hud-unit.ts";
import {timecode} from "./hud-track.ts";
import type {Channel} from "./hud-channels.ts";
import {markerNames,markerName} from "./world-markers.ts";
import {raidMark} from "./hud-markers.ts";

type Choice={rule:Rule;spell?:number;group:string};
export const markerRule=(icon:number):Rule=>({title:markerName(icon),trigger:{kind:"marker",icon}});
export type PlanAction=(actor:number,spell:number,kind:import("./plan-timing.ts").SpellCondition)=>HTMLButtonElement|undefined;
type Destination={names:string[];index:number;change:(index:number,rule:Rule)=>void};
export function timingOptions(e:Evidence,tracks:Channel[],encounterOnly=false){
  const c=e.stats.combat,choices=new Map<string,Choice>();
  function add(trigger:Trigger,title:string,group:string,spell?:number){
    const key=JSON.stringify(trigger);
    if(!choices.has(key))choices.set(key,{rule:{trigger,title},group,spell});
  }
  function spells(id:number,subject:Subject,group:string,pinned?:Channel){
    const u=c.units[id];
    if(!u)return;
    const name=(spell:number)=>c.spells[spell]?.name??"Spell "+spell;
    for(const a of u.auras){
      const kind=a.harmful?"debuff":"buff";
      if(pinned&&(pinned.mode!==kind||pinned.spell!==a.spell))continue;
      add({kind,subject,spell:a.spell},name(a.spell),group,a.spell);
    }
    for(const a of u.casts){
      if(pinned&&(pinned.mode!=="cast"||pinned.spell!==a.spell))continue;
      if(a.outcome!=="unknown")add({kind:"cast",subject,spell:a.spell},name(a.spell),group,a.spell);
    }
    for(const a of u.channels??[]){
      if(pinned&&(pinned.mode!=="channel"||pinned.spell!==a.spell))continue;
      add({kind:"channel",subject,spell:a.spell},name(a.spell),group,a.spell);
    }
    if(!pinned)for(const r of u.responses??[]){
      add({kind:r.kind,subject,spell:r.spell,duration:5000},name(r.spell),group,r.spell);
    }
    for(const [,spell] of u.releases){
      if(spell===1||pinned&&(pinned.mode!=="cast"||pinned.spell!==spell))continue;
      add({kind:"release",subject,spell,duration:5000},name(spell),group,spell);
    }
  }
  for(const ch of tracks){
    if(ch.marks?.marker&&markerNames[ch.marks.marker-1]&&e.stats.worldMarkers?.some(m=>m.placed&&m.icon===ch.marks!.marker)){
      const rule=markerRule(ch.marks.marker);
      add(rule.trigger,rule.title,"Pinned · World markers");
    }
    if(ch.marks||!ch.spell||!ch.actor||e.stats.enemies?.some(m=>m.id===ch.actor&&!m.boss))continue;
    const entry=bossEntry(e,ch.actor);
    spells(ch.actor,entry?{kind:"boss",entry}:{kind:"player",name:c.names[ch.actor]},"Pinned · "+c.names[ch.actor],ch);
  }
  for(const b of e.stats.bosses){
    const entry=bossEntry(e,b.id);if(!entry)continue;
    add({kind:"health",entry,from:70,to:40},"Boss health",b.name);
    spells(b.id,{kind:"boss",entry},b.name);
  }
  for(const m of e.raid.engagements??[]){
    if(m.fight!==e.scene.fight||m.boss)continue;
    const entry=e.scene.units.find(u=>u.id===m.id&&u.instance===m.instance)?.entry;
    if(entry)add({kind:"add",entry},m.name,"Adds");
  }
  for(const m of e.stats.worldMarkers??[])if(m.placed&&markerNames[m.icon-1]){
    const rule=markerRule(m.icon);
    add(rule.trigger,rule.title,"World markers");
  }
  if(encounterOnly){
    // Include effects applied to raiders by a boss or add. Player actions
    // and personal cooldowns remain available through advanced timing.
    const hostiles=hostileSources(e.stats);
    const debuffs=new Set<number>();
    for(const actor of e.stats.actors)for(const aura of c.units[actor.id]?.auras??[]){
      if(aura.harmful&&hostiles.has(aura.source))debuffs.add(aura.spell);
    }
    for(const spell of debuffs)add({kind:"debuff",subject:{kind:"raid"},spell,hostileOnly:true},c.spells[spell]?.name??"Spell "+spell,"Raid debuffs",spell);
    return [...choices.values()];
  }
  add({kind:"death",subject:{kind:"raid"}},"Any player dies","Raid");
  for(const a of e.stats.actors)spells(a.id,{kind:"raid"},"Raid");
  for(const a of e.stats.actors){
    const subject:Subject={kind:"player",name:a.name};
    if(a.deaths.length)add({kind:"death",subject},a.name+" dies",a.name);
    spells(a.id,subject,a.name);
  }
  return [...choices.values()];
}

export function priority(choice:Choice){
  if(choice.group.startsWith("Pinned · "))return 0;
  const t=choice.rule.trigger;
  if(t.kind==="health")return 1;
  if(t.kind==="add"||t.kind==="marker")return 4;
  if(!("subject" in t))return 9;
  if(t.subject.kind==="boss"){
    if(t.kind==="buff")return 2;
    if(t.kind==="cast"||t.kind==="release"||t.kind==="channel"||t.kind==="interrupt")return 3;
    return 6;
  }
  if(t.subject.kind==="raid")return t.kind==="debuff"||t.kind==="death"||t.kind==="dispel"?5:7;
  return 8;
}

function conditionName(rule:Condition,boundary=false){
  const t=rule.trigger;
  if(t.kind==="marker")return boundary?markerName(t.icon)+" placed":"While "+markerName(t.icon)+" is down";
  if(t.kind==="health")return boundary?t.from+"%":t.from+"% → "+(t.to?t.to+"%":"end");
  const prefix={cast:"Casting ",channel:"Channeling ",interrupt:"Interrupted · ",dispel:"Dispelled · ",release:"After ",buff:"During ",debuff:"During ",add:"While alive · ",death:"",fixed:"",always:"",clips:""};
  return prefix[t.kind]+rule.title;
}
export function ruleLabel(rule:Rule):string{
  if(rule.phase)return rule.phase+" · "+ruleLabel({...rule,phase:undefined});
  if(rule.until)return conditionName(rule,true)+" → "+conditionName(rule.until,true);
  const t=rule.trigger;
  return conditionName(rule)+("untilDispel" in t&&t.untilDispel?" → Dispel":"");
}

// Keep the difference between two rules visible even in a narrow gutter.
// The spell art provides the subject. Full descriptions stay on hover.
export function timingLabel(button:HTMLButtonElement,rule:Rule,stats:Evidence["stats"]){
  const t=rule.trigger,end=rule.until?.trigger;
  button.replaceChildren();
  const describe=(condition:Condition)=>{
    const t=condition.trigger;
    if(!("spell" in t))return conditionName(condition,true);
    const kind={channel:"Channel",cast:"Cast",interrupt:"Interrupt",release:"Release",dispel:"Dispel",buff:"Buff",debuff:"Debuff"};
    return t.stacks&&t.stacks>1?t.stacks+" stacks":kind[t.kind];
  };
  const art=(t:Trigger)=>{
    if(t.kind==="marker")button.append(raidMark(t.icon));
    if(!("spell" in t))return;
    const img=gameIcon(stats.combat,t.spell);
    img.setAttribute("aria-hidden","true");button.append(img);
  };
  const text=(s:string)=>{const label=document.createElement("span");label.textContent=s;button.append(label);};
  if(rule.phase){art(t);text(rule.phase);}
  else if(rule.until&&end){
    const outcome=linkedOutcome(t,end);
    art(t);
    if(outcome==="interrupt")text(t.kind==="channel"?"Kicked channel":"Kicked cast");
    else if(outcome==="dispel")text("Until dispelled");
    else{
      text(describe(rule));button.append("→");art(end);text(describe(rule.until));
    }
  }else if("spell" in t){
    art(t);
    if(t.untilDispel)text(t.stacks&&t.stacks>1?t.stacks+"× → Dispel":"Until dispelled");
    else text(describe(rule)+" · "+rule.title);
  }else if(t.kind==="marker"){art(t);text(markerName(t.icon)+" down");}
  else text(ruleLabel(rule));
  const extra=[rule.everyOther==="even"?"2, 4, 6…":rule.everyOther?"1, 3, 5…":rule.occurrence?"#"+rule.occurrence:"","stacks" in t&&t.stacks&&t.stacks>1?t.stacks+" stacks":"",
    rule.lead?"Lead "+rule.lead/1000+"s":"",rule.tail?"Extend "+rule.tail/1000+"s":""].filter(Boolean);
  button.title=[ruleLabel(rule),...extra].join(" · ");
  button.setAttribute("aria-label",button.title);
}

export function timingEditor(root:HTMLElement,e:Evidence,seek:(t:number)=>void,signal:AbortSignal,catalog?:Choice[]){
  const panel=document.createElement("section");panel.className="timingEditor smoke";panel.hidden=true;root.append(panel);
  panel.innerHTML=`
    <div class="head"><b>Layer timing</b><span class="push"></span><button class="cancel" aria-label="Close layer timing">×</button></div>
    <div class="timingBody">
      <label class="destination">Apply to<select aria-label="Destination layer"></select></label>
      <div class="methods"><button class="always">Always</button><button class="clips">Fixed clips</button><button class="event">Mechanic</button></div>
      <div class="phaseBar" hidden>
        <select aria-label="Use saved phase"></select>
        <button class="editPhase">Edit phase</button><button class="detachPhase">Unlink</button>
        <button class="discardPhase" title="Delete unused phase" aria-label="Delete unused phase">×</button>
      </div>
      <div class="phaseDraft" hidden><label>Phase name<input aria-label="Phase name" maxlength="60" placeholder="e.g. Final burn"></label>
        <small></small></div>
      <div class="findRule">
        <div class="selectBoundary"><strong></strong><button class="returnRule">Back</button></div>
        <input type="search" aria-label="Find mechanic" placeholder="Search spells, units, health or adds">
        <div class="choices"></div>
      </div>
      <div class="chosen"><div class="description"></div><button class="another" aria-label="Change start mechanic">Change</button></div>
      <div class="endRule"><div class="endDescription"></div><button class="changeEnd" aria-label="Change end mechanic">Change</button><button class="natural" aria-label="Remove end condition" title="Use the normal end">×</button></div>
      <div class="params"></div>
      <div class="endOptions"><button class="pickEnd">End on another mechanic…</button><button class="onDispel">Until dispelled</button></div>
      <div class="explain"></div><div class="matches"></div>
      <div class="bottom"><button class="adjust">Adjust timing</button><button class="namePhase">Name phase</button><span class="push"></span><button class="applyRule">Apply</button></div>
    </div>`;
  const get=(s:string)=>panel.querySelector<HTMLElement>("."+s)!;
  const search=get("findRule").querySelector("input")!;
  const phaseName=get("phaseDraft").querySelector("input")!;
  const phases=get("phaseBar").querySelector("select")!;
  type Library=PhaseBook&{remove:(name:string)=>void};
  let book:Library|undefined,draft:PhaseEdit|undefined;
  if(catalog)get("clips").hidden=true;
  let options:Choice[]=[],rule:Rule,commit:(rule:Rule,change?:PhaseEdit)=>void,preview:((spans?:Window[])=>void)|undefined;
  const blank=(kind:"always"|"clips"):Rule=>({title:kind==="always"?"Always":"Fixed clips",trigger:{kind}});
  function close(){panel.hidden=true;preview?.();preview=undefined;}
  get("cancel").onclick=close;
  window.addEventListener("keydown",ev=>{
    if(panel.hidden||ev.key!=="Escape")return;
    ev.stopImmediatePropagation();close();
  },{signal,capture:true});
  let ending=false,advanced=false;
  function describe(el:HTMLElement,value:Condition,until=false){
    const t=value.trigger;
    el.replaceChildren();
    if(t.kind==="marker")el.append(raidMark(t.icon));
    if("spell" in t){
      const img=gameIcon(e.stats.combat,t.spell);img.setAttribute("aria-hidden","true");el.append(img);
    }
    const subject="subject" in t?t.subject:undefined;
    const owner=t.kind==="debuff"&&t.hostileOnly?"Raid · Enemy sources":subject?.kind==="raid"?"Raid":subject?.kind==="player"?subject.name:
      subject?.kind==="boss"||t.kind==="health"?options.find(opt=>{
        const other=opt.rule.trigger;
        return other.kind==="health"&&other.entry===(t.kind==="health"?t.entry:subject?.kind==="boss"?subject.entry:undefined);
      })?.group:undefined;
    const name=document.createElement("div"),sub=document.createElement("small");
    const type={interrupt:"Interrupted",dispel:"Dispelled",channel:"Channel start",cast:"Cast start",release:"Release",
      marker:"World marker",death:"Death",add:"First seen",health:"Health",debuff:"Debuff",buff:"Buff",fixed:"Fixed",clips:"Clips",always:"Always"}[t.kind];
    sub.textContent=[until?linkedOutcome(rule.trigger,t)?"Until":"Until next":rule.until?"From":"",type,owner].filter(Boolean).join(" · ");
    name.append(sub,"spell" in t?value.title:conditionName(value,until||!!rule.until));
    el.append(name);
  }
  function live(){
    const t=rule.trigger,{windows,reason,skipped}=catalog?{windows:[],skipped:0,reason:"Timing resolves when a recording is attached."}:resolveTiming(rule,e);
    const problem=book&&draft&&phaseProblem(book,draft);
    const valid=Array.from(panel.querySelectorAll<HTMLInputElement>("input[type=number]")).every(n=>n.value!==""&&n.validity.valid)
      &&validRule(rule);
    const info=get("explain"),matches=get("matches");
    (get("applyRule") as HTMLButtonElement).disabled=!valid||!!problem;
    if(draft){
      const count=draft.previous?book!.layers.filter(l=>l.rule.phase===draft!.previous).length:0;
      const note=get("phaseDraft").querySelector("small")!;
      note.textContent=problem||(count?"Updates "+count+" linked layer"+(count===1?"":"s")+". ":"Available to all layers. ")+"Lead and extend stay local.";
      note.classList.toggle("warning",!!problem&&!!draft.name);
    }
    describe(get("description"),rule);
    if(rule.until)describe(get("endDescription"),rule.until,true);
    matches.replaceChildren();
    info.textContent=!valid?"Check the timing limits":t.kind==="clips"?
      (catalog?"Fixed clips require a recording. Choose Always or Mechanic to add drawings here.":
      "Keep existing clip times. Untimed drawings use the selected range or five seconds either side of the cursor."):t.kind==="always"?
      "Show the layer throughout the pull.":reason??(windows.length+" match"+(windows.length===1?"":"es")+" on this pull");
    if(valid&&t.kind!=="clips"&&t.kind!=="always"){
      const details:string[]=[];
      const outcome=rule.until&&linkedOutcome(t,rule.until.trigger);
      if(skipped)details.push(skipped+(outcome?" other attempts excluded":" without a confirmed span"));
      if(outcome)details.push(outcome==="dispel"?"Only full dispels of this aura":"Only matching attempts");
      else if(rule.until&&pairedByUnit(t,rule.until.trigger))details.push("Paired on the same player");
      if("untilDispel" in t&&t.untilDispel)details.push("Only a full dispel ends this interval");
      if("stacks" in t&&t.stacks&&t.stacks>1)details.push("At "+t.stacks+" stacks");
      if(rule.everyOther)details.push(rule.everyOther==="even"?"Occurrences 2, 4, 6…":"Occurrences 1, 3, 5…");
      if(rule.occurrence)details.push("Occurrence "+rule.occurrence);
      if(rule.lead)details.push(Math.abs(rule.lead/1000)+"s "+(rule.lead>0?"early":"late"));
      if(rule.tail)details.push(Math.abs(rule.tail/1000)+"s "+(rule.tail>0?"longer":"shorter"));
      const open=windows.filter(w=>w.open).length;
      if(t.kind==="marker"&&!rule.until)details.push("From placement to clear or replacement. Drawings keep their planned positions.");
      if(open&&t.kind==="marker"&&!rule.until)details.push(open+" without a clear, shown to pull end");
      if(open&&rule.until)details.push(open+" without a later match, shown to pull end");
      if(details.length){
        const note=document.createElement("small");note.textContent=details.join(" · ");info.append(note);
      }
    }
    if(!catalog)preview?.(t.kind==="clips"?undefined:valid?windows:[]);
    if(!valid||t.kind==="clips"||t.kind==="always")return;
    for(const w of windows){
      const b=document.createElement("button");
      b.textContent=timecode(w.start)+" – "+timecode(w.end)+(w.open?" · open":"");
      if(w.actor&&e.stats.combat.names[w.actor])b.append("  "+e.stats.combat.names[w.actor]);
      if(w.note){
        const note=document.createElement("small");note.textContent=w.note;b.append(note);
      }
      b.title=(w.note??"")+(w.open?" · End unobserved":"");
      b.onclick=()=>seek(w.start);matches.append(b);
    }
  }
  function number(title:string,n:number,min:number,max:number,write:(value:number)=>void,step=1){
    const label=document.createElement("label"),input=document.createElement("input");
    input.type="number";input.value=String(n);input.min=String(min);input.max=String(max);input.step=String(step);
    label.append(title,input);get("params").append(label);
    input.oninput=()=>{write(input.valueAsNumber);live();};
  }
  function render(adjust=false){
    advanced=adjust;
    const t=rule.trigger,mechanic=t.kind!=="always"&&t.kind!=="clips";
    const linked=!!rule.phase&&!draft;
    get("destination").querySelector("select")!.disabled=!!draft;
    get("phaseBar").hidden=!book?.phases.length||!!draft;
    get("phaseDraft").hidden=!draft;
    get("namePhase").hidden=!book||!!draft||linked||!portablePhase(rule);
    get("applyRule").textContent=draft?.previous?"Update phase":draft?"Save & link":"Apply";
    get("editPhase").hidden=get("detachPhase").hidden=!linked;
    get("discardPhase").hidden=!linked||!!book?.layers.some(l=>l.rule.phase===rule.phase);
    phases.replaceChildren(new Option("Use saved phase…",""));
    phases.options[0].disabled=true;
    for(const phase of book?.phases??[])phases.add(new Option(phase.name,phase.name));
    phases.value=rule.phase??"";
    for(const k of ["another","natural","changeEnd"])get(k).hidden=linked;
    const aura=t.kind==="debuff"||t.kind==="buff";
    get("endRule").hidden=!rule.until;
    get("endOptions").hidden=linked||!mechanic||t.kind==="fixed"||!adjust||!!rule.until;
    get("pickEnd").hidden=aura&&!!t.untilDispel;
    get("onDispel").hidden=!aura;
    get("onDispel").setAttribute("aria-pressed",String(aura&&!!t.untilDispel));
    get("onDispel").textContent=aura&&t.untilDispel?"✓ Until dispelled":"Until dispelled";
    get("findRule").hidden=true;
    for(const k of ["always","clips","event"])get(k).setAttribute("aria-pressed",String(k===(mechanic?"event":t.kind)));
    get("chosen").hidden=!mechanic;
    get("bottom").hidden=false;
    get("adjust").hidden=!mechanic||t.kind==="fixed";
    get("adjust").textContent=adjust?"Less":"Adjust timing";
    get("params").replaceChildren();
    if(!linked&&t.kind==="health"){
      number("From %",t.from,1,100,v=>t.from=v);
      if(!rule.until)number("Until %",t.to,0,99,v=>t.to=v);
      else t.to=0;
    }
    const end=rule.until?.trigger;
    if(!linked&&end?.kind==="health")number("Until %",end.from,1,99,v=>end.from=v);
    if(!linked&&!rule.until&&(t.kind==="release"||t.kind==="interrupt"||t.kind==="dispel"))number("Seconds",t.duration!/1000,.1,600,v=>t.duration=Math.round(1000*v),.1);
    if(adjust&&!linked){
      if(t.kind==="buff"||t.kind==="debuff")number("Stacks",t.stacks??1,1,999,v=>t.stacks=v);
      if(end?.kind==="buff"||end?.kind==="debuff")number("End stacks",end.stacks??1,1,999,v=>end.stacks=v);
      number("Occurrence (0 = all)",rule.occurrence??0,0,9999,v=>{delete rule.everyOther;rule.occurrence=v;});
    }
    if(adjust){
      number("Lead (s)",(rule.lead??0)/1000,-600,600,v=>rule.lead=Math.round(1000*v),.1);
      number("Extend (s)",(rule.tail??0)/1000,-600,600,v=>rule.tail=Math.round(1000*v),.1);
    }
    live();
  }
  phases.onchange=()=>{
    const phase=book?.phases.find(p=>p.name===phases.value);
    if(phase){draft=undefined;rule=linkPhase(phase,rule);render();}
  };
  get("editPhase").onclick=get("namePhase").onclick=()=>{
    draft={name:rule.phase??"",previous:rule.phase};
    phaseName.value=draft.name;render(advanced);
    phaseName.focus();phaseName.select();
  };
  phaseName.oninput=()=>{if(draft){draft.name=phaseName.value.trim();live();}};
  get("detachPhase").onclick=()=>{delete rule.phase;render();};
  get("discardPhase").onclick=()=>{if(rule.phase){close();book?.remove(rule.phase);}};
  get("always").onclick=()=>{draft=undefined;rule=blank("always");render();};
  get("clips").onclick=()=>{draft=undefined;rule=blank("clips");render();};
  get("adjust").onclick=()=>render(!advanced);
  get("natural").onclick=()=>{delete rule.until;render(advanced);};
  get("onDispel").onclick=()=>{
    const t=rule.trigger;
    if(t.kind!=="debuff"&&t.kind!=="buff")return;
    if(t.untilDispel)delete t.untilDispel;else t.untilDispel=true;
    render(true);
  };
  get("applyRule").onclick=()=>{close();commit(rule,draft);};
  function list(){
    const results=get("choices");results.replaceChildren();results.scrollTop=0;
    const words=search.value.toLowerCase().trim().split(/\s+/);
    let count=0;
    for(const opt of options){
      const type=opt.rule.trigger.kind;
      const label=type==="marker"?opt.group:opt.group+" · "+type;
      const key=(opt.rule.title+" "+label+" "+(opt.spell??"")).toLowerCase();
      if(!words.every(w=>key.includes(w)))continue;
      const b=document.createElement("button"),title=document.createElement("span"),sub=document.createElement("small");
      if(opt.rule.trigger.kind==="marker")b.append(raidMark(opt.rule.trigger.icon));
      if(opt.spell){const img=gameIcon(e.stats.combat,opt.spell);img.setAttribute("aria-hidden","true");b.append(img);}
      title.textContent=opt.rule.title;sub.textContent=label;title.append(sub);b.append(title);
      b.onclick=()=>{
        if(ending){
          const next=structuredClone(opt.rule);
          if(next.trigger.kind==="health"){next.trigger.from=40;next.trigger.to=0;}
          rule.until=next;
        }else{
          const {lead,tail}=rule;
          rule=structuredClone(opt.rule);
          if(draft){rule.lead=lead;rule.tail=tail;}
        }
        render();
      };results.append(b);
      if(++count===60){results.append("Type to narrow the results");break;}
    }
    if(!count)results.textContent=catalog?"No matching mechanic in this arena":"No matching evidence in this pull";
  }
  function find(end=false){
    ending=end;
    get("phaseBar").hidden=get("phaseDraft").hidden=true;
    get("selectBoundary").querySelector("strong")!.textContent=end?"End at the next…":"Start on…";
    get("endRule").hidden=get("endOptions").hidden=true;
    get("event").setAttribute("aria-pressed","true");
    get("always").setAttribute("aria-pressed","false");get("clips").setAttribute("aria-pressed","false");
    get("chosen").hidden=get("bottom").hidden=true;
    get("findRule").hidden=false;
    for(const k of ["explain","matches","params"])get(k).replaceChildren();
    search.value="";list();search.focus();
  }
  search.oninput=list;
  get("another").onclick=get("event").onclick=()=>find();
  get("returnRule").onclick=()=>render(advanced);
  get("changeEnd").onclick=get("pickEnd").onclick=()=>find(true);
  return {close,findEvent(){find();search.focus({preventScroll:true});},open(current:Rule,tracks:Channel[],save:(r:Rule,change?:PhaseEdit)=>void,show:(spans?:Window[])=>void,adjust=false,destination?:Destination,library?:Library){
    close();commit=save;preview=show;book=library;draft=undefined;
    const choices=catalog?[...catalog.filter(c=>c.rule.trigger.kind!=="marker"),
      ...markerNames.map((_,i)=>({rule:markerRule(i+1),group:"World markers"}))]:timingOptions(e,tracks);
    options=choices.toSorted((a,b)=>priority(a)-priority(b));
    get("destination").hidden=!destination;
    const dst=get("destination").querySelector("select")!;
    dst.replaceChildren();dst.onchange=null;
    if(destination){
      for(const [i,name] of destination.names.entries())dst.add(new Option(name,String(i)));
      dst.value=String(destination.index);
      dst.onchange=()=>destination.change(Number(dst.value),rule);
    }
    rule=structuredClone(current);panel.hidden=false;render(adjust);
  }};
}
