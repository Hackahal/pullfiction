import type {Conflict} from "./plan-conflicts.ts";
import type {Layer,Mark} from "./plan-document.ts";
import {drawingName} from "./plan-ink.ts";

export function conflictNotice(root:HTMLElement,signal:AbortSignal,choose:(layer:Layer,mark:Mark)=>void){
  const button=document.createElement("button"),list=document.createElement("div");
  button.className="conflicts";button.title="Conflicting destinations at this time";
  list.className="planFiles conflictList smoke";
  button.hidden=list.hidden=true;
  root.querySelector(".bar .push")!.before(button);root.append(list);
  let entries:Conflict[]=[],overlay=false;
  function close(){list.hidden=true;button.setAttribute("aria-expanded","false");}
  function show(){
    list.replaceChildren();
    const note=document.createElement("small");
    note.textContent="The last active destination takes priority in Review. Position checks still use each original instruction.";
    list.append(note);
    for(const {name,winner,others} of entries){
      const title=document.createElement("b");title.textContent=name;list.append(title);
      for(const d of [winner,...others]){
        const row=document.createElement(overlay||d.layer.locked?"div":"button");
        row.textContent=(d===winner?"Priority":"Also assigned")+" · "+(d.row+1)+" "+d.layer.name+" / "+(d.index+1)+" "+drawingName(d.mark);
        row.className=d===winner?"wins":"loses";
        if(row instanceof HTMLButtonElement)row.onclick=()=>{close();choose(d.layer,d.mark);};
        list.append(row);
      }
    }
    list.hidden=false;button.setAttribute("aria-expanded","true");
    const r=button.getBoundingClientRect();
    list.style.left=Math.max(6,Math.min(innerWidth-list.offsetWidth-6,r.left))+"px";
    list.style.top=(r.bottom+list.offsetHeight+6<innerHeight?r.bottom+6:Math.max(6,r.top-list.offsetHeight-6))+"px";
  }
  button.onclick=()=>list.hidden?show():close();
  window.addEventListener("pointerdown",e=>{
    if(!list.hidden&&e.target!==button&&!list.contains(e.target as Node))close();
  },{signal,capture:true});
  window.addEventListener("keydown",e=>{
    if(!list.hidden&&e.key==="Escape"){e.stopImmediatePropagation();e.preventDefault();close();}
  },{signal,capture:true});
  return (next:Conflict[],review=false)=>{
    if(!next.length&&!entries.length)return;
    entries=next;overlay=review;
    button.hidden=!entries.length;
    button.textContent=entries.length+" conflict"+(entries.length===1?"":"s");
    if(!entries.length)close();else if(!list.hidden)show();
  };
}
