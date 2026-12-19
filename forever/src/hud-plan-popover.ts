import {action,node} from "./hud-evidence-list.ts";

// Menus float outside clipped and resizable editor surfaces. Keep the invoking
// control reachable when dismissing a menu or returning from a form.
export function planPopover(root:HTMLElement,signal:AbortSignal){
  const panel=node("section","planPopover smoke");
  panel.setAttribute("role","dialog");
  panel.hidden=true;root.append(panel);
  let origin:HTMLElement|undefined;
  function close(restore=true){
    if(!origin)return;
    const target=origin;
    origin=undefined;target.setAttribute("aria-expanded","false");
    panel.hidden=true;panel.replaceChildren();
    if(restore&&target.isConnected)target.focus({preventScroll:true});
  }
  function position(){
    if(!origin)return;
    const r=origin.getBoundingClientRect(),width=panel.offsetWidth,height=panel.offsetHeight;
    const x=r.left+width+8>innerWidth?r.right-width:r.left;
    const y=r.bottom+height+14>innerHeight&&r.top>height+14?r.top-height-6:r.bottom+6;
    panel.style.left=Math.max(8,Math.min(innerWidth-width-8,x))+"px";
    panel.style.top=Math.max(8,Math.min(innerHeight-height-8,y))+"px";
  }
  function reanchor(target:HTMLElement){
    if(!origin)return;
    origin.setAttribute("aria-expanded","false");
    origin=target;origin.setAttribute("aria-expanded","true");
    position();
  }
  const controls=()=>Array.from(panel.querySelectorAll<HTMLElement>("input,button,select"))
    .filter(b=>b.getClientRects().length&&!b.matches(":disabled"));
  function open(target:HTMLElement,title:string,content:HTMLElement[],kind=""){
    if(origin&&origin!==target)close(false);
    origin=target;origin.setAttribute("aria-expanded","true");
    panel.setAttribute("aria-label",title);
    panel.dataset.kind=kind;
    const head=node("div","popTitle"),dismiss=action("×",()=>close(),"dismiss");
    dismiss.setAttribute("aria-label","Close "+title);
    head.append(node("b","",title),dismiss);
    panel.replaceChildren(head,...content);panel.hidden=false;panel.scrollTop=0;
    position();
    const first=controls()[1]??dismiss;
    first.focus({preventScroll:true});
    if(first instanceof HTMLInputElement)first.select();
  }
  window.addEventListener("pointerdown",e=>{
    if(origin&&!panel.contains(e.target as Node))close(false);
  },{capture:true,signal});
  window.addEventListener("keydown",e=>{
    if(!origin)return;
    if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(!panel.contains(e.target as Node))return;
    const tab=e.key==="Tab",down=e.key==="ArrowDown",up=e.key==="ArrowUp";
    if(!tab&&(!down&&!up||e.target instanceof HTMLSelectElement))return;
    const all=controls(),i=all.indexOf(document.activeElement as HTMLElement);
    if(i<0)return;
    e.preventDefault();e.stopImmediatePropagation();
    all[(i+((tab?e.shiftKey:up)?-1:1)+all.length)%all.length].focus();
  },{capture:true,signal});
  window.addEventListener("resize",position,{signal});
  const resize=new ResizeObserver(position);resize.observe(panel);
  signal.addEventListener("abort",()=>resize.disconnect(),{once:true});
  return {open,close,reanchor,get trigger(){return origin;},get visible(){return !!origin;}};
}
