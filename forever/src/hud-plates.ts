import type {HudPulse} from "./hud-schedule.ts";
import {setLabel as put} from "./hud-text.ts";
import {Vector3,type PerspectiveCamera,type OrthographicCamera} from "three";
import {arrangePlates,type LabelAnchor,type Obstacle,type PlateBox} from "./plate-layout.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {castDuration,castFill,type combatClock,type Aura,type Cast} from "./hud-combat.ts";
import {gameIcon} from "./hud-unit.ts";
import {node} from "./hud-evidence-list.ts";
import {unitKeys} from "./hud-hostiles.ts";
import {auraSweep,plateAuras} from "./plate-data.ts";
import {raidMark} from "./hud-markers.ts";
import {markerColors,markerName} from "./world-markers.ts";
import type {Unit} from "./log.ts";
import type {prepareFrame} from "./frame.ts";

type Rows=ReturnType<ReturnType<typeof prepareFrame>>;
type Point={id:number;x:number;y:number;footX:number;footY:number;hot:number;dead:boolean;boss:boolean;cast?:Cast;mark:number;auras:Aura[];plain:boolean;opacity?:number};

function makePlate(){
  const el=node("div","actorPlate"),link=node("i","leader"),name=node("b"),hp=node("div","plateHP"),fill=node("i");
  const cast=node("div","plateCast"),progress=node("i"),label=node("span"),remaining=node("small");
  const pct=node("span","plateValue"),badges=node("div","plateBuffs"),mark=node("div","plateMark");
  cast.append(progress,label,remaining);hp.append(fill,name,pct);el.append(link,mark,badges,hp,cast);
  return {el,link,name,hp,fill,cast,progress,label,remaining,mark,pct,badges,
    slots:[] as {a:Aura;box:HTMLElement;count:HTMLElement;timer:HTMLElement}[],
    active:undefined as Aura[]|undefined,spell:0,style:"",fraction:-1,unit:0,x:0,y:0,height:0,left:NaN,top:NaN};
}
type Plate=ReturnType<typeof makePlate>;
function auraTime(ms:number){
  return ms>60000?Math.ceil(ms/60000)+"m":String(Math.ceil(ms/1000));
}
function updateAuras(plate:Plate,active:Aura[],t:number,c:HudData["combat"]){
  const {slots,badges}=plate;
  while(slots.length>active.length)slots.pop()!.box.remove();
  for(let i=0;i<active.length;i++){
    const a=active[i];
    let slot=slots[i];
    if(!slot){
      const box=node("div","plateAura"),count=node("b"),timer=node("small");
      box.dataset.aura="";box.append(count,timer);badges.append(box);
      slot=slots[i]={a,box,count,timer};
    }
    const {box,count,timer}=slot;
    if(slot.a!==a||!box.dataset.spell){
      slot.a=a;
      box.classList.toggle("harmful",a.harmful);
      box.dataset.spell=String(a.spell);
      box.replaceChildren(gameIcon(c,a.spell),count,timer);
    }
    const stacks=atTime(a.changes,t)?.[1]??1;
    const left=a.last==="unknown"?"":auraTime(a.end-t);
    put(count,stacks>1?String(stacks):"");
    put(timer,left);
    const fraction=auraSweep(a,t);
    if(box.dataset.progress!==String(fraction)){
      box.dataset.progress=String(fraction);box.style.setProperty("--elapsed",fraction+"%");
    }
    const text=(c.spells[a.spell]?.name??"Spell "+a.spell)+"\n"+(a.harmful?"Debuff":"Buff")+" · "+(c.names[a.source]??"Unknown source")+
      (stacks>1?" · "+stacks+" stacks":"")+(left?"\n"+left+(left.endsWith("m")?"":"s")+" left":"\nEnd unobserved");
    if(box.dataset.tip!==text)box.dataset.tip=text;
  }
}

export function nameplates(root:HTMLElement,canvas:HTMLCanvasElement,stats:HudData,heights:Map<Unit,number>,
  colors:Map<number,string>,signal:AbortSignal,redraw:()=>void,
  enabled:{enemy:boolean;friendly:boolean},tip:(e?:PointerEvent,icon?:HTMLElement)=>void,targets?:import("./hud-raid-targets.ts").RaidTargets,
  nameSeats?:ReadonlyMap<number,import("./player-names.ts").NameSeat>){
  const keyOf=unitKeys(stats.enemies);
  const known=new Map([...stats.actors,...stats.enemies??[]].map(a=>[a.id,a]));
  const nameHits:(Obstacle&{id:number;depth:number})[]=[];
  const enemy=(id:number)=>known.has(id)&&!colors.has(id);
  const bosses=new Set(stats.enemies?.filter(m=>m.boss).map(m=>m.id));
  const plane=node("div","plateLayer");root.prepend(plane);
  const prior=new Map<number,{dx:number;dy:number}>();
  const pool:ReturnType<typeof makePlate>[]=[],live=new Map<number,ReturnType<typeof makePlate>>();
  const point=new Vector3(),seen=new Map<number,Point>();
  let placed:PlateBox[]=[],hover=0,highlight=0,last=-Infinity,raf=0;
  const visible=new Set<number>();
  const cached=new Map<number,{version:number;detail:boolean;selected:number;list:Aura[]}>();
  let lastDraw=0;
  const invalidate=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;redraw();});};
  // Read frame geometry after layout changes, never during camera motion.
  let obstacles:Obstacle[]=[],measure=0;
  const observe=new ResizeObserver(schedule);
  function schedule(){
    if(measure||signal.aborted)return;
    measure=requestAnimationFrame(()=>{
      measure=0;
      const next:Obstacle[]=[];
      for(const el of root.querySelectorAll<HTMLElement>(".unitCard,.panel,.transport,.planTools,.mapTools")){
        observe.observe(el);
        const {left,top,width,height}=el.getBoundingClientRect();
        if(width&&height)next.push({left,top,width,height});
      }
      if(JSON.stringify(obstacles)!==JSON.stringify(next)){obstacles=next;invalidate();}
    });
  }
  schedule();
  window.addEventListener("resize",schedule,{signal});
  root.addEventListener("pointerup",schedule,{capture:true,signal});
  root.addEventListener("animationend",e=>{
    if((e.target as Element).matches(".unitCard,.panel,.planTools,.mapTools"))schedule();
  },{signal});
  signal.addEventListener("abort",()=>{
    observe.disconnect();cancelAnimationFrame(measure);cancelAnimationFrame(raf);
    canvas.title="";canvas.style.cursor="";
  },{once:true});
  function hitPlate(x:number,y:number){
    for(const b of placed){
      const dx=x-b.left,dy=y-b.top;
      if(dx<0||dx>=b.width||dy<0||dy>=b.height)continue;
      // The unoccupied space beside an aura row still belongs to the scene.
      const plate=live.get(b.id)!;
      if(!plate.mark.hidden&&dy<34&&Math.abs(dx-b.width/2)>16)continue;
      const count=plate.slots.length,ay=dy-(plate.mark.hidden?0:34);
      if(count&&ay>=0&&ay<23&&(ay>=20||dx>=count*22||dx%22>=20))continue;
      return b;
    }
  }
  function pick(x:number,y:number){
    const b=hitPlate(x,y);
    if(b)return b.id;
    let nearest:typeof nameHits[number]|undefined;
    for(const hit of nameHits){
      if(x>=hit.left&&x<hit.left+hit.width&&y>=hit.top&&y<hit.top+hit.height&&(!nearest||hit.depth<nearest.depth))nearest=hit;
    }
    if(nearest)return nearest.id;
    let found=0,best=Infinity;
    for(const p of seen.values()){
      const dx=p.footX-p.x,dy=p.footY-p.y;
      const u=Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1)));
      const d=Math.hypot(p.x+u*dx-x,p.y+u*dy-y);
      if(d<p.hot&&d<best){best=d;found=p.id;}
    }
    return found;
  }
  function pointer(id:number){
    if(id===hover)return;
    hover=id;canvas.style.cursor=id?"pointer":"";
    canvas.title=id?(known.get(id)?.name??"")+" · Click to select"+(colors.has(id)?" · Shift-click or double-click to inspect":""):"";
    invalidate();
  }
  let hold:{x:number;y:number;icon?:HTMLElement}|undefined;
  function iconAt(b:PlateBox,x:number,y:number){
    const plate=live.get(b.id)!;
    const dx=x-b.left,dy=y-b.top;
    if(!plate.mark.hidden&&dy<34)return plate.mark;
    if(plate.slots.length&&dy<(plate.mark.hidden?21:55))return plate.slots[Math.floor(dx/22)]?.box;
    if(!plate.cast.hidden&&dy>=b.height-22)return plate.cast;
  }
  canvas.addEventListener("pointermove",e=>{
    hold=undefined;
    if(e.buttons){tip(e);return;}
    const x=e.clientX,y=e.clientY;
    const b=hitPlate(x,y);
    if(b)hold={x,y,icon:iconAt(b,x,y)};
    tip(e,hold?.icon);
    pointer(b?.id??pick(x,y));
  },{signal});
  canvas.addEventListener("pointerdown",e=>{hold=undefined;tip(e);},{signal});
  canvas.addEventListener("pointerleave",e=>{hold=undefined;pointer(0);tip(e);},{signal});
  const roster=root.querySelectorAll<HTMLElement>(".roster button");
  roster.forEach((b,i)=>{
    b.addEventListener("pointerenter",()=>{highlight=stats.actors[i].id;invalidate();},{signal});
    b.addEventListener("pointerleave",()=>{highlight=0;invalidate();},{signal});
  });
  function draw(rows:Rows,camera:PerspectiveCamera|OrthographicCamera,t:number,selected:number,focus:number,clock:(id:number)=>ReturnType<typeof combatClock>|undefined,playing:boolean,pulse:HudPulse,guide?:ReadonlySet<number>){
    const w=innerWidth,h=innerHeight,now=performance.now();
    const jump=t<last||t-last>450;
    if(jump){prior.clear();cached.clear();hold=undefined;tip();hover=0;canvas.style.cursor="";canvas.title="";}
    const blend=jump?1:Math.max(.2,1-Math.exp(-(now-lastDraw)/48));
    lastDraw=now;last=t;
    seen.clear();
    nameHits.length=0;
    const labels:LabelAnchor[]=[];
    for(const {unit,pose} of rows){
      if(pose.kind==="unknown")continue;
      const id=keyOf(unit),height=heights.get(unit);
      if(!id||!height||!known.has(id))continue;
      // Keep boss health visible between casts. Adds only need a plate
      // while casting a mechanic featured in the guide.
      // Use the combat clock so lead-in drawings never start the bar early.
      const guided=guide&&unit.type==="NPC"&&pose.deadSince===undefined?clock(id):undefined;
      const activeCast=guided?.castAt(t)??guided?.interruptedAt(t);
      if(guide&&!bosses.has(id)&&(!activeCast||!guide.has(activeCast.spell)))continue;
      point.set(pose.x,pose.y,pose.z+.15).project(camera);
      if(point.z>1||point.z< -1)continue;
      const footX=(1+point.x)*w/2,footY=(1-point.y)*h/2;
      if(footX< -40||footX>w+40||footY<0||footY>h+120)continue;
      const dead=pose.deadSince!==undefined,friendly=colors.has(id),boss=bosses.has(id);
      const hot=Math.max(8,Math.min(38,h*camera.projectionMatrix.elements[5]*(1-point.z)/(5*camera.near)));
      const plain=friendly&&id!==selected;
      const seat=plain?nameSeats?.get(id):undefined;
      if(seat)point.copy(seat.anchor);
      else point.set(pose.x,pose.y,pose.z+(dead?.4:height));
      point.applyMatrix4(camera.matrixWorldInverse);
      const depth=-point.z;
      point.applyMatrix4(camera.projectionMatrix);
      const x=(1+point.x)*w/2,y=(1-point.y)*h/2;
      if(point.z>1||point.z< -1)continue;
      let labelY=y-8;
      if(seat&&depth>0){
        const px=h*.5*camera.projectionMatrix.elements[5]*seat.pitch/depth;
        const top=y-seat.top*px;
        nameHits.push({id,depth,left:x-seat.half*px,top,width:2*seat.half*px,height:(seat.top-seat.bottom)*px});
        labelY=top-3;
      }
      const mark=guide?0:targets?.icon(id,t)??0;
      const p:Point={id,x,y,footX,footY,hot,dead,boss,mark,auras:[],plain,opacity:pose.opacity};
      seen.set(id,p);
      const show=!!guide||(friendly?enabled.friendly||!plain:enabled.enemy);
      if(!show&&!mark)continue;
      const detail=id===selected||id===focus||id===highlight;
      if(dead&&!detail&&id!==hover&&!mark||x<0||x>w||y<38||y>h)continue;
      const index=guide||!show||friendly&&!detail||dead?undefined:clock(id);
      const cast=p.cast=activeCast??index?.castAt(t)??index?.interruptedAt(t);
      // Reserve space below the name so it doesn't jump when casting.
      if(guide&&boss&&!cast)labelY-=22;
      const rank=id===selected?0:id===focus?1:id===highlight||id===hover&&!hold?2:boss||mark?3:cast?4:!friendly?5:7;
      if(!dead&&index&&(detail||boss||!friendly&&colors.has(selected))){
        let priorAuras=cached.get(id);
        const version=index.auraVersion(t);
        if(!priorAuras||priorAuras.selected!==selected||priorAuras.detail!==detail||priorAuras.version!==version){
          const active=index(t).auras;
          const list=plateAuras(detail||boss?active:active.filter(a=>a.harmful),friendly,selected,detail,enemy,detail?5:boss?3:2);
          priorAuras={version,selected,detail,list};cached.set(id,priorAuras);
        }
        p.auras=priorAuras.list;
      }
      const length=known.get(id)!.name.length;
      if(plain&&!mark&&!cast&&!p.auras.length)continue;
      const width=guide?224:!show?34:plain?Math.max(cast?156:34,p.auras.length*22)
        :Math.max(detail?166:boss?154:cast?150:hot<12?104:118,Math.min(215,length*7+48));
      const bar=!show||plain?0:26;
      labels.push({id,x,y:labelY,width,height:bar+(cast?22:0)+(p.auras.length?23:0)+(mark?34:0),rank,hold:id===hover?hold:undefined});
      if(!live.has(id))prior.delete(id);
    }
    placed=arrangePlates(labels,w,h,prior,guide?[]:obstacles);
    visible.clear();
    for(const box of placed)visible.add(box.id);
    for(const [id,plate] of live)if(!visible.has(id)){
      live.delete(id);pool.push(plate);plate.el.hidden=true;plate.unit=0;
    }
    let moving=false;
    for(const b of placed){
      const p=seen.get(b.id)!,{cast,id,dead,mark,auras,plain}=p;
      const actor=known.get(id)!,friendly=colors.has(id),boss=bosses.has(id);
      let plate=live.get(id);
      if(!plate){
        plate=pool.pop()??makePlate();
        if(!plate.el.parentNode)plane.append(plate.el);
        live.set(id,plate);
      }
      const {el,name,hp,fill,link,label,progress,remaining,pct}=plate;
      if(el.hidden)el.hidden=false;
      if(p.opacity!==undefined||el.style.opacity)el.style.opacity=p.opacity?.toFixed(3)??"";
      const interrupted=cast?.outcome==="interrupt"&&t>=cast.end;
      const over=b.rank===2||id===hover;
      const style=[id,b.rank,over,dead,b.width,plain,!!guide,cast?.start,interrupted,mark].join("/");
      const changed=plate.style!==style;
      if(changed){
        plate.style=style;
        el.className="actorPlate"+(b.rank===0?" chosen":b.rank===1?" focused":over?" over":"")+
          (plain?" plain":"")+(friendly?" ally":"")+(boss||friendly&&!plain?" major":"")+
          (interrupted?" stopped":cast?.channel?" channel":"");
        el.style.width=b.width+"px";
        el.style.setProperty("--unit",dead?"#858b91":colors.get(id)??(boss?"#f29489":"#dc8881"));
        const show=!!guide||(friendly?enabled.friendly||!plain:enabled.enemy);
        put(name,actor.name);
        hp.hidden=!show||plain;
        plate.cast.hidden=!cast;
        plate.mark.hidden=!mark;
        if(mark){
          plate.mark.replaceChildren(raidMark(mark));
          plate.mark.style.setProperty("--tone",markerColors[mark-1]);
          plate.mark.dataset.tip=markerName(mark)+" · "+actor.name+"\nRecorded raid marker · Plan → Raid markers";
        }
        el.setAttribute("aria-label",actor.name+(cast?" · "+stats.combat.spells[cast.spell]?.name:""));
      }
      if(!plain&&(changed||pulse.health||plate.unit!==id)){
        const sample=atTime(actor.hp,t);
        const fraction=dead?0:sample&&sample[2]>0?Math.max(0,Math.min(1,sample[1]/sample[2])):-1;
        if(plate.fraction!==fraction||plate.unit!==id||changed){
          plate.fraction=fraction;fill.style.transform="scaleX("+Math.max(0,fraction)+")";
          hp.classList.toggle("unread",fraction<0);
          put(pct,dead?"Dead":fraction<0?"":fraction>0&&fraction<.01?"<1%":Math.round(fraction*100)+"%");
        }
      }
      if(cast&&(changed||pulse.motion||plate.unit!==id||plate.spell!==cast.spell)){
        const spell=stats.combat.spells[cast.spell]?.name??"Spell "+cast.spell;
        if(plate.spell!==cast.spell){
          plate.spell=cast.spell;
          plate.cast.querySelector("img,.missingArt")?.remove();
          const img=gameIcon(stats.combat,cast.spell);img.setAttribute("aria-hidden","true");plate.cast.prepend(img);
          plate.cast.dataset.spell=String(cast.spell);
        }
        const by=cast.by?stats.combat.names[cast.by]?.split(" ")[0]:undefined;
        const target=cast.target?stats.combat.names[cast.target]:undefined;
        const duration=castDuration(cast);
        const left=(cast.outcome==="unknown"?"~":"")+(Math.max(100,cast.start+duration-t)/1000).toFixed(1);
        put(label,interrupted?"Interrupted"+(by?" · "+by:""):spell);
        put(remaining,interrupted?"":left+"s");
        const message=spell+"\n"+actor.name+(target?" → "+target:"")+"\n"+
          (interrupted?"Interrupted"+(by?" by "+by:""):(cast.channel?"Channel":"Cast")+" · "+left+"s left");
        if(plate.cast.dataset.tip!==message)plate.cast.dataset.tip=message;
        progress.style.transform="scaleX("+castFill(cast,t)+")";
      }
      if((auras.length||plate.slots.length)&&(plate.active!==auras||pulse.log)){
        updateAuras(plate,auras,t,stats.combat);
        plate.active=auras;
      }
      if(b.height!==plate.height){
        plate.height=b.height;el.style.height=b.height+"px";
      }
      // Ease changes of stacking slot, never the projected camera position.
      const offsetX=b.left-b.x,offsetY=b.top-b.y;
      if(!guide&&!jump&&plate.unit===id&&!b.hold&&Math.abs(offsetX-plate.x)+Math.abs(offsetY-plate.y)<200){
        const dx=(plate.x-offsetX)*(1-blend),dy=(plate.y-offsetY)*(1-blend);
        if(Math.abs(dx)+Math.abs(dy)>4){
          b.left+=Math.round(dx);b.top+=Math.round(dy);moving=true;
        }
      }
      plate.x=b.left-b.x;plate.y=b.top-b.y;plate.unit=id;
      const dx=p.x-b.left-b.width/2,dy=p.y-b.top-b.height;
      const distance=Math.hypot(dx,dy);
      const hide=plain&&!mark||distance<(guide&&!cast?37:15);
      if(link.hidden!==hide)link.hidden=hide;
      if(!hide)link.style.transform="rotate("+Math.atan2(dy,dx)+"rad) scaleX("+distance+")";
      if(plate.left!==b.left||plate.top!==b.top){
        plate.left=b.left;plate.top=b.top;
        el.style.transform="translate3d("+b.left+"px,"+b.top+"px,0)";
      }
    }
    if(moving&&!playing)invalidate();
    if(hold){
      const b=hitPlate(hold.x,hold.y);
      if(!b||b.id!==hover){hold=undefined;pointer(0);tip();}
      else if(hold.icon&&iconAt(b,hold.x,hold.y)!==hold.icon){hold.icon=undefined;tip();}
    }
    if(hover&&!seen.has(hover))pointer(0);
    return placed;
  }
  return {draw,pick,points:seen,marked:()=>highlight,obstacles:()=>obstacles};
}
