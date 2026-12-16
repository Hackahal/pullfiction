import {layoutWaves,paintPopulation,paintWaves,waveHit,type Waves} from "./timeline-waves.ts";
import {timelineClips} from "./timeline-clips.ts";
import {animateView,followTime,resizeOverview,timeView,wheelScale,zoomAt,type TimeView} from "./timeline-view.ts";
import {bindTimelineDrag,panOrigin} from "./timeline-scrub.ts";
import {keyFor,trackLives,type channelMenu,type Channel} from "./hud-channels.ts";
import {trackHeight,trackViewport} from "./track-layout.ts";
import type {HudData} from "./hud-data.ts";
import type { Chapter, Raid } from "./raid.ts";
import { assignRows,reportLives,type Engagement } from "./engagements.ts";
import {groupAttempts,paintAttempts} from "./timeline-encounters.ts";

export function reportClock(ms:number){
  const n=Math.max(0,Math.floor(ms/1000));
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,"0")).join(":");
}
export function nearestCombat(chapters:Chapter[],at:number){
  let best=Infinity,chapter:Chapter|undefined,local=0;
  for(const c of chapters){
    if(c.reason || !c.duration)continue;
    const t=Math.max(0,Math.min(c.duration,at-c.start)),d=Math.abs(at-c.start-t);
    if(d<best){best=d;chapter=c;local=t;}
    if(!d)break;
  }
  return chapter?{chapter,local}:undefined;
}
const portraits=new Map<number,HTMLCanvasElement>();
let pendingGap:{id:number;message:string}|undefined;
let lastWindow:{start:number;length:number}|undefined;
export function encounterTimeline(root:HTMLElement,raid:Raid,fight:number,seek:(t:number)=>void,
  change:(id:number,at?:number)=>void,stats:HudData,tracks:ReturnType<typeof channelMenu>,lives:Engagement[],selectEnemy?:(m:Engagement)=>void){
  const chapter=raid.chapters.find(c=>c.id===fight)!;
  const start=Math.min(...raid.chapters.map(c=>c.start));
  const end=Math.max(...raid.chapters.map(c=>c.start+c.duration));
  const duration=end-start;
  let bosses=assignRows(lives.filter(m=>m.boss)),trash=assignRows(lives.filter(m=>!m.boss));
  const attempts=groupAttempts(raid.chapters);
  const encounterRows=new Set<HTMLElement>();
  const chapters=new Map(raid.chapters.map(c=>[c.id,c]));
  const bar=root.querySelector<HTMLElement>(".transport")!;
  const overview=bar.querySelector<HTMLCanvasElement>(".overview")!;
  const box=bar.querySelector<HTMLElement>(".viewport")!,needle=bar.querySelector<HTMLElement>(".needle")!;
  const caption=bar.querySelector<HTMLElement>(".runClock")!;
  const follow=bar.querySelector<HTMLButtonElement>(".autoScroll")!;
  const scale=bar.querySelector<HTMLInputElement>(".zoomScale")!;
  const fit=bar.querySelector<HTMLButtonElement>(".fit")!;
  const fitRaid=bar.querySelector<HTMLButtonElement>(".fitRaid")!;
  const back=document.createElement("button");
  back.className="backToTime";back.hidden=true;back.setAttribute("aria-label","Return to playhead");
  bar.querySelector(".timeRow")!.append(back);
  let panned=false,selected:Engagement|undefined;
  const view=()=>({left:from-start,span:length});
  const updateView=(v:TimeView)=>windowAt(start+v.left,v.span);
  const motion=animateView(view,updateView);
  const reveal=()=>{
    panned=false;
    motion.to(timeView(now-start-length*.5,length,duration));
    showBack();
  };
  back.onclick=reveal;
  follow.title="Follow playback · Right-drag tracks to explore";
  follow.onclick=()=>{
    if(panned||now<from||now>from+length)reveal();
    else{panned=true;showBack();}
  };
  function showBack(){
    const left=now<from,outside=left||now>from+length;
    if(follow.getAttribute("aria-pressed")!==String(!panned))follow.setAttribute("aria-pressed",String(!panned));
    if(back.hidden===outside)back.hidden=!outside;
    if(outside){
      back.classList.toggle("before",left);
      const text=left?"‹ Playhead":"Playhead ›";
      if(back.textContent!==text)back.textContent=text;
    }
  }
  const tip=bar.querySelector<HTMLElement>(".lifeTip")!,tooltip=tip.querySelector("span")!,photo=tip.querySelector("canvas")!;
  const stack=bar.querySelector<HTMLElement>(".tracks")!;
  const ruler=bar.querySelector<HTMLElement>(".scrub")!;
  // Measure available space independently of the current number of rows.
  const capacity=document.createElement("div");
  capacity.style.cssText="position:absolute;visibility:hidden;pointer-events:none;width:1px;top:0";
  bar.append(capacity);
  let budget=0;
  const sizeFor=(_ch:Channel)=>trackHeight;
  stack.classList.add("wholeTracks");
  stack.style.setProperty("--track-height",trackHeight+"px");
  let second=-1;
  let width=0,now=chapter.start,from=start,length=duration,first=true,extra=0;
  const listeners=new Set<()=>void>();
  const channels=new Map<string,{entries:Engagement[];host:HTMLElement;ch:Channel;waves:Waves;count:number;peak:number}>();
  function syncRows(rebuild=false){
    const visible=new Set(tracks.visible.map(keyFor));
    for(const [key,{host}] of channels)if(!visible.has(key)){
      hitTests.delete(host);encounterRows.delete(host);host.parentElement!.remove();channels.delete(key);
    }
    for(const ch of tracks.visible){
      if(ch.mode!=="boss"&&ch.mode!=="trash")continue;
      const key=keyFor(ch);
      const current=channels.get(key);
      if(current&&!rebuild){current.ch=ch;continue;}
      const boss=ch.mode==="boss",base=boss?bosses:trash;
      // Repack each selection separately so unrelated enemies never create blank lanes.
      const entries=ch.enemy?assignRows(trackLives(ch,base,fight,stats.enemies)):base;
      let host=current?.host;
      if(!host){
        const row=document.createElement("div");
        row.innerHTML='<button class="railTitle"></button><div><canvas></canvas></div>';
        host=row.lastElementChild as HTMLElement;
        host.className=boss?"bossLane":"trashLane";
        host.firstElementChild!.setAttribute("aria-label",(ch.enemy??(boss?"Boss":"Trash and add"))+" engagements");
        stack.append(row);bindEvents(host);
      }
      const waves=layoutWaves(entries,trackHeight);
      channels.set(key,{entries,host,ch,waves,count:entries.filter(m=>m.fight===fight).length,
        peak:Math.max(1,...waves.map(w=>w.peak))});
    }
  }
  function portrait(id:number){
    const src=raid.portraits?.[id];
    if(!src)return;
    const stored=portraits.get(id);
    if(stored)return stored;
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=80;
    const pixels=Uint8ClampedArray.from(atob(src),c=>c.charCodeAt(0));
    canvas.getContext("2d")!.putImageData(new ImageData(pixels,80,80),0,0);
    portraits.set(id,canvas);
    return canvas;
  }
  function context(canvas:HTMLCanvasElement,height:number){
    const r=Math.min(2,devicePixelRatio);
    const w=Math.round(width*r),h=Math.round(height*r);
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h){canvas.height=h;canvas.style.height=height+"px";}
    const ctx=canvas.getContext("2d")!;
    ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,width,height);
    return ctx;
  }
  const pos=(t:number)=>width*(t-from)/length;
  const hitTests=new Map<HTMLElement,(x:number,y:number)=>{m?:Engagement;group?:Engagement[]}>();
  const instances=document.createElement("div");instances.className="eventList";instances.hidden=true;bar.append(instances);
  const closeInstances=()=>{instances.hidden=true;instances.replaceChildren();};
  instances.addEventListener("focusout",e=>{if(!instances.contains(e.relatedTarget as Node|null))closeInstances();});
  instances.onkeydown=e=>{if(e.key==="Escape")closeInstances();};
  bar.addEventListener("pointerdown",e=>{if(!instances.contains(e.target as Node))closeInstances();},true);
  function showInstances(x:number,group:Engagement[]){
    closeInstances();
    const r=bar.getBoundingClientRect();
    instances.style.left=Math.max(0,Math.min(r.width-300,x-r.left-100))+"px";
    instances.classList.toggle("below",r.top<190);
    const mixed=group.some(m=>m.name!==group[0].name);
    for(const m of group){
      const b=document.createElement("button");
      const c=raid.chapters.find(c=>c.id===m.fight)!;
      const ms=m.start-c.start;
      b.textContent=(mixed?m.name+" ":"")+"#"+m.instance+" · "+reportClock(ms).slice(3)+"."+String(ms%1000).padStart(3,"0")+" · "+m.last;
      b.title=m.name+" · "+m.first+" → "+m.last+" · "+(m.end-m.start)+" ms";
      b.onclick=()=>{closeInstances();if(m.fight===fight)selectEnemy?.(m);jump(m.start);};
      instances.append(b);
    }
    instances.hidden=false;instances.scrollTop=0;instances.querySelector("button")?.focus({preventScroll:true});
  }
  function paint(){
    if(!width)return;
    closeInstances();
    bar.style.setProperty("--origin",100*(chapter.start-from)/length+"%");
    bar.style.setProperty("--extent",100*chapter.duration/length+"%");
    box.style.left=100*(from-start)/duration+"%";box.style.width=100*length/duration+"%";
    fit.setAttribute("aria-pressed",String(length===chapter.duration&&from===chapter.start));
    fitRaid.setAttribute("aria-pressed",String(length===duration));
    scale.value=String(Math.round(Math.log(duration/length)*1000/logRange));
    scale.setAttribute("aria-valuetext",reportClock(length)+" visible");
    showBack();
    const limit="min(60vh, var(--track-limit,60vh), max(96px, calc(30vh + "+extra+"px)))";
    capacity.style.height=limit;
    stack.style.maxHeight=budget?trackViewport(budget)+"px":limit;
    syncRows();
    for(const {waves,host,ch,count,peak} of channels.values()){
      const canvas=host.querySelector("canvas")!;
      const visible=waves.filter(w=>w.end>=from&&w.start<=from+length);
      const boss=ch.mode==="boss";
      const label=host.previousElementSibling as HTMLButtonElement;
      const size=sizeFor(ch);
      const row=host.parentElement!;
      tracks.decorate(row,ch);
      const summary=!!ch.expanded&&!ch.enemy;
      const byEncounter=boss&&!ch.enemy&&!summary&&length>Math.max(chapter.duration,600000);
      const mode=byEncounter?"raid":summary?"summary":"detail";
      if(!label.childElementCount||label.dataset.summary!==mode){
        label.dataset.summary=mode;
        const info=document.createElement("div"),name=document.createElement("b"),note=document.createElement("small");
        name.textContent=ch.enemy??(boss?"Bosses":"Trash & adds");
        note.textContent=byEncounter?attempts.length+" encounters":summary?"Active count":ch.actor?"Lifetime":count?count+" in pull":"Full raid";
        info.append(name,note);label.replaceChildren(info);
        label.classList.add("solo");
        const art=ch.enemy&&waves.length?portrait(waves[0].items[0].id):undefined;
        if(art){
          const copy=art.cloneNode() as HTMLCanvasElement;
          copy.getContext("2d")!.drawImage(art,0,0);copy.className="timelinePortrait";label.prepend(copy);
        }
        host.style.height=size+"px";
      }
      const ctx=context(canvas,size);
      if(byEncounter)encounterRows.add(host);else encounterRows.delete(host);
      hitTests.set(host,(px,py)=>{
        if(byEncounter)return {};
        const time=from+px*length/width;
        if(!summary)return waveHit(visible,time,py,length/width);
        const group=visible.find(w=>w.start<=time&&time<w.end)?.items.filter(m=>m.start<=time&&time<m.end);
        return group?.length?{group}:{};
      });
      ctx.fillStyle="#badcec0b";ctx.fillRect(pos(chapter.start),0,width*chapter.duration/length,size);
      if(!ch.enemy&&!byEncounter)for(const c of raid.chapters){
        if(!c.pending||boss!==(c.kind!=="Trash")||c.start>from+length||c.start+c.duration<from)continue;
        const x=pos(c.start),w=Math.max(1,pos(c.start+c.duration)-x-1);
        const color=c.kind==="Trash"?"#87a8c0":c.kind==="Kill"?"#73d3ba":"#d78070";
        ctx.fillStyle=color+"42";ctx.fillRect(x,3,w,size-6);
        ctx.fillStyle=color;ctx.fillRect(x,3,w,2);
        if(w>32){
          ctx.save();ctx.beginPath();ctx.rect(x,3,w,size-6);ctx.clip();
          ctx.fillStyle="#c7d7e3";ctx.font="600 12px Segoe UI";
          ctx.fillText(c.title,Math.max(0,x)+6,size/2+4);ctx.restore();
        }
      }
      if(byEncounter)paintAttempts(ctx,attempts,pos,width,size,fight,id=>{
        const hero=heroes.get(id);
        return hero?portrait(hero.id):undefined;
      });
      else if(summary)paintPopulation(ctx,visible,pos,peak);
      else paintWaves(ctx,visible,pos,width,portrait,id=>chapters.get(id)?.title,selected);
    }
    for(const fn of listeners)fn();
    function scrollCue(){
      stack.classList.toggle("above",stack.scrollTop>1);
      stack.classList.toggle("below",stack.scrollTop+stack.clientHeight<stack.scrollHeight-1);
    }
    stack.onscroll=scrollCue;scrollCue();
  }
  function windowAt(a:number,len:number){
    const next=timeView(a-start,len,duration);
    length=next.span;from=start+next.left;
    lastWindow={start:from,length};paint();
  }
  function pull(){motion.cancel();panned=false;windowAt(chapter.start,chapter.duration);}
  function pan(left:number){
    motion.cancel();panned=duration>length;windowAt(left,length);
  }
  if(lastWindow && chapter.start<lastWindow.start+lastWindow.length && chapter.start+chapter.duration>lastWindow.start)
    windowAt(lastWindow.start,lastWindow.length);
  else if(!lastWindow && new URLSearchParams(location.search).get("timeline")==="raid")
    windowAt(start,duration);
  else pull();
  const local=(x:number)=>from-chapter.start+x*length;
  function showGap(text:string){
    const toast=document.createElement("div");toast.className="timeGap smoke";
    toast.setAttribute("role","status");toast.textContent=text;
    root.querySelector(".timeGap")?.remove();root.append(toast);
    setTimeout(()=>toast.remove(),4200);
  }
  if(pendingGap?.id===fight)showGap(pendingGap.message);
  pendingGap=undefined;
  function jump(absolute:number){
    motion.cancel();
    const found=nearestCombat(raid.chapters,absolute);
    if(!found)return;
    panned=false;
    const actual=found.chapter.start+found.local;
    if(actual<from || actual>from+length)windowAt(found.chapter.start,found.chapter.duration);
    const diff=Math.round(actual-absolute);
    if(diff){
      const seconds=(Math.abs(diff)/1000).toFixed(3);
      const message="No playback here · "+seconds+" s "+(diff>0?"forward":"back")+" to nearest combat";
      if(found.chapter.id===fight)showGap(message);else pendingGap={id:found.chapter.id,message};
    }
    if(found.chapter.id===fight)seek(found.local);else change(found.chapter.id,found.local);
  }
  function fitWindow(a:number,len:number){
    const v=timeView(a-start,len,duration);
    panned=now<start+v.left||now>start+v.left+v.span;
    motion.to(v);
  }
  function fitClip(a:number,b:number){
    const span=Math.max(1000,b-a);
    fitWindow((a+b-span)/2,span);
  }
  function zoom(by:number,anchor=.5){
    const v=zoomAt(view(),anchor,(motion.goal?.span??length)*by,duration);
    if(now<start+v.left||now>start+v.left+v.span)panned=true;
    motion.to(v);
  }
  fit.onclick=()=>fitWindow(chapter.start,chapter.duration);
  fitRaid.onclick=()=>fitWindow(start,duration);
  const pivot=()=>now>=from&&now<=from+length?(now-from)/length:.5;
  bar.querySelector<HTMLButtonElement>(".zoomIn")!.onclick=()=>zoom(.5,pivot());
  bar.querySelector<HTMLButtonElement>(".zoomOut")!.onclick=()=>zoom(2,pivot());
  const minSpan=Math.min(1000,duration);
  const logRange=Math.log(duration/minSpan)||1;
  scale.oninput=()=>{
    motion.cancel();
    const span=duration*Math.exp(-scale.valueAsNumber*logRange/1000);
    updateView(zoomAt(view(),pivot(),span,duration));
  };
  function wheel(e:WheelEvent){
    if(!width)return;
    e.preventDefault();
    tip.hidden=true;
    if(e.shiftKey){
      const nested=(e.target as Element).closest<HTMLElement>(".auraHistory,.layers");
      const target=nested&&nested.scrollHeight>nested.clientHeight?nested:stack;
      target.scrollBy({top:(e.deltaY||e.deltaX)*(e.deltaMode===1?16:1),
        behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    }else if(Math.abs(e.deltaX)>Math.abs(e.deltaY))pan(from+e.deltaX*length/width);
    else zoom(wheelScale(e),(e.clientX-ruler.getBoundingClientRect().left)/width);
  }
  bar.addEventListener("wheel",e=>{
    if(!(e.target instanceof Element)||!e.target.closest(".scrub,.bossLane,.trashLane,.momentLane,.layers .lane"))return;
    e.stopPropagation();
    wheel(e);
  },{capture:true,passive:false});
  bar.addEventListener("pointerdown",()=>motion.cancel(),true);
  const ghost=bar.querySelector<HTMLElement>(".ghostTime")!;
  bar.addEventListener("pointermove",e=>{
    const target=e.target as Element;
    ghost.hidden=!!e.buttons||!target.closest(".scrub,.bossLane,.trashLane,.momentLane,.layers .lane");
    if(ghost.hidden)return;
    const px=e.clientX-ruler.getBoundingClientRect().left;
    if(px<0||px>width){ghost.hidden=true;return;}
    ghost.style.transform="translateX("+px+"px)";
  },true);
  bar.addEventListener("pointerleave",()=>{ghost.hidden=true;});
  function hint(x:number,msg:string,m?:Engagement){
    const img=m&&portrait(m.id);
    photo.hidden=!img;
    if(img){
      const ctx=photo.getContext("2d")!;ctx.clearRect(0,0,40,40);ctx.drawImage(img,0,0,40,40);
    }
    if(tooltip.textContent!==msg)tooltip.textContent=msg;
    tip.hidden=false;
    const bounds=bar.getBoundingClientRect(),half=tip.offsetWidth/2+8;
    tip.style.left=Math.max(half,Math.min(innerWidth-half,x))-bounds.left+"px";
    tip.style.bottom=bounds.top>=tip.offsetHeight+6?"100%":"auto";
    tip.style.top=bounds.top>=tip.offsetHeight+6?"auto":"100%";
  }
  let onRange:(a:number,b:number)=>void=()=>{};
  const clips=timelineClips(bar,{
    local,duration:chapter.duration,stopHint:()=>{tip.hidden=true;},
    jump:t=>jump(chapter.start+t),fit:(a,b)=>fitClip(chapter.start+a,chapter.start+b),
    select:(a,b)=>onRange(Math.round(a),Math.round(b))
  });
  function bindEvents(host:HTMLElement){
    const canvas=host.querySelector("canvas")!;
    function under(e:MouseEvent){
      const rect=canvas.getBoundingClientRect(),at=from+(e.clientX-rect.left)*length/width;
      return {at,...hitTests.get(host)?.(e.clientX-rect.left,e.clientY-rect.top)};
    }
    const enemyFor=(m:Engagement)=>m.fight===fight?stats.enemies?.find(v=>v.actor===m.id&&v.instance===m.instance):undefined;
    canvas.oncontextmenu=e=>{
      e.preventDefault();
      const {m,group}=under(e),enemy=m&&enemyFor(m);
      if(m)clips.open(e,m.start-chapter.start,m.end-chapter.start,enemy?["Enemy tracks",()=>tracks.openFor(enemy.id)]:undefined);
      else if(group)clips.open(e,Math.min(...group.map(a=>a.start))-chapter.start,Math.max(...group.map(a=>a.end))-chapter.start,
        ["Show enemies",()=>showInstances(e.clientX,group)]);
    };
    canvas.onpointermove=e=>{
      const {at,m,group}=under(e);
      if(!m&&!group){
        const c=raid.chapters.find(c=>c.start<=at&&at<=c.start+c.duration);
        if(c&&(c.pending||encounterRows.has(host))){
          hint(e.clientX,c.title+" · "+c.kind+" · "+reportClock(c.duration).slice(3)+"\n"+
            (c.reason??(c.pending?"Click to load this pull":"Click to seek · Double-click to fit")),heroes.get(c.id));return;
        }
      }
      if(group){
        const mixed=group.some(item=>item.name!==group[0].name);
        const summary=mixed?group.length+" enemies":group[0].name+" · "+group.length+" instances";
        hint(e.clientX,summary+"\nClick to inspect individual times",mixed?undefined:group[0]);return;
      }
      hint(e.clientX,m?m.name+" #"+m.instance+"  ·  "+m.first+" → "+m.last+"\n"+
        reportClock(m.start-start)+" – "+reportClock(m.end-start)+"  ·  "+((m.end-m.start)/1000).toFixed(2)+"s"+
        "\nDouble-click to fit · Right-click for actions":reportClock(at-start),m);
    };
    canvas.onpointerleave=()=>tip.hidden=true;
    canvas.ondblclick=e=>{
      const {m,group,at}=under(e);
      if(!m&&!group){
        const c=raid.chapters.find(c=>c.start<=at&&at<=c.start+c.duration);
        if(c)fitClip(c.start,c.start+c.duration);
      }
      if(m)fitClip(m.start,m.end);
      if(group)fitClip(Math.min(...group.map(a=>a.start)),Math.max(...group.map(a=>a.end)));
    };
    canvas.onclick=e=>{
      const {at,m,group}=under(e);tip.hidden=true;
      if(group){
        if(e.detail===1)showInstances(e.clientX,group);
        return;
      }
      if(!m){selected=undefined;jump(Math.round(at));paint();return;}
      selected=m;
      if(m.fight===fight)selectEnemy?.(m);
      paint();
    };
  }
  const unbind=bindTimelineDrag(bar,(target,x)=>{
    const run=!!target.closest(".overviewWrap");
    if(!width||(!run&&!target.closest(".scrub,.bossLane,.trashLane,.momentLane,.layers .lane")))return;
    const initial=from-start,span=length;
    // The full-run overview moves its viewport box. The zoomed tracks
    // underneath move the actual content instead.
    const msPerPixel=(run?-duration:span)/width;
    return pointer=>{
      tip.hidden=true;
      ruler.querySelector<HTMLElement>(".hoverclock")!.hidden=true;
      const next=start+panOrigin(initial,pointer-x,msPerPixel,duration,span);
      if(next!==from)pan(next);
    };
  },undefined,clips.context);
  type OverviewDrag={x:number;initial:TimeView;edge?:"left"|"right";moved:boolean;inside:boolean};
  let drag:OverviewDrag|undefined;
  function edgeAt(x:number){
    const a=width*(from-start)/duration,b=a+width*length/duration;
    // Keep a central grab region even for a four-hour raid with a tiny viewport.
    if(x>=a-6&&x<=a+Math.min(4,(b-a)*.22))return "left";
    if(x<=b+6&&x>=b-Math.min(4,(b-a)*.22))return "right";
  }
  overview.onpointerdown=e=>{
    if(e.button)return;
    overview.setPointerCapture(e.pointerId);
    const time=start+duration*e.offsetX/width;
    drag={x:e.offsetX,initial:view(),moved:false,edge:edgeAt(e.offsetX),inside:time>=from&&time<=from+length};
  };
  function overviewMove(x:number){
    if(!drag||!drag.moved&&Math.abs(x-drag.x)<3)return;
    drag.moved=true;
    const delta=(x-drag.x)*duration/width;
    if(drag.edge){
      panned=true;updateView(resizeOverview(drag.initial,drag.edge,delta,duration));
    }else pan(start+(drag.inside?drag.initial.left+delta:x*duration/width-length/2));
  }
  overview.onpointermove=e=>{
    const at=start+duration*e.offsetX/width;
    overviewMove(e.offsetX);
    const c=raid.chapters.find(c=>c.start<=at && at<=c.start+c.duration);
    const inView=at>=from&&at<=from+length;
    overview.style.cursor=drag?.edge||edgeAt(e.offsetX)?"ew-resize":drag?"grabbing":inView?"grab":"pointer";
    hint(e.clientX,drag?.moved?reportClock(from-start)+" – "+reportClock(from+length-start):
      reportClock(at-start)+"  ·  "+(c?c.title+"  ·  "+c.kind+"  ·  "+reportClock(c.duration).slice(3):"Downtime"),c&&heroes.get(c.id));
  };
  overview.onpointerup=e=>{
    if(!drag)return;
    overviewMove(e.offsetX);
    const moved=drag.moved;
    drag=undefined;tip.hidden=true;
    if(!moved)jump(Math.round(start+duration*e.offsetX/width));
  };
  overview.onpointerleave=()=>tip.hidden=true;
  overview.onpointercancel=overview.onlostpointercapture=()=>{drag=undefined;tip.hidden=true;};
  const heroes=new Map<number,Engagement>();
  for(const entry of bosses)if(!heroes.has(entry.fight))heroes.set(entry.fight,entry);
  function sectionReady(){
    lives.splice(0,lives.length,...reportLives(raid.chapters,raid.engagements??[]));
    bosses=assignRows(lives.filter(m=>m.boss));trash=assignRows(lives.filter(m=>!m.boss));
    for(const entry of bosses)if(!heroes.has(entry.fight))heroes.set(entry.fight,entry);
    syncRows(true);
    refresh();
  }
  window.addEventListener("raid-section",sectionReady);
  function refresh(){
    if(!width)return;
    tip.hidden=true;
    // Reserve the native scrollbar in the outside padding. All tracks,
    // bookmarks and the ruler must share the same horizontal time scale.
    stack.style.marginRight=(stack.clientWidth-stack.offsetWidth)+"px";
    tracks.windowEnemies(lives,from,from+length);
    const ctx=context(overview,24);
    for(const c of raid.chapters){
      const x=(c.start-start)*width/duration,w=c.duration*width/duration;
      const trash=c.kind==="Trash",current=c.id===fight;
      ctx.fillStyle=c.reason?"#60748050":trash?"#708b9b":c.kind==="Wipe"?"#c97869":"#67bcab";
      ctx.fillRect(x,trash?9:3,Math.max(1,w-1),trash?7:18);
      const hero=heroes.get(c.id),art=hero&&w>=16&&portrait(hero.id);
      if(art)ctx.drawImage(art,x+1,4,16,16);
      if(current){
        ctx.fillStyle="#e1fff9";ctx.fillRect(x,21,Math.max(2,w-1),2);
      }
    }
    paint();
  }
  const observer=new ResizeObserver(([entry])=>{width=entry.contentRect.width;refresh();});
  observer.observe(ruler);
  const available=new ResizeObserver(([entry])=>{
    const next=Math.floor(entry.contentRect.height);
    if(next && next!==budget){budget=next;paint();}
  });
  available.observe(capacity);
  const stackHeight=new ResizeObserver(([entry])=>bar.style.setProperty("--rows",entry.contentRect.height+"px"));
  stackHeight.observe(stack);
  function engagementEdges(){
    const points:{t:number;label:string}[]=[];
    for(const {entries,ch} of channels.values())for(const m of entries){
      if(ch.parent)continue;
      if(m.fight!==fight)continue;
      points.push({t:m.start-chapter.start,label:m.name+" · "+m.first});
      if(m.last!=="last seen")points.push({t:m.end-chapter.start,label:m.name+" · "+m.last});
    }
    return points;
  }
  return {duration,local,refresh,wheel,pull,hint,engagementEdges,links:clips.links,
    healthMenu(e:MouseEvent,at:number){if(at>=0&&at<=chapter.duration)clips.open(e,at,at);},
    engagementAt(canvas:HTMLElement,x:number,y:number){
      const rect=canvas.getBoundingClientRect();
      const hit=hitTests.get(canvas.parentElement!)?.(x-rect.left,y-rect.top);
      return hit?.m;
    },
    fitClip:(a:number,b:number)=>fitClip(chapter.start+a,chapter.start+b),
    onRange(fn:typeof onRange){onRange=fn;},hideHint:()=>{tip.hidden=true;},focus:(t:number,len:number)=>{
      panned=false;
      const span=Math.min(chapter.duration,len);
      windowAt(chapter.start+Math.max(0,Math.min(chapter.duration-span,t-span/2)),span);
    },tracks,sizeFor, jump:(ms:number)=>jump(chapter.start+ms),
    x:(ms:number)=>pos(chapter.start+ms),time:(ms:number)=>reportClock(chapter.start+ms-start),
    get length(){return length;},get offset(){return from-start;},origin:chapter.start-start,
    onChange(fn:()=>void){listeners.add(fn);},
    reveal(ms:number){
      motion.cancel();panned=false;
      const time=chapter.start+ms;
      if(time<from||time>from+length)windowAt(time-length/2,length);
    },
    resize(pixels:number){if(extra!==pixels){extra=pixels;paint();}},
    move(t:number,playing:boolean){
      const elapsed=chapter.start+t-now;
      now=chapter.start+t;
      if(first && (now<from || now>from+length))pull();
      first=false;
      // Only scroll a zoomed-in pull. A fitted encounter stays steady all the way to its end.
      if(playing&&!panned&&!motion.goal&&!bar.matches(".timePanning,.timeScrubbing")&&
        (length<chapter.duration||now<from||now>from+length)){
        const next=followTime(view(),now-start,duration);
        const maxLeft=Math.max(from-start,chapter.start-start+chapter.duration-length);
        const catchUp=now>from+length||elapsed<0?Infinity:from-start+Math.max(elapsed*2,length/Math.max(1,width));
        const left=Math.min(next.left,maxLeft,catchUp);
        if(Math.abs(left-(from-start))*width/length>=.5)windowAt(start+left,length);
      }
      showBack();
      needle.style.transform="translateX("+width*(now-start)/duration+"px)";
      if(Math.floor((now-start)/1000)!==second){
        second=Math.floor((now-start)/1000);
        caption.textContent=reportClock(now-start)+" / "+reportClock(duration);
      }
    },
    dispose(){window.removeEventListener("raid-section",sectionReady);clips.dispose();motion.cancel();unbind();observer.disconnect();stackHeight.disconnect();available.disconnect();},
  };
}
