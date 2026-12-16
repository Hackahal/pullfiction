import type {Channel,enemyOptions} from "./hud-channels.ts";
import type {HudData} from "./hud-data.ts";
import {gameIcon} from "./hud-unit.ts";
import {spellEvents} from "./hud-combat.ts";

type Choice={track:Channel;label:string;count:number;scope?:string};
type Enemies=ReturnType<typeof enemyOptions>;
export function canNarrow(ch:Channel){
  if(ch.marks)return false;
  switch(ch.mode){
    case "boss":case "trash":return !ch.actor;
    case "death":return true;
    case "cast":case "channel":case "buff":case "debuff":return !!ch.actor;
    default:return false;
  }
}

// The first choice always restores the category. A focused row never crosses
// from casts to auras or changes the unit, even for an identically named spell.
export function subjects(ch:Channel,stats:HudData,enemies:Enemies):Choice[]{
  if(!canNarrow(ch))return [];
  const {mode,actor}=ch;
  const rows:Choice[]=[];
  let all:Choice;
  if(mode==="boss"||mode==="trash"){
    for(const entry of enemies)if(entry.ch.mode===mode)
      rows.push({track:entry.ch,label:entry.ch.enemy!,count:entry.count,scope:entry.here?entry.here+" in pull":entry.count+" in log"});
    all={track:{mode},label:mode==="boss"?"All bosses":"All trash & adds",count:0};
  }else if(mode==="death"){
    for(const p of stats.actors)if(p.deaths.length)
      rows.push({track:{mode,actor:p.id},label:p.name,count:p.deaths.length});
    all={track:{mode},label:"All raid deaths",count:0};
  }else{
    const unit=stats.combat.units[actor!];
    const events=!unit?[]:mode==="cast"?spellEvents(unit):mode==="channel"?unit.channels??[]:
      unit.auras.filter(a=>a.harmful===(mode==="debuff"));
    const counts=new Map<number,number>();
    for(const {spell} of events)counts.set(spell,(counts.get(spell)??0)+1);
    for(const [spell,count] of counts)rows.push({track:{actor,mode,spell},label:stats.combat.spells[spell]?.name??"Spell "+spell,count});
    all={track:{mode,actor},label:"All "+mode+"s",count:0};
  }
  for(const row of rows)all.count+=row.count;
  if(!all.count&&!ch.spell&&!ch.enemy&&!(mode==="death"&&actor))return [];
  // enemyOptions already puts the current pull first.
  if(mode!=="boss"&&mode!=="trash")rows.sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
  return [all,...rows];
}

export function subjectMenu(root:HTMLElement,signal:AbortSignal,stats:HudData,enemies:Enemies,
  state:(current:Channel,ch:Channel)=>"active"|"elsewhere"|"free",replace:(from:Channel,to:Channel)=>void){
  const menu=document.createElement("section");menu.className="subjectMenu smoke";menu.hidden=true;
  const header=document.createElement("div"),title=document.createElement("b"),done=document.createElement("button");
  done.textContent="Done";header.append(title,done);
  const search=document.createElement("input"),list=document.createElement("div");
  list.className="rowSubjects";search.type="search";search.placeholder="Filter this row…";
  search.setAttribute("aria-label","Filter this row");
  menu.append(header,search,list);root.append(menu);
  signal.addEventListener("abort",()=>menu.remove(),{once:true});
  let anchor:HTMLButtonElement|undefined;
  function close(focus=false){
    if(!anchor)return;
    menu.hidden=true;anchor.setAttribute("aria-expanded","false");
    if(focus)anchor.focus({preventScroll:true});
    anchor=undefined;list.replaceChildren();search.oninput=null;
  }
  done.onclick=()=>close(true);
  window.addEventListener("pointerdown",e=>{
    if(anchor&&!menu.contains(e.target as Node)&&!anchor.contains(e.target as Node))close();
  },{signal,capture:true});
  window.addEventListener("keydown",e=>{
    if(anchor&&e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();close(true);}
  },{signal,capture:true});
  function align(){
    if(!anchor)return;
    const box=anchor.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,box.right+5))+"px";
    menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,box.top-38))+"px";
  }
  window.addEventListener("resize",align,{signal});
  menu.addEventListener("focusout",e=>{if(e.relatedTarget&&!menu.contains(e.relatedTarget as Node)&&e.relatedTarget!==anchor)close();});
  function attach(el:HTMLElement,ch:Channel,description:string){
    if(!canNarrow(ch))return;
    const trigger=document.createElement("button");
    trigger.className="narrowTrack";
    trigger.title="Filter "+description;
    trigger.setAttribute("aria-label",trigger.title);
    trigger.setAttribute("aria-expanded","false");
    trigger.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4h12M4 8h8M6 12h4"/></svg>';
    el.append(trigger);
    trigger.onclick=()=>{
      if(anchor===trigger){close();return;}
      close();
      const choices=subjects(ch,stats,enemies);
      anchor=trigger;trigger.setAttribute("aria-expanded","true");
      title.textContent=ch.actor&&ch.mode!=="death"?stats.combat.names[ch.actor]:"Filter this row";
      search.hidden=choices.length<8;search.value="";
      menu.hidden=false;
      function paint(){
        const query=search.value.toLowerCase().trim();
        list.replaceChildren();
        for(const {track,label,count,scope} of choices){
          if(query&&!(label+" "+(track.spell??"")).toLowerCase().includes(query))continue;
          const button=document.createElement("button"),name=document.createElement("span"),note=document.createElement("small");
          const status=state(ch,track);
          button.setAttribute("aria-pressed",String(status==="active"));
          button.disabled=status==="elsewhere";
          name.textContent=label;
          button.title=label+(track.spell?" · "+track.spell:"");
          note.textContent=button.disabled?"On timeline":scope?scope: String(count);
          if(track.spell){
            const icon=gameIcon(stats.combat,track.spell);
            icon.setAttribute("aria-hidden","true");button.append(icon);
          }
          button.append(name,note);list.append(button);
          button.onclick=()=>{
            close(true);
            if(status==="free")replace(ch,track);
          };
        }
        if(!list.childElementCount)list.textContent=query?"No matching subjects":"No records in this pull";
      }
      search.oninput=paint;paint();
      align();
      (search.hidden?list.querySelector("button[aria-pressed=true]") as HTMLButtonElement??done:search).focus({preventScroll:true});
    };
  }
  return {attach,close};
}
