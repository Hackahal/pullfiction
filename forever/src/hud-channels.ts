import {timelinePicker,type TrackChoice} from "./timeline-picker.ts";
import type {bossBands} from "./hud-health.ts";
import type {Hostile} from "./hud-hostiles.ts";
import type {HudData} from "./hud-data.ts";
import {gameIcon} from "./hud-unit.ts";
import type {Engagement} from "./engagements.ts";

import {raidMark} from "./hud-markers.ts";
import {subjectMenu} from "./hud-track-focus.ts";

export type EventMarks={phase?:import("./plan-timing.ts").Rule;reason?:string;marker?:number;key:string;title:string;subtitle:string;description:string;
  condition?:{spell?:number;text:string};
  recovery?:{icon?:number;player:string;windows:[start:number,end:number,estimate:number][]};
  filteredAuras?:{runs:import("./hud-combat.ts").Aura[];source?:string};
  items:{open?:boolean;cut?:boolean;t:number;end:number;name:string;note:string;marker?:number;spell?:number;record?:number;delta?:number}[]};
export type Channel={mode:"forms"|"boss"|"trash"|"death"|"cast"|"channel"|"buff"|"debuff"|"health"|"event";actor?:number;spell?:number;enemy?:string;pull?:number;marks?:EventMarks;expanded?:boolean;parent?:string};
export function trackBosses(stats:HudData){
  const bosses=new Map(stats.bosses.map(b=>[b.id,b]));
  // An enemy can have casts and no recorded health samples.
  for(const enemy of stats.enemies??[])if(enemy.boss&&!bosses.has(enemy.id))bosses.set(enemy.id,enemy);
  return [...bosses.values()];
}
export function encounterTrack(ch:Channel,stats?:HudData){
  if(ch.mode==="boss"||ch.mode==="trash"||ch.mode==="death"||ch.marks?.phase)return true;
  return !!stats&&!!ch.actor&&ch.mode!=="event"&&trackBosses(stats).some(b=>b.id===ch.actor);
}
export const keyFor=(ch:Channel)=>ch.marks?.key??((ch.parent?"child/":"")+[ch.mode,ch.actor,ch.spell].join("/")+(ch.enemy?"/"+ch.enemy:""));
export function lifetimeTrack(enemy:Hostile):Channel{
  return {mode:enemy.boss?"boss":"trash",actor:enemy.id,enemy:enemy.name};
}
export function trackLives(ch:Channel,lives:Engagement[],fight:number,enemies:readonly Hostile[]=[]){
  if(ch.actor){
    const who=enemies.find(e=>e.id===ch.actor);
    return lives.filter(m=>m.fight===fight&&m.id===who?.actor&&m.instance===who.instance);
  }
  return ch.enemy?lives.filter(m=>m.name===ch.enemy):lives;
}
export function enemyOptions(lives:Engagement[],fight:number){
  const types=new Map<string,{ch:Channel;count:number;here:number}>();
  for(const m of lives){
    const ch:Channel={mode:m.boss?"boss":"trash",enemy:m.name};
    const key=keyFor(ch);
    const entry=types.get(key)??{ch,count:0,here:0};
    entry.count++;if(m.fight===fight)entry.here++;
    types.set(key,entry);
  }
  return [...types.values()].sort((a,b)=>Number(!!b.here)-Number(!!a.here)||
    Number(b.ch.mode==="boss")-Number(a.ch.mode==="boss")||a.ch.enemy!.localeCompare(b.ch.enemy!));
}
const titles={forms:"Forms",boss:"Bosses",trash:"Trash & adds",death:"Deaths",cast:"Casts",channel:"Channels",buff:"Buffs",debuff:"Debuffs",health:"Health",event:"Events"};

export function channelOptions(stats:HudData,actor:number){
  const unit=stats.combat.units[actor];
  const options=new Map<string,Channel>();
  const add=(ch:Channel)=>options.set(keyFor(ch),ch);
  if(unit){
    for(const {spell,harmful} of unit.auras)add({actor,spell,mode:harmful?"debuff":"buff"});
    for(const {spell} of unit.casts)add({actor,spell,mode:"cast"});
    for(const {spell} of unit.channels??[])add({actor,spell,mode:"channel"});
    for(const [,spell] of unit.releases)if(spell!==1)add({actor,spell,mode:"cast"});
  }
  return [...options.values()];
}

// Keep expansion separate from explicitly added tracks. Collapsing a
// category must never remove a spell the user added on its own.
export function trackGroups(stats:HudData,enemies:ReturnType<typeof enemyOptions>){
  const groups=new Map<string,Channel[]>();
  const add=(parent:Channel,ch:Channel)=>{
    const key=keyFor(parent),items=groups.get(key)??[];
    items.push(ch);
    groups.set(key,items);
  };
  for(const {ch} of enemies)add({mode:ch.mode},ch);
  for(const {id} of trackBosses(stats)){
    const options=channelOptions(stats,id);
    const name=(ch:Channel)=>stats.combat.spells[ch.spell!]?.name??"";
    options.sort((a,b)=>name(a).localeCompare(name(b)));
    for(const ch of options)add({mode:ch.mode,actor:id},ch);
  }
  return groups;
}

export function expandedTracks(active:Channel[],groups:Map<string,Channel[]>,inView?:Set<string>){
  const direct=new Set(active.map(keyFor));
  const rows:Channel[]=[];
  for(const parent of active){
    rows.push(parent);
    if(!parent.expanded)continue;
    const key=keyFor(parent);
    for(const child of groups.get(key)??[]){
      if(direct.has(keyFor(child)))continue;
      if(child.enemy&&inView&&!inView.has(keyFor(child)))continue;
      rows.push({...child,parent:key});
    }
  }
  return rows;
}

// Session choices may outlive the pull. Never reuse their old time windows.
export function replacePhaseRows(rows:Channel[],available:Channel[]){
  const byKey=new Map(available.map(ch=>[keyFor(ch),ch]));
  return rows.flatMap(ch=>ch.marks?.phase?byKey.get(keyFor(ch))??[]:ch);
}

export function channelMenu(root:HTMLElement,stats:HudData,forms:Map<number,ReturnType<typeof bossBands>>,signal:AbortSignal,selection:()=>number,
  change:(added?:Channel)=>void,enemies:ReturnType<typeof enemyOptions>,markers:Channel[]=[],pins?:HTMLElement){
  const surface=pins??root;
  const trigger=surface.querySelector<HTMLButtonElement>(".reference")!;
  const stack=surface.querySelector<HTMLElement>(".tracks")!;
  let picker:ReturnType<typeof timelinePicker>|undefined;
  const menu=document.createElement("section");menu.className="trackMenu smoke";menu.hidden=true;
  root.append(menu);
  signal.addEventListener("abort",()=>menu.remove(),{once:true});
  const bosses=trackBosses(stats);
  if(!pins)menu.classList.add("encounterPicker");
  let openPins:((actor:number)=>void)|undefined,refreshPins:(()=>void)|undefined;
  const c=stats.combat;
  let active:Channel[]=[],solo="",phases:Channel[]=[],filterPhase=false;
  const heights=new Map<string,number>();
  let priorScroll=0;
  const groups=pins?new Map<string,Channel[]>():trackGroups(stats,enemies);
  const muted=new Set<string>();
  const roots=()=>active.filter(a=>solo?keyFor(a)===solo:!muted.has(keyFor(a)));
  const context=document.createElement("div");
  context.className="trackContext smoke";context.hidden=true;root.append(context);
  const dismissContext=()=>{context.hidden=true;context.replaceChildren();};
  signal.addEventListener("abort",()=>context.remove(),{once:true});
  window.addEventListener("pointerdown",e=>{if(!context.hidden&&!context.contains(e.target as Node))dismissContext();},{signal,capture:true});
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!context.hidden){e.stopImmediatePropagation();dismissContext();}
  },{signal,capture:true});
  let rows:Channel[]=[],inView:Set<string>|undefined;
  const expandedScope=new Map<string,Set<string>>();
  function rebuild(){rows=expandedTracks(roots(),groups,inView);}
  const visible=()=>rows;
  const shown=(ch:Channel)=>visible().some(a=>keyFor(a)===keyFor(ch));
  const has=(ch:Channel)=>active.some(a=>keyFor(a)===keyFor(ch));
  const spellName=(spell:number)=>c.spells[spell]?.name??"Spell "+spell;
  const title=(ch:Channel)=>ch.marks?ch.marks.description:ch.enemy?ch.enemy+" · "+(ch.actor?"Lifetime":titles[ch.mode]):
    (ch.spell?spellName(ch.spell)+" "+titles[ch.mode]:titles[ch.mode])+(ch.actor?" · "+c.names[ch.actor]:"");
  function sync(){
    rebuild();
    trigger.textContent=solo?"Solo  ·  "+active.length+"  ▾":"＋ Add track";
    if(!pins&&muted.size)trigger.textContent+=" · "+muted.size+" hidden";
    picker?.sync();
    trigger.setAttribute("aria-expanded",String(!menu.hidden));
    const clear=menu.querySelector<HTMLButtonElement>(".clearTracks");
    if(clear)clear.disabled=!active.length;
    const keys=new Set(active.map(keyFor));
    for(const el of menu.querySelectorAll<HTMLButtonElement>("button[data-track]"))
      el.setAttribute("aria-pressed",String(keys.has(el.dataset.track!)));
  }
  function toggle(ch:Channel){
    solo="";
    muted.delete(keyFor(ch));
    const remove=has(ch);
    if(remove)active=active.filter(a=>keyFor(a)!==keyFor(ch));
    else active=[...active,ch];
    sync();change(remove?undefined:ch);
  }
  function align(){
    if(menu.hidden)return;
    const r=trigger.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,r.left))+"px";
    menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,
      r.top>menu.offsetHeight+12?r.top-menu.offsetHeight-6:r.bottom+6))+"px";
  }
  const focus=subjectMenu(root,signal,stats,enemies,(current,next)=>
    keyFor(current)===keyFor(next)?"active":has(next)?"elsewhere":"free",(current,next)=>{
    const key=keyFor(current),replacement=keyFor(next);
    if(!has(current)||has(next))return;
    active=active.map(row=>keyFor(row)===key?next:row);
    const height=heights.get(key);
    if(height!==undefined)heights.set(replacement,height);
    if(solo===key)solo=replacement;
    sync();change(next);
    trackRow(next)?.querySelector<HTMLButtonElement>(".narrowTrack")?.focus({preventScroll:true});
  });
  function close(){focus.close();menu.hidden=true;sync();}
  if(pins){
    menu.innerHTML=`
      <div class="trackHead"><b>Pinned tracks</b><button class="clearTracks">Clear all</button><button class="done">Done</button></div>
      <div class="unitTracks filters"><button class="byUnit">Unit &amp; spells</button><button class="byMarker" hidden>Markers</button><button class="byPhase" hidden>Phases</button></div>
      <select aria-label="Track unit"></select>
      <div class="unitTracks categories"></div>
      <input type="search" aria-label="Find a spell" placeholder="Find a spell…" autocomplete="off">
      <div class="spellTracks"></div>`;
    const btn=(name:string)=>menu.querySelector<HTMLButtonElement>("."+name)!;
    const unit=menu.querySelector("select")!,search=menu.querySelector("input")!;
    const spells=menu.querySelector<HTMLElement>(".spellTracks")!;
    const actors=[...stats.bosses,...stats.actors.slice().sort((a,b)=>a.name.localeCompare(b.name)),
      ...(stats.enemies??[]).filter(e=>!stats.bosses.some(b=>b.id===e.id))];
    for(const a of actors)unit.add(new Option(a.name,String(a.id)));
    function option(ch:Channel){
      const b=document.createElement("button");
      b.dataset.track=keyFor(ch);b.onclick=()=>toggle(ch);
      if(ch.marks?.phase){
        const name=document.createElement("span"),sub=document.createElement("small");
        if(ch.spell){const img=gameIcon(c,ch.spell);img.setAttribute("aria-hidden","true");b.append(img);}
        if(ch.marks.marker!==undefined)b.append(raidMark(ch.marks.marker));
        name.textContent=ch.marks.title;sub.textContent=ch.marks.items.length?ch.marks.items.length+"×":"No match";
        b.title=ch.marks.description+(ch.marks.reason?" · "+ch.marks.reason:"");b.append(name,sub);
      }else if(ch.marks?.marker!==undefined){
        const name=document.createElement("span"),sub=document.createElement("small");
        name.textContent=ch.marks.title;sub.textContent=ch.marks.items.some(m=>m.end>m.t)?"World marker":"Clear only";
        b.title=ch.marks.description;b.append(raidMark(ch.marks.marker),name,sub);
      }else if(ch.enemy&&ch.actor){b.textContent="Lifetime";b.title=title(ch);}
      else if(ch.enemy){
        const name=document.createElement("span");name.textContent=ch.enemy;b.append(name);b.title=title(ch);
      }else if(ch.spell){
        const name=document.createElement("span"),kind=document.createElement("small");
        name.textContent=spellName(ch.spell);kind.textContent=titles[ch.mode];
        const icon=gameIcon(c,ch.spell);icon.setAttribute("aria-hidden","true");b.append(icon,name,kind);b.title=title(ch)+" · "+ch.spell;
      }else if(ch.mode==="forms"&&filterPhase){
        b.textContent=(c.names[ch.actor!]??"Boss")+" · Forms";
      }else if(ch.mode==="death"&&ch.actor){
        b.textContent="Their deaths";b.title=title(ch);b.setAttribute("aria-label",b.title);
      }else b.textContent=titles[ch.mode];
      return b;
    }
    function list(){
      const actor=Number(unit.value),query=search.value.trim().toLowerCase();
      if(filterMarkers||filterPhase){
        const found=(filterPhase?phases:markers).filter(ch=>title(ch).toLowerCase().includes(query));
        spells.replaceChildren(...found.map(option));spells.scrollTop=0;
        if(!found.length)spells.textContent=!filterPhase?"No matching marker in this pull":query?"No matching phase":
          "No saved phases or form changes in this pull. Use Name phase in a plan layer’s timing menu to add one.";
        sync();return;
      }
      const choices=channelOptions(stats,actor).filter(ch=>
        (spellName(ch.spell!)+" "+titles[ch.mode]+" "+ch.spell).toLowerCase().includes(query));
      choices.sort((a,b)=>spellName(a.spell!).localeCompare(spellName(b.spell!)));
      spells.replaceChildren(...choices.map(option));spells.scrollTop=0;
      if(!choices.length)spells.textContent="No matching spells in this pull";
      sync();
    }
    function person(){
      const actor=Number(unit.value);
      const modes:Channel["mode"][]=["cast","buff","debuff","health"];
      if(c.units[actor]?.channels?.length)modes.splice(1,0,"channel");
      if(forms.get(actor)?.length)modes.push("forms");
      const items=modes.map(mode=>option({mode,actor}));
      menu.querySelector(".categories")!.replaceChildren(...items);
      search.value="";list();
    }
    let filterMarkers=false;
    btn("byMarker").hidden=!markers.length;
    btn("byMarker").onclick=()=>filter(true);
    btn("byPhase").onclick=()=>filter(false,true);
    function filter(world=false,phase=false){
      filterPhase=phase;
      btn("byPhase").setAttribute("aria-pressed",String(phase));
      filterMarkers=world;
      btn("byMarker").setAttribute("aria-pressed",String(world));
      unit.hidden=menu.querySelector<HTMLElement>(".categories")!.hidden=world||phase;
      btn("byUnit").setAttribute("aria-pressed",String(!world&&!phase));
      search.placeholder=phase?"Find a phase…":world?"Find a world marker…":"Find a spell…";
      search.setAttribute("aria-label",phase?"Find a phase":world?"Find a world marker":"Find a spell");
      person();
    }
    btn("byUnit").onclick=()=>filter();
    unit.onchange=person;search.oninput=list;

    btn("done").onclick=close;
    btn("clearTracks").onclick=()=>{solo="";active=[];sync();change();};
    openPins=actor=>{
      unit.value=String(actor||actors[0]?.id);
      menu.hidden=false;filter();align();
    };
    refreshPins=()=>{
      btn("byPhase").hidden=!phases.length;
      if(!menu.hidden&&filterPhase)filter(false,!!phases.length);
    };
  }
  function openTracks(actor=0){
    const choices=(group:string,items:Channel[]):TrackChoice[]=>items.map(ch=>({
      ch,group,name:ch.marks?.title??ch.enemy??(ch.spell?spellName(ch.spell):titles[ch.mode]),
      note:ch.spell?titles[ch.mode]:undefined
    }));
    const common=choices("Common tracks",[{mode:"boss"},{mode:"trash"},{mode:"death"}]);
    const sections=bosses.map(b=>{
      const all=channelOptions(stats,b.id);
      const types=new Set(all.map(ch=>ch.mode));
      const modes:Channel["mode"][]=["cast","channel","buff","debuff"];
      const basic:Channel[]=modes.filter(mode=>types.has(mode)).map(mode=>({mode,actor:b.id}));
      if(b.hp.length)basic.push({mode:"health",actor:b.id});
      if(forms.get(b.id)?.length)basic.push({mode:"forms",actor:b.id});
      const items=choices(b.name,basic);
      for(const row of items)if(types.has(row.ch.mode))row.name="All "+row.name.toLowerCase();
      for(const mode of modes){
        const byName=all.filter(ch=>ch.mode===mode).sort((a,b)=>spellName(a.spell!).localeCompare(spellName(b.spell!)));
        for(const row of choices(b.name+" · "+titles[mode],byName))items.push({...row,note:undefined});
      }
      return {actor:b.id,name:b.name,items,hint:all.length+" abilities"};
    });
    const enemyRows=enemies.map(({ch,count,here})=>({ch,name:ch.enemy!,group:here?"In this pull":"Other enemies",
      note:here?here+" in pull":count+" in log"}));
    const exact=stats.enemies?.find(e=>e.id===actor);
    if(exact&&!exact.boss)enemyRows.unshift({ch:lifetimeTrack(exact),name:exact.name,group:"Selected enemy",note:"This instance"});
    const more=[{name:"Individual enemies",items:enemyRows,actor:exact&&!exact.boss?actor:undefined},{name:"Phases",items:choices("Phases",phases)},
      {name:"World markers",items:choices("World markers",markers)}];
    const hidden=active.filter(ch=>muted.has(keyFor(ch))).map(ch=>({ch,name:title(ch),group:"Hidden tracks"}));
    picker=timelinePicker({menu,stats,common:[...common,...hidden.filter(item=>!common.some(row=>keyFor(row.ch)===keyFor(item.ch)))],
      groups:[...sections,...more],close,
      status:ch=>!has(ch)?"Add":muted.has(keyFor(ch))||solo&&keyFor(ch)!==solo?"Show":"Added",
      add:ch=>{
        if(!has(ch))toggle(ch);
        else{solo="";muted.delete(keyFor(ch));sync();change(ch);}
        const row=trackRow(ch);
        if(row&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
          row.animate([{backgroundColor:"#87e8da35"},{backgroundColor:"transparent"}],{duration:500});
      }
    });
    menu.hidden=false;
    picker.show(actor);sync();align();
  }
  function openFor(actor:number){
    focus.close();
    if(openPins)openPins(actor);else openTracks(actor);
  }
  trigger.onclick=()=>{
    if(!menu.hidden){close();return;}
    const selected=selection();
    openFor(pins?selected:0);
  };
  window.addEventListener("resize",align,{signal});
  window.addEventListener("pointerdown",e=>{
    if(!menu.hidden&&!menu.contains(e.target as Node)&&e.target!==trigger)close();
  },{signal,capture:true});
  window.addEventListener("keydown",e=>{
    if(!menu.hidden && e.key==="Escape"){e.stopImmediatePropagation();close();trigger.focus();}
  },{signal,capture:true});


  function decorate(el:HTMLElement,ch:Channel){
    const key=keyFor(ch);
    el.style.order=String(rows.findIndex(a=>keyFor(a)===key));
    el.dataset.trackKey=key;
    el.dataset.index=String(active.findIndex(a=>keyFor(a)===(ch.parent??key)));
    el.dataset.type=ch.mode;
    el.classList.toggle("isolated",solo===key);
    const head=el.querySelector<HTMLElement>(".railTitle")!;
    if(ch.parent){
      el.classList.add("trackChild");
      head.title=title(ch)+" · Keep as a separate track";
      head.setAttribute("aria-label",head.title);
      head.onclick=()=>{const {parent,...standalone}=ch;toggle(standalone);};
      return;
    }
    head.title=title(ch)+" · "+(solo?"Restore all tracks":"Click to isolate")+(pins?" · Drag to reorder":" · Right-click for options");
    head.setAttribute("aria-label",head.title);
    head.setAttribute("aria-pressed",String(solo===key));
    if(groups.has(key)){
      let fold=el.querySelector<HTMLButtonElement>(".trackFold");
      if(!fold){
        fold=document.createElement("button");
        fold.className="trackFold";
        fold.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
        el.append(fold);
      }
      fold.setAttribute("aria-expanded",String(!!ch.expanded));
      fold.title=(ch.expanded?"Collapse ":"Expand ")+title(ch);
      fold.setAttribute("aria-label",fold.title);
      fold.onclick=()=>{
        active=active.map(a=>keyFor(a)===key?{...a,expanded:!ch.expanded}:a);
        sync();change(ch);
      };
    }
    if(el.querySelector(".dropTrack"))return;
    focus.attach(el,ch,title(ch));
    const remove=document.createElement("button");remove.className="dropTrack";
    remove.textContent="×";remove.title="Remove "+title(ch);
    remove.setAttribute("aria-label",remove.title);
    remove.onclick=()=>toggle(ch);el.append(remove);
    const rail=el.querySelector<HTMLElement>(".railTitle")!;
    if(pins){
      const size=document.createElement("div");
      size.className="trackSizer";size.title="Drag to resize this track · Double-click to reset";
      el.append(size);
      size.ondblclick=()=>{heights.delete(key);change();};
      size.onpointerdown=e=>{
        if(e.button)return;
        e.preventDefault();size.setPointerCapture(e.pointerId);
        const initial=el.getBoundingClientRect().height,original=heights.get(key);
        let frame=0;
        const resize=(m:PointerEvent)=>{
          const delta=e.clientY-m.clientY;
          if(!delta && !frame)return;
          heights.set(key,Math.max(ch.mode==="boss"?58:42,Math.min(innerHeight*.35,Math.round(initial+delta))));
          if(!frame)frame=requestAnimationFrame(()=>{frame=0;change();});
        };
        const finish=(m:PointerEvent)=>{
          if(m.type==="pointerup")resize(m);
          else if(original===undefined)heights.delete(key);else heights.set(key,original);
          cancelAnimationFrame(frame);
          size.onpointermove=size.onpointerup=size.onpointercancel=size.onlostpointercapture=null;
          change();
        };
        size.onpointermove=resize;
        size.onpointerup=size.onpointercancel=size.onlostpointercapture=finish;
      };
    }
    rail.onclick=()=>{
      if(active.length<2)return;
      const restore=!!solo;
      if(!restore)priorScroll=stack.scrollTop;
      solo=solo?"":key;sync();change();
      if(restore){
        stack.scrollTop=priorScroll;
        scroll(ch);
      }
    };
    let grip=rail;
    if(!pins){
      grip=document.createElement("button");grip.className="moveTrack";grip.textContent="⠿";
      grip.title="Drag to reorder "+title(ch);
      grip.setAttribute("aria-label",grip.title);el.append(grip);
      const openMenu=(e:MouseEvent)=>{
        e.preventDefault();dismissContext();
        const option=(name:string,fn:()=>void)=>{
          const b=document.createElement("button");b.textContent=name;
          b.onclick=()=>{dismissContext();fn();};context.append(b);
        };
        if(active.length>1)option(solo?"Show all tracks":"Isolate track",()=>rail.click());
        const fold=el.querySelector<HTMLButtonElement>(".trackFold");
        if(fold)option(fold.getAttribute("aria-expanded")==="true"?"Collapse group":"Expand group",()=>fold.click());
        option("Hide track",()=>{solo="";muted.add(key);sync();change();});
        option("Remove track",()=>toggle(ch));
        if(active.length>1)option("Clear all tracks",()=>{solo="";active=[];muted.clear();sync();change();});
        context.hidden=false;
        context.style.left=Math.max(6,Math.min(innerWidth-context.offsetWidth-6,e.clientX))+"px";
        context.style.top=Math.max(6,Math.min(innerHeight-context.offsetHeight-6,e.clientY))+"px";
      };
      rail.oncontextmenu=grip.oncontextmenu=openMenu;
      grip.onclick=e=>{if(!e.detail)openMenu(e);};
    }
    let moved=false;
    grip.addEventListener("click",e=>{
      if(moved){e.preventDefault();e.stopImmediatePropagation();moved=false;}
    },true);
    grip.onpointerdown=e=>{
      if(e.button)return;
      moved=false;
      grip.setPointerCapture(e.pointerId);
      const start=e.clientY;
      let target:HTMLElement|undefined;
      const move=(event:PointerEvent)=>{
        if(!moved&&Math.abs(start-event.clientY)<5)return;
        moved=true;
        const bounds=stack.getBoundingClientRect();
        const y=Math.min(bounds.bottom-1,Math.max(bounds.top+1,event.clientY));
        if(y<bounds.top+12)stack.scrollTop-=15;
        if(y>bounds.bottom-12)stack.scrollTop+=15;
        el.classList.add("dragRow");
        target?.classList.remove("dropHere");
        target=Array.from(stack.children).find(row=>{
          const rect=row.getBoundingClientRect();
          return rect.height>0 && y>=rect.top && y<rect.bottom+3;
        }) as HTMLElement|undefined;
        if(target!==el)target?.classList.add("dropHere");
      };
      const end=(event:PointerEvent)=>{
        if(event.type==="pointerup")move(event);
        target?.classList.remove("dropHere");el.classList.remove("dragRow");
        grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
        if(!target||target===el||event.type!=="pointerup")return;
        const to=Number(target.dataset.index),from=Number(el.dataset.index);
        if(to===from)return;
        const prior=new Map(Array.from(stack.children,row=>[row,row.getBoundingClientRect().top]));
        active=active.slice();active.splice(to,0,active.splice(from,1)[0]);sync();change();
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
          for(const [row,y] of prior){
            if(!row.isConnected)continue;
            const offset=y-row.getBoundingClientRect().top;
            if(offset)row.animate([{transform:"translateY("+offset+"px)"},{transform:"translateY(0)"}],{duration:160,easing:"ease-out"});
          }
        }
      };
      grip.onpointermove=move;
      grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=end;
    };
  }
  function trackRow(ch:Channel){
    return Array.from(stack.children).find(el=>(el as HTMLElement).dataset.trackKey===keyFor(ch)) as HTMLElement|undefined;
  }
  function scroll(ch:Channel){
    const row=trackRow(ch);
    if(!row)return;
    // Measure layout positions, independent of the entry animation.
    const bottom=row.offsetTop+row.offsetHeight;
    if(bottom>stack.scrollTop+stack.clientHeight)stack.scrollTop=bottom-stack.clientHeight;
    if(row.offsetTop<stack.scrollTop)stack.scrollTop=row.offsetTop;
  }
  return {
    has,shown,forms,decorate,openFor,get active(){return active;},get visible(){return visible();},
    windowEnemies(lives:Engagement[],start:number,end:number){
      // Capture the complete pulls at expansion time. Zooming, panning and
      // following playback must never mount or unmount rows under a pointer.
      for(const mode of ["boss","trash"] as const){
        if(!active.some(ch=>ch.mode===mode&&ch.expanded&&!ch.enemy)){
          expandedScope.delete(mode);continue;
        }
        if(expandedScope.has(mode))continue;
        const pulls=new Set(lives.filter(m=>m.end>=start&&m.start<=end).map(m=>m.fight));
        const pool=lives.filter(m=>m.boss===(mode==="boss")&&pulls.has(m.fight));
        expandedScope.set(mode,new Set(pool.map(m=>keyFor({mode,enemy:m.name}))));
      }
      inView=new Set([...expandedScope.values()].flatMap(scope=>[...scope]));
      rebuild();
    },
    updatePhases(rows:Channel[]){
      phases=rows;refreshPins?.();
      const next=replacePhaseRows(active,phases);
      if(solo&&!next.some(ch=>keyFor(ch)===solo))solo="";
      const redraw=active.some(ch=>!!ch.marks?.phase);
      active=next;
      if(!menu.hidden&&picker)openTracks();
      sync();return redraw;
    },
    restorePhases(rows:Channel[]){return replacePhaseRows(rows,phases);},
    get phases(){return phases;},
    planPhase(name:string){return phases.find(ch=>ch.marks?.title===name);},
    resetSizes(){heights.clear();},
    height(ch:Channel){return heights.get(keyFor(ch));},
    set(rows:Channel[]){expandedScope.clear();muted.clear();solo="";active=rows.filter(accepts);close();},
    reveal(ch:Channel){
      if(!accepts(ch))throw Error("Wrong track destination for "+ch.mode);
      const existing=active.find(a=>keyFor(a)===keyFor(ch));
      if(!existing)toggle(ch);
      else{if(solo&&!shown(ch)){solo="";sync();change();}scroll(existing);}
    },
    scroll
  };
  function accepts(ch:Channel){
    return pins?ch.mode!=="boss"&&ch.mode!=="trash"&&ch.mode!=="death":encounterTrack(ch,stats);
  }
}
