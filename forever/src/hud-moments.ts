import {raidMark} from "./hud-markers.ts";
import {keyFor,type Channel} from "./hud-channels.ts";
import {drawHealth} from "./hud-health.ts";
import {paintAuraTrack} from "./hud-aura-track.ts";
import {paintPhase} from "./hud-phase-track.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {spellEvents} from "./hud-combat.ts";
export {spellEvents};
import type {encounterTimeline} from "./hud-encounters.ts";
import {gameIcon} from "./hud-unit.ts";
import {stamp,timecode} from "./hud-track.ts";
import {countdown} from "./cooldowns.ts";

const glyphs={
  event:"M5 4v16M12 7v10M19 4v16",
  health:"M2 12h5l3-7 4 14 3-7h5",
  death:"M8 20v-3a8 8 0 1 1 8 0v3H8Zm2-1v-2m4 2v-2M7 11h2v2H7Zm8 0h2v2h-2Z",
  channel:"M3 12h18M6 8v8M12 5v14M18 8v8",
  cast:"M14 2 4 14h7l-1 8 10-13h-7Z",
  buff:"M12 3 3 7l1 7q2 5 8 7 6-2 8-7l1-7ZM8 12h8m-4-4v8",
  debuff:"M12 3 3 7l1 7q2 5 8 7 6-2 8-7l1-7ZM8 12h8",
  forms:"M12 3 3 8l9 5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5",
};
type Moment={open?:boolean;marker?:number;t:number;end:number;name:string;id?:number;spell?:number;note?:string;record?:number;hits?:number[];inferredHits?:number[];target?:number;delta?:number};
export function clusterCaption(items:Moment[]){
  const first=items[0].t,last=items.at(-1)!.t;
  const interval=timecode(first)+(first===last?"":" – "+timecode(last));
  const total=items.every(m=>m.delta!==undefined)?items.reduce((sum,m)=>sum+m.delta!,0):undefined;
  const value=total===undefined?"":(total<0?"−":total>0?"+":"")+Math.abs(total).toLocaleString("en-US");
  const span=last-first;
  const duration=span===0?"":span<1000?span+" ms":(span/1000).toFixed(1)+"s";
  const caption=value?[value,duration||"total"].join(" · "):[stamp(first),duration].filter(Boolean).join(" · ");
  const hint=[items.length+" events",value&&value+" total",interval].filter(Boolean).join(" · ");
  return {caption,hint};
}
export function momentCaption(m:Moment,width:number){
  const elapsed=m.end-m.t;
  const stopped=m.note?.startsWith("Interrupted");
  const unknown=m.note==="Unconfirmed"||m.note==="End unknown";
  const length=elapsed>0? (elapsed/1000).toFixed(elapsed<1000?2:1)+"s":"";
  if(stopped)return width<124?(length||"Stopped"):length?length+" · Stopped":"Stopped";
  if(unknown)return stamp(m.t)+(width>=135?" · ?":"");
  return stamp(m.t)+(width>=124&&length?" · "+length:"");
}

// Pack into as many rows as the window can show. A pile opens the individual
// events, including simultaneous ones that zooming cannot separate.
export function arrangeMoments(items:Moment[],x:(t:number)=>number,width:number,rows:number,death=false){
  type Cell={left:number;right:number;items:Moment[];back:boolean};
  const lanes=Array.from({length:rows},()=>[] as Cell[]);
  for(const item of items){
    if(x(item.end)<0||x(item.t)>width)continue;
    const anchor=x(item.t);
    const back=death && anchor>width-156;
    const min=death?Math.min(146,width/2):32;
    const left=Math.max(0,Math.min(width-min,back?anchor-min:anchor));
    const fits=(gap:number)=>lanes.find(row=>{
      const last=row.at(-1);
      return !last || Math.max(last.right,last.left+gap)+3<=left;
    });
    const lane=fits(138)??fits(32);
    if(!lane){
      const closest=lanes.reduce((a,b)=>a.at(-1)!.left>=b.at(-1)!.left?a:b);
      closest.at(-1)!.items.push(item);continue;
    }
    lane.push({left,right:Math.max(left+min,Math.min(width,x(item.end))),items:[item],back});
  }
  return lanes;
}

export type ReviewMoment={
  phase:(ch:Channel)=>void;
  linkPhase:(rule:import("./plan-timing.ts").Rule)=>void;
  moment:(actor:number,spell:number,t:number,kind:"cast"|"channel"|"buff"|"debuff",source?:number)=>void;
  trackedRecord:(index:number)=>void;
};
export function momentTrack(bar:HTMLElement,stats:HudData,timeline:Pick<ReturnType<typeof encounterTimeline>,
  "tracks"|"engagementEdges"|"x"|"local"|"sizeFor"|"wheel"|"hint"|"hideHint"|"jump">&Partial<Pick<ReturnType<typeof encounterTimeline>,"healthMenu">>,
  seek:(ms:number)=>void,select:(id:number,t:number)=>void,review:ReviewMoment){
  const stack=bar.querySelector<HTMLElement>(".tracks")!;
  const elements=new Map<string,HTMLElement>();
  const pop=document.createElement("div");pop.className="eventList";pop.hidden=true;bar.append(pop);
  const close=()=>{pop.hidden=true;pop.replaceChildren();};
  bar.addEventListener("pointerdown",e=>{if(!pop.contains(e.target as Node))close();},true);
  pop.addEventListener("focusout",e=>{if(!pop.contains(e.relatedTarget as Node|null))close();});
  pop.onkeydown=e=>{if(e.key==="Escape")close();};
  const deaths=stats.actors.flatMap(a=>a.deaths.map(t=>({t,end:t,id:a.id,name:a.name}))).sort((a,b)=>a.t-b.t);
  const c=stats.combat;
  const references:Moment[][]=[];
  function anchors(){
    const points=timeline.engagementEdges();
    for(const row of references)for(const m of row){
      points.push({t:m.t,label:m.name});
      if(m.end>m.t&&!m.open&&m.note!=="End unknown"&&m.note!=="Unconfirmed")
        points.push({t:m.end,label:m.name+" · "+(m.note||"End")});
    }
    return points;
  }
  function activate(m:Moment){
    close();
    if(m.id)select(m.id,m.t);
    seek(m.t);
  }
  function detail(m:Moment){
    const to=m.target&&c.names[m.target]?" → "+c.names[m.target]:"";
    return timecode(m.t)+(m.name?"  "+m.name:"")+to+(m.end>m.t?"  ·  "+((m.end-m.t)/1000).toFixed(1)+"s":"")+(m.note?"  ·  "+m.note:"")+
      (m.hits?.length?" · "+m.hits.length+" distinct hit times":"")+
      (m.inferredHits?.length?" · Amber marks are possible area hits":"");
  }
  function inspect(b:HTMLButtonElement,m:Moment,ch:Channel){
    const {actor,mode}=ch,{record,spell}=m;
    if(record!==undefined){
      b.title=(b.title||detail(m))+" · Right-click for combat record";
      b.oncontextmenu=e=>{e.preventDefault();close();review.trackedRecord(record);};
      return;
    }
    if(!actor||!spell||ch.marks||(mode!=="cast"&&mode!=="channel"&&mode!=="buff"&&mode!=="debuff"))return;
    b.title=(b.title||detail(m))+" · Right-click to review";
    b.oncontextmenu=e=>{e.preventDefault();close();review.moment(actor,spell,m.t,mode);};
  }
  function open(items:Moment[],left:number,ch:Channel){
    pop.replaceChildren();pop.hidden=false;
    pop.style.left=Math.min(bar.clientWidth-300,left)+"px";
    const above=bar.getBoundingClientRect().top;
    pop.classList.toggle("below",above<190);
    for(const m of items){
      const b=document.createElement("button");
      if(m.marker!==undefined)b.append(raidMark(m.marker));
      else if(m.spell)b.append(gameIcon(c,m.spell));
      b.append(detail(m));b.onclick=()=>activate(m);inspect(b,m,ch);pop.append(b);
    }
    pop.querySelector("button")?.focus({preventScroll:true});
  }
  const healthLabels=new Map<HTMLElement,HudData["bossHP"]>();
  const countdowns=new Map<HTMLElement,NonNullable<import("./hud-channels.ts").EventMarks["recovery"]>>();
  let now=0;
  function move(t:number){
    now=t;
    for(const [label,series] of healthLabels){
      const sample=atTime(series,t);
      const value=sample?"Health  "+(100*sample[1]/sample[2]).toFixed(1)+"%":"Health";
      if(label.textContent!==value)label.textContent=value;
    }
    for(const [label,{windows,player}] of countdowns){
      const current=atTime(windows,t);
      const left=current&&t<current[1]?current[2]-t:0;
      const value=player+" · "+(left?"~"+countdown(left):"Cooldown");
      if(label.textContent!==value)label.textContent=value;
    }
  }
  function paint(ch:Channel,width:number){
    const mode=ch.mode,key=keyFor(ch);
    if(mode==="boss"||mode==="trash")return;
    if(!elements.has(key)){
      const row=document.createElement("div");row.className="momentRow";
      row.innerHTML='<button class="railTitle"></button><div class="momentLane"></div>';
      elements.set(key,row);stack.append(row);
    }
    const row=elements.get(key)!;
    timeline.tracks.decorate(row,ch);
    const label=row.querySelector<HTMLElement>(".railTitle")!,lane=row.querySelector<HTMLElement>(".momentLane")!;
    lane.onwheel=e=>{if(stack.scrollHeight<=stack.clientHeight||e.ctrlKey||e.shiftKey)timeline.wheel(e);};
    const actor=ch.actor??0,spell=ch.spell;
    const unit=c.units[actor];
    const title=mode==="death"&&!actor?"Raid deaths":c.names[actor]||"Unknown";
    let items:Moment[]=[];
    const name=(id:number)=>c.spells[id]?.name??"Spell "+id;
    if(ch.marks)items=ch.marks.items;
    else if(mode==="death")items=actor?deaths.filter(d=>d.id===actor):deaths;
    else if(mode==="forms")items=(timeline.tracks.forms.get(actor)??[]).map(a=>({...a,t:a.start}));
    else if(unit){
      if(mode==="buff"||mode==="debuff"){
        items=unit.auras.filter(a=>(!spell||a.spell===spell)&&a.harmful===(mode==="debuff"))
          .map(a=>({t:a.start,end:a.end,spell:a.spell,name:name(a.spell),note:a.last==="unknown"?"End unknown":""}));
      }else if(mode==="cast")items=spellEvents(unit).filter(a=>!spell||a.spell===spell).map(a=>({...a,name:name(a.spell)}));
      else if(mode==="channel")items=(unit.channels??[]).filter(a=>!spell||a.spell===spell).map(a=>({
        t:a.start,end:a.end,spell:a.spell,hits:a.hits,inferredHits:a.inferredHits,target:a.target,name:name(a.spell),note:a.outcome==="interrupt"?"Interrupted"+(a.by&&c.names[a.by]?" by "+c.names[a.by]:""):
          a.outcome==="unknown"?"End unknown":a.outcome==="death"?"Death":""}));
    }
    // Estimated readiness must never become a snapping point for plan edits.
    if(!ch.parent&&!ch.marks?.recovery)references.push(items);
    const size=timeline.sizeFor(ch);
    const names={cast:"Casts",channel:"Channels",buff:"Buffs",debuff:"Debuffs",death:"Deaths",health:"Health",forms:"Forms",event:"Events"};
    if(!label.childElementCount||ch.marks?.phase){
      label.replaceChildren();
      const main=document.createElement("b"),sub=document.createElement("small"),info=document.createElement("div");
      main.textContent=ch.marks?.title??(spell?name(spell):names[mode]);
      sub.textContent=ch.marks?.subtitle??(mode==="death"&&!actor?items.length+" in pull":spell?names[mode].slice(0,-1)+" · "+(stats.enemies?.some(e=>e.id===actor)?title:title.split(" ")[0]):title);
      // Keep the distinguishing instance number readable even on narrow tracks.
      const suffix=title.match(/#\d+$/)?.[0];
      const condition=ch.marks?.condition;
      if(condition){
        if(!spell)sub.textContent="";
        else sub.append(" · ");
        if(condition.spell)sub.append(gameIcon(c,condition.spell)," ");
        sub.append(condition.text);
      }
      if(suffix&&actor&&!ch.marks)sub.textContent=suffix+" · "+(sub.textContent??"").replace(/ #\d+$/,"");
      info.append(main,sub);
      if(ch.marks?.marker!==undefined)label.append(raidMark(ch.marks.marker));
      else if(spell&&ch.marks?.recovery)label.append(gameIcon({spells:{[spell]:{name:ch.marks.title,icon:ch.marks.recovery.icon}}},spell));
      else if(spell)label.append(gameIcon(c,spell));
      else label.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+glyphs[mode]+'"/></svg>';
      label.append(info);
    }
    lane.replaceChildren();lane.style.height=size+"px";lane.dataset.mode=mode;
    if(ch.marks?.recovery){
      row.dataset.type=lane.dataset.mode="recovery";
      countdowns.set(label.querySelector("small")!,ch.marks.recovery);
      for(const m of ch.marks.items){
        const left=Math.max(0,timeline.x(m.t)),right=Math.min(width,timeline.x(m.end));
        if(right<=left)continue;
        const button=document.createElement("button");
        button.style.left=left+"px";button.style.width=Math.max(1,right-left)+"px";
        button.classList.toggle("cut",!!m.cut);
        button.classList.toggle("open",!!m.open);
        const range=timecode(m.t)+" – "+timecode(m.end);
        const text=ch.marks.title+" · Estimated cooldown · "+range;
        button.setAttribute("aria-label",text);
        const name=m.t===0&&m.name.startsWith("Pull ")&&right-left>130?"Carried from "+m.name:m.name;
        button.textContent=right-left>62?name+(m.cut&&right-left>190?" · Updated early":""):"";
        const hint=ch.marks.description+"\n"+m.note+(m.record!==undefined?" · Right-click for cast":"");
        button.onpointermove=e=>timeline.hint(e.clientX,hint);
        button.onpointerleave=timeline.hideHint;
        button.dataset.clipStart=String(m.t);button.dataset.clipEnd=String(m.end);
        button.onclick=()=>{timeline.hideHint();seek(m.t);};
        if(m.record!==undefined)button.oncontextmenu=e=>{
          e.preventDefault();timeline.hideHint();review.trackedRecord(m.record!);
        };
        lane.append(button);
      }
      if(!lane.childElementCount)lane.textContent="No estimated recovery in view";
      return;
    }
    if(ch.marks?.phase){
      row.dataset.type="phase";
      let reviewButton=row.querySelector<HTMLButtonElement>(".reviewPhase");
      if(!reviewButton){
        reviewButton=document.createElement("button");
        reviewButton.className="narrowTrack reviewPhase";
        reviewButton.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.5"/><path d="M10 10l4 4"/></svg>';
        row.append(reviewButton);
      }
      reviewButton.title="Review "+ch.marks.title+" occurrences";
      reviewButton.setAttribute("aria-label",reviewButton.title);
      reviewButton.onclick=()=>review.phase(ch);
      paintPhase(lane,ch.marks,timeline,width,seek,review.linkPhase);
      return;
    }
    const filtered=ch.marks?.filteredAuras;
    if(spell&&(filtered||unit&&!ch.marks)&&(mode==="buff"||mode==="debuff")&&items.length){
      const auras=filtered?.runs??unit.auras.filter(a=>a.spell===spell&&a.harmful===(mode==="debuff"));
      paintAuraTrack(lane,auras,c.names,timeline,size,width,t=>{if(actor>0)select(actor,t);seek(t);},
        a=>review.moment(actor,spell,a.start,mode,a.source),filtered?.source);
      return;
    }
    if(mode==="health"){
      const series=[...stats.bosses,...stats.actors,...stats.enemies??[]].find(a=>a.id===actor)?.hp;
      if(!series?.length){lane.textContent="No health samples in this pull";return;}
      const canvas=document.createElement("canvas");
      const dpr=Math.min(devicePixelRatio,2);
      canvas.width=width*dpr;canvas.height=size*dpr;
      const ctx=canvas.getContext("2d")!;ctx.scale(dpr,dpr);
      drawHealth(ctx,series,timeline.x,width,size);
      healthLabels.set(label.querySelector("b")!,series);
      canvas.onpointermove=e=>{
        const at=Math.round(timeline.local(e.offsetX/width));
        const sample=at>=0&&at<=series[series.length-1][0]?atTime(series,at):undefined;
        timeline.hint(e.clientX,title+" · "+(sample?timecode(sample[0])+"\n"+(100*sample[1]/sample[2]).toFixed(1)+"% health · "+sample[1].toLocaleString()+" / "+sample[2].toLocaleString():"No sample in view"));
      };
      canvas.onpointerleave=timeline.hideHint;
      canvas.onclick=e=>timeline.jump(Math.round(timeline.local(e.offsetX/width)));
      if(timeline.healthMenu&&stats.bosses.some(b=>b.id===actor)){
        canvas.dataset.health=String(actor);
        canvas.oncontextmenu=e=>{
          const at=Math.round(timeline.local((e.clientX-canvas.getBoundingClientRect().left)/width));
          timeline.healthMenu?.(e,at);
        };
      }
      lane.append(canvas);return;
    }
    const rows=Math.max(1,Math.floor(size/34));
    const lanes=arrangeMoments(items,timeline.x,width,rows,mode==="death");
    const used=lanes.filter(l=>l.length).length;
    if(!used){
      lane.textContent=!actor && mode==="cast"?"Select a player to see their casts":items.length?"No events in view":"No events in this pull";
      return;
    }
    for(const [j,list] of lanes.entries())for(const [i,cell] of list.entries()){
      const {items,left,right}=cell,m=items[0];
      const b=document.createElement("button"),label=document.createElement("span");
      const available=(list[i+1]?.left??width)-left-2;
      const w=mode==="death"?right-left:available<(mode==="forms"?71:90)?30:Math.min(available,Math.max(168,right-left));
      if(mode!=="death"){
        const duration=Math.min(w,Math.max(0,timeline.x(m.end)-Math.max(0,timeline.x(m.t))));
        b.style.setProperty("--span",duration+"px");
      }
      if(cell.back)b.className="back";
      const stopped=m.note?.startsWith("Interrupted");
      if(stopped)b.classList.add("stopped");
      b.style.left=left+"px";b.style.width=w+"px";
      b.style.top=(size-used*34)/2+j*34+1+"px";
      if(m.marker!==undefined)b.append(raidMark(m.marker));
      else if(m.spell)b.append(gameIcon(c,m.spell));
      else if(mode==="event")b.append("│");
      const cluster=items.length>1?clusterCaption(items):undefined;
      if(cluster){
        const badge=document.createElement("b");badge.textContent=String(items.length);b.append(badge);
      }
      if(w>=90||mode==="forms"&&w>=71){
        const form=m.name.replace("Thunder Lizard Form","Lizard").replace(/ Form$/,"");
        if(cluster)label.textContent=cluster.caption;
        else if(mode==="event")label.textContent=m.name||timecode(m.t);
        else if(mode==="forms")label.textContent=w<135?form:m.name;
        else if(spell)label.textContent=momentCaption(m,w);
        else label.textContent=m.name+(w>140?"  ·  "+stamp(m.t):"");
        b.append(label);
      }
      b.title=cluster?cluster.hint+" · Click to inspect":detail(m);b.setAttribute("aria-label",cluster?.hint??detail(m));
      if(items.length===1){
        inspect(b,m,ch);
        if(!ch.marks||ch.marks.marker){
          b.dataset.eventAt=String(m.t);
          if(m.spell)b.dataset.spell=String(m.spell);
          if(m.id)b.dataset.unit=String(m.id);
        }
        if(m.end>m.t){
          b.dataset.clipStart=String(m.t);b.dataset.clipEnd=String(m.end);
        }
      }
      b.onclick=()=>items.length===1?activate(m):open(items,lane.offsetLeft+left,ch);
      lane.append(b);
      if(m.end>m.t){
        const span=document.createElement("i");
        span.style.left=Math.max(0,timeline.x(m.t))+"px";span.style.top=(size-used*34)/2+j*34+30+"px";
        span.style.width=Math.max(2,timeline.x(m.end)-Math.max(0,timeline.x(m.t)))+"px";
        if(stopped)span.classList.add("stopped");
        if(m.note==="End unknown"||m.note==="Unconfirmed"){span.classList.add("unknown");b.classList.add("unknown");}
        for(const times of [m.hits,m.inferredHits]){
          let last=-Infinity;
          for(const ms of times??[]){
            const x=timeline.x(ms);
            if(x<0||x>width||x-last<3)continue;
            const mark=document.createElement("u");
            if(times===m.inferredHits)mark.className="possibleHit";
            mark.style.left=x-Math.max(0,timeline.x(m.t))+"px";
            span.append(mark);last=x;
          }
        }
        lane.append(span);
      }
    }
  }
  return Object.assign((width:number)=>{
    close();healthLabels.clear();countdowns.clear();references.length=0;
    const active=timeline.tracks.visible;
    const keys=new Set(active.map(keyFor));
    for(const [key,row] of elements)if(!keys.has(key)){row.remove();elements.delete(key);}
    for(const ch of active)paint(ch,width);
    move(now);
  },{move,anchors});
}
