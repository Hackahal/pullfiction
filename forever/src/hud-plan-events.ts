import {action,node} from "./hud-evidence-list.ts";
import {glyph} from "./hud-studio.ts";
import {gameIcon} from "./hud-unit.ts";
import {stamp,timecode} from "./hud-track.ts";
import {timingOptions} from "./hud-timing.ts";
import {planPopover} from "./hud-plan-popover.ts";
import {eventTime} from "./plan-layers.ts";
import {eventName,hideAt,offsetText,repeatText} from "./plan-link.ts";
import {byMechanic,nearestEvent,primaryEvent,eventOwners,fightEvents,groupEvents,observationKey,type FightEvent,type EventAim} from "./plan-events.ts";
import {linkPhase,portablePhase,type Phase} from "./plan-phases.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import {windowContains,type Evidence,type Rule,type Window as TimeWindow} from "./plan-timing.ts";
import type {Layer} from "./plan-document.ts";
import type {PlanArena} from "./plan-arena.ts";

type Options={
  catalog?:PlanArena["options"];e:Evidence;now:()=>number;layers:()=>Layer[];phases:()=>Phase[];
  resolved:Map<Layer,TimeWindow[]>;active:()=>Layer;aim:()=>EventAim|undefined;route:()=>boolean;
  choose:(event:FightEvent,layer?:Layer,all?:boolean,template?:Rule)=>void;whole:()=>void;
  open:()=>void;inspect:(l:Layer)=>void;cancel:()=>void;seek:(at:number)=>void;
  start:(key:"position"|"arrow"|"markers")=>void;
};
function title(event:FightEvent){
  const t=event.rule.trigger;
  return event.rule.phase??(t.kind==="health"?t.from+"% health":event.rule.title);
}
function kind(event:FightEvent){
  if(!event.rule.phase&&event.rule.trigger.kind==="buff")return "Aura";
  if(!event.rule.phase&&event.rule.trigger.kind==="debuff")return event.rule.trigger.subject.kind==="raid"?"Raid debuff":"Debuff";
  if(!event.rule.phase&&event.rule.trigger.kind==="release")return "Instant";
  const word=eventName(event.rule);
  return word[0].toUpperCase()+word.slice(1);
}
function describe(event:FightEvent){
  return kind(event)+(event.count>1&&event.number?" "+event.number+(event.number<=event.count?" of "+event.count:""):"")+
    (event.player?" · "+event.player:"");
}
function fullName(event:FightEvent){
  return [event.at!==undefined?timecode(event.at):"",title(event),describe(event),event.group].filter(Boolean).join(" · ");
}
function matches(event:FightEvent,words:string[]){
  const text=fullName(event).toLowerCase();
  return words.every(word=>text.includes(word));
}
function scopeText(e:FightEvent){
  return e.rule.phase?"Saved phase":e.count?"This "+eventName(e.rule):"Every "+eventName(e.rule);
}

export function planEvents(root:HTMLElement,signal:AbortSignal,o:Options){
  const room=!!o.catalog;
  const panel=node("div","eventView"),searchBar=node("div","eventSearch");
  const search=node("input");
  search.type="search";search.placeholder="Find a fight event";search.autocomplete="off";
  search.setAttribute("aria-label","Find a fight event");
  const reset=action("×",()=>{search.value="";paintList();search.focus();},"clearSearch");
  reset.setAttribute("aria-label","Clear event search");
  const expanded=new Set<string>();
  const matchesSearch=(event:FightEvent)=>!search.value||matches(event,search.value.toLowerCase().trim().split(/\s+/));
  const order=action("By time",()=>{
    const active=order.getAttribute("aria-pressed")==="true";
    order.setAttribute("aria-pressed",String(!active));lastTime=previousSecond=-1;time();paintList();list.scrollTop=0;
    const here=current??previousEvent;
    if(here)focusEvent(here);
  },"eventOrder");
  order.setAttribute("aria-pressed","false");order.hidden=room;
  order.prepend(glyph("clock"));order.title="Show individual events in timeline order";
  const list=node("div","fightEvents");
  list.setAttribute("aria-label","Fight events");list.setAttribute("role","list");
  const bottom=node("div","eventIntent");
  const whole=action("",()=>{current=undefined;o.whole();sync();},"wholeFight");
  whole.append(glyph("clock"),node("span","","Whole fight"),node("small",""));
  const hint=node("p","eventHelp","Pick an event, then draw on the arena.");
  const field=node("div","eventField");
  field.append(search,reset);searchBar.append(field,order);
  panel.append(searchBar,whole,list,bottom,hint);
  const popup=planPopover(root,signal);
  let timeline:ReturnType<typeof encounterTimeline>|undefined;
  const row=node("div","planEventRow"),rail=node("div","railTitle"),track=node("div","fightEventTrack");
  const focus=action("Fight events",()=>{
    if(o.aim())o.cancel();browsing=true;o.open();search.focus({preventScroll:true});search.select();
  });
  focus.prepend(glyph("link"));
  const all=action("Full fight",()=>timeline?.pull(),"allEvents");
  all.title="Zoom out to show the whole fight";all.setAttribute("aria-label","Show all fight events");
  rail.append(focus,all);row.append(rail,track);
  const transport=root.querySelector<HTMLElement>(".transport")!;
  if(!room)transport.querySelector(".timeRow")!.after(row);
  const rows=new Map<FightEvent,HTMLButtonElement>(),slots=new Map<HTMLButtonElement,FightEvent[]>();
  // A cast can have both shared instructions and an exception. Only an
  // explicit destination or a committed drawing changes this preference.
  const destinations=new Map<string,Layer>();
  function remember(event:FightEvent,layer:Layer){
    if(event.rule.trigger.kind!=="always")destinations.set(event.key,layer);
  }
  let events:FightEvent[]=[],owners=new Map<string,Layer[]>(),current:FightEvent|undefined;
  let catalog=o.catalog;
  let cacheKey:string|undefined,request=0,previousSecond=-1,previousEvent:FightEvent|undefined;
  let browsing=false,lastTime=-1;
  let attachedEvents:FightEvent[]=[];
  // Match a shared drawing by its real display interval. Lead times and tails
  // can differ from the default timing in the encounter catalog.
  function occurrenceAt(time:number,includeNearest=false){
    const layer=o.active(),windows=o.resolved.get(layer);
    if(!windows?.length||!attachedEvents.length)return;
    const visible=(w:TimeWindow)=>windowContains(w,time,o.e.scene.duration);
    // Between intervals, match the schedule's next appearance or its last
    // one once the encounter has moved past this mechanic.
    const span=windows.findLast(w=>visible(w)&&eventTime(layer.rule,w)<=time)??windows.find(visible)??
      (includeNearest?windows.find(w=>w.start>time)??windows.at(-1):undefined);
    if(!span)return;
    // Keep an explicit choice when two players are affected at the same time.
    if(current&&current.at===eventTime(layer.rule,span)&&attachedEvents.includes(current)&&
      windows.some(w=>visible(w)&&observationKey(layer.rule,w)===current?.observation))return current;
    const key=observationKey(layer.rule,span);
    return attachedEvents.find(e=>e.observation===key);
  }
  const enabled=()=>!!events.length&&!o.route();
  function icon(event:FightEvent){
    const t=event.rule.trigger;
    const image="spell" in t?gameIcon(o.e.stats.combat,t.spell):node("i","eventSymbol",t.kind==="health"?"%":"◆");
    image.setAttribute("aria-hidden","true");return image;
  }
  function navigate(event:FightEvent,layer?:Layer,all=false){
    const fromPopup=popup.visible;
    browsing=false;popup.close(false);o.open();
    current=event;
    const attached=owners.get(event.key);
    const chosen=layer??destinations.get(event.key)??attached?.find(l=>l.rule.occurrence&&l.visible&&!l.locked)??
      attached?.find(l=>l===o.active()&&l.visible&&!l.locked)??attached?.find(l=>l.visible&&!l.locked)??attached?.[0];
    if(!rows.has(event)){
      if(!matchesSearch(event))search.value="";
      paintList();
    }
    o.choose(event,chosen,all);
    sync();
    focusEvent(event);
    if(!list.clientHeight){
      const next=bottom.querySelector<HTMLButtonElement>(".eventScope [aria-pressed=true]")??
        bottom.querySelector<HTMLButtonElement>(".startTools button")??
        bottom.querySelector<HTMLButtonElement>(".eventSaved button:last-child")??
        bottom.querySelector<HTMLButtonElement>(".eventHeading button:last-child");
      next?.focus({preventScroll:true});
    }else if(fromPopup)rows.get(event)?.focus({preventScroll:true});
  }
  function eventButton(event:FightEvent,invoke:()=>void){
    const b=action("",invoke,"fightEvent");
    const header=node("span","eventText");
    const attached=owners.get(event.key);
    header.append(node("b","",title(event)),node("small","",describe(event)));
    if(event.at!==undefined)b.append(node("span","eventTime",stamp(event.at)));
    b.append(icon(event),header);
    if(attached?.length){
      const planned=node("span","eventPlanned",attached.length>1?String(attached.length):"✓");
      planned.title=attached.map(l=>l.name).join(" · ");b.append(planned);
    }else b.append(node("span","eventAdd","+"));
    b.setAttribute("aria-label",fullName(event)+(attached?.length?" · Planned":" · Plan this event"));
    b.title=fullName(event);
    return b;
  }
  function paintList(){
    const pos=list.scrollTop,previous=new Set(expanded);
    list.replaceChildren();rows.clear();
    const q=search.value.toLowerCase().trim(),words=q.split(/\s+/);
    reset.hidden=!q;whole.hidden=!!q;
    const result=q?events.filter(event=>matches(event,words)):events;
    const byTime=order.getAttribute("aria-pressed")==="true";
    const groups=byTime?result.map(e=>[e]):byMechanic(result);
    let moreSection=false;
    for(const group of groups){
      const event=group[0],source=event.source;
      if(!byTime&&!primaryEvent(event)&&!moreSection){
        moreSection=true;
        if(!q&&list.childElementCount)list.append(node("div","eventSection","Other fight events"));
      }
      const holder=node("div","mechanic");
      holder.setAttribute("role","listitem");
      if(byTime||room){
        const b=eventButton(event,()=>navigate(event));
        rows.set(event,b);holder.append(b);list.append(holder);continue;
      }
      const body=node("div","mechanicHead");
      const nearest=()=>nearestEvent(group,o.now());
      const choose=action("",()=>navigate(nearest()),"mechanicName");
      const text=node("span","eventText");
      const name=node("b","",title(event)),what=kind(event);
      text.append(name,node("small","",what+(group.length>1?" × "+group.length:"")));
      choose.append(icon(event),text);
      choose.title=title(event)+" · "+event.group+" · Jump to the nearest "+eventName(event.rule);
      body.append(choose);
      const times=node("div","castTimes");
      const few=group.length<=3;
      const at=Math.max(0,Math.min(group.indexOf(current&&group.includes(current)?current:nearest()),group.length-2));
      const open=previous.has(source);
      const visible=few||open?group:group.slice(at,at+2);
      for(const item of visible){
        const b=action(stamp(item.at!),()=>navigate(item),"castTime");
        const attached=owners.get(item.key);
        b.title=fullName(item)+(attached?.length?" · "+attached.map(l=>l.name).join(", "):"");
        b.setAttribute("aria-label",fullName(item)+(attached?.length?" · Planned":" · Plan this event"));
        if(attached?.length)b.classList.add("planned");
        rows.set(item,b);times.append(b);
      }
      if(!few){
        const toggle=action(open?"Less":"+"+(group.length-2),()=>{
          if(open)expanded.delete(source);else expanded.add(source);
          paintList();
          const replacement=rows.get(group[at])?.closest(".mechanic");
          replacement?.querySelector<HTMLButtonElement>(".expandCasts")?.focus({preventScroll:true});
          replacement?.scrollIntoView({block:"nearest"});
        },"expandCasts");
        toggle.setAttribute("aria-expanded",String(open));toggle.title=open?"Collapse times":"Show all "+group.length+" times";
        toggle.setAttribute("aria-label",toggle.title+" · "+title(event));times.append(toggle);
      }
      if(open){holder.classList.add("expanded");holder.append(body,times);}
      else{body.append(times);holder.append(body);}
      list.append(holder);
    }
    if(!result.length)list.append(node("p","eventEmpty",room?"No matching mechanics. Try a boss ability.":"No matching events. Try a spell name or a time."));
    highlight();list.scrollTop=pos;
  }
  function focusEvent(event:FightEvent){
    const row=rows.get(event);
    if(!row)return;
    const bounds=list.getBoundingClientRect();
    if(!bounds.height)return;
    const item=row.closest(".mechanic")?.getBoundingClientRect();
    const r=item&&item.height<=bounds.height?item:row.getBoundingClientRect();
    if(r.top<bounds.top+5||r.bottom>bounds.bottom-5)list.scrollTop+=r.top-bounds.top-(bounds.height-r.height)/2;
  }
  search.oninput=()=>{paintList();list.scrollTop=0;};
  search.onkeydown=ev=>{
    if(ev.key==="Escape"&&search.value){
      ev.preventDefault();ev.stopPropagation();search.value="";paintList();return;
    }
    const first=list.querySelector("button");
    if(ev.key==="Enter"&&first){ev.preventDefault();first.click();if(current&&list.clientHeight)rows.get(current)?.focus({preventScroll:true});}
    if(ev.key==="ArrowDown"&&first){ev.preventDefault();first.focus();}
  };
  list.onkeydown=ev=>{
    if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(ev.key))return;
    ev.preventDefault();ev.stopPropagation();
    const button=ev.target as HTMLElement,parent=button.closest(".mechanic");
    if(!parent)return;
    const down=ev.key==="ArrowDown",up=ev.key==="ArrowUp";
    if(!down&&!up){
      const queue=Array.from(parent.querySelectorAll("button"));
      queue[queue.indexOf(button as HTMLButtonElement)+(ev.key==="ArrowLeft"?-1:1)]?.focus();return;
    }
    let sibling=down?parent.nextElementSibling:parent.previousElementSibling;
    if(sibling?.classList.contains("eventSection"))sibling=down?sibling.nextElementSibling:sibling.previousElementSibling;
    if(sibling)sibling.querySelector("button")?.focus();
    else if(up)search.focus();
  };
  function time(){
    if(!enabled()||room||lastTime===o.now())return;
    lastTime=o.now();
    if(!o.aim()&&attachedEvents.length>1){
      const here=occurrenceAt(lastTime,true);
      if(here&&here!==current){
        current=here;
        if(!rows.has(here)&&matchesSearch(here))paintList();
        highlight();details();layout();
      }
    }
    if(previousSecond===Math.floor(lastTime/1000))return;
    previousSecond=Math.floor(lastTime/1000);
    const upcoming=(e:FightEvent)=>e.at!==undefined&&e.at>=lastTime;
    const nearest=order.getAttribute("aria-pressed")!=="true"&&events.find(e=>primaryEvent(e)&&upcoming(e))||events.find(upcoming);
    if(previousEvent!==nearest){
      if(previousEvent)rows.get(previousEvent)?.classList.remove("upcoming");
      previousEvent=nearest;
      if(nearest)rows.get(nearest)?.classList.add("upcoming");
    }
  }
  let traced:Layer|undefined;
  function trace(layer:Layer|undefined){
    traced=layer;
    const linked=(event:FightEvent)=>!!layer&&!!owners.get(event.key)?.includes(layer);
    for(const [button,group] of slots)button.classList.toggle("inkHover",group.some(linked));
    for(const [event,btn] of rows)btn.classList.toggle("inkHover",linked(event));
  }
  function highlight(){
    for(const [event,btn] of rows){
      btn.setAttribute("aria-pressed",String(event===current));
      btn.classList.toggle("upcoming",event===previousEvent);
    }
    for(const [btn,group] of slots)btn.setAttribute("aria-pressed",String(!!current&&group.includes(current)));
    whole.setAttribute("aria-pressed",String((o.aim()?.layer??o.active()).rule.trigger.kind==="always"));
    if(traced)trace(traced);
  }
  function markButtons(){
    const tools=node("div","startTools");
    for(const [key,label] of [["position","Position"],["arrow","Arrow"],["markers","Marker"]] as const){
      const b=action(label,()=>o.start(key));b.prepend(glyph(key));tools.append(b);
    }
    return tools;
  }
  let identity="";
  function details(){
    const aim=o.aim(),event=browsing&&!aim?undefined:current;
    const layer=aim?.layer??o.active();
    const next=JSON.stringify([event?.key,aim?.all,aim?.error,o.layers().indexOf(layer),layer.name,layer.marks.length,layer.visible,layer.locked,layer.rule]);
    if(next===identity)return;
    identity=next;bottom.replaceChildren();
    bottom.hidden=!event;
    hint.hidden=!!event;
    panel.classList.toggle("hasIntent",!!event);
    if(!event)return;
    const attached=owners.get(event.key)??[];
    const heading=node("div","eventHeading");
    const close=action("×",()=>{
      browsing=true;
      if(aim)o.cancel();
      sync();focusEvent(event);
      (rows.get(event)??search).focus({preventScroll:true});
    });
    close.title="Back to fight events";close.setAttribute("aria-label",close.title);
    const name=node("b","",[title(event),event.player].filter(Boolean).join(" · "));
    name.title=fullName(event);
    heading.append(icon(event),name,node("span","push"));
    if(event.at!==undefined){
      const at=event.at;
      const jump=action("◆ "+stamp(at),()=>o.seek(at),"goEvent");
      jump.setAttribute("aria-label","Jump to "+title(event)+" at "+timecode(at));
      jump.title=jump.getAttribute("aria-label")!;heading.append(jump);
    }
    heading.append(close);bottom.append(heading);
    if(aim?.error){
      bottom.append(node("p","scheduleHint",aim.error));return;
    }
    const scope=event.number!==undefined&&!event.rule.phase;
    const single=!!layer.rule.occurrence,shared=scope&&!single&&!layer.rule.everyOther;
    const what=eventName(event.rule);
    const repeated=layer.rule.until?"Every match":event.count>1?"All "+event.count+" "+what+"s":"Every "+what;
    if(scope){
      const mode=node("div","scheduleModes eventScope");
      mode.setAttribute("role","group");mode.setAttribute("aria-label","Where new drawings appear");
      const chooseScope=(all:boolean)=>{
        if(all===shared&&!layer.rule.everyOther)return;
        const saved=attached.find(l=>!l.rule.everyOther&&!!l.rule.occurrence!==all);
        o.choose(event,saved,all,layer.rule);
        bottom.querySelector<HTMLButtonElement>(".eventScope [aria-pressed=true]")?.focus({preventScroll:true});
      };
      const one=action(scopeText(event)+" only",()=>chooseScope(false));
      const every=action(repeated,()=>chooseScope(true));
      one.setAttribute("aria-pressed",String(single));
      every.setAttribute("aria-pressed",String(shared));
      mode.onkeydown=ev=>{
        if(ev.key!=="ArrowLeft"&&ev.key!=="ArrowRight")return;
        ev.stopPropagation();ev.preventDefault();
        (ev.key==="ArrowLeft"?one:every).focus();
      };
      mode.append(one,every);bottom.append(mode);
    }
    const when=node("div","eventSpan");
    const span=(aim?.windows??o.resolved.get(layer))?.find(w=>observationKey(layer.rule,w)===event.observation);
    if(span){
      const {start,end}=span;
      const jump=action(stamp(start)+" – "+stamp(end),()=>o.seek(start));
      jump.title="Jump to the start of the drawing · "+timecode(start);when.append(jump);
    }
    const until=hideAt(layer.rule);
    const end=layer.rule.tail?offsetText(layer.rule.tail,until.toLowerCase()):until;
    const message=layer.rule.everyOther?repeatText(layer.rule):!aim&&shared?"Drawing edits affect "+repeated.toLowerCase():
      offsetText(-(layer.rule.lead??0),eventName(layer.rule))+" → "+end;
    when.append(node("span","",message));
    if(!aim&&shared)when.classList.add("sharedScope");
    bottom.append(when);
    if(!aim){
      const group=node("div","owners");
      for(const saved of attached){
        const line=node("div","eventSaved");
        line.dataset.layer=String(o.layers().indexOf(saved)+1);
        const choose=action("",()=>{o.choose(event,saved);sync();});
        choose.append(node("b","layerIndex",line.dataset.layer),node("span","",saved.name));
        choose.setAttribute("aria-pressed",String(layer===saved));
        choose.title=saved.name+" · "+repeatText(saved.rule);
        const inspect=action("Edit layer",()=>o.inspect(saved));
        line.append(choose,inspect);group.append(line);
      }
      bottom.append(group);
    }else if(attached.length)bottom.append(node("p","separateLayer","Your next drawing starts a separate layer."));
    if(layer.visible&&!layer.locked)bottom.append(markButtons());
    else bottom.append(node("p","scheduleHint",layer.locked?"Unlock this layer to draw.":"Show this layer to draw."));
  }
  function sync(){
    if(!enabled())return;
    attachedEvents=events.filter(e=>owners.get(e.key)?.includes(o.active()));
    if(o.aim())current=o.aim()?.event.rule.trigger.kind==="always"?undefined:o.aim()?.event;
    else if(!current||!owners.get(current.key)?.includes(o.active())){
      current=occurrenceAt(o.now(),true)??attachedEvents[0];
      if(current&&!rows.has(current)&&matchesSearch(current))paintList();
    }
    highlight();details();time();layout();
  }
  function draw(){
    request=0;
    if(!timeline||!track.clientWidth||!enabled())return;
    const visible=events.filter(e=>primaryEvent(e)||e===current||owners.has(e.key)||e.rule.trigger.kind==="add"||e.rule.trigger.kind==="marker");
    const groups=groupEvents(visible.length?visible:events,timeline.x,track.clientWidth,26);
    const previous=document.activeElement,focused=slots.get(previous as HTMLButtonElement)?.[0];
    const openCluster=slots.get(popup.trigger as HTMLButtonElement);
    slots.clear();track.replaceChildren();
    const aim=o.aim();
    if(aim){
      for(const {start,end} of aim.windows){
        if(!current)break;
        const span=node("i","intentSpan");
        span.style.left=timeline.x(start)+"px";
        span.style.width=Math.max(2,timeline.x(end)-timeline.x(start))+"px";
        track.append(span);
      }
    }
    for(const {x,events:cluster} of groups){
      const on=!!current&&cluster.includes(current);
      const event=on?current!:cluster.find(e=>owners.has(e.key)&&"spell" in e.rule.trigger)??
        cluster.find(e=>primaryEvent(e))??cluster.find(e=>owners.has(e.key))??cluster[0];
      const b=action("",()=>{
        if(cluster.length===1){navigate(event);return;}
        const menu=node("div","eventChoices");
        for(const candidate of cluster)menu.append(eventButton(candidate,()=>navigate(candidate)));
        popup.open(b,"Choose a fight event",[menu],"events");
      },"fightPoint");
      b.style.left=x+"px";
      b.classList.toggle("planned",cluster.some(e=>owners.has(e.key)));
      b.setAttribute("aria-pressed",String(on));
      b.title=cluster.map(fullName).join("\n");
      b.setAttribute("aria-label",cluster.length>1?cluster.length+" events near "+stamp(cluster[0].at!)+" · Choose an event":fullName(event));
      b.append(icon(event));
      if(cluster.length>1)b.append(node("b","",String(cluster.length)));
      track.append(b);slots.set(b,cluster);
      if(focused&&cluster.includes(focused))b.focus({preventScroll:true});
      if(openCluster?.length===cluster.length&&cluster.every((e,i)=>e===openCluster[i]))popup.reanchor(b);
    }
    // The old menu is stale if zooming split or removed its cluster.
    if(popup.trigger&&!popup.trigger.isConnected){
      popup.close(false);focus.focus({preventScroll:true});
    }
    if(traced)trace(traced);
  }
  function layout(){
    if(!room&&!request&&timeline&&!row.hidden)request=requestAnimationFrame(draw);
  }
  const resize=new ResizeObserver(entries=>{
    for(const entry of entries){
      if(entry.target===track)layout();
      else if(current&&!browsing&&!panel.hidden)focusEvent(current);
    }
  });
  resize.observe(list);
  if(!room)resize.observe(track);
  signal.addEventListener("abort",()=>{resize.disconnect();cancelAnimationFrame(request);},{once:true});
  function render(active:boolean){
    row.hidden=true;traced=undefined;
    if(!active||o.route()){popup.close(false);return false;}
    const linked=o.layers().map(layer=>layer.rule).filter(rule=>!rule.phase&&portablePhase(rule));
    const key=JSON.stringify([o.phases(),linked.map(r=>[r.title,r.trigger,r.phase])]);
    if(cacheKey!==key){
      cacheKey=key;lastTime=previousSecond=-1;
      // The recording stays fixed while layers change. Scan its auras only once.
      catalog??=timingOptions(o.e,[],true);
      const phases=o.phases().map(p=>({rule:linkPhase(p),group:"Saved phases"}));
      events=fightEvents([...phases,...catalog],room?undefined:o.e,linked);
      if(current)current=events.find(e=>e.key===current?.key);
    }
    if(!enabled())return false;
    row.hidden=room;
    const before=document.activeElement;
    const focused=[...rows].find(([,b])=>b===before)?.[0];
    owners=eventOwners(events,o.layers(),o.resolved);
    for(const [key,layer] of destinations)if(!owners.get(key)?.includes(layer))destinations.delete(key);
    identity="";paintList();sync();
    if(focused)rows.get(focused)?.focus({preventScroll:true});
    return true;
  }
  function open(browse=false){
    // Opening the event list should never strand the user in the details
    // of an old cast, particularly when the compact layout hides search.
    browsing=browse&&!o.aim()&&(room||!occurrenceAt(o.now()));
    if(browse&&search.value&&(!current||!matchesSearch(current))){
      search.value="";paintList();
    }
    o.open();sync();
    if(browse&&!o.aim()&&!list.clientHeight){browsing=true;sync();}
    const nearest=current??previousEvent;
    if(nearest)focusEvent(nearest);
  }
  row.hidden=true;
  return {panel,render,sync,time,open,trace,remember,targeting:()=>!panel.hidden&&!browsing&&!!current,close(){popup.close(false);row.hidden=true;},bind(bar:NonNullable<typeof timeline>){
    timeline=bar;bar.onChange(layout);layout();
  }};
}
