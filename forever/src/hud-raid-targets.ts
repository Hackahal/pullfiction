import {action,node} from "./hud-evidence-list.ts";
import {raidMark} from "./hud-markers.ts";
import {markerColors,markerName} from "./world-markers.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {unitKeys} from "./hud-hostiles.ts";
import {copyRaidTargets,raidTargetClips,type RaidTarget} from "./raid-targets.ts";
import type {Scene} from "./scene.ts";
import type {PositionAt} from "./plan-review.ts";
import type {Layer} from "./plan-document.ts";
import type {Unit} from "./log.ts";

export type RaidTargets=ReturnType<typeof raidTargets>;
export function raidTargets(stats:HudData,scene:Scene,at:PositionAt,redraw:()=>void){
  const key=unitKeys(stats.enemies),units=new Map<number,Unit>();
  for(const u of scene.units)if(key(u))units.set(key(u),u);
  const duration=scene.duration;
  let enabled=true,expanded=false,isolated=false,copyVisible=false;
  let copied:Layer|undefined,signature="";
  const row=node("div","layerRow recordedTargets");
  let copy:((layer:Layer,skipped:string[])=>void)|undefined;
  let jump:((c:RaidTarget)=>void)|undefined;
  let clips:RaidTarget[]=[];
  const pct=(t:number)=>100*t/duration+"%";
  const lanes=node("div","layerObjects"),head=node("div","layerHead"),title=node("div","railTitle");
  const eye=action("",()=>{
    enabled=copyVisible||!enabled;copyVisible=false;copied=undefined;signature="";
    visibility();redraw();
  },"eye");
  eye.title="Show or hide recorded raid markers";eye.setAttribute("aria-label",eye.title);
  eye.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12Q12 -3 22 12 12 27 2 12ZM9 12a3 3 0 106 0 3 3 0 10-6 0"/></svg>';
  const toggle=action("",()=>{expanded=!expanded;visibility();},"targetList");
  const save=action("Copy",()=>{
    if(!copy)return;
    const {layer,skipped}=copyRaidTargets(clips,units,at);
    if(layer.marks.length&&!skipped.length){
      copied=layer;signature=JSON.stringify(layer);expanded=false;
    }
    copy(layer,skipped);visibility();redraw();
  },"copyTargets");
  save.title="Copy to an editable layer with recorded times and unit anchors";
  save.setAttribute("aria-label",save.title);
  title.append(eye,toggle,save);
  const overview=node("div","lane"),summary=node("div","clips");overview.append(summary);
  head.append(title,overview);row.append(head,lanes);
  function visibility(){
    eye.setAttribute("aria-pressed",String(enabled&&!copyVisible));row.classList.toggle("muted",!enabled||copyVisible);
    toggle.setAttribute("aria-expanded",String(expanded));
    toggle.replaceChildren(node("span","",(expanded?"▾ ":"▸ ")+"Raid markers"),node("small","","From log"));
    lanes.hidden=!expanded;row.hidden=!clips.length||isolated;
  }
  function refresh(){
    clips=raidTargetClips(stats.unitMarkers??{},stats.combat.names,duration);
    lanes.replaceChildren();summary.replaceChildren();
    const icons=[...new Set(clips.map(c=>c.icon))].sort((a,b)=>b-a);
    icons.forEach((icon,index)=>{
      const sub=node("div","objectRow"),name=node("div","objectName"),lane=node("div","lane"),track=node("div","clips");
      name.append(raidMark(icon),markerName(icon));lane.append(track);sub.append(name,lane);lanes.append(sub);
      for(const c of clips.filter(c=>c.icon===icon)){
        const label=markerName(icon)+" · "+c.name+" · "+(c.start/1000).toFixed(1)+"–"+(c.end/1000).toFixed(1)+"s";
        for(const target of [summary,track]){
          const part=action("",()=>jump?.(c),"targetSpan");
          part.style.left=pct(c.start);part.style.width=pct(c.end-c.start);
          part.style.setProperty("--tone",markerColors[icon-1]);
          if(target===summary){
            part.style.top=100*index/icons.length+"%";part.style.height=100/icons.length+"%";
          }else part.append(raidMark(icon),c.name);
          part.dataset.tip=label+"\nJump to first observation";
          part.setAttribute("aria-label","Jump to "+label);
          target.append(part);
        }
      }
    });
    visibility();
  }
  refresh();
  return {refresh,
    icon(id:number,t:number){
      const history=stats.unitMarkers?.[id];
      return enabled&&!copyVisible&&!isolated&&history?atTime(history,t)?.[1]??0:0;
    },
    mount(parent:HTMLElement,solo:boolean,layers:Layer[],onCopy:typeof copy,onJump:typeof jump){
      if(copied&&!layers.includes(copied)){
        const restored=layers.find(l=>l.name===copied?.name&&JSON.stringify(l)===signature);
        if(restored)copied=restored;
      }
      const suppress=!!copied&&layers.includes(copied)&&copied.visible;
      if(suppress!==copyVisible||isolated!==solo)redraw();
      copyVisible=suppress;
      isolated=solo;copy=onCopy;jump=onJump;save.disabled=layers.length>=256||clips.length>2000;
      if(clips.length||!stats.unitMarkers)parent.append(row);
      visibility();
    },
    restore(){isolated=false;copyVisible=false;}
  };
}
