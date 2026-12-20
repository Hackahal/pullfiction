import {action,choice,node} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {raidMark} from "./hud-markers.ts";
import {priority,timingOptions} from "./hud-timing.ts";
import {linkPhase,portablePhase,type Phase} from "./plan-phases.ts";
import {resolveTiming,type Evidence,type Rule,type Window} from "./plan-timing.ts";
import {canFollow,defaultLink,eventName,hideAt,linkDescription,linkEnd,offsetText,repeatText,subjectName} from "./plan-link.ts";
import {validRule,type Layer} from "./plan-document.ts";
import type {Channel} from "./hud-channels.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import {stamp,timecode} from "./hud-track.ts";
import {eventTime} from "./plan-layers.ts";
import {linkEvents} from "./hud-link-events.ts";

type Options={
  layers:()=>Layer[];phases:()=>Phase[];tracks:()=>Channel[];now:()=>number;seek:(t:number)=>void;
  prepare:(layer:Layer)=>void;readOnly:()=>boolean;
  preview:(layer:Layer,rule?:Rule,windows?:Window[],follow?:boolean)=>void;
  apply:(layer:Layer,rule:Rule,follow?:boolean)=>void;create:(rule:Rule)=>Layer|undefined;
  advanced:(layer:Layer,rule:Rule)=>void;
};

export function layerLinks(root:HTMLElement,lanes:HTMLElement,e:Evidence,signal:AbortSignal,o:Options){
  const panel=node("div","linkPanel smoke"),tip=node("div","linkNote smoke");
  panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Layer timing");
  root.append(panel,tip);panel.hidden=tip.hidden=true;
  let events:ReturnType<typeof linkEvents>|undefined,preview:Layer|undefined;
  let cancelDrag:(()=>void)|undefined,invoker:HTMLElement|undefined;
  const previewControls=".scheduleJumps,.layerLine.preview .layerWhen,.layerContext.preview .when,.layerRow.timingPreview :is(.ruleSpan,.eventPin)";
  const row=(layer:Layer)=>lanes.children[o.layers().indexOf(layer)] as HTMLElement|undefined;
  const chain=(layer:Layer)=>row(layer)?.querySelector<HTMLElement>(".linkButton");
  function reset(){
    events?.clear();tip.hidden=true;
    const old=preview;preview=undefined;
    if(old&&row(old))o.preview(old);
  }
  function close(){
    cancelDrag?.();reset();panel.hidden=true;panel.replaceChildren();
  }
  function dismiss(){
    close();invoker?.focus({preventScroll:true});invoker=undefined;
  }
  function prepare(layer:Layer){
    const focus=document.activeElement;
    if(panel.hidden||!panel.contains(focus)){
      invoker=focus instanceof HTMLElement&&focus!==document.body?focus:chain(layer)??undefined;
    }
    close();o.prepare(layer);
  }
  signal.addEventListener("abort",()=>{close();events?.dispose();panel.remove();tip.remove();},{once:true});
  window.addEventListener("keydown",ev=>{
    if(panel.hidden)return;
    if(ev.key==="Escape"){ev.preventDefault();ev.stopImmediatePropagation();dismiss();return;}
    if(!(ev.target instanceof HTMLElement)||!panel.contains(ev.target))return;
    if(ev.target instanceof HTMLSelectElement||ev.target.matches("input[type=number]"))return;
    if(ev.key==="ArrowDown"||ev.key==="ArrowUp"){
      const options=[...panel.querySelectorAll<HTMLButtonElement>(".linkOption")];
      if(!options.length)return;
      const i=options.findIndex(b=>b===ev.target);
      ev.preventDefault();ev.stopImmediatePropagation();
      if(!i&&ev.key==="ArrowUp")panel.querySelector("input")?.focus();
      else options[Math.max(0,Math.min(options.length-1,i+(ev.key==="ArrowUp"?-1:1)))].focus();
    }
  },{signal,capture:true});
  window.addEventListener("pointerdown",ev=>{
    if(panel.hidden||panel.contains(ev.target as Node))return;
    if(preview&&ev.target instanceof Element&&ev.target.closest(previewControls))return;
    close();
  },{signal,capture:true});
  function position(el:HTMLElement,anchor:HTMLElement){
    const box=anchor.getBoundingClientRect();
    const bar=lanes.closest(".transport")?.getBoundingClientRect();
    const top=bar&&el===panel?bar.top:box.top;
    const tools=root.querySelector<HTMLElement>(".studioRail");
    const left=bar&&el===panel?Math.max(bar.left+10,(tools?.getBoundingClientRect().right??0)+10):box.left;
    const above=top-el.offsetHeight-7;
    const below=(bar&&el===panel?bar.bottom:box.bottom)+7;
    el.style.left=Math.max(6,Math.min(innerWidth-el.offsetWidth-6,left))+"px";
    el.style.top=Math.max(6,above>=6?above:below+el.offsetHeight<=innerHeight-6?below:
      Math.min(innerHeight-el.offsetHeight-6,box.top-el.offsetHeight-6))+"px";
  }
  function head(title:string){
    panel.replaceChildren();panel.hidden=false;
    const header=node("div","linkHead"),x=action("×",dismiss);
    x.setAttribute("aria-label","Close layer timing");
    header.append(node("strong","",title),x);panel.append(header);
    return header;
  }
  function show(layer:Layer,rule:Rule,windows:Window[],p?:MouseEvent,follow?:boolean){
    preview=layer;o.preview(layer,rule,windows,follow);
    const anchor=chain(layer);if(anchor)events?.light(rule,anchor,p,windows);
  }
  function icon(rule:Rule){
    const t=rule.trigger;
    return "spell" in t?gameIcon(e.stats.combat,t.spell):t.kind==="marker"?raidMark(t.icon):
      node("b","linkGlyph",t.kind==="health"?"%":t.kind==="death"?"†":"◆");
  }
  function linkTitle(rule:Rule){return rule.phase??rule.title;}
  function configure(layer:Layer,initial:Rule,at=o.now(),where?:boolean){
    prepare(layer);
    const anchor=chain(layer);if(!anchor)return;
    const rule=structuredClone(initial),t=rule.trigger;
    const header=head("Fight event · "+layer.name);
    const info=node("div","linkInfo");
    const go=action("",()=>{if(nearest)o.seek(eventTime(rule,nearest));},"linkIcon");
    go.append(icon(rule));go.title="Jump to "+linkTitle(rule);go.setAttribute("aria-label",go.title);
    const change=action("",()=>picker(layer,rule,false,follow),"linkChange");
    change.append(node("strong","",linkTitle(rule)),node("small","",subjectName(rule,e)+"  ·  Change"));
    info.append(go,change);header.after(info);
    let follow=where;
    const form=node("div","linkForm"),footer=node("div","linkFoot");
    const status=node("div","linkCount");
    status.setAttribute("aria-live","polite");
    let nearest:Window|undefined;
    const apply=action("Apply link",()=>{
      close();o.apply(layer,rule,follow);
      const target=invoker?.isConnected?invoker:chain(layer);
      target?.focus({preventScroll:true});invoker=undefined;
    },"linkSave");
    function refresh(){
      const result=resolveTiming(rule,e),windows=result.windows;
      nearest=windows.reduce<Window|undefined>((best,w)=>!best||Math.abs(w.start-at)<Math.abs(best.start-at)?w:best,undefined);
      show(layer,rule,windows,undefined,follow);
      const open=windows.filter(w=>w.open).length;
      status.textContent=result.reason??(windows.length+(windows.length===1?" match":" matches")+" in this pull"+
        (open?" · "+open+" unconfirmed end"+(open>1?"s":""):"")+(result.skipped?" · "+result.skipped+" skipped":""));
      status.classList.toggle("warn",!!(open||result.reason||result.skipped));
      apply.disabled=!validRule(rule)||!windows.length||!!form.querySelector(":invalid");go.disabled=!nearest;
      fixed.disabled=!nearest;
    }
    function field(name:string,control:HTMLElement){
      const label=node("label","",name);label.append(control);form.append(label);
    }
    function seconds(name:string,value:number,ref:string,update:(value:number)=>void){
      const box=node("div","linkOffset"),number=node("input");
      number.type="number";number.step="0.1";number.min="0";number.max="600";number.required=true;
      number.value=String(Math.abs(value)/1000);number.setAttribute("aria-label",name+" seconds");
      const side=choice(name+" relative to",[["-1","before "+ref],["1","after "+ref]],value<0||(!value&&name==="Show")?"-1":"1",sync);
      function sync(){
        if(!number.validity.valid||!number.value){apply.disabled=true;return;}
        update(Math.round(number.valueAsNumber*1000)*Number(side.value));refresh();
      }
      number.oninput=sync;box.append(number,node("span","","s"),side);field(name,box);
    }
    if(t.kind==="health"&&!rule.phase){
      const threshold=node("input");threshold.type="number";threshold.min="1";threshold.max="100";threshold.required=true;threshold.value=String(t.from);
      threshold.oninput=()=>{t.from=threshold.valueAsNumber;refresh();};
      field("Health %",threshold);
    }
    seconds("Show",-(rule.lead??0),eventName(rule),n=>rule.lead=-n);
    const natural=structuredClone(rule);
    delete natural.until;
    if("untilDispel" in natural.trigger)delete natural.trigger.untilDispel;
    const opts:[string,string][]=[["natural",hideAt(natural)]];
    if(!rule.phase){
      if(rule.until)opts.unshift(["linked",hideAt(rule)]);
      if(t.kind==="buff"||t.kind==="debuff")opts.push(["dispel","When dispelled"]);
      opts.push(["pick","Another event…"]);
    }
    const hide=choice("Hide",opts,rule.until&&!rule.phase?"linked":"untilDispel" in t&&t.untilDispel&&!rule.phase?"dispel":"natural",value=>{
      if(value==="pick"){picker(layer,rule,true,follow);return;}
      if(value!=="linked")delete rule.until;
      if("spell" in t){if(value==="dispel")t.untilDispel=true;else delete t.untilDispel;}
      configure(layer,rule,at,follow);
    });
    hide.disabled=!!rule.phase;field("Hide",hide);
    if(rule.tail)seconds("Offset",rule.tail,"end",n=>rule.tail=n);
    const every=eventName(rule);
    const choices:[string,string][]=[["0","Every "+every],["1","First only"],["2","Second only"],["3","Third only"],["alt","Every other "+every+" (1, 3, 5…)"],["even","Every other "+every+" (2, 4, 6…)"]];
    if((rule.occurrence??0)>3)choices.push([String(rule.occurrence),repeatText(rule)]);
    const repeat=choice("Repeat",choices,rule.everyOther==="even"?"even":rule.everyOther?"alt":String(rule.occurrence??0),v=>{
      delete rule.occurrence;delete rule.everyOther;
      if(v==="alt"||v==="even")rule.everyOther=v==="even"?"even":true;else if(Number(v))rule.occurrence=Number(v);
      refresh();
    });
    repeat.disabled=!!rule.phase;field("Repeat",repeat);
    if(canFollow(rule)){
      const bearing=layer.marks.filter(m=>m.anchor?.kind==="affected").length;
      const mixed=bearing>0&&bearing!==layer.marks.length;
      const options:[string,string][]=[["floor","Placed positions"],["follow","Follow affected players"]];
      if(mixed)options.unshift(["keep","Keep individual anchors"]);
      field("Where",choice("Where",options,follow===undefined?(mixed?"keep":layer.followAffected||bearing?"follow":"floor"):follow?"follow":"floor",
        v=>{follow=v==="keep"?undefined:v==="follow";refresh();}));
    }else if(layer.followAffected||layer.marks.some(m=>m.anchor?.kind==="affected")){
      follow=false;form.append(node("small","linkWarn","Affected drawings will return to placed positions."));
    }
    const fixed=action("Use fixed time",()=>{
      if(!nearest)return;
      close();o.apply(layer,{title:"Fixed time",trigger:{kind:"fixed",start:nearest.start,end:nearest.end}},false);
    });
    fixed.title="Keep only the nearest interval at its current times";
    footer.append(action("Advanced",()=>{close();o.advanced(layer,rule);}),fixed,apply);
    panel.append(form,status,footer);refresh();position(panel,anchor);
    form.querySelector("input")?.focus({preventScroll:true});
  }

  function picker(layer:Layer,base:Rule,end=false,follow?:boolean){
    prepare(layer);
    const anchor=chain(layer);if(!anchor)return;
    head(end?"Hide at the next event":"Link "+layer.name);
    const search=node("input","linkSearch"),list=node("div","linkList");
    search.placeholder="Find a spell, boss, phase or player";search.setAttribute("aria-label","Find mechanic");
    const advanced=action("Advanced timing…",()=>{close();o.advanced(layer,base);});
    panel.append(search,list,advanced);
    const all=[...o.phases().map(p=>({rule:linkPhase(p),group:"Phases"})),...timingOptions(e,o.tracks())];
    const now=o.now();
    const entries=all.map(item=>{
      const {rule}=item,t=rule.trigger;
      const who=subjectName(rule,e);
      const desc=rule.phase?"Phase":t.kind==="health"?"Health threshold":t.kind;
      let rank=rule.phase?-3:priority(item),distance=Infinity;
      if("subject" in t&&t.subject.kind==="boss"&&(t.kind==="cast"||t.kind==="channel")){
        rank=rank===0?-4:-2;
        for(const w of resolveTiming(rule,e).windows)distance=Math.min(distance,Math.abs(w.start-now));
      }
      return {rule,rank,distance,desc:who+" · "+desc,search:[linkTitle(rule),who,desc,item.group,"spell" in t?t.spell:""].join(" ").toLowerCase()};
    }).sort((a,b)=>a.rank-b.rank||a.distance-b.distance);
    function paint(){
      const words=search.value.toLowerCase().trim().split(/\s+/);
      list.replaceChildren();list.scrollTop=0;
      const matches=entries.filter(a=>words.every(w=>a.search.includes(w)));
      let next=0;
      function more(){
        const stop=Math.min(next+35,matches.length);
        for(;next<stop;next++){
          const item=matches[next],rule=end?linkEnd(base,item.rule):defaultLink(item.rule);
          const btn=action("",()=>configure(layer,rule,now,follow),"linkOption");
          const text=node("div");text.append(node("strong","",linkTitle(item.rule)),node("small","",item.desc));
          const {windows,reason}=resolveTiming(rule,e);
          const near=windows.find(w=>eventTime(rule,w)>=now)??windows.at(-1);
          const sample=node("small","linkSample",near?stamp(eventTime(rule,near)):"No match");
          sample.title=near?windows.length+(windows.length===1?" match":" matches")+" · "+timecode(eventTime(rule,near)):reason??"No matching event";
          btn.append(icon(item.rule),text,sample);
          btn.onpointerenter=btn.onfocus=()=>show(layer,rule,windows);
          list.append(btn);
        }
      }
      more();
      if(!matches.length)list.append(node("small","","No matching mechanics in this pull"));
      list.onscroll=()=>{if(list.scrollTop+list.clientHeight>=list.scrollHeight-60)more();};
      position(panel,anchor!);
    }
    search.oninput=()=>{reset();paint();};
    search.onkeydown=ev=>{if(ev.key==="Enter")list.querySelector("button")?.click();};
    paint();search.focus({preventScroll:true});
  }

  function bind(timeline:ReturnType<typeof encounterTimeline>,enter:(ch:Channel)=>void){
    events=linkEvents(root,e,timeline);
    timeline.links(ev=>{
      if(o.readOnly()||!(ev.target instanceof Element))return [];
      const hit=events!.source(ev.target,ev.clientX,ev.clientY);if(!hit)return [];
      const {channel,rule,at}=hit;
      function start(layer?:Layer){
        close();enter(channel);
        const target=layer??o.create(rule);if(!target)return;
        row(target)?.scrollIntoView({block:"nearest"});
        configure(target,rule,at);
      }
      const options:[string,()=>void][]=[["Create layer from event",()=>start()]];
      const available=o.layers().filter(l=>!l.locked);
      if(available.length)options.push(["Attach existing layer…",()=>{
        if(available.length===1){start(available[0]);return;}
        close();head("Attach "+linkTitle(rule));
        const list=node("div","linkList");
        for(const layer of available)list.append(action(layer.name,()=>start(layer)));
        panel.append(list);position(panel,hit.el);
      }]);
      return options;
    });
  }

  function candidate(p:PointerEvent){
    const el=document.elementFromPoint(p.clientX,p.clientY);
    return el&&events?.source(el,p.clientX,p.clientY);
  }
  function mount(layer:Layer,button:HTMLButtonElement,timing:HTMLButtonElement,windows:Window[]){
    const linked=portablePhase(layer.rule);
    button.classList.toggle("hasLink",linked);
    button.setAttribute("aria-label","Link "+layer.name+" to a mechanic");
    button.disabled=!!layer.locked||o.readOnly();
    button.onclick=ev=>{if(!ev.detail)picker(layer,layer.rule);};
    if(linked)timing.onclick=()=>configure(layer,layer.rule);
    button.onpointerdown=down=>{
      if(down.button)return;
      down.stopPropagation();down.preventDefault();button.focus({preventScroll:true});prepare(layer);
      const controller=new AbortController(),opts={signal:controller.signal};
      button.setPointerCapture(down.pointerId);
      let moving=false,last:HTMLElement|undefined;
      cancelDrag=()=>{
        cancelDrag=undefined;controller.abort();events?.aim(false);
        if(button.hasPointerCapture(down.pointerId))button.releasePointerCapture(down.pointerId);
        reset();
      };
      function move(p:PointerEvent){
        if(!moving&&Math.hypot(p.clientX-down.clientX,p.clientY-down.clientY)<4)return;
        if(!moving){moving=true;events?.aim(true);}
        const hit=candidate(p);
        if(hit){
          if(last!==hit.el||hit.el.tagName==="CANVAS")show(layer,hit.rule,resolveTiming(hit.rule,e).windows,p);
          else events?.wire(button,p.clientX,p.clientY);
        }else if(last)reset();
        if(!hit)events?.wire(button,p.clientX,p.clientY);
        last=hit?.el;
      }
      button.addEventListener("pointermove",move,opts);
      button.addEventListener("pointerup",p=>{
        move(p);const hit=moving&&candidate(p);
        cancelDrag?.();
        if(!moving)picker(layer,layer.rule);
        else if(hit)configure(layer,hit.rule,hit.at);
      },opts);
      button.addEventListener("lostpointercapture",()=>cancelDrag?.(),opts);
      window.addEventListener("keydown",key=>{
        if(key.key==="Escape"){key.stopImmediatePropagation();cancelDrag?.();}
      },{...opts,capture:true});
    };
    const host=row(layer)!;
    host.onpointerover=ev=>{
      if(!panel.hidden||cancelDrag||root.classList.contains("retiming"))return;
      const el=(ev.target as Element).closest<HTMLElement>(".linkButton,.timing,.ruleSpan");
      if(!el||!linked&&el!==button)return;
      if(linked)events?.light(layer.rule,el,undefined,windows);
      if(el===timing&&timing.querySelector("img"))return;
      tip.textContent=el===button?"Click to find a mechanic · Drag to a timeline event":layer.name+" · "+linkDescription(layer.rule,windows);
      tip.hidden=false;position(tip,el);
    };
    host.onpointerout=()=>{if(panel.hidden&&!cancelDrag){tip.hidden=true;events?.clear();}};
  }
  return {bind,close,mount,candidate,pick(layer:Layer){picker(layer,layer.rule);},
    edit(layer:Layer){configure(layer,layer.rule);},aim:(on:boolean)=>events?.aim(on)};
}
