import type {Assignment,Layer,Mark,Strategy} from "./plan-document.ts";
import {drawingName} from "./plan-ink.ts";
import {assignee,assignedMarks,canFollow,canRelease,reviewContext,reviewKey,readReview,
  destinations,setPositionChecks,layerReview,checkSummary,rosterSuggestions,tolerance,nearestOccurrence,reviewPriority,
  type Comparison,type PositionAt,type Review,type Reading} from "./plan-review.ts";
import type {Evidence} from "./plan-timing.ts";
import {timecode} from "./hud-track.ts";
import {ruleLabel} from "./hud-timing.ts";
import {gameIcon} from "./hud-unit.ts";

export type ReviewOps={at:PositionAt;select:(id:number)=>void;colors:Map<number,string>};
type Actions={
  document:()=>Strategy;time:()=>number;save:()=>void;show:(doc?:Strategy)=>void;rosterChanged:()=>void;
  jump:(time:number,marks:Map<Mark,Reading[]>)=>void;clear:()=>void;signal:AbortSignal;ops?:ReviewOps;
};
const create=<K extends keyof HTMLElementTagNameMap>(tag:K,cls:string,text?:string)=>{
  const el=document.createElement(tag);el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
};
function button(label:string,click:()=>void,cls=""){
  const b=create("button",cls,label);b.onclick=click;return b;
}
function select(label:string){
  const el=create("select","");el.setAttribute("aria-label",label);return el;
}
const checks={start:"At layer start",end:"At layer end",release:"At successful release"};
export function assignments(root:HTMLElement,e:Evidence,a:Actions){
  const {raid,stats,scene}=e;
  const {encounter,map}=a.document();
  const key=reviewKey(raid,scene.fight,map,encounter);
  const review:Review={bindings:new Map(),copies:[]};
  let storage=key?"Roster and versions stay with this pull":"Session only",protectedDraft=false;
  try{
    const raw=key&&localStorage.getItem(key);
    if(raw)Object.assign(review,readReview(raw,map,encounter));
  }catch{protectedDraft=true;storage="Unreadable review · original protected";}
  function persist(){
    if(!key||protectedDraft)return;
    try{
      localStorage.setItem(key,JSON.stringify({copies:review.copies,slots:[...review.bindings]}));
      storage="Saved for this pull";
    }catch{storage="Session only · storage unavailable";}
  }
  const panel=create("section","assignmentTool smoke"),head=create("div","head"),title=create("b","");
  const body=create("div","assignmentBody");
  head.append(title,create("span","push"),button("×",close,"closeAssignment"));
  head.querySelector("button")!.setAttribute("aria-label","Close assignments");
  panel.append(head,body);root.append(panel);panel.hidden=true;
  const members=stats.actors.slice().sort((x,y)=>x.name.localeCompare(y.name));
  let revision=-1,index=0,all=true,occurrence=-1;
  const copy=()=>review.copies[revision];
  const doc=()=>copy()?.doc??a.document();
  const bindings=()=>copy()?new Map(copy().slots):review.bindings;
  const openButton=button("Assignments",()=>{
    if(!panel.hidden){close();return;}
    occurrence=-1;show();
  },"inspectPlan");
  openButton.hidden=true;
  root.querySelector(".comparePlan")?.after(openButton);
  function close(){
    a.clear();
    panel.hidden=true;openButton.setAttribute("aria-pressed","false");
  }
  function page(label:string){
    a.clear();
    panel.hidden=false;title.textContent=label;body.replaceChildren();body.scrollTop=0;
    openButton.setAttribute("aria-pressed",String(!openButton.hidden));
  }
  window.addEventListener("keydown",ev=>{
    if(panel.hidden||ev.key!=="Escape")return;
    ev.stopImmediatePropagation();close();
  },{signal:a.signal,capture:true});
  function edit(layer:Layer,mark:Mark){
    page("Assign · "+(mark.note||layer.name));
    const who=select("Assign to"),custom=create("input","slotName");
    custom.placeholder="Tank 1, Group 2, interrupt team…";custom.maxLength=48;
    custom.setAttribute("aria-label","Slot name");
    who.add(new Option("Named slot or group","slot"));
    who.add(new Option("Whole raid","raid"));
    if(canFollow(layer)||mark.assignment?.who.kind==="affected")who.add(new Option("Each aura bearer","affected"));
    const group=create("optgroup","");group.label="This roster";
    const names=new Set(members.map(p=>p.name));
    const existing=mark.assignment?.who;
    if(existing?.kind==="player")names.add(existing.name);
    for(const name of names)group.append(new Option(name,"player/"+name));
    if(names.size)who.append(group);
    if(existing)who.value=existing.kind==="player"?"player/"+existing.name:existing.kind;
    if(existing?.kind==="slot")custom.value=existing.name;
    const check=select("Position check");
    check.add(new Option("Instruction only",""));
    if(!mark.to&&!mark.shape){
      for(const type of ["start","end","release"] as const)if(type!=="release"||canRelease(layer))
        check.add(new Option(checks[type],type));
    }
    check.value=mark.assignment?.check??"";
    if(check.selectedIndex<0)check.selectedIndex=0;
    const ring=select("Check radius");
    if(mark.radius)ring.add(new Option("Ring · "+mark.radius+" yd","ring"));
    for(const yd of new Set([3,5,8,10,15,20,30,40,tolerance(mark)||5]))ring.add(new Option(yd+" yd",String(yd)));
    ring.value=mark.radius&&!mark.assignment?.tolerance?"ring":String(tolerance(mark)||5);
    const explanation=create("small","");
    const save=button("Apply",()=>{
      const subject:Assignment["who"]=who.value==="slot"?{kind:"slot",name:custom.value.trim()}:
        who.value==="raid"?{kind:"raid"}:who.value==="affected"?{kind:"affected"}:{kind:"player",name:who.value.slice(7)};
      mark.assignment={who:subject,check:(check.value||undefined) as Assignment["check"]};
      if(check.value&&ring.value!=="ring")mark.assignment.tolerance=Number(ring.value);
      close();a.save();
    },"applyAssignment");
    const clear=button("Remove",()=>{delete mark.assignment;close();a.save();});
    clear.hidden=!mark.assignment;
    const controls=create("div","controlLine"),footer=create("div","controlLine");
    controls.append(check,ring);footer.append(clear,create("span","push"),save);
    body.append(create("small","","Who"),who,custom,create("small","","Check"),controls,explanation,footer);
    function sync(){
      custom.hidden=who.value!=="slot";ring.hidden=!check.value;
      save.disabled=!custom.hidden&&!custom.value.trim()||who.value==="affected"&&!canFollow(layer);
      explanation.textContent=who.value==="affected"&&!canFollow(layer)?"Choose an aura on a player or the raid first.":
        !custom.hidden?"Map this slot to one or more players in Review. Roster choices stay with the pull.":
        who.value.startsWith("player/")?"The player’s name will be included in the exported plan.":
        check.value?"Checks use horizontal distance to the marker. Movement gaps remain unknown.":
        "An instruction carries no automatic position check.";
    }
    who.onchange=check.onchange=custom.oninput=sync;sync();
    if(!custom.hidden)custom.focus();
  }
  function bulk(layer:Layer){
    const points=destinations(layer);
    if(!points.length)return;
    page("Position checks · "+layer.name);
    const when=select("Check all positions"),radius=select("Check radius");
    for(const k of ["start","end","release"] as const){
      if(k!=="release"||canRelease(layer))when.add(new Option(checks[k],k));
    }
    when.add(new Option("Remove checks",""));
    const first=points[0];
    if(first.assignment?.check&&points.every(m=>m.assignment?.check===first.assignment?.check)){
      when.value=first.assignment.check;
      if(when.selectedIndex<0)when.selectedIndex=0;
    }
    for(const r of new Set([3,5,8,10,15,20,30,40,tolerance(first)||5]))radius.add(new Option(r+" yd",String(r)));
    radius.value=String(tolerance(first)||5);
    const line=create("div","controlLine"),footer=create("div","controlLine"),note=create("small","");
    const save=button("Apply to "+points.length+" positions",()=>{
      setPositionChecks(layer,(when.value||undefined) as Assignment["check"],Number(radius.value));
      close();a.save();
    },"applyAssignment");
    function sync(){
      radius.hidden=!when.value;
      note.textContent=when.value?"Checks horizontal distance at all "+points.length+" assigned positions. Drawn rings stay unchanged.":
        "Removes the checks. Rings and assignments stay in the plan.";
    }
    when.onchange=sync;sync();
    line.append(when,radius);footer.append(button("Cancel",close),create("span","push"),save);
    body.append(create("b","",ruleLabel(layer.rule)),line,note,footer);
  }
  function mapLayer(slots:string[]){
    page("Roster · Pull "+scene.fight);
    const view=create("div","rosterGrid");
    const suggestions=rosterSuggestions(slots,review.bindings,members.map(p=>({...p,hints:raid.roleHints?.[p.id]??[]})));
    const draft=new Map(slots.map(name=>[name,review.bindings.get(name)??[]]));
    const note=create("small",""),status=create("small","");
    note.textContent="One player per slot here. For a group, open the individual assignment. Shared slots update across layers.";
    const selectors=new Map<string,HTMLSelectElement>();
    const save=button("Confirm",()=>{
      for(const [name,names] of draft)review.bindings.set(name,names);
      persist();a.rosterChanged();show();
    },"applyAssignment");
    function sync(){
      const used=new Map<string,number>();
      for(const names of draft.values())for(const n of names)used.set(n,(used.get(n)??0)+1);
      const repeated=[...used.values()].filter(n=>n>1).length;
      const count=[...draft.values()].filter(a=>a.length).length;
      status.textContent=count+" / "+slots.length+" filled"+(repeated?" · "+repeated+" in multiple slots":"");
      for(const el of selectors.values()){
        el.classList.toggle("shared",(used.get(el.value)??0)>1);
        el.style.color=a.ops?.colors.get(members.find(p=>p.name===el.value)?.id??0)??"";
      }
    }
    for(const [slot,players] of draft){
      const row=create("label",""),caption=create("span","",slot);caption.title=slot;row.append(caption);
      if(players.length>1){
        const group=create("small","",players.length+" players · Group");group.title=players.join(", ");row.append(group);
      }else{
        const pick=select("Player for "+slot);
        pick.add(new Option("Unassigned",""));
        for(const m of members)pick.add(new Option(m.name,m.name));
        if(players[0]&&!members.some(p=>p.name===players[0]))pick.add(new Option(players[0]+" · Absent",players[0]));
        pick.value=players[0]??"";
        pick.onchange=()=>{draft.set(slot,pick.value?[pick.value]:[]);sync();};
        selectors.set(slot,pick);row.append(pick);
      }
      view.append(row);
    }
    const footer=create("div","controlLine");
    const suggest=button("Suggest "+suggestions.size,()=>{
      for(const [slot,name] of suggestions){
        if(draft.get(slot)?.length||[...draft.values()].some(names=>names.includes(name)))continue;
        selectors.get(slot)!.value=name;draft.set(slot,[name]);
      }
      sync();suggest.hidden=true;
    });
    suggest.title="Preview unique class and role matches. Confirm to save for this pull.";
    suggest.hidden=!suggestions.size;
    footer.append(button("Cancel",show),suggest,create("span","push"),save);
    body.append(note,view,status,footer);sync();
  }
  function mapSlot(name:string){
    page("Roster · "+name);
    const chosen=new Set(review.bindings.get(name)??[]);
    const rows=create("div","rosterChoices"),hint=create("small","","Select everyone covering this slot on this pull. Roles are report-wide hints.");
    const role=name.split(" ")[0].toLowerCase();
    const hints=(id:number)=>raid.roleHints?.[id]??[];
    const suggested=(id:number)=>Number(hints(id).some(h=>h.toLowerCase()===role)||members.find(p=>p.id===id)?.role.toLowerCase()===role);
    const save=button("Confirm",()=>{
      review.bindings.set(name,[...chosen]);persist();a.rosterChanged();show();
    },"applyAssignment");
    function refresh(){save.textContent="Confirm · "+chosen.size;}
    for(const member of members.slice().sort((x,y)=>suggested(y.id)-suggested(x.id))){
      const b=button(member.name,()=>{
        if(chosen.has(member.name))chosen.delete(member.name);else chosen.add(member.name);
        b.setAttribute("aria-pressed",String(chosen.has(member.name)));refresh();
      });
      b.style.color=a.ops?.colors.get(member.id)??"";
      b.append(create("small","",hints(member.id).join(" / ")));
      b.setAttribute("aria-pressed",String(chosen.has(member.name)));rows.append(b);
    }
    const footer=create("div","controlLine");footer.append(button("Back",show),create("span","push"),save);
    body.append(hint,rows,footer);refresh();
  }
  function reading(r:Reading,time:number,mark:Mark){
    const p=r.position;
    const b=button("",()=>{if(r.id)a.ops?.select(r.id);a.jump(time,new Map([[mark,[r]]]));},"reading");
    const name=create("span","",r.name);
    if(r.id)name.style.color=a.ops?.colors.get(r.id)??"";
    const text=r.reason??(p?(p.kind==="interpolated"?"≈ ":"")+p.distance.toFixed(1)+" yd · "+(p.inside?"Inside":"Outside"):"Assigned");
    const value=create("span","",text);
    if(p){
      value.dataset.kind=p.kind;
      if(p.kind==="observed"&&!p.inside)value.className="outside";
      b.title=(p.between?"Reconstructed between "+p.between.map(timecode).join(" and "):"Recorded at "+timecode(time))+
        " · XY "+p.x.toFixed(2)+", "+p.y.toFixed(2)+" · "+p.distance.toFixed(3)+" yd";
    }else if(r.reason)value.className="gap";
    if(r.center)b.title+=(b.title?" · ":"")+"Center follows "+r.center.name+" · "+(r.center.reason??r.center.kind);
    if(mark.estimated)b.title+=(b.title?" · ":"")+"Destination copied from a reconstructed position";
    b.append(name,value);return b;
  }
  function overview(layer:Layer){
    const roster=bindings();
    const {windows,occurrence:resolve}=layerReview(layer,e,a.ops!.at,roster);
    if(occurrence<0||occurrence>=windows.length)occurrence=nearestOccurrence(windows,a.time());
    const slots=new Set<string>();
    for(const mark of layer.marks)if(mark.assignment?.who.kind==="slot")slots.add(mark.assignment.who.name);
    const line=create("div","controlLine"),trigger=layer.rule.trigger;
    if("spell" in trigger)line.append(gameIcon(stats.combat,trigger.spell));
    if(windows.length>1){
      const pick=select("Layer occurrence");
      windows.forEach((w,i)=>pick.add(new Option("#"+(i+1)+" · "+timecode(w.start)+(w.actor?" · "+(stats.combat.names[w.actor]??""):""),String(i))));
      pick.value=String(occurrence);
      pick.onchange=()=>{occurrence=Number(pick.value);a.clear();paint();};
      pick.title=ruleLabel(layer.rule);
      line.append(pick);
    }else line.append(create("b","",ruleLabel(layer.rule)));
    if(slots.size&&!copy()){
      const count=[...slots].filter(name=>roster.get(name)?.length).length;
      line.append(create("span","push"),button("Roster "+count+"/"+slots.size,()=>mapLayer([...slots]),"mapSlot"));
    }
    const view=create("div","checkResults layerResults");
    const note=create("small","");
    body.append(line,note,view);
    function jump(time:number,rows:Comparison[]){
      const byMark=new Map<Mark,Reading[]>();
      for(const {mark,reading} of rows){
        if(!byMark.has(mark))byMark.set(mark,[]);
        if(reading.position)byMark.get(mark)!.push(reading);
      }
      a.jump(time,byMark);
    }
    function paint(){
      view.replaceChildren();view.scrollTop=0;
      const groups=resolve(occurrence);
      const hasChecks=layer.marks.some(m=>m.assignment?.check);
      const rules=new Set(destinations(layer).filter(m=>m.assignment!.check).map(m=>checks[m.assignment!.check!]+" · "+tolerance(m)+" yd"));
      note.textContent=(!layer.visible?"Hidden layer · ":"")+(hasChecks?
        (rules.size===1?[...rules][0]:"Mixed checks")+" · ≈ reconstructed":"Instructions only · Add checks in Layer actions.");
      const match=windows[occurrence];
      note.title=match?.note??"";
      for(const {time,rows,reason} of groups){
        if(time===undefined){
          view.append(create("div","gap",reason??"No matching event"));
          continue;
        }
        if(hasChecks)rows.sort((a,b)=>reviewPriority(a)-reviewPriority(b));
        const top=button(timecode(time),()=>jump(time,rows),"checkTime");
        const {inside,outside,estimates,gaps,dead,instructions}=checkSummary(rows);
        const parts=[inside+" in",outside+" out",estimates+" est.",dead+" dead",gaps+(gaps===1?" gap":" gaps"),instructions+" assigned"];
        top.append(create("small","",parts.filter(s=>!s.startsWith("0 ")).join(" · ")));
        top.title="Seek and compare all positions at "+timecode(time)+" · In and out counts use recorded positions only";
        view.append(top);
        let cursor=0;
        function append(){
          const end=Math.min(cursor+80,rows.length);
          for(;cursor<end;cursor++){
            const {mark,reading:r}=rows[cursor];
            const name=assignee(mark.assignment!);
            const row=reading(r,time!,mark);
            const caption=mark.note||(name!==r.name?name:"");
            if(caption)row.prepend(create("small","",caption));
            if(mark.assignment!.check)row.title+=(row.title?" · ":"")+checks[mark.assignment!.check]+" · "+tolerance(mark)+" yd";
            if(mark.assignment!.who.kind==="slot"&&!roster.get(name)?.length&&!copy()){
              row.onclick=()=>mapSlot(name);
              row.lastElementChild!.textContent="Choose roster ›";
            }
            view.append(row);
          }
          if(cursor<rows.length){
            const more=button("More · "+(rows.length-cursor)+" left",()=>{more.remove();append();});
            view.append(more);
          }
        }
        append();
      }
    }
    paint();
  }
  function show(){
    if(!a.ops)return;
    page("Assignments · Pull "+scene.fight);
    const picker=select("Plan revision");
    picker.add(new Option("Working plan","-1"));
    review.copies.forEach((v,i)=>picker.add(new Option("Saved "+(i+1)+" · "+new Date(v.date).toLocaleString(),String(i))));
    picker.value=String(revision);
    picker.onchange=()=>{revision=Number(picker.value);index=0;all=true;occurrence=-1;a.show(copy()?.doc);show();};
    const save=button("Save version",()=>{
      review.copies.push({date:Date.now(),doc:structuredClone(a.document()),slots:structuredClone([...review.bindings])});
      revision=review.copies.length-1;persist();a.show(copy().doc);show();
    });
    save.title="Keep a separate copy of the current plan and roster for this pull";
    save.hidden=!!copy();
    const line=create("div","controlLine");line.append(picker,save);
    picker.title=storage;
    if(copy())line.append(create("small","","Read only"));
    body.append(line);
    if(!key||protectedDraft||storage.startsWith("Session only"))body.append(create("small","gap",storage));
    const items=assignedMarks(doc().layers);
    if(!items.length){body.append(create("p","","Select a position in Plan and choose Assign."));return;}
    index=Math.min(items.length-1,index);
    const list=select("Assignment");
    const counts=new Map<Layer,number>();
    for(const {layer} of items)counts.set(layer,(counts.get(layer)??0)+1);
    items.forEach(({layer,mark},i)=>{
      if(items[i-1]?.layer!==layer&&counts.get(layer)!>1)
        list.add(new Option(layer.name+" · All "+counts.get(layer)+" assignments","all/"+i));
      list.add(new Option(layer.name+" · "+drawingName(mark)+" · "+assignee(mark.assignment!),String(i)));
    });
    const summary=all&&counts.get(items[index].layer)!>1;
    list.value=summary?"all/"+items.findIndex(i=>i.layer===items[index].layer):String(index);
    list.onchange=()=>{all=list.value.startsWith("all/");index=Number(list.value.replace("all/",""));occurrence=-1;show();};
    body.append(list);
    const {layer,mark}=items[index],assignment=mark.assignment!;
    if(summary){overview(layer);return;}
    if(assignment.who.kind==="slot"){
      const name=assignment.who.name,roster=bindings().get(name);
      const b=button(roster?.length?name+" · "+roster.join(", "):"Choose roster · "+name,()=>mapSlot(name),"mapSlot");
      b.disabled=!!copy();body.append(b);
    }
    const label=create("div","controlLine");
    const trigger=layer.rule.trigger;
    if("spell" in trigger)label.append(gameIcon(stats.combat,trigger.spell));
    label.append(create("b","",ruleLabel(layer.rule)));
    if(!layer.visible)label.append(create("small","","Hidden layer"));
    const results=reviewContext(e,a.ops.at,bindings())(layer,mark);
    label.append(create("span","push"),create("small","",results.filter(r=>r.time!==undefined).length+" matches"));
    body.append(label,create("small","",assignment.check?checks[assignment.check]+" · "+(tolerance(mark)??0)+" yd horizontal · ≈ reconstructed":"Instruction only"));
    const view=create("div","checkResults");
    let cursor=0;
    function next(){
      const end=Math.min(cursor+Math.max(1,Math.floor(120/(results[cursor]?.readings.length||1))),results.length);
      for(;cursor<end;cursor++)appendCheck(cursor);
      if(cursor<results.length){
        const more=button("More occurrences · "+(results.length-cursor)+" left",()=>{more.remove();next();});
        view.append(more);
      }
    }
    function appendCheck(i:number){
      const result=results[i];
      const {time,readings}=result;
      if(result.reason||time===undefined){
        const note=create("div","gap","#"+(i+1)+" · "+result.reason+(result.details?" · "+result.details:""));view.append(note);return;
      }
      const top=button("#"+(i+1)+"    "+timecode(time),()=>a.jump(time,new Map([[mark,[]]])),"checkTime");
      const measured=readings.filter(r=>r.position?.kind==="observed").length;
      const estimated=readings.filter(r=>r.position?.kind==="interpolated").length;
      const dead=readings.filter(r=>r.dead).length;
      if(assignment.check)top.append(create("small","",measured+" recorded · "+estimated+" est. · "+
        (dead?dead+" dead · ":"")+(readings.length-measured-estimated-dead)+" gaps"));
      if(result.details)top.title=result.details;
      view.append(top);
      for(const r of readings)view.append(reading(r,time,mark));
    }
    next();
    body.append(view);
  }
  return {edit,bulk,close,bindings,
    available:()=>review.copies.length>0,
    overlay(on:boolean){
      close();revision=occurrence=-1;index=0;all=true;
      openButton.hidden=!on||!a.ops||(!review.copies.length&&!assignedMarks(a.document().layers).length);
    }};
}
