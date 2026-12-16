import type {HudData} from "./hud-data.ts";
import type {Aura} from "./hud-combat.ts";
import {timecode} from "./hud-track.ts";
import {preroll} from "./cast-lanes.ts";
import {auraIndex,stackSections} from "./aura-lanes.ts";

function art(hud:HudData,spell:number){
  const icon=hud.combat.spells[spell]?.icon;
  if(!icon)return [];
  const img=document.createElement("img");
  img.dataset.spell=String(spell);img.dataset.aura="";
  img.alt="";img.draggable=false;img.src="/icon/"+icon+".png";
  return [img];
}

export function auraPicker(el:HTMLElement,hud:HudData,harmful:boolean,duration:number,now:number,
  preferred:number,refresh:()=>void){
  const index=auraIndex(hud,harmful,duration,now);
  let spell=index.choices.some(c=>c.spell===preferred)?preferred:index.initial;
  const type=harmful?"debuff":"buff";
  const toggle=document.createElement("button"),menu=document.createElement("div");
  toggle.className="asChoose";
  toggle.setAttribute("aria-expanded","false");
  el.querySelector(".csSearch")!.before(toggle);
  menu.className="asPicker";menu.hidden=true;
  const input=document.createElement("input"),list=document.createElement("div");
  input.type="search";input.placeholder="Find "+type+" by name or ID";
  input.setAttribute("aria-label","Find "+type);
  menu.append(input,list);el.append(menu);
  function close(){
    toggle.setAttribute("aria-expanded","false");menu.hidden=true;
    list.replaceChildren();
  }
  function display(){
    const label=document.createElement("span");
    label.textContent=spell?index.label(spell):"No "+type+"s";
    toggle.replaceChildren(...art(hud,spell),label,"⌄");
    toggle.disabled=!spell;
    toggle.dataset.tip=label.textContent+"\nChoose a "+type+" to compare across the raid";
    toggle.setAttribute("aria-label","Choose "+type+" · "+label.textContent);
  }
  function render(){
    list.replaceChildren();
    const q=input.value.trim().toLowerCase();
    for(const c of index.choices){
      if(!index.matches(c.spell,q))continue;
      const name=index.label(c.spell);
      const b=document.createElement("button"),count=document.createElement("small");
      count.textContent=c.players+" / "+hud.actors.length;
      const title=document.createElement("span");title.textContent=name;
      b.append(...art(hud,c.spell),title,count);
      b.dataset.tip=name+"\nSpell "+c.spell+" · "+c.applications+" recorded intervals";
      b.setAttribute("aria-pressed",String(c.spell===spell));
      b.onclick=()=>{spell=c.spell;close();display();refresh();toggle.focus({preventScroll:true});};
      list.append(b);
    }
    if(!list.childElementCount)list.textContent="No matching "+type+"s";
    list.scrollTop=0;
  }
  toggle.onclick=()=>{
    if(!menu.hidden){close();return;}
    input.value="";render();menu.hidden=false;toggle.setAttribute("aria-expanded","true");
    menu.style.left=Math.max(4,Math.min(el.clientWidth-menu.offsetWidth-4,toggle.offsetLeft))+"px";
    input.focus({preventScroll:true});
  };
  input.oninput=render;
  menu.onkeydown=e=>{
    const target=e.target as HTMLElement;
    if(e.key==="Escape"){close();toggle.focus();}
    else if(e.key==="ArrowDown")((target===input?list.firstElementChild:target.nextElementSibling) as HTMLElement)?.focus();
    else if(e.key==="ArrowUp")((target.previousElementSibling as HTMLElement)??input).focus();
    else if(e.key==="Enter"&&target===input)list.querySelector("button")?.click();
    else return;
    e.preventDefault();e.stopPropagation();
  };
  const events=new AbortController();
  function dismiss(e:Event){
    if(!menu.hidden&&!menu.contains(e.target as Node)&&!toggle.contains(e.target as Node))close();
  }
  for(const name of ["pointerdown","focusin"])document.addEventListener(name,dismiss,{capture:true,signal:events.signal});
  display();
  return {
    get spell(){return spell;},
    rows(player:number,query:string){
      toggle.hidden=!!player;
      if(player)close();
      return index.rows(player,spell,query);
    },
    compare(id:number){spell=id;display();},
    dispose(){events.abort();menu.remove();}
  };
}

export function auraMark(button:HTMLButtonElement,hud:HudData,player:string,a:Aura,width:number,compact:boolean){
  const name=hud.combat.spells[a.spell]?.name??"Spell "+a.spell;
  const source=hud.combat.names[a.source]??"Unknown source";
  const seconds=((a.end-a.start)/1000).toFixed(2)+"s";
  const steps=stackSections(a);
  const peak=Math.max(1,...steps.map(s=>s.count));
  const ending=a.dispelled==="exact"?"Dispelled":a.dispelled==="adjacent"?"Likely dispelled":
    ({unknown:"Last seen active · end unconfirmed",death:"Ended on death",reapply:"Reapplied",remove:"Removed"})[a.last];
  const first=a.first==="apply"?"":"First seen on "+a.first+" · ";
  const info=[name,source+" → "+player,timecode(a.start)+" – "+timecode(a.end)+"  ·  "+seconds,
    first+ending,peak>1?"Peak "+peak+" stacks":"",a.refresh.length?a.refresh.length+" refresh"+(a.refresh.length===1?"":"es"):"",
    "Jump to "+timecode(preroll(a.start))].filter(Boolean).join("\n");
  button.className="csClip asBar"+(a.last==="unknown"?" asOpen":"")+(a.dispelled?" asDispel":"");
  button.dataset.tip=info;
  button.dataset.spell=String(a.spell);button.dataset.aura="";
  button.setAttribute("aria-label",info.replaceAll("\n",", "));
  if(a.end<=a.start)return;
  const pos=(t:number)=>100*(t-a.start)/(a.end-a.start);
  if(peak>1){
    for(const step of steps){
      const segment=document.createElement("span");
      segment.className="asStack";
      const percent=pos(step.end)-pos(step.start);
      segment.style.left=pos(step.start)+"%";segment.style.width=percent+"%";
      segment.style.setProperty("--depth",String(.12+.46*step.count/peak));
      if(!compact&&percent*width>=2100)segment.textContent="×"+step.count;
      segment.dataset.tip=name+" · "+step.count+" stack"+(step.count===1?"":"s")+"\n"+
        timecode(step.start)+" – "+timecode(step.end)+"\n"+info.slice(name.length+1);
      button.append(segment);
    }
  }else if(!compact&&width>55){
    const text=document.createElement("span");text.textContent=seconds;button.append(text);
  }
  for(const ms of a.refresh){
    const tick=document.createElement("i");
    tick.className="asRefresh";tick.style.left=pos(ms)+"%";
    tick.dataset.tip=name+" · Refreshed at "+timecode(ms)+"\n"+info.slice(name.length+1);
    button.append(tick);
  }
}
