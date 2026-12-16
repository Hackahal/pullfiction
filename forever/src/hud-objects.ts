import type {Layer,Mark} from "./plan-document.ts";
import {assignee} from "./plan-review.ts";
import {drawingMeasure,drawingName,paintColor,toolOf} from "./plan-ink.ts";
import {markerNames} from "./world-markers.ts";
import {action,choice,eventList,node} from "./hud-evidence-list.ts";

type Options={
  layers:()=>Layer[];picked:()=>Set<Mark>;solo:()=>Layer|undefined;badge:(m:Mark)=>HTMLElement;
  choose:(set:Mark[])=>void;reveal:(layer:Layer)=>void;anchor:(a:NonNullable<Mark["anchor"]>)=>string;
  markName:(m:Mark)=>string|undefined;
};
type Entry={layer:Layer;mark:Mark;label:string;info:string;kind:string;index:number};
export function planObjects(root:HTMLElement,trigger:HTMLButtonElement,ops:Options){
  const panel=node("section","objectTool panel smoke"),head=node("div","head");
  panel.setAttribute("aria-label","Plan objects");
  const close=action("×",()=>toggle(false),"close");close.setAttribute("aria-label","Close objects");
  head.append(node("b","","Objects"),node("span","push"),close);
  const filters=node("div","objectFilters"),foot=node("div","objectFoot");
  const layerPick=choice("Object layer",[],"",()=>filter());
  let scope:Layer|undefined;
  layerPick.onchange=()=>{scope=ops.layers()[Number(layerPick.value)];filter();};
  const type=choice("Object type",[["all","All types"],["actor","Actors"],["drawing","Drawings"],["marker","Markers"],["point","Positions"]],"all",()=>filter());
  const query=node("input");query.type="search";query.placeholder="Find name, assignment or layer…";
  query.setAttribute("aria-label","Find plan object");query.oninput=()=>filter();
  const summary=node("span");
  let entries:Entry[]=[],shown:Entry[]=[],origin:Mark|undefined;
  let list:ReturnType<typeof eventList<Entry>>|undefined;
  function blocked(l:Layer){
    return !l.visible?"Hidden":l.locked?"Locked":ops.solo()&&ops.solo()!==l?"Isolated out":"";
  }
  const all=action("Select matches",()=>ops.choose(shown.filter(e=>!blocked(e.layer)).map(e=>e.mark)));
  all.title="Select matching objects on visible, unlocked layers";
  const clear=action("Clear",()=>ops.choose([]));
  foot.append(summary,node("span","push"),all,clear);
  filters.append(layerPick,type,query);
  panel.append(head,filters,foot);root.append(panel);
  function paint(e:Entry){
    const row=node("div","objectItem"),button=action("",()=>{},"objectPick");
    button.setAttribute("aria-pressed",String(ops.picked().has(e.mark)));
    const copy=node("div","evCopy");
    copy.append(node("b","",e.label),node("small","",e.layer.name+" · "+e.info));
    const icon=e.mark.marker||e.mark.stamp?ops.badge(e.mark):node("i","",String(e.index+1));
    icon.style.setProperty("--tone",paintColor(e.mark));
    button.append(icon,copy);
    button.title=e.label+" · "+e.layer.name+" · "+e.info+" · Ctrl to add · Shift for a range";
    button.setAttribute("aria-label","Pick "+e.label+" · "+e.layer.name+" · "+(e.index+1));
    button.onclick=ev=>{
      const additive=ev.ctrlKey||ev.metaKey;
      const selection=new Set(additive?ops.picked():[]);
      const start=ev.shiftKey?shown.findIndex(o=>o.mark===origin):-1;
      if(start!==-1){
        const end=shown.indexOf(e);
        for(const entry of shown.slice(Math.min(start,end),Math.max(start,end)+1))
          if(!blocked(entry.layer))selection.add(entry.mark);
        selection.delete(e.mark);selection.add(e.mark);
      }else{
        origin=e.mark;
        if(!selection.delete(e.mark))selection.add(e.mark);
      }
      ops.choose([...selection]);
    };
    row.append(button);
    const reason=blocked(e.layer);
    if(reason){
      button.disabled=true;
      const label=reason==="Locked"?"Unlock":reason==="Hidden"?"Show":"Exit solo";
      const unlock=action(label,()=>ops.reveal(e.layer));
      unlock.title=label+" · "+e.layer.name;unlock.setAttribute("aria-label",unlock.title);row.append(unlock);
    }
    return row;
  }
  function selection(){
    if(!list)return;
    const picked=ops.picked();
    list.forEachVisible((e,row)=>row.firstElementChild!.setAttribute("aria-pressed",String(picked.has(e.mark))));
    summary.textContent=picked.size?picked.size+" selected":shown.length+" / "+entries.length;
    clear.hidden=!picked.size;
  }
  function filter(keep=false){
    if(!list)return;
    const words=query.value.trim().toLowerCase().split(/\s+/);
    shown=entries.filter(e=>(!scope||e.layer===scope)&&(type.value==="all"||e.kind===type.value)&&
      words.every(w=>(e.label+" "+e.info+" "+e.layer.name).toLowerCase().includes(w)));
    const top=keep?list.box.scrollTop:0;
    list.set(shown,0,entries.length?"No matching objects":"Place a drawing or formation to begin.",top);
    all.disabled=!shown.some(e=>!blocked(e.layer));
    selection();
  }
  function rebuild(){
    if(!list)return;
    const layers=ops.layers();
    if(scope&&!layers.includes(scope))scope=undefined;
    layerPick.replaceChildren(new Option("All layers","-1"),...layers.map((l,i)=>new Option(l.name,String(i))));
    layerPick.value=String(scope?layers.indexOf(scope):-1);
    entries=layers.flatMap(layer=>layer.marks.map((mark,index)=>{
      const symbol=mark.marker?markerNames[mark.marker-1]:mark.stamp?ops.markName(mark)??"Ability":undefined;
      const kind=mark.token?"actor":symbol?"marker":toolOf(mark)?"drawing":"point";
      const who=mark.assignment?assignee(mark.assignment):"";
      const label=mark.note||who||symbol||mark.token||drawingName(mark);
      const what=toolOf(mark)?drawingName({...mark,note:""})+" · "+drawingMeasure(mark):mark.token||symbol||"Position";
      const info=[what,who!==label?who:"",mark.anchor?"Follows "+ops.anchor(mark.anchor):""].filter(Boolean).join(" · ");
      return {layer,mark,index,label,info,kind};
    }));
    filter(true);
  }
  function toggle(on:boolean){
    panel.hidden=!on;trigger.setAttribute("aria-pressed",String(on));
    if(!on){
      list?.dispose();list?.box.remove();list=undefined;shown=[];entries=[];origin=undefined;
      return;
    }
    list=eventList<Entry>(paint);foot.before(list.box);rebuild();
    panel.dispatchEvent(new Event("revealTool"));
  }
  trigger.onclick=()=>toggle(!!panel.hidden);
  toggle(false);
  return {panel,rebuild,selection,close:()=>toggle(false)};
}
