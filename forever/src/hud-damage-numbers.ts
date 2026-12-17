import {numberDefaults,numberStream,placeNumbers,type Scope} from "./damage-numbers.ts";
import {ability,type Evidence} from "./evidence.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {setLabel} from "./hud-text.ts";
import type {HudData} from "./hud-data.ts";
import type {nameplates} from "./hud-plates.ts";
import type {PlateBox} from "./plate-layout.ts";

const storageKey="pullfiction.combatText.v1";
const flags=["damage","taken","heals","misses","melee","direct","ticks","pets","crits","compact","icons"] as const;
type Flag=typeof flags[number];
function settings(){
  const s=numberDefaults();
  let active=false,seen=false;
  try{
    const p=JSON.parse(localStorage.getItem(storageKey)??"null");
    if(p){
      active=p.active===true;seen=true;
      for(const k of flags)if(typeof p[k]==="boolean")s[k]=p[k];
      if(["single","spell","burst"].includes(p.group))s.group=p.group;
      if(Number.isInteger(p.size)&&p.size>=70&&p.size<=145)s.size=p.size;
      if(Number.isSafeInteger(p.minimum)&&p.minimum>=0)s.minimum=p.minimum;
      for(const k of ["from","to"] as const)if(["all","selected","raid","enemies"].includes(p[k]))s[k]=p[k];
    }
  }catch{/* Storage is optional in private windows. */}
  return {s,active,seen};
}
const prefs=settings();
function save(){
  // Actor IDs and spell selections are specific to this recording.
  const {spells,from,to,...options}=prefs.s;
  try{localStorage.setItem(storageKey,JSON.stringify({...options,active:prefs.active,from:typeof from==="string"?from:"all",to:typeof to==="string"?to:"all"}));}catch{}
}

function popup(){
  const el=node("div","hitFloat"),value=node("b"),count=node("small");
  el.append(value,count);
  return {el,value,count,icon:0};
}

export function damageNumbers(root:HTMLElement,stats:HudData,signal:AbortSignal,records:()=>Promise<Evidence>,
  redraw:()=>void,selected:()=>number,plates:ReturnType<typeof nameplates>){
  const layer=node("div","hitLayer");
  layer.setAttribute("aria-hidden","true");root.prepend(layer);
  const quick=root.querySelector<HTMLButtonElement>(".toggleNumbers")!;
  const pool:ReturnType<typeof popup>[]=[];
  const live=new Map<number,ReturnType<typeof popup>>();
  const lanes=new Map<number,number>();
  const s=prefs.s;
  const valid=new Set([...stats.actors,...stats.enemies??[]].map(u=>u.id));
  for(const k of ["from","to"] as const)if(typeof s[k]==="number"&&!valid.has(s[k]))s[k]="all";
  const hasIcon=(spell:number)=>!!stats.combat.spells[spell]?.icon;
  let sample:ReturnType<typeof numberStream>|undefined;
  let pending=false,error=false,last=-Infinity,lastSelected=-1;
  let sync:(()=>void)|undefined;
  const spells=new Map<number,number>();
  async function load(){
    if(sample||pending||signal.aborted)return;
    pending=true;error=false;sync?.();
    try{
      const data=await records();
      if(signal.aborted)return;
      sample=numberStream(data,stats.enemies??[]);
      for(const e of data.events)if(e.type==="damage"||e.type==="heal"){
        const k=ability(e);spells.set(k,(spells.get(k)??0)+1);
      }
    }catch{error=true;}
    finally{
      pending=false;
      if(!signal.aborted){sync?.();redraw();}
    }
  }
  function invalidate(){
    lanes.clear();last=-Infinity;
    quick.setAttribute("aria-pressed",String(prefs.active));
    layer.hidden=!prefs.active;
  }
  function change(){
    prefs.seen=true;save();invalidate();sync?.();redraw();
  }
  function toggle(){
    if(!prefs.active)error=false;
    prefs.active=!prefs.active;change();
  }
  quick.onclick=toggle;
  invalidate();
  function draw(t:number,boxes:PlateBox[],recap:boolean){
    if(!prefs.active)return;
    layer.hidden=recap;
    if(recap)return;
    if(!sample){if(!error)void load();return;}
    const focus=selected();
    if(t<last||t-last>450||lastSelected!==focus)lanes.clear();
    last=t;lastSelected=focus;
    const hits=sample(t,s,focus);
    const visible=placeNumbers(hits,t,s,focus,plates.points,boxes,plates.obstacles(),innerWidth,innerHeight,lanes,hasIcon);
    lanes.clear();
    for(const b of visible)lanes.set(b.hit.key,b.lane);
    // Keep each hit's element and icon as priorities change between frames.
    for(const [key,p] of live)if(!lanes.has(key)){
      live.delete(key);p.el.hidden=true;pool.push(p);
    }
    for(const b of visible){
      const {hit}=b;
      let p=live.get(hit.key);
      if(!p){
        p=pool.pop()??popup();
        if(!p.el.parentElement)layer.append(p.el);
        p.el.hidden=false;live.set(hit.key,p);
      }
      const {el,value,count}=p;
      const cls="hitFloat "+(hit.kind==="hit"&&hit.spell===1?"white":hit.kind)+(hit.crit?" critical":"");
      if(el.className!==cls)el.className=cls;
      if(p.icon!==b.icon){
        if(p.icon)el.firstElementChild!.remove();
        if(b.icon)el.prepend(gameIcon(stats.combat,b.icon));
        p.icon=b.icon;
      }
      setLabel(value,b.text);
      setLabel(count,hit.count>1?"×"+hit.count:"");
      el.style.fontSize=b.size+"px";
      el.style.opacity=String(b.alpha);
      el.style.transform="translate3d("+(b.left+b.width/2)+"px,"+(b.top+b.height/2)+"px,0) translate(-50%,-50%) scale("+b.scale.toFixed(3)+")";
    }
  }
  function mount(body:HTMLElement){
    if(!prefs.seen){prefs.active=true;change();}
    const wrap=node("div","dnBody"),top=node("div","dnTop"),preview=node("div","dnPreview");
    const enable=action("",()=>error&&prefs.active?void load():toggle(),"dnToggle");
    const reset=action("Reset",()=>{Object.assign(s,numberDefaults());rebuild();change();},"dnReset");
    const msg=node("small","dnStatus");
    top.append(enable,reset);body.append(top,wrap);
    const controls=new Map<Flag,HTMLButtonElement>();
    function group(label:string,...items:HTMLElement[]){
      const row=node("div","dnGroup");row.append(node("strong","",label),...items);wrap.append(row);
    }
    function buttons(...items:HTMLElement[]){
      const line=node("div","dnRow");line.append(...items);return line;
    }
    function flag(k:Flag,label:string,tip:string){
      const b=action(label,()=>{s[k]=!s[k];change();},"dnFlag "+k);
      b.dataset.tip=tip;controls.set(k,b);return b;
    }
    function scope(k:"from"|"to",title:string){
      const list:[string,string][]=[["all","Everyone"],["raid","Raid"],["enemies","Enemies"],["selected","Current target"]];
      const box=choice(title,list,String(s[k]),v=>{s[k]=Number(v)||v as Scope;change();});
      for(const [name,actors] of [["Players",stats.actors],["Enemies",stats.enemies??[]]] as const){
        const g=node("optgroup");g.label=name;
        for(const a of [...actors].sort((a,b)=>a.name.localeCompare(b.name)))g.append(new Option(a.name,String(a.id)));
        if(g.children.length)box.append(g);
      }
      box.value=String(s[k]);const label=node("label","",title);label.append(box);return label;
    }
    let search:HTMLInputElement,list:HTMLElement,summary:HTMLElement,help:HTMLElement;
    let listed=-1;
    let groupButtons:HTMLButtonElement[]=[];
    const spellName=(k:number)=>stats.combat.spells[k]?.name??(k===1?"Attack":k?"Spell "+k:"Unattributed");
    function renderList(){
      const q=search.value.trim().toLowerCase();
      listed=spells.size;
      list.replaceChildren();
      const names=[...new Set([...s.spells,...spells.keys()])].filter(k=>!q||spellName(k).toLowerCase().includes(q)||String(k).includes(q));
      names.sort((a,b)=>(spells.get(b)??0)-(spells.get(a)??0));
      for(const k of names){
        const b=action("",()=>{
          if(s.spells.has(k))s.spells.delete(k);else s.spells.add(k);
          b.setAttribute("aria-pressed",String(s.spells.has(k)));change();
        },"dnSpell");
        b.setAttribute("aria-pressed",String(s.spells.has(k)));
        if(hasIcon(k))b.append(gameIcon(stats.combat,k));
        b.append(node("span","",spellName(k)),node("small","","#"+k));list.append(b);
      }
      if(!names.length)list.append(node("small","",pending?"Loading…":"No matching abilities"));
    }
    function rebuild(){
      wrap.replaceChildren();controls.clear();
      preview.replaceChildren(node("b","hit","1,284"),node("b","critical","3,795"),node("b","taken","−648"),node("b","heal","+912"));
      preview.setAttribute("aria-hidden","true");
      wrap.append(preview,msg);
      const scopes=buttons(scope("from","From"),scope("to","To"));scopes.classList.add("dnScope");
      wrap.append(scopes);
      group("Show",buttons(flag("damage","Damage","Damage to enemies"),flag("taken","Taken","Damage to players"),flag("heals","Healing","Effective healing only"),flag("misses","Misses","Misses, dodges, parries, full absorbs, resists and immunities")),
        buttons(flag("melee","Swings","Auto attacks"),flag("direct","Direct","Direct abilities"),flag("ticks","Ticks","Periodic damage and healing"),flag("pets","Pets","Include pet attacks with their owner")));
      const minimum=node("input");minimum.type="number";minimum.min="0";minimum.step="100";minimum.value=String(s.minimum);
      minimum.setAttribute("aria-label","Minimum per hit");
      minimum.oninput=()=>{s.minimum=Math.max(0,Math.floor(minimum.valueAsNumber||0));change();};
      minimum.onchange=()=>{minimum.value=String(s.minimum);};
      const minLabel=node("label","dnMin","Min. hit");minLabel.append(minimum);
      const filter=buttons(flag("crits","Crits only","Show only critical hits or heals"),minLabel);
      wrap.append(filter);
      const details=node("details","dnDetails");summary=node("summary");search=node("input");
      search.placeholder="Find a spell or ID";search.setAttribute("aria-label","Find an ability");search.type="search";
      list=node("div","dnList");search.oninput=renderList;
      const all=action("Clear",()=>{s.spells.clear();search.value="";renderList();change();});
      details.append(summary,buttons(search,all),list);details.ontoggle=()=>{if(details.open)renderList();};
      wrap.append(details);
      help=node("small","dnHint");
      groupButtons=(["burst","spell","single"] as const).map((v,i)=>action(["Burst","By spell","Each hit"][i],()=>{s.group=v;change();},"dnFlag"));
      group("Grouping",buttons(...groupButtons),help);
      const slider=node("input");slider.type="range";slider.min="70";slider.max="145";slider.step="5";slider.value=String(s.size);
      const size=node("output","",s.size+"%");slider.setAttribute("aria-label","Number size");
      slider.oninput=()=>{s.size=Number(slider.value);size.value=s.size+"%";change();};
      group("Appearance",buttons(flag("compact","Short numbers","Display 1,250 as 1.3k"),flag("icons","Spell icons","Only shown for a single identifiable ability")),buttons(node("span","","Size"),slider,size));
    }
    let priorFocus=-1;
    function status(){
      priorFocus=selected();
      msg.textContent=error?"Could not load combat records.":pending?"Loading combat records…":
        root.classList.contains("overhead")?"Switch to 3D to see numbers.":
        !prefs.active?"Numbers are hidden.":!priorFocus&&(s.from==="selected"||s.to==="selected")?"Select a target in the replay.":
        ![s.damage,s.taken,s.heals,s.misses].some(Boolean)||![s.direct,s.ticks,s.melee].some(Boolean)?"Choose at least one type in each row.":"";
      msg.hidden=!msg.textContent;
    }
    sync=()=>{
      enable.textContent=error&&prefs.active?"Retry":"Show in 3D";enable.setAttribute("aria-pressed",String(prefs.active));
      status();
      for(const [k,b] of controls)b.setAttribute("aria-pressed",String(s[k]));
      groupButtons.forEach((b,i)=>b.setAttribute("aria-pressed",String(s.group===["burst","spell","single"][i])));
      help.textContent=s.group==="single"?"Shows individual hits where space allows.":s.group==="spell"?"Totals per spell and target over 0.4s.":"Totals per target over 0.4s. × shows the hit count.";
      preview.style.fontSize=Math.round(s.size*.18)+"px";
      preview.querySelector(".hit")!.textContent=s.compact?"1.3k":"1,284";
      preview.querySelector(".critical")!.textContent=s.compact?"3.8k":"3,795";
      summary.textContent=s.spells.size?"Abilities · "+s.spells.size+" selected":"All abilities";
      if(list.parentElement?.hasAttribute("open")&&listed!==spells.size)renderList();
    };
    rebuild();sync();void load();
    return {update(){if(priorFocus!==selected()||root.classList.contains("overhead")!==msg.textContent?.startsWith("Switch"))status();},dispose(){sync=undefined;}};
  }
  return {mount,draw};
}
