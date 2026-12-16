import {Vector3,type Camera} from "three";
import {stageGround} from "./stage.ts";
import type {Scene} from "./scene.ts";
import type {Channel} from "./hud-channels.ts";
import type {Box} from "./plan-captions.ts";
import {markerColors,markerNames,markerName,markerSpans,markerVisible,type MarkerEvent,type MarkerSpan} from "./world-markers.ts";

export function raidMark(icon:number){
  const el=document.createElement("i");
  el.setAttribute("aria-hidden","true");
  if(markerNames[icon-1]){
    el.className="raidMark";
    const index=icon-1;
    el.style.backgroundPosition=(index%4*100/3)+"% "+Math.floor(index/4)*100/3+"%";
    el.title=markerName(icon);
  }else el.textContent="#"+icon;
  return el;
}

export function markerTracks(spans:MarkerSpan[],pull:number):Channel[]{
  return [...new Set(spans.map(s=>s.icon))].sort((a,b)=>a-b).map(icon=>{
    const title=markerName(icon),rows=spans.filter(s=>s.icon===icon);
    return {mode:"event",pull,marks:{key:"world/"+pull+"/"+icon,title,subtitle:"World marker",
      description:title+" · World marker",marker:icon,items:rows.map(s=>({
        t:s.t,end:s.end,record:s.record,marker:icon,name:title+(s.placed?" placed":" cleared"),
        note:s.gap??(s.placed?s.closed===undefined?"Through pull end":"Until clear or replacement":"")
      }))}};
  });
}

export type WorldOverlay=ReturnType<typeof worldOverlay>;
export function worldOverlay(root:HTMLElement,scene:Scene,rows:MarkerEvent[],inspect:(record:number)=>void){
  const spans=markerSpans(rows,scene.duration,scene.map,stageGround(scene.floor));
  const tracks=markerTracks(spans,scene.fight);
  const position=new Vector3(),boxes:Box[]=[];
  const flags=spans.filter(s=>s.point).map(s=>{
    const el=document.createElement("button");
    el.type="button";el.className="recordedBeacon";el.hidden=true;
    el.title=markerName(s.icon)+" · Recorded world marker · Inspect placement";
    el.setAttribute("aria-label",el.title);
    el.style.setProperty("--beacon",markerColors[s.icon-1]??"#fff");
    el.append(raidMark(s.icon));el.onclick=()=>inspect(s.record);
    root.append(el);
    return {el,s,box:{x:0,y:0,w:34,h:48}};
  });
  let revision=0;
  function project(t:number,camera:Camera){
    boxes.length=0;
    for(const {el,s,box} of flags){
      let visible=markerVisible(s,t);
      if(visible){
        position.fromArray(s.point!).project(camera);
        visible=Math.abs(position.z)<=1&&Math.abs(position.x)<=1&&Math.abs(position.y)<=1;
      }
      if(el.hidden===visible){el.hidden=!visible;revision++;}
      if(!visible)continue;
      box.x=(position.x+1)*innerWidth/2;box.y=(1-position.y)*innerHeight/2-24;
      el.style.transform="translate3d("+box.x.toFixed(1)+"px,"+(box.y+24).toFixed(1)+"px,0) translate(-50%,-100%)";
      boxes.push(box);
    }
  }
  return {spans,tracks,boxes,project,get revision(){return revision;}};
}
