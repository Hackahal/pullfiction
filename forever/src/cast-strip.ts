import {wheelScale,zoomAt} from "./timeline-view.ts";
import type {PanelContext} from "./hud-panels.ts";
import {classes} from "./hud-data.ts";
import {timecode,stamp} from "./hud-track.ts";
import {bindTimelineDrag,panOrigin} from "./timeline-scrub.ts";
import {castOrigin,splitSpells,type CastLane,castRows,clipLayout,filterRows,preroll,type CastClip,type CastRow} from "./cast-lanes.ts";

import {auraPicker,auraMark} from "./aura-strip.ts";
import {uptimeText,type AuraRow} from "./aura-lanes.ts";
import type {Aura} from "./hud-combat.ts";

const glyph={
  fit:"M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
  search:"M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 5 6 6",
  minus:"M5 12h14",plus:"M5 12h14M12 5v14",
  expand:"M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6",
  close:"M6 6l12 12M6 18 18 6"
};
const icon=(key:keyof typeof glyph)=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+glyph[key]+'"/></svg>';
const action=(key:keyof typeof glyph,label:string)=>'<button data-act="'+key+'" data-tip="'+label+'" aria-label="'+label+'">'+icon(key)+'</button>';
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi));
const preferences=()=>({scale:.082,query:"",kind:"",spell:0,spellQuery:""});
const saved={cast:preferences(),buff:preferences(),debuff:preferences()};

export function playerStrip(bodyEl:HTMLElement,ctx:PanelContext,mode:keyof typeof saved){
  const prefs=saved[mode],isAura=mode!=="cast";
  const title={cast:"Cast",buff:"Buff",debuff:"Debuff"}[mode];
  const {stats:hud,scene:{duration}}=ctx;
  function seek(t:number,keepWindow=false){
    // A clip's lead-in can precede the left edge. Keep the clicked
    // clip under the pointer even while the playhead is off screen.
    panned=keepWindow&&t<origin;
    back.hidden=!panned;
    ctx.seek(t);
  }
  const el=bodyEl.parentElement!;
  const head=el.querySelector<HTMLElement>(".head")!;
  const close=head.querySelector<HTMLButtonElement>(".close")!;
  const controls=document.createElement("div");
  controls.className="csControls";
  controls.innerHTML=`
      <label class="csSearch">${icon("search")}<input type="search" aria-label="Search players or spells" placeholder="Player or spell"></label>
      <select aria-label="Cast type">
        <option value="">All casts</option><option value="cast">Cast time</option>
        <option value="instant">Instant</option><option value="channel">Channeled</option><option value="interrupt">Interrupted</option>
      </select>
      <div class="csSpacer"></div><button class="csReturn" data-tip="Return to playhead" aria-label="Return ${mode} timeline to playhead" hidden>↩</button><output class="csTime" aria-live="off"></output>
      ${action("minus","Zoom out")}${action("plus","Zoom in")}${action("fit","Fit pull")}<i class="csRule"></i>
      ${action("expand","Expand or restore "+title+"s")}
    `;
  head.querySelector(".push")!.before(controls);
  bodyEl.innerHTML=`
    <div class="csLine csRuler">
      <button class="csScope"></button>
      <div class="csTrack csTicks" aria-label="${title} time" role="slider" tabindex="0" aria-valuemin="0"></div>
    </div>
    <div class="csBody"></div>
    <div class="csNeedle"></div>
    `;
  const get=<T extends HTMLElement=HTMLElement>(css:string)=>el.querySelector<T>(css)!;
  const body=get(".csBody"),scope=get<HTMLButtonElement>(".csScope");
  const ruler=get(".csTicks"),needle=get(".csNeedle"),clock=get(".csTime");
  const query=get<HTMLInputElement>("input"),kind=get<HTMLSelectElement>("select");
  query.value=prefs.query;kind.value=prefs.kind;
  const zoomIn=get<HTMLButtonElement>('[data-act="plus"]'),zoomOut=get<HTMLButtonElement>('[data-act="minus"]');
  ruler.setAttribute("aria-valuemax",String(duration));
  const picker=isAura?auraPicker(el,hud,mode==="debuff",duration,ctx.time(),prefs.spell,refresh):undefined;
  if(picker)kind.remove();
  const casts=picker?[]:castRows(hud);
  const rows=hud.actors;
  const focused=()=>rows.some(r=>r.id===ctx.selected())?ctx.selected():0;
  let player=focused(),time=ctx.time(),origin=0,anchor=0,width=0,until=-1;
  let fit=isAura;
  const fitButton=el.querySelector<HTMLButtonElement>('[data-act="fit"]');
  const minScale=()=>Math.max(1,width)/Math.max(1,duration);
  const maxScale=()=>Math.max(minScale(),.24);
  const back=get<HTMLButtonElement>(".csReturn");
  let panned=false,lastOrigin=-1,lastAnchor=-1;
  let rolling:HTMLElement[]=[],lastTime=-1;
  type Lane=CastLane|AuraRow;
  type Boxes=ReturnType<typeof clipLayout<CastClip|Aura>>;
  let lanes:{track:HTMLElement;row:Lane;boxes:Boxes}[]=[];
  function layout(){
    el.style.setProperty("--scroll",(body.offsetWidth-body.clientWidth)+"px");
    const prev=width; width=ruler.clientWidth;
    if(prev!==width)until=-1;
    if(width&&(fit||prefs.scale<=minScale())){
      fit=true;origin=0;panned=false;
      if(prefs.scale!==minScale()){
        prefs.scale=minScale();
        for(const lane of lanes)lane.boxes=clipLayout<CastClip|Aura>(lane.row.clips,prefs.scale,2);
        until=-1;
      }
    }
    zoomIn.disabled=prefs.scale>=maxScale();zoomOut.disabled=prefs.scale<=minScale();
    if(fitButton)fitButton.disabled=fit;
    update(time);
  }

  function details(row:CastRow,c:CastClip){
    const info=hud.combat.spells[c.spell];
    const label=info?.name??"Spell "+c.spell;
    const target=c.target&&hud.combat.names[c.target];
    const stage=c.channel??c.windup;
    const status=stage?.outcome;
    const reason=status==="death"?"Stopped by death":status==="interrupt"?"Interrupted"+
      (stage?.by?" by "+(hud.combat.names[stage.by]??"unknown"):""):status==="unknown"?"End unconfirmed":undefined;
    const span=c.end>c.start?" – "+timecode(c.end)+"  ·  "+((c.end-c.start)/1000).toFixed(2)+"s":"";
    const type=c.channel?"Channel":c.windup?"Cast":info?.castMs?"Release only":"Instant";
    return [label,row.name+(target?" → "+target:""),type+"  ·  "+timecode(c.start)+span,reason,
      "Jump to "+timecode(preroll(c.start))].filter(Boolean).join("\n");
  }

  function mark(row:Lane,box:Boxes[number]){
    const {clip:c,x,width,slot,count}=box;
    const button=document.createElement("button");
    Object.assign(button.style,{left:(x-anchor*prefs.scale)+"px",width:width+"px",
      top:(3+slot*25/count)+"px",height:Math.max(1,25/count-1)+"px"});
    button.onclick=()=>{seek(preroll(c.start),true);button.blur();};
    if("harmful" in c){
      auraMark(button,hud,row.name,c,width,count>1);
      return button;
    }
    const info=hud.combat.spells[c.spell],outcome=(c.channel??c.windup)?.outcome;
    button.className="csClip"+(c.channel?" channel":c.windup?"":" instant")+
      (outcome==="unknown"?" unknown":outcome==="interrupt"||outcome==="death"?" stopped":"");
    button.dataset.tip=details(row,c);
    button.dataset.spell=String(c.spell);
    button.setAttribute("aria-label",button.dataset.tip.replaceAll("\n",", "));
    if(info?.icon){
      const image=document.createElement("img");
      image.alt="";image.draggable=false;image.src="/icon/"+info.icon+".png";
      image.onerror=()=>image.replaceWith(document.createTextNode(info.name.slice(0,2)));
      button.append(image);
    }
    if(!info?.icon||width>48&&count===1){
      const text=document.createElement("span");
      text.textContent=info?.name??String(c.spell);
      button.append(text);
    }
    return button;
  }
  function paint(){
    // Rebuild outside the visible interval in chunks. Playback between
    // boundaries moves one transform per lane and never recreates icons.
    const scale=prefs.scale;
    const step=[1000,2000,5000,10000,15000,30000,60000,120000,300000].find(t=>t*scale>=44)??600000;
    anchor=Math.floor(Math.max(0,origin-width/scale)/step)*step;
    until=origin+2*width/scale;
    lastOrigin=-1;
    rolling=[];
    el.style.setProperty("--sec",step*scale+"px");
    function roll(parent:HTMLElement){
      const node=document.createElement("div");
      node.className="csRoll";
      node.style.width=(Math.min(duration,until)-anchor)*scale+"px";
      rolling.push(node);parent.replaceChildren(node);
      return node;
    }
    const ticks=roll(ruler);
    for(let ms=anchor;ms<=Math.min(duration,until);ms+=step){
      const label=document.createElement("span");
      label.className="csTick";label.textContent=stamp(ms);
      label.style.left=(ms-anchor)*scale+"px";ticks.append(label);
    }
    for(const {track,row,boxes} of lanes){
      const line=roll(track);
      for(const box of boxes){
        if(box.clip.start>until)break;
        if(box.x+box.width>anchor*scale)line.append(mark(row,box));
      }
    }
  }
  function update(ms:number,playing=false){
    time=ms;
    if(ctx.selected()!==player&&focused()!==player){player=focused();refresh();return;}
    if(el.hidden||!width||lastTime===ms&&until>=0&&lastOrigin===origin)return;
    const span=width/prefs.scale;
    if(panned)origin=clamp(origin,0,duration-span);
    else if(!bodyEl.classList.contains("timeScrubbing")){
      origin=castOrigin(lastTime<0?undefined:origin,ms,span,duration,playing,ms-lastTime);
    }
    if(origin<anchor||origin+span>until)paint();
    const offset="translate3d("+((anchor-origin)*prefs.scale)+"px,0,0)";
    if(!rolling.length||lastOrigin!==origin||lastAnchor!==anchor){
      for(const node of rolling)node.style.transform=offset;
      lastOrigin=origin;lastAnchor=anchor;
    }
    needle.hidden=ms<origin||ms>origin+span;
    back.hidden=!panned;
    needle.style.transform="translateX("+clamp((ms-origin)*prefs.scale,0,width-1)+"px)";
    if(Math.floor(ms/10)!==Math.floor(lastTime/10)){
      clock.textContent=timecode(ms).slice(0,-1);
      ruler.setAttribute("aria-valuenow",String(Math.round(ms)));
      ruler.setAttribute("aria-valuetext",timecode(ms));
    }
    lastTime=ms;
  }
  function at(e:MouseEvent){
    return clamp(origin+(e.clientX-ruler.getBoundingClientRect().left)/prefs.scale,0,duration);
  }
  function select(id:number){
    ctx.select(id===player?0:id);
  }
  function refresh(){
    if(picker){
      const field=player?"spellQuery":"query";
      if(query.dataset.field!==field){query.dataset.field=field;query.value=prefs[field];}
      query.placeholder=player?"Filter "+mode+"s":"Filter players";
      query.setAttribute("aria-label",query.placeholder);
    }
    const shown:Lane[]=picker?picker.rows(player,query.value):
      splitSpells(filterRows(casts,hud.combat.spells,player,query.value,kind.value),player);
    el.classList.toggle("csFocused",!!player);
    const selection=rows.find(row=>row.id===player);
    scope.disabled=!selection;
    scope.innerHTML=selection?"<span>All players</span>"+icon("close"):"<span>All players</span><small>"+shown.length+"</small>";
    if(selection)scope.querySelector("span")!.textContent=selection.name;
    scope.dataset.tip=selection?"Show all players":"Click a name to isolate that player";
    scope.setAttribute("aria-label",selection?"Show all players":"All players");
    const scroll=body.dataset.player===String(player)?body.scrollTop:0;
    body.dataset.player=String(player);
    body.replaceChildren();
    lanes=shown.map(row=>{
      const line=document.createElement("div"),track=document.createElement("div");
      line.className="csLine";
      line.style.setProperty("--class",classes[row.role]??"#dce5f2");
      const name=document.createElement(row.spell===undefined||picker?"button":"div");
      name.className="csName";
      const label=document.createElement("span");
      const uptime="uptime" in row?uptimeText(row.uptime,duration):"";
      const count=uptime?uptime+" of pull · "+row.clips.length+(row.clips.length===1?" recorded interval":" recorded intervals"):
        row.clips.length+(row.clips.length===1?" cast":" casts");
      if(row.spell!==undefined){
        const info=hud.combat.spells[row.spell];
        name.dataset.spell=String(row.spell);
        if(picker)name.dataset.aura="";
        label.textContent=info?.name??"Spell "+row.spell;
        if(info?.icon){
          const image=document.createElement("img");
          image.src="/icon/"+info.icon+".png";image.alt="";image.draggable=false;
          name.append(image);
        }
        const total=document.createElement("small");
        total.textContent=uptime||String(row.clips.length);
        name.append(label,total);
        name.dataset.tip=label.textContent+"\n"+row.name+" · "+count+"\nSpell "+row.spell;
        if(picker){
          name.dataset.tip+="\nCompare across the raid";
          name.onclick=()=>{picker.compare(row.spell!);prefs.query="";select(0);};
        }
        name.tabIndex=0;
      }else{
        label.textContent=row.name;name.append(label);
        name.dataset.inspectPlayer=String(row.id);
        if(uptime){
          const total=document.createElement("small");
          total.textContent=uptime;name.append(total);
        }
        name.dataset.tip=row.name+"  ·  "+row.role+"\n"+count+"\nShow only "+row.name;
        name.onclick=()=>select(row.id);
      }
      track.className="csTrack";
      track.onclick=e=>{if(!(e.target as Element).closest("button"))seek(at(e));};
      line.append(name,track);body.append(line);
      return {row,track,boxes:clipLayout<CastClip|Aura>(row.clips,prefs.scale,picker?2:23)};
    });
    if(!lanes.length){
      const empty=document.createElement("div");empty.className="csEmpty";
      empty.textContent="No matching "+mode+"s in this fight";body.append(empty);
    }
    until=-1;layout();body.scrollTop=scroll;
  }
  scope.onclick=()=>select(0);
  query.oninput=()=>{
    prefs[picker&&player?"spellQuery":"query"]=query.value;
    refresh();
  };
  kind.onchange=refresh;
  ruler.dataset.tip="Drag to seek · Right-drag to pan · Wheel to zoom · Shift-wheel to scroll rows";
  back.onclick=()=>{
    panned=false;
    origin=castOrigin(undefined,time,width/prefs.scale,duration,false);
    lastOrigin=-1;
    update(time);
  };
  const unbind=bindTimelineDrag(bodyEl,(target,x)=>{
    if(!target.closest(".csTrack")||!width)return;
    const initial=origin,scale=prefs.scale;
    return pointer=>{
      const next=panOrigin(initial,pointer-x,1/scale,duration,width/scale);
      if(next===origin)return;
      panned=true;
      origin=next;
      update(time);
    };
  },target=>{
    if(!ruler.contains(target))return;
    const {left}=ruler.getBoundingClientRect(),initial=origin,scale=prefs.scale;
    return x=>seek(clamp(Math.round(initial+clamp(x-left,0,width)/scale),0,duration));
  });
  ruler.onkeydown=e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();seek(clamp(time+(e.key==="ArrowLeft"?-1:1)*1000,0,duration));
    }
  };
  function zoom(factor:number,mouse?:number){
    if(!width||!duration)return;
    const span=width/prefs.scale;
    const next=clamp(prefs.scale*factor,minScale(),maxScale());
    if(next===prefs.scale)return;
    const fraction=mouse??(panned ? .5 : clamp((time-origin)/span,0,1));
    const view=zoomAt({left:origin,span},fraction,width/next,duration,width/maxScale());
    fit=next===minScale();
    origin=view.left;
    if(fit)panned=false;
    else if(time<origin||time>origin+view.span)panned=true;
    prefs.scale=next;
    for(const lane of lanes)lane.boxes=clipLayout<CastClip|Aura>(lane.row.clips,next,picker?2:23);
    until=-1;layout();
  }
  let wheelFrame=0,by=1,anchorX=0;
  bodyEl.onwheel=e=>{
    if(!width||!(e.target as Element).closest(".csTrack"))return;
    e.preventDefault();
    if(e.shiftKey){body.scrollTop+=(e.deltaY||e.deltaX)*(e.deltaMode===1?16:1);return;}
    if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){
      panned=true;origin+=e.deltaX/prefs.scale;update(time);return;
    }
    by/=wheelScale(e);anchorX=(e.clientX-ruler.getBoundingClientRect().left)/width;
    if(!wheelFrame)wheelFrame=requestAnimationFrame(()=>{
      wheelFrame=0;zoom(by,anchorX);by=1;
    });
  };
  ruler.ondblclick=()=>{fit=true;layout();};
  const factor=isAura?1.8:1.35;
  zoomIn.onclick=()=>zoom(factor);zoomOut.onclick=()=>zoom(1/factor);
  if(fitButton)fitButton.onclick=()=>{fit=true;layout();};
  const expand=get('[data-act="expand"]');
  expand.onclick=()=>{
    el.classList.toggle("csWide");
    el.dispatchEvent(new Event("raiseTool"));
    layout();
  };
  const observer=new ResizeObserver(layout);
  observer.observe(bodyEl);
  observer.observe(body);
  close.dataset.tip="Close "+title+" timeline";
  refresh();
  return {frame:update,dispose(){
    if(picker){prefs.spell=picker.spell;picker.dispose();}
    prefs.kind=kind.value;
    cancelAnimationFrame(wheelFrame);bodyEl.onwheel=null;
    unbind();observer.disconnect();controls.remove();
    el.classList.remove("csFocused","csWide");
  }};
}
