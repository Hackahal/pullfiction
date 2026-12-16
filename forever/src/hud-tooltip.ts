import {node} from "./hud-evidence-list.ts";
import {lookup,referenceCache,tipKey,type Reference,type Lookup} from "./wowhead.ts";

const references=referenceCache();

// Delegate at the editor boundary. Recycled event rows, new plan stamps and
// spell icons created during playback get the same behavior without listeners
// or mutation observers per icon.
export function iconTooltips(root:HTMLElement,signal:AbortSignal){
  const box=node("div","gameTooltip"),heading=node("b"),details=node("div");
  box.id="hud-icon-tip";box.setAttribute("role","tooltip");box.hidden=true;
  const card=node("div","whBody"),credit=node("div","whSource");
  card.hidden=credit.hidden=true;
  box.append(heading,details,card,credit);root.append(box);
  const selector="img,.missingArt,.raidMark,.framePortrait,.timelinePortrait,[data-tip],svg";
  let current:HTMLElement|undefined,anchor:Element|undefined;
  let saved:Map<Element,string>=new Map(),timer=0,lastText="",priorDescription:string|null=null;
  let x=0,y=0;
  let pending=0,generation=0,key="",reference:Reference|undefined;
  function enrich(query?:Lookup){
    const next=query?tipKey(query):"";
    if(next===key)return;
    key=next;reference=undefined;lastText="";
    card.hidden=credit.hidden=true;
    clearTimeout(pending);
    const ticket=++generation;
    if(!query)return;
    const load=()=>void references.get(query).then(value=>{
      if(ticket!==generation||!value||!current)return;
      reference=value;lastText="";refresh();
    });
    if(references.has(query))load();
    else pending=window.setTimeout(load,160);
  }
  function close(){
    if(!current)return;
    for(const [el,title] of saved)if(!el.hasAttribute("title"))el.setAttribute("title",title);
    if(priorDescription==null)current.removeAttribute("aria-describedby");
    else current.setAttribute("aria-describedby",priorDescription);
    saved.clear();clearInterval(timer);box.hidden=true;enrich();
    current=undefined;anchor=undefined;lastText="";
  }
  function refresh(){
    if(!current||!anchor)return;
    if(!current.isConnected||!anchor.isConnected||!current.getClientRects().length)return close();
    const image=anchor instanceof HTMLImageElement?anchor:anchor.querySelector("img");
    const context=anchor.closest<HTMLElement>("[data-item],[data-spell]")??current;
    const query=lookup(context.dataset.item,image?.dataset.spell||context.dataset.spell);
    for(const el of [current,anchor]){
      const title=el.getAttribute("title");
      if(title){saved.set(el,title);el.removeAttribute("title");}
    }
    const explicit=current.dataset.tip||image?.dataset.tip;
    const title=explicit||saved.get(anchor)||saved.get(current)||current.getAttribute("aria-label")||"";
    const lines=title.split("\n").map(v=>v.trim()).filter(Boolean);
    const name=explicit?lines.shift():image?.alt||lines.shift();
    if(!name)return close();
    enrich(query);
    if(lines[0]===name)lines.shift();
    else if(lines[0]?.startsWith(name+" · "))lines[0]=lines[0].slice(name.length+3);
    const aura=context.dataset.aura!==undefined||image?.dataset.aura!==undefined||current.dataset.aura!==undefined;
    const rows=aura&&reference?.aura.length?reference.aura:reference?.lines;
    const rich=!!rows?.length&&!!query;
    const idLabel=query?(query.kind==="item"?"Item ":"Spell ")+query.id:"";
    if(!rich&&image?.dataset.spell&&!lines.includes(idLabel))lines.push(idLabel);
    const info=rich?context.dataset.replayTip??lines.filter(s=>s!==idLabel).join("\n"):lines.join("\n");
    const content=name+"\n"+info+"\n"+aura+"\n"+context.dataset.setCount;
    if(lastText===content)return;
    lastText=content;
    heading.textContent=name;details.textContent=info;details.hidden=!info;
    heading.style.color=context.dataset.tipColor||current.dataset.tipColor||"";
    card.hidden=credit.hidden=!rich;
    if(rich){
      const count=Number(context.dataset.setCount);
      card.replaceChildren(...rows.map(row=>{
        const active=row.tone==="bonus"&&count>=Number(/^\((\d+)\)/.exec(row.text)?.[1]);
        return node("div",active?"effect":row.tone,row.text);
      }));
      credit.textContent="Wowhead  ·  Forever     "+idLabel;
    }
    box.hidden=false;
    const w=box.offsetWidth,h=box.offsetHeight;
    box.style.left=Math.max(6,Math.min(innerWidth-w-6,x+w+22>innerWidth?x-w-12:x+14))+"px";
    box.style.top=Math.max(6,Math.min(innerHeight-h-6,y+h+24>innerHeight?y-h-12:y+16))+"px";
  }
  function open(e:PointerEvent|FocusEvent,el=e.target){
    if(!(el instanceof Element))return;
    if(el.closest(".meterEntry"))return close();
    const control=el.closest<HTMLElement>("button,[data-tip],.inspectSlot,.inspectTrait,[role=button],[title]");
    const icon=el.closest(selector)??control?.querySelector(selector);
    const owner=control??(icon instanceof HTMLElement?icon:undefined);
    if(!icon||!owner||!root.contains(owner))return close();
    if(current===owner&&anchor===icon)return;
    close();
    current=owner;anchor=icon;
    if(e instanceof PointerEvent){x=e.clientX;y=e.clientY;}
    else {const r=icon.getBoundingClientRect();x=r.right;y=r.bottom;}
    priorDescription=owner.getAttribute("aria-describedby");
    owner.setAttribute("aria-describedby",[priorDescription,box.id].filter(Boolean).join(" "));
    refresh();
    if(current)timer=window.setInterval(refresh,200);
  }
  root.addEventListener("pointerover",e=>{if(!e.buttons)open(e);},{signal});
  root.addEventListener("pointerout",e=>{
    if(current&&(!(e.relatedTarget instanceof Node)||!current.contains(e.relatedTarget)))close();
  },{signal});
  root.addEventListener("focusin",e=>{if(e.target instanceof Element&&e.target.matches(":focus-visible"))open(e);},{signal});
  root.addEventListener("focusout",close,{signal});
  root.addEventListener("pointerdown",close,{signal,capture:true});
  root.addEventListener("scroll",close,{signal,capture:true});
  window.addEventListener("blur",close,{signal});
  window.addEventListener("resize",close,{signal});
  window.addEventListener("keydown",e=>{if(e.key==="Escape")close();},{signal});
  signal.addEventListener("abort",close,{once:true});
  // Projected icons stay pointer-transparent so right-drag and wheel
  // gestures always reach the game canvas.
  return (e?:PointerEvent,icon?:HTMLElement)=>{
    if(e&&icon)open(e,icon);
    else if(current?.closest(".plateLayer"))close();
  };
}
