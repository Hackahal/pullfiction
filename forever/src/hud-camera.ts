import {modes,type CameraMode} from "./replay-camera.ts";
import {node,action} from "./hud-evidence-list.ts";

const choices:[CameraMode,string,string][]=[
  ["orbit","M12 5a7 7 0 1 1-7 7m0-7v7h7","Right-drag to orbit · Wheel to zoom"],
  ["fly","M3 9 21 3l-6 18-3-9-9-3Z","WASD · Right-drag to look"],
  ["fit","M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M9 10a1 1 0 1 1 0 .1m6 0a1 1 0 1 1 0 .1M7 15h10","Keep all living players in view"],
  ["center","M12 3v4m0 10v4M3 12h4m10 0h4M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0","Track the group at your zoom"],
  ["boss","M3 6l5 4 4-6 4 6 5-4-3 12H6L3 6Zm3 9h12","Track the encounter boss"],
  ["target","M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m5 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0","Follow your selection as it changes"],
];
export function cameraMenu(root:HTMLElement,signal:AbortSignal,hasBoss:boolean,choose:(mode:CameraMode)=>void){
  const host=root.querySelector<HTMLElement>(".cameraActions")!;
  const label=node("span"),trigger=action("",()=>toggle(!!menu.hidden),"camToggle");
  const glyph=(path:string)=>{
    const icon=node("i");
    icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+path+'"/></svg>';
    return icon;
  };
  trigger.append(glyph("M3 6h12v12H3zM15 10l6-3v10l-6-3z"),label,glyph("m7 10 5 5 5-5"));
  trigger.setAttribute("aria-label","Camera mode");trigger.setAttribute("aria-expanded","false");
  const menu=node("div","cameraMenu smoke");
  menu.hidden=true;host.prepend(trigger);root.append(menu);
  const buttons=new Map<CameraMode,HTMLButtonElement>();
  for(const [key,path,help] of choices){
    const b=action("",()=>{toggle(false);choose(key);b.blur();});
    b.setAttribute("aria-label",modes[key]);
    const text=node("span");text.append(node("b","",modes[key]),node("small","",help));
    b.append(glyph(path),text);menu.append(b);buttons.set(key,b);
    if(key==="boss")b.disabled=!hasBoss;
  }
  const help=node("small","camHelp");
  menu.append(help);
  function toggle(open:boolean){
    menu.hidden=!open;trigger.setAttribute("aria-expanded",String(open));
    if(open){
      const r=trigger.getBoundingClientRect();
      menu.style.left=Math.max(4,Math.min(r.left,innerWidth-menu.offsetWidth-5))+"px";
      menu.style.top=r.bottom+6+"px";
    }
  }
  window.addEventListener("pointerdown",e=>{
    if(!menu.hidden&&!menu.contains(e.target as Node)&&!trigger.contains(e.target as Node))toggle(false);
  },{signal,capture:true});
  window.addEventListener("keydown",e=>{
    if(e.code==="Escape"&&!menu.hidden){e.preventDefault();e.stopImmediatePropagation();toggle(false);trigger.focus();}
  },{signal,capture:true});
  let prior="";
  return (mode:CameraMode,selected:number,overhead:boolean,planning:boolean)=>{
    const state=mode+!!selected+overhead+planning;
    if(state===prior)return;
    prior=state;
    help.textContent=planning?"Fly   ·   Space / C  rise / descend\nLeft Shift  boost   ·   Esc  return to orbit":
      "Fly   ·   Space / C  rise / descend\nLeft Ctrl or Shift  boost   ·   P  play / pause\nEsc  return to orbit";
    trigger.hidden=overhead;if(overhead)toggle(false);
    label.textContent=modes[mode];trigger.title="Camera · "+modes[mode];
    buttons.get("target")!.disabled=!selected;
    buttons.get("target")!.querySelector("small")!.textContent=selected?"Follow your selection as it changes":"Select a player or enemy first";
    for(const [key,button] of buttons)button.setAttribute("aria-pressed",String(key===mode));
  };
}
