import type {Channel} from "./hud-channels.ts";
import {node,action} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {raidMark} from "./hud-markers.ts";
import type {HudData} from "./hud-data.ts";

export type TrackChoice={ch:Channel;name:string;note?:string;group:string};
type Group={name:string;items:TrackChoice[];actor?:number;hint?:string};
type Picker={
  menu:HTMLElement;stats:HudData;common:TrackChoice[];groups:Group[];
  status:(ch:Channel)=>"Show"|"Added"|"Add";
  add:(ch:Channel)=>void;close:()=>void;
};

export function matchingTracks(list:TrackChoice[],query:string){
  const words=query.toLowerCase().trim().split(/\s+/);
  return list.filter(item=>{
    const text=[item.name,item.group,item.note,item.ch.spell].join(" ").toLowerCase();
    return words.every(w=>text.includes(w));
  });
}

export function timelinePicker({menu,stats,common,groups,status,add,close}:Picker){
  const head=node("div","trackHead"),back=action("‹",()=>show(),"pickerBack");
  const title=node("b"),done=action("×",close,"close");
  done.setAttribute("aria-label","Close track picker");
  back.setAttribute("aria-label","Back to all tracks");
  head.append(back,title,done);
  const search=node("input"),list=node("div","pickerList");
  search.type="search";search.autocomplete="off";search.setAttribute("aria-label","Find a track");
  menu.classList.add("addTracks");
  menu.replaceChildren(head,search,list,node("div","pickerHint","Shift-click to add several tracks"));
  const all=[...common,...groups.flatMap(g=>g.items)];
  let group:Group|undefined;
  const checks=new Map<HTMLButtonElement,TrackChoice>();
  function sync(){
    for(const [button,item] of checks){
      const s=status(item.ch);
      button.disabled=s==="Added";
      button.lastElementChild!.textContent=s==="Added"?"✓":s==="Show"?"Show":"＋";
      button.setAttribute("aria-label",s+" "+item.name+" · "+item.group+(item.note?" · "+item.note:""));
    }
  }
  function entry(item:TrackChoice){
    const {ch,name,note}=item;
    const button=node("button","trackChoice");
    button.onclick=e=>{
      add(ch);
      if(e.shiftKey)sync();else close();
    };
    if(ch.spell)button.append(gameIcon(stats.combat,ch.spell));
    else if(ch.marks?.marker!==undefined)button.append(raidMark(ch.marks.marker));
    const text=node("span","",name);
    button.append(text);
    if(note)button.append(node("small","",note));
    button.append(node("strong"));
    if(ch.marks)button.title=ch.marks.description;
    checks.set(button,item);list.append(button);
  }
  function section(text:string){list.append(node("div","pickerSection",text));}
  function render(){
    list.replaceChildren();list.scrollTop=0;checks.clear();
    const q=search.value.trim();
    if(q||group){
      const results=matchingTracks(group?.items??all,q);
      let label="";
      for(const row of results){
        if(row.group!==label)section(label=row.group);
        entry(row);
      }
      if(!results.length)list.append(node("div","pickerEmpty","No matching tracks"));
    }else{
      section("Common tracks");common.forEach(entry);
      let last="";
      for(const next of groups){
        if(!next.items.length)continue;
        const kind=next.actor?"Bosses in this pull":"More tracks";
        if(kind!==last)section(last=kind);
        const b=action("",()=>show(next),"trackChoice browseGroup");
        b.append(node("span","",next.name),node("small","",next.hint??""),node("strong","","›"));
        list.append(b);
      }
    }
    sync();
  }
  function show(next?:Group){
    group=next;title.textContent=next?.name??"Add track";back.hidden=!next;
    search.value="";
    search.placeholder=next?"Search "+next.name+"…":"Find a boss, enemy or spell…";
    render();search.focus({preventScroll:true});
  }
  search.oninput=render;
  search.onkeydown=e=>{
    if(e.key==="Enter"&&!e.isComposing){
      e.preventDefault();list.querySelector<HTMLButtonElement>("button:not(:disabled)")?.click();
    }
  };
  return {show:(actor?:number)=>show(actor?groups.find(g=>g.actor===actor):undefined),sync};
}
