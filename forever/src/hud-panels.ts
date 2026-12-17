import type {HudData} from "./hud-data.ts";
import type {Scene} from "./scene.ts";
import type {Raid} from "./raid.ts";
import type {Interval} from "./hud-raid.ts";
import type {investigation} from "./hud-review.ts";
import type {prepareFrame} from "./frame.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import type {Evidence} from "./evidence.ts";
import {playerStrip} from "./cast-strip.ts";
import {combatGraph} from "./hud-graph.ts";
import {characterSheet,type SheetSettings} from "./hud-character.ts";
import {defaults,type GraphSettings} from "./combat-graph.ts";
import {runSplits} from "./analysis-tools.ts";
import {stamp,timecode} from "./hud-track.ts";
import {reportClock} from "./hud-encounters.ts";
import {deathPanel,type DeathRef} from "./hud-deaths.ts";
import type {InspectTab} from "./hud-inspect.ts";
import {statisticsPanel,petPanel} from "./hud-statistics.ts";
import {consumablesPanel} from "./hud-consumables.ts";
import {rankingsPanel} from "./hud-rankings.ts";
import type {StatsSeed} from "./statistics.ts";
import {pinnedTracks} from "./hud-pins.ts";
import type {Channel,channelMenu} from "./hud-channels.ts";
import type {ReviewMoment} from "./hud-moments.ts";

export type PanelContext={
  fallDuration:(unit:import("./log.ts").Unit,ms:number)=>number|undefined;
  follow:(id:number)=>void;deathPoint:(id:number)=>{x:number;y:number}|undefined;
  inspectModel:import("./inspect-model.ts").InspectModel;
  stats:HudData;scene:Scene;raid:Raid;colors:Map<number,string>;review:ReturnType<typeof investigation>;
  time:()=>number;range:()=>Interval|undefined;setRange:(span?:Interval)=>void;
  selected:()=>number;select:(id:number)=>void;seek:(t:number)=>void;change:(id:number,t?:number)=>void;
  positionAt:ReturnType<typeof prepareFrame>["positionAt"];
};
type Panel={update?:(t:number)=>void;frame?:(t:number,playing:boolean)=>void;rangeChanged?:()=>void;dispose?:()=>void;pinPlayer?:(id:number)=>void;show?:(id:number)=>void};
const saved=new Map<string,{width:string;height:string;open:boolean}>();
const graphSettings:GraphSettings[]=[];
const sheetSettings:SheetSettings[]=[];
type Inspection={id:number;tab:InspectTab;cooldown?:number};
let pinnedPlayer:Inspection|undefined;
function inspection(body:HTMLElement,ctx:PanelContext,pets:(id:number)=>void,supplies:(id:number)=>void,request?:Inspection):Panel{
  const options=players(ctx);
  if(!options.length){body.append(node("p","evEmpty","No players in this pull"));return {};}
  const exists=(id:number)=>ctx.stats.actors.some(p=>p.id===id);
  const selected=ctx.selected(),initial=request??pinnedPlayer;
  let id=initial&&exists(initial.id)?initial.id:exists(selected)?selected:Number(options[0][0]);
  const wrap=node("div","evBody"),line=node("div","evTools"),view=node("div","inspectView");
  let profile:ReturnType<typeof ctx.review.mountPlayer>;
  const who=choice("Inspected player",options,String(id),v=>{id=Number(v);open(profile.tab());});
  const select=action("Select",()=>ctx.select(id));
  select.title="Target this player in the replay";
  const owned=action("Pets",()=>pets(id));owned.title="Show pets and summons for this player";
  const prep=action("Supplies",()=>supplies(id));prep.title="Inspect consumables for this player";
  line.append(who,prep,owned,select);wrap.append(line,view);body.append(wrap);
  function open(tab:InspectTab,spell?:number){
    profile?.stop();view.replaceChildren();
    who.style.color=ctx.colors.get(id)??"";
    profile=ctx.review.mountPlayer(view,id,tab,spell);
  }
  open(initial?.tab??"Gear",request?.id===id?request.cooldown:undefined);
  return {update:t=>profile.update(t),rangeChanged:()=>profile.range(),dispose(){
    pinnedPlayer={id,tab:profile.tab()};profile.stop();
  }};
}
function players(ctx:PanelContext){
  return ctx.stats.actors.map(p=>[String(p.id),p.name] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1]));
}
function splits(body:HTMLElement,ctx:PanelContext):Panel{
  const {raid,scene}=ctx,run=runSplits(raid.chapters);
  const summary=node("div","splitSummary"),list=node("div","toolList");
  for(const [key,value] of [["Elapsed",reportClock(run.elapsed)],["Combat",reportClock(run.combat)],["Downtime",reportClock(run.idle)],["Wipes",String(run.wipes)]]){
    const col=node("div");col.append(node("small","",key),node("b","",value));summary.append(col);
  }
  const labels=node("div","splitItem splitLabels");
  for(const label of ["Kill","Wipes","Split","Elapsed"])labels.append(node("span","",label));
  body.append(summary,labels,list);
  const chapter=raid.chapters.find(c=>c.id===scene.fight);
  let finish=0;
  for(const s of run.splits){
    const target=s.kill??s.first;
    const row=action("",()=>{
      if(!target||target.reason)return;
      if(target.id===scene.fight)ctx.seek(0);else ctx.change(target.id,0);
    },"splitItem");
    row.disabled=!target||!!target.reason;
    const label=node("div"),title=s.kill?.title??"Unfinished";
    const boss=s.kill&&raid.engagements?.find(m=>m.boss&&m.fight===s.kill!.id);
    const pixels=boss&&raid.portraits?.[boss.id];
    if(pixels){
      const art=node("canvas");art.width=art.height=80;
      art.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(atob(pixels),ch=>ch.charCodeAt(0)),80,80),0,0);
      label.append(art);
    }
    label.append(node("b","",title));
    if(s.unavailable)label.append(node("small","gapWarn","*"));
    row.append(label,node("small","",String(s.wipes)),node("span","",stamp(s.elapsed)),node("b","",reportClock(s.finish)));
    if(chapter&&chapter.start>=run.start+finish&&chapter.start<run.start+s.finish)row.classList.add("toolCurrent");
    finish=s.finish;
    row.title=[title,stamp(s.combat)+" combat",stamp(s.idle)+" downtime",s.unavailable?timecode(s.unavailable)+" unavailable":"",target?.reason??"Jump to pull"].filter(Boolean).join(" · ");
    list.append(row);
  }
  const foot=node("div","toolFoot");
  foot.append(node("span","",run.unavailable?"* Combat includes "+timecode(run.unavailable)+" without playback":"Splits include trash and downtime"));
  body.append(foot);
  return {};
}

export function analysisPanels(root:HTMLElement,ctx:PanelContext,signal:AbortSignal,
  forms:Parameters<typeof channelMenu>[2],markers:Channel[],review:ReviewMoment,mountNumbers:(body:HTMLElement)=>Panel){
  const launch=root.querySelector<HTMLButtonElement>(".toolbox")!,menu=node("div","toolMenu smoke");
  const clock=root.querySelector<HTMLButtonElement>(".runClock")!;
  clock.setAttribute("aria-label","Open run splits from report clock");
  type Entry={toggle:(on:boolean)=>Promise<void>|undefined;el:HTMLElement;view?:Panel};
  const entries=new Map<string,Entry>();
  root.append(menu);menu.hidden=true;
  const dismiss=()=>{menu.hidden=true;launch.setAttribute("aria-expanded","false");};
  dismiss();
  launch.onclick=()=>{
    if(!menu.hidden){dismiss();return;}
    const r=launch.getBoundingClientRect();
    menu.hidden=false;launch.setAttribute("aria-expanded","true");
    menu.style.left=Math.max(4,Math.min(innerWidth-menu.offsetWidth-4,r.right-menu.offsetWidth))+"px";
    menu.style.top=Math.max(4,r.bottom+menu.offsetHeight+6<innerHeight?r.bottom+6:r.top-menu.offsetHeight-6)+"px";
  };
  window.addEventListener("pointerdown",e=>{if(!(e.target as Element).closest(".toolMenu,.toolbox"))dismiss();},{signal});
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!menu.hidden){e.preventDefault();e.stopImmediatePropagation();dismiss();launch.focus();}
  },{signal,capture:true});
  function add(key:string,title:string,path:string,create:((body:HTMLElement,data:Evidence)=>Panel)|{local:(body:HTMLElement)=>Panel}){
    const el=node("section","panel smoke extraPanel "+key+"Tool"),head=node("div","head"),body=node("div","toolBody");
    el.dataset.tool=key;el.setAttribute("aria-label",title);el.hidden=true;
    const glyph=node("span","toolGlyph");
    glyph.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
    const close=action("×",()=>toggle(false),"close");close.setAttribute("aria-label","Close "+title);
    head.append(glyph,node("b","",title),node("span","push"),close);
    el.append(head,body);root.append(el);
    if(key.startsWith("graph")||key.startsWith("characterSheet")){
      el.classList.add(key.startsWith("graph")?"combatGraph":"characterSheet");
      el.dispatchEvent(new Event("registerTool",{bubbles:true}));
    }
    const item=action("",()=>{toggle(!!el.hidden);dismiss();});
    const check=node("span","toolCheck","✓");check.setAttribute("aria-hidden","true");
    item.append(glyph.cloneNode(true),node("span","",title),node("span","push"),check);
    // Only standalone tools belong in the picker. Contextual windows
    // are still opened by their existing controls in the replay.
    if(key==="castStrip"||key==="buffStrip"||key==="debuffStrip"){
      el.classList.add("playerStrip");
      menu.append(item);
    }
    if(key==="numbers")menu.append(item);
    const entry:Entry={el,toggle};
    entries.set(key,entry);
    let version=0;
    function toggle(on:boolean){
      const token=++version;
      const opening=el.hidden;
      entry.view?.dispose?.();entry.view=undefined;body.replaceChildren();
      el.hidden=!on;item.setAttribute("aria-pressed",String(on));
      root.classList.toggle("manyTools",[...entries.values()].filter(e=>!e.el.hidden).length>=3);
      if(!on)return;
      el.dispatchEvent(new Event(opening?"revealTool":"raiseTool"));
      if(typeof create!=="function"){entry.view=create.local(body);return;}
      body.append(node("p","evEmpty","Loading combat records…"));
      return ctx.review.records().then(data=>{
        if(token!==version||signal.aborted)return;
        body.replaceChildren();entry.view=create(body,data);
      }).catch(error=>{
        if(token!==version||signal.aborted)return;
        body.replaceChildren(node("p","evEmpty",String(error)),action("Retry",()=>toggle(true)));
      });
    }
    const state=saved.get(key);
    if(state){el.style.width=state.width;el.style.height=state.height;}
    toggle(!!state?.open);
    if(key==="splits")clock.onclick=()=>toggle(!!el.hidden);
    return entry;
  }
  let requested:Inspection|undefined,meleeKey:string|undefined;
  const casts=add("castStrip","Cast timeline","M3 5h9v3H3zM10 11h11v3H10zM5 17h10v3H5z",{local:el=>playerStrip(el,ctx,"cast")});
  const buffs=add("buffStrip","Buff timeline","M4 13l8-8 8 8M4 20l8-8 8 8",{local:el=>playerStrip(el,ctx,"buff")});
  const debuffs=add("debuffStrip","Debuff timeline","M4 4l8 8 8-8M4 11l8 8 8-8",{local:el=>playerStrip(el,ctx,"debuff")});
  const graphs:Entry[]=[];
  const graphPath="M3 19h18M3 15l5-6 4 3 5-9 4 7";
  function registerGraph(settings:GraphSettings){
    const graph=add("graph"+graphs.length,"Combat graph",graphPath,(el,data)=>combatGraph(el,data,ctx,settings,openGraph));
    graphs.push(graph);
    return graph;
  }
  function openGraph(){
    let graph=graphs.find(g=>g.el.hidden);
    if(!graph){
      const settings=defaults((["damage","taken","healing"] as const)[graphs.length]??"damage");
      graphSettings.push(settings);
      graph=registerGraph(settings);
    }
    void graph.toggle(true);dismiss();
  }
  graphSettings.forEach(registerGraph);
  const launchGraph=action("",openGraph);
  const graphGlyph=node("span","toolGlyph");
  graphGlyph.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="'+graphPath+'"/></svg>';
  launchGraph.append(graphGlyph,node("span","","Combat graph"),node("span","push"),node("span","","＋"));
  launchGraph.setAttribute("aria-label","Combat graph");menu.append(launchGraph);
  add("numbers","Damage numbers","M10 3 6 21M18 3l-4 18M4 9h17M3 15h17",{local:mountNumbers});
  const sheets:{entry:Entry;state:SheetSettings}[]=[];
  const sheetPath="M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z";
  function registerSheet(state:SheetSettings){
    const entry=add("characterSheet"+sheets.length,"Inspect",sheetPath,(el,data)=>
      characterSheet(el,ctx,data,state,()=>openSheet(0,"Gear",true)));
    const sheet={entry,state};sheets.push(sheet);return sheet;
  }
  function openSheet(id=0,tab:SheetSettings["tab"]="Gear",another=false){
    dismiss();
    const active=!another&&sheets.find(s=>!s.entry.el.hidden&&!s.state.pinned);
    if(active){
      if(id){
        active.state.tab=tab;active.state.actor=id;
        active.entry.view?.show?.(id);
      }
      active.entry.el.dispatchEvent(new Event("raiseTool"));
      return;
    }
    let sheet=sheets.find(s=>s.entry.el.hidden);
    if(!sheet){
      const state:SheetSettings={actor:0,tab,pinned:false};
      sheetSettings.push(state);sheet=registerSheet(state);
    }
    const shown=new Set(sheets.filter(s=>!s.entry.el.hidden).map(s=>s.state.actor));
    const selected=ctx.stats.actors.find(a=>a.id===ctx.selected()&&!shown.has(a.id));
    sheet.state.actor=id||selected?.id||ctx.stats.actors.find(a=>!shown.has(a.id))?.id||0;
    sheet.state.tab=tab;sheet.state.pinned=false;
    void sheet.entry.toggle(true);
  }
  sheetSettings.forEach(registerSheet);
  const launchSheet=action("",()=>openSheet());
  const sheetGlyph=node("span","toolGlyph");
  sheetGlyph.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="'+sheetPath+'"/></svg>';
  launchSheet.append(sheetGlyph,node("span","","Inspect"),node("span","push"),node("small","","Shift + click"));
  launchSheet.setAttribute("aria-label","Inspect");menu.append(launchSheet);
  root.addEventListener("click",event=>{
    if(!event.shiftKey||event.button!==0)return;
    const id=Number((event.target as Element).closest<HTMLElement>("[data-inspect-player]")?.dataset.inspectPlayer);
    if(!id||!ctx.stats.actors.some(a=>a.id===id))return;
    event.preventDefault();event.stopPropagation();openSheet(id);
  },{capture:true,signal});
  const pinned={rows:[] as Channel[]};
  let pins:ReturnType<typeof pinnedTracks>|undefined;
  const pinPanel=add("pins","Pinned tracks","M4 5h16M4 12h16M4 19h16M9 3v4M16 10v4M7 17v4",{local:el=>{
    const view=pins=pinnedTracks(root,el,ctx,pinned,forms,markers,review);
    return {...view,dispose(){view.dispose();pins=undefined;}};
  }});
  const melee=add("melee","Melee targets","M3 5h4l10 14h4M17 15l4 4-4 4M3 19h4l3-4m4-6 3-4h4M17 1l4 4-4 4",el=>{
    const view=node("div","evBody");el.append(view);
    const unit=ctx.stats.enemies?.find(m=>m.id===ctx.selected());
    const key=meleeKey??(unit?unit.actor+"/"+unit.instance:undefined);
    meleeKey=undefined;
    return ctx.review.mountMelee(view,key);
  });
  let seed:StatsSeed|undefined,owner:number|undefined;
  const statsTable=add("statistics","Statistics","M3 4h18v16H3zM3 9h18M3 14h18M10 9v11M16 9v11",(el,data)=>{
    const initial=seed;seed=undefined;return statisticsPanel(el,data,ctx,initial);
  });
  function statistics(request:StatsSeed){seed=request;void statsTable.toggle(true);}
  const pets=add("pets","Pets & summons","M6 17q0-3 6-7 6 4 6 7t-6 2q-6 1-6-2ZM3 8a2 2 0 1 0 .1 0M9 3a2 2 0 1 0 .1 0M15 3a2 2 0 1 0 .1 0M21 8a2 2 0 1 0 .1 0",(el,data)=>{
    const initial=owner;owner=undefined;return petPanel(el,data,ctx,statistics,initial);
  });
  let supplyPlayer:number|undefined,rankPlayer:number|undefined;
  const ranks=add("rankings","Rankings","M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v2a4 4 0 0 0 5 4M18 5h4v2a4 4 0 0 1-5 4M12 14v6m-5 1h10",{local:el=>{
    const initial=rankPlayer;rankPlayer=undefined;
    return rankingsPanel(el,ctx,initial);
  }});
  const supplies=add("consumables","Consumables","M9 3h6M10 3v6a7 7 0 1 0 4 0V3M5 14q4-2 7 0t7 0",(el,d)=>{
    const initial=supplyPlayer;supplyPlayer=undefined;
    return consumablesPanel(el,d,ctx,id=>openSheet(id),initial);
  });
  const inspect=add("inspect","Inspect","M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 7 7M7 10h6m-3-3v6",el=>{
    const initial=requested;requested=undefined;
    return inspection(el,ctx,id=>{owner=id;void pets.toggle(true);},id=>{supplyPlayer=id;void supplies.toggle(true);},initial);
  });
  let requestedDeath:DeathRef|undefined;
  const deaths=add("deaths","Death recap","M6 17a9 9 0 1 1 12 0v4H6ZM9 10h1v2H9zm5 0h1v2h-1zM10 18v3m4-3v3",(el,d)=>{
    return deathPanel(el,d,ctx,requestedDeath!);
  });
  add("splits","Run splits","M12 6a8 8 0 1 0 .1 0M12 6V2M9 2h6m-3 12 4-4M18 8l2-2",{local:el=>splits(el,ctx)});
  let last=-1;
  let selected=-1;
  return {dismiss,statistics,openGraph,
    pin(ch:Channel){
      if(!pins)pinPanel.toggle(true);
      else pinPanel.el.dispatchEvent(new Event("raiseTool"));
      pins!.tracks.reveal(ch);
    },
    pinned:()=>pins?.tracks.active??[],anchors:()=>pins?.anchors()??[],
    phases:(rows:Channel[])=>pins?.phases(rows),
    death(id:number,t:number){
      if(!deaths.el.hidden&&requestedDeath?.id===id&&requestedDeath.t===t){
        deaths.el.dispatchEvent(new Event("raiseTool"));return;
      }
      requestedDeath={id,t};void deaths.toggle(true);
    },
    recapOpen:()=>!deaths.el.hidden,
    closeDeath(){if(!deaths.el.hidden)deaths.toggle(false);},
    rankings(id:number){
    if(ranks.view?.pinPlayer){
      ranks.view.pinPlayer(id);ranks.el.dispatchEvent(new Event("raiseTool"));
    }else{rankPlayer=id;void ranks.toggle(true);}
  },inspect(id:number,tab:InspectTab,cooldown?:number){
    if(tab==="Gear"||tab==="Talents"){openSheet(id,tab);return;}
    requested={id,tab,cooldown};void inspect.toggle(true);
  },melee(key:string){meleeKey=key;void melee.toggle(true);},async prepareRanks(){
    await Promise.all([ranks.toggle(true),supplies.toggle(true)]);
    if(!signal.aborted&&(!ranks.el.querySelector(".rankRow")||!supplies.el.querySelector(".supplyRow img")))
      throw Error("Rankings benchmark needs local standings and a populated item catalog");
  },async prepareTables(){
    await Promise.all([statsTable.toggle(true),pets.toggle(true)]);
    if(!signal.aborted&&(!statsTable.el.querySelector(".statRow")||!pets.el.querySelector(".ownedRow")))
      throw Error("Statistics benchmark requires populated player and pet rows");
  },async prepareWatch(){
    await casts.toggle(true);
    if(!signal.aborted&&!casts.el.querySelector(".csTrack"))throw Error("Cast timeline did not mount");
  },frame(t:number,playing:boolean){
    casts.view?.frame?.(t,playing);buffs.view?.frame?.(t,playing);debuffs.view?.frame?.(t,playing);
    for(const graph of graphs)graph.view?.frame?.(t,playing);
    deaths.view?.frame?.(t,playing);
    pins?.frame(t);
  },update(t:number){
    if(t===last&&selected===ctx.selected())return;last=t;selected=ctx.selected();
    for(const e of entries.values())e.view?.update?.(t);
  },rangeChanged(){for(const e of entries.values())e.view?.rangeChanged?.();},
  reset(){dismiss();for(const e of entries.values()){e.toggle(false);e.el.removeAttribute("style");}
    pinned.rows=[];
    requestedDeath=undefined;requested=pinnedPlayer=meleeKey=seed=owner=supplyPlayer=undefined;},
  dispose(){
    for(const [key,e] of entries){
      saved.set(key,{open:key!=="deaths"&&!e.el.hidden,width:e.el.style.width,height:e.el.style.height});e.toggle(false);
    }
  }};
}
