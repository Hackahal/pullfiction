import {markerVisible,type MarkerSpan} from "./world-markers.ts";
import type {Overhead} from "./bookmarks.ts";
import {unitKeys} from "./hud-hostiles.ts";
import { OrthographicCamera, type Vector3 } from "three";
import type { Scene } from "./scene.ts";
import type { prepareFrame } from "./frame.ts";
import { atTime,type HudData } from "./hud-data.ts";
import {fitMap,gridStep,mapPlate,mapRank} from "./tactical-layout.ts";
import {tacticalArt} from "./tactical-art.ts";
import type {Raid} from "./raid.ts";
import type {Evidence} from "./evidence.ts";
import {footprint} from "./plan-footprints.ts";

type Token={x:number;y:number;r:number;enemy:boolean;id:number;actor:number;player:boolean;boss:boolean;dead:boolean;selected:boolean;
  marked:boolean;finding:boolean;angle:number|null;name:string;color:string;opacity:number};
const glyph=(d:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

let playerEffects=true;
type Rows=ReturnType<ReturnType<typeof prepareFrame>>;
export function tacticalView(root:HTMLElement,scene:Scene,stats:HudData,colors:Map<number,string>,
  actions:{click:(e:PointerEvent,id:number)=>void;redraw:()=>void;follow:(id:number)=>void;raid?:Raid;plates?:{friendly:boolean;enemy:boolean};toggleNames?:()=>void;records?:()=>Promise<Evidence>},markers:MarkerSpan[]=[],targets?:import("./hud-raid-targets.ts").RaidTargets){
  const keyOf=unitKeys(stats.enemies);
  const atlas=targets?new Image():undefined;
  if(atlas){atlas.onload=()=>actions.redraw();atlas.src="/icon/raid-marks.png";}
  const camera=new OrthographicCamera(-1,1,1,-1,.1,1400);
  camera.up.set(1,0,0);
  const surface=document.createElement("canvas"),tools=document.createElement("div");
  surface.className="tactical";surface.setAttribute("aria-label","2D tactical view");
  tools.className="mapTools smoke";
  tools.innerHTML=`<button class="fitRaid" title="Frame the raid and bosses">${glyph("M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M7 18q5-6 10 0")}Fit raid</button>
    <button class="home" aria-label="Center" title="Center on the camera target">${glyph("M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0")}</button>
    <i></i><button class="names" aria-label="Names" title="Friendly names · Shift + V" aria-pressed="true">${glyph("M3 19 9 5l6 14M5 15h8M17 10h5m-2.5 0v9")}</button>
    <button class="grid" aria-label="Grid" title="Show a world-aligned yard grid" aria-pressed="true">${glyph("M8 3v18m8-18v18M3 8h18M3 16h18")}</button>
    <button class="playerEffects" aria-label="Player spells" title="Show player spells" aria-pressed="true">${glyph("M14 2 4 14h7l-1 8 10-13h-7z")}</button>
    <select aria-label="Show units"><option>All units</option><option>Raid & bosses</option><option>Players</option><option>Enemies</option></select>
    <select aria-label="Selected unit range"><option value="0">Range</option><option value="8">8 yd</option><option value="10">10 yd</option>
    <option value="15">15 yd</option><option value="30">30 yd</option><option value="40">40 yd</option></select>
    <i></i><button class="out" aria-label="Zoom out" title="Zoom out">−</button><span class="mapScale"></span><button class="in" aria-label="Zoom in" title="Zoom in">+</button>`;
  surface.hidden=tools.hidden=true;
  root.prepend(surface);root.append(tools);
  const mainInk=surface.getContext("2d")!,names=new Map(stats.actors.map(a=>[a.id,a.name]));
  const ruler=tools.querySelector<HTMLElement>(".mapScale")!;
  const note=document.createElement("div");note.className="mapNote smoke";note.hidden=true;root.append(note);
  let pointer:{x:number;y:number}|undefined,fitNext=false;
  const units:Token[]=[];
  const healthByKey=new Map([...stats.enemies??[],...stats.bosses].map(u=>[u.id,u.hp]));
  const [filter,radius]=tools.querySelectorAll("select");
  let showNames=actions.plates?.friendly??true,showGrid=true,span=90,centerX=0,centerY=0,tracking=true;
  let sx=0,sy=0,scale=1,request=0,manual=false;
  const captions:{x:number;y:number;half:number;h:number;id:number;name:string}[]=[];
  const boxes:{x:number;y:number;half:number;h:number}[]=[];
  const widths=new Map<string,number>();
  const offsets=[[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]];
  const hidden=new Set(scene.appearances.filter(a=>a.base?.alpha===0 && !a.forms.length).map(a=>a.id+":"+a.instance));
  const points=scene.visuals.filter(v=>v.ground?.point&&!v.travel);
  const refresh=()=>{if(!request)request=requestAnimationFrame(()=>{request=0;actions.redraw();});};
  const art=tacticalArt(stats,actions.raid,scene.fight,refresh,actions.records);
  function zoom(factor:number,x=innerWidth/2,y=innerHeight/2){
    const value=Math.max(16,Math.min(800,span*factor));
    const delta=(1-value/span)/scale;
    centerX+=(sy-y)*delta;centerY+=(sx-x)*delta;
    span=value;tracking=false;refresh();
  }
  function home(){fitNext=false;tracking=true;span=90;refresh();}
  const b=(name:string)=>tools.querySelector<HTMLButtonElement>("."+name)!;
  b("home").onclick=home;
  b("fitRaid").onclick=()=>{fitNext=true;refresh();};
  const fit=document.createElement("button");
  fit.textContent="Markers";fit.title="Frame recorded world markers";
  if(markers.some(m=>m.point))b("home").after(fit);
  let time=0;
  function frameMarkers(t:number){
    const active=markers.filter(m=>markerVisible(m,t));
    if(!active.length)return;
    const xs=active.map(m=>m.point![0]),ys=active.map(m=>m.point![1]);
    centerX=(Math.max(...xs)+Math.min(...xs))/2;
    centerY=(Math.max(...ys)+Math.min(...ys))/2;
    span=Math.min(800,Math.max(48,(Math.max(...xs)-Math.min(...xs))*2+30,(Math.max(...ys)-Math.min(...ys))*1.5+30));
    tracking=false;refresh();
  }
  fit.onclick=()=>frameMarkers(time);
  function syncNames(){
    showNames=actions.plates?.friendly??showNames;
    b("names").setAttribute("aria-pressed",String(showNames));
  }
  syncNames();
  b("names").onclick=()=>{
    if(actions.toggleNames)actions.toggleNames();
    else {showNames=!showNames;syncNames();refresh();}
  };
  b("playerEffects").setAttribute("aria-pressed",String(playerEffects));
  b("playerEffects").onclick=()=>{
    playerEffects=!playerEffects;b("playerEffects").setAttribute("aria-pressed",String(playerEffects));refresh();
  };
  b("grid").onclick=()=>{showGrid=!showGrid;b("grid").setAttribute("aria-pressed",String(showGrid));refresh();};
  b("in").onclick=()=>zoom(.8,sx,sy);b("out").onclick=()=>zoom(1.25,sx,sy);
  filter.onchange=radius.onchange=refresh;
  surface.onwheel=e=>{e.preventDefault();zoom(Math.exp(Math.min(.5,Math.max(-.5,e.deltaY*.001))),e.clientX,e.clientY);};
  surface.oncontextmenu=e=>e.preventDefault();
  function nearest(x:number,y:number){
    const caption=captions.find(c=>Math.abs(x-c.x)<=c.half&&Math.abs(y-c.y)<=c.h);
    for(let i=units.length-1;i>=0;i--){
      const u=units[i];
      if(caption&&caption.id===u.id)return u;
      if(u.id&&Math.hypot(x-u.x,y-u.y)<=u.r+2)return u;
    }
    return undefined;
  }
  let dragX=0,dragY=0,baseX=0,baseY=0;
  surface.onpointerdown=e=>{
    dragX=e.clientX;dragY=e.clientY;baseX=centerX;baseY=centerY;
    manual=false;surface.setPointerCapture(e.pointerId);
  };
  surface.onpointermove=e=>{
    if(!surface.hasPointerCapture(e.pointerId)){
      const hit=nearest(e.clientX,e.clientY);
      pointer={x:e.clientX,y:e.clientY};refresh();
      surface.style.cursor=hit?"pointer":"grab";
      return;
    }
    if(!manual && Math.hypot(e.clientX-dragX,e.clientY-dragY)<4)return;
    pointer=undefined;manual=true;tracking=false;surface.style.cursor="grabbing";
    centerX=baseX+(e.clientY-dragY)/scale;centerY=baseY+(e.clientX-dragX)/scale;refresh();
  };
  surface.onpointerleave=()=>{pointer=undefined;note.hidden=true;};
  surface.onpointerup=e=>{
    surface.style.cursor="grab";
    if(!manual && e.button===0)actions.click(e,nearest(e.clientX,e.clientY)?.id??0);
  };
  surface.ondblclick=e=>{
    if(root.classList.contains("presenting"))return;
    const hit=nearest(e.clientX,e.clientY);
    if(hit?.id)actions.follow(hit.id);
  };
  const lower=root.querySelector<HTMLElement>(".transport");
  let lowerHeight=lower?150:24;
  const resize=new ResizeObserver(([entry])=>{lowerHeight=entry.contentRect.height+24;if(!surface.hidden)refresh();});
  if(lower)resize.observe(lower);
  function fitRaid(rows:Rows,width:number,height:number){
    const positions=rows.flatMap(({unit,pose})=>pose.kind!=="unknown"&&(unit.type==="Player"||unit.role==="Boss")
      &&pose.deadSince===undefined&&!hidden.has(unit.id+":"+unit.instance)?[pose]:[]);
    return fitMap(positions,width,height);
  }
  function draw(rows:Rows,focus:Vector3,selected:number,t:number,pinned=0,located=0,mini?:{ink:CanvasRenderingContext2D;logical:number;pixels:number;span:number}){
    time=t;
    const ctx=mini?.ink??mainInk;
    if(markers.length){
      const active=markers.some(m=>markerVisible(m,t));
      if(fit.disabled===active)fit.disabled=!active;
    }
    const w=mini?.logical??innerWidth,h=mini?.logical??innerHeight,dpr=mini?mini.pixels/w:Math.min(devicePixelRatio,2);
    const presenting=root.classList.contains("presenting"),planning=root.classList.contains("planning");
    const reserve=mini?0:presenting?56:lowerHeight;
    const top=mini?0:presenting?56:planning?148:104,available=Math.max(160,h-reserve-top);
    if(!mini&&(surface.width!==Math.round(w*dpr)||surface.height!==Math.round(h*dpr))){
      surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr);
    }
    if(!mini&&fitNext){
      fitNext=false;
      const fit=fitRaid(rows,Math.max(240,w-560),available);
      if(fit){centerX=fit.x;centerY=fit.y;span=fit.span;tracking=false;}
    }
    if(!mini&&tracking){centerX=focus.x;centerY=focus.y;}
    const cx=mini?focus.x:centerX,cy=mini?focus.y:centerY;
    scale=Math.min(w,available)/(mini?.span??span);
    sx=w/2;sy=top+available/2;
    art.open();
    if(!mini){
      camera.position.set(cx,cy,focus.z+600);
      camera.lookAt(cx,cy,focus.z);
      camera.left=-sx/scale;camera.right=(w-sx)/scale;camera.top=sy/scale;camera.bottom=(sy-h)/scale;
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    ctx.fillStyle="#07121e44";ctx.fillRect(0,0,w,h);
    const ox=sx+cy*scale,oy=sy+cx*scale,yards=gridStep(scale),grid=scale*yards;
    const text=yards+" yd";
    if(ruler.textContent!==text)ruler.textContent=text;
    if(ruler.title!=="Grid spacing · "+text)ruler.title="Grid spacing · "+text;
    if(showGrid){
      ctx.beginPath();
      for(let x=ox%grid;x<w;x+=grid){ctx.moveTo(x,0);ctx.lineTo(x,h);}
      for(let y=oy%grid;y<h;y+=grid){ctx.moveTo(0,y);ctx.lineTo(w,y);}
      ctx.lineWidth=1;ctx.strokeStyle="#dceff51c";ctx.stroke();
    }
    ctx.textAlign="center";ctx.lineJoin="round";
    ctx.font=mini?'600 15px "Segoe UI",sans-serif':'600 12px "Segoe UI",sans-serif';
    units.length=boxes.length=captions.length=0;
    for(const m of markers)if(markerVisible(m,t))
      boxes.push({x:ox-m.point![1]*scale,y:oy-m.point![0]*scale-24,half:16,h:24});
    const enemiesOnly=filter.selectedIndex===3;
    for(const {unit,pose} of rows){
      if(pose.kind==="unknown")continue;
      const player=unit.type==="Player",boss=unit.role==="Boss",key=keyOf(unit),picked=!!key&&key===selected;
      const marked=!!key&&key===pinned,finding=!!located&&key===located;
      if(!finding&&(enemiesOnly?player||!key:!player&&filter.selectedIndex>(boss?1:0)))continue;
      if(!player&&hidden.has(unit.id+":"+unit.instance))continue;
      const x=ox-pose.y*scale,y=oy-pose.x*scale,dead=pose.deadSince!==undefined;
      const enemy=unit.type==="NPC";
      const r=boss?29:enemy?Math.max(11,Math.min(17,9+scale*.65)):player?Math.max(8,Math.min(14,8+scale*.55)):5;
      if(x<-r||x>w+r||y<-r||y>h+r)continue;
      const color=dead?"#9ba6b2":boss?"#ffd280":player?colors.get(unit.id)??"#fff":unit.type==="Pet"?"#77aeab":"#ff8380";
      const token:Token={id:key,actor:unit.id,x,y,enemy,r,angle:pose.facing,dead,boss,player,color,
        selected:picked,marked,finding,opacity:pose.opacity??1,
        name:names.get(key)??stats.combat.names[key]??stats.combat.names[unit.id]??(boss?scene.title:"")};
      units.push(token);
    }
    units.sort((a,b)=>mapRank(a)-mapRank(b));
    const subject=units.find(u=>u.selected),range=Number(radius.value);
    const circle=(x:number,y:number,r:number)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);};
    if(subject&&range){
      circle(subject.x,subject.y,range*scale);
      ctx.fillStyle="#62eee319";ctx.fill();
      ctx.strokeStyle="#93fff2";ctx.lineWidth=1.5;ctx.stroke();
    }
    function portrait(u:Token){
      const {id,x,y,r,color,selected:picked,marked,boss,player,dead}=u;
      ctx.globalAlpha=u.opacity*(dead?.7:1);
      const picture=player?art.file(art.specs.get(id)?.icon):u.enemy?art.enemy(u.actor,id,boss):undefined;
      circle(x,y,r+2);ctx.fillStyle="#070b10";ctx.fill();
      circle(x,y,r);ctx.fillStyle=picture?"#142029":color;ctx.fill();
      if(picture){
        ctx.save();ctx.clip();
        const d=r*(boss?1.06:1.04);ctx.drawImage(picture,x-d,y-d,d*2,d*2);
        ctx.restore();
      }
      ctx.lineWidth=boss?2.5:1.8;ctx.strokeStyle=color;ctx.stroke();
      if(picked||marked||u.finding){
        circle(x,y,r+4);ctx.lineWidth=2;ctx.strokeStyle=picked?"#fff":marked?"#ffe0a6":"#94fff5";ctx.stroke();
      }
      if(!dead&&u.angle!==null&&(player||u.enemy||picked||marked)){
        ctx.save();ctx.translate(x,y);ctx.rotate(-u.angle);
        const d=r+(picked||marked?5:2),l=boss?11:5,side=boss?6:3.5;
        ctx.beginPath();ctx.moveTo(0,-d-l);ctx.lineTo(side,-d);ctx.lineTo(-side,-d);ctx.closePath();
        ctx.fillStyle=boss?color:"#f8fbff";ctx.lineWidth=1.2;ctx.strokeStyle="#07111b";ctx.stroke();ctx.fill();ctx.restore();
      }
      if(dead){
        ctx.fillStyle="#09121bbb";circle(x,y,r);ctx.fill();
        ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.beginPath();
        ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y+3);ctx.moveTo(x-3,y+3);ctx.lineTo(x+3,y-3);ctx.stroke();
      }
      ctx.globalAlpha=1;
      const icon=atlas?.naturalWidth&&targets&&id?targets.icon(id,t)-1:-1;
      if(icon>=0&&atlas){
        const size=atlas.naturalWidth/4,px=x+r*.83,py=y-r*.8;
        ctx.drawImage(atlas,icon%4*size,Math.floor(icon/4)*size,size,size,px-9,py-9,18,18);
        boxes.push({x:px,y:py,half:9,h:9});
      }
    }
    for(const u of units){
      boxes.push({x:u.x,y:u.y,half:u.r+3,h:u.r+3});
      if(!u.enemy)portrait(u);
    }
    // Reserve space for bosses and priority targets first. Repeated adds
    // keep their individual timers without repeating the same text in a pack.
    const counts=new Map<number,number>();
    const plates=units.filter(u=>actions.plates?.enemy!==false&&u.enemy&&u.id&&!u.dead).map(u=>{
      counts.set(u.actor,(counts.get(u.actor)??0)+1);
      const record=stats.combat.units[u.id];
      const cast=record?.casts.findLast(c=>c.start<=t&&t<c.end)??record?.channels?.findLast(c=>c.start<=t&&t<c.end);
      return {u,cast};
    }).sort((a,b)=>Number(b.u.boss)-Number(a.u.boss)||Number(!!b.cast)-Number(!!a.cast)||mapRank(b.u)-mapRank(a.u));
    const layout=plates.map(({u,cast})=>{
      const {id,x,r,boss,name}=u;
      const health=atTime(healthByKey.get(id)??[],t);
      const fraction=health&&health[2]>0?Math.max(0,Math.min(1,health[1]/health[2])):undefined;
      const y=Math.round(u.y+r+(boss||u.selected||u.finding?7:4));
      const spell=cast&&stats.combat.spells[cast.spell];
      const spellName=cast&&(spell?.name??scene.spellNames[cast.spell]??"Cast");
      const priority=boss||u.selected||u.finding||u.marked;
      let compact=!priority&&(counts.get(u.actor)??0)>=3;
      let plate=mapPlate(r,fraction!==undefined,!!cast,compact);
      let half=plate.width/2;
      if(!compact){
        const label=Math.max(ctx.measureText(name).width,spellName?ctx.measureText(spellName).width+44:0);
        const span=Math.max(half,Math.min(boss?80:69,Math.ceil(label/2)+4));
        if(!priority&&boxes.some(b=>Math.abs(b.x-x)<b.half+span&&Math.abs(b.y-y-plate.height/2)<b.h+plate.height/2)){
          compact=true;
          plate=mapPlate(r,fraction!==undefined,!!cast,true);
        }else half=span;
      }
      if(plate.height){
        const caption={x,y:y+plate.height/2,half,h:plate.height/2+1,id,name};
        boxes.push(caption);captions.push(caption);
      }
      return {u,cast,spell,spellName,plate,fraction,half,y,compact};
    }).reverse();
    const drawPlate=({u,cast,spell,spellName,plate,fraction,half,y,compact}:typeof layout[number])=>{
      const {x,name}=u;
      const {width,hpHeight,castHeight,castY,bars}=plate;
      const left=Math.round(x-width/2);
      ctx.globalAlpha=u.opacity;
      if(fraction!==undefined){
        ctx.fillStyle="#07110fcb";ctx.fillRect(left,y,width,hpHeight);
        ctx.fillStyle="#67ec8c";ctx.fillRect(left,y,width*fraction,hpHeight);
      }
      if(cast){
        const progress=(t-cast.start)/(cast.end-cast.start);
        ctx.fillStyle="#070e18ed";ctx.fillRect(left,y+castY,width,castHeight);
        ctx.fillStyle="#ffd073";ctx.fillRect(left,y+castY,width*(cast.channel?1-progress:progress),castHeight);
      }
      if(!compact){
        const baseline=y+bars+13;
        ctx.strokeStyle="#030609eb";ctx.lineWidth=3;ctx.strokeText(name,x,baseline,half*2-8);
        ctx.fillStyle="#fff";ctx.fillText(name,x,baseline,half*2-8);
        if(cast&&spellName){
          const icon=art.file(spell?.icon);
          const text=spellName+"  "+((cast.end-t)/1000).toFixed(1);
          const w=Math.min(half*2-22,ctx.measureText(text).width);
          if(icon)ctx.drawImage(icon,x-w/2-8,baseline+4,14,14);
          ctx.strokeText(text,x+8,baseline+15,w);
          ctx.fillStyle="#ffe2a6";ctx.fillText(text,x+8,baseline+15,w);
        }
      }
      ctx.globalAlpha=1;
    };
    // Let a selected add's spell remain readable over nearby portraits.
    // Bosses still take priority when the raid stacks everything together.
    for(const p of layout)if(!p.u.boss&&!p.u.selected)drawPlate(p);
    for(const u of units)if(u.enemy&&!u.boss)portrait(u);
    for(const p of layout)if(!p.u.boss&&p.u.selected)drawPlate(p);
    for(const p of layout)if(p.u.boss)drawPlate(p);
    for(const u of units)if(u.boss)portrait(u);
    for(let i=units.length-1;i>=0;i--){
      const u=units[i],important=u.selected||u.marked||u.finding;
      if(u.enemy||!showNames||!u.name||!u.player&&!important)continue;
      const {x,y,r}=u;
      const text=(u.marked?"◆ ":"")+u.name,key=(mini?"mini:":"")+text;
      const half=widths.get(key)??Math.ceil(ctx.measureText(text).width/2)+4;
      widths.set(key,half);
      for(const [dx,dy] of offsets){
        const lx=x+dx*(r+half+4),ly=y+dy*(r+(u.boss?20:14));
        if(lx-half<0||lx+half>w||ly<51||ly>h-9)continue;
        if(boxes.some(b=>Math.abs(b.x-lx)<b.half+half&&Math.abs(b.y-ly)<b.h+8))continue;
        boxes.push({x:lx,y:ly,half,h:8});
        if(u.id)captions.push({x:lx,y:ly,half,h:8,id:u.id,name:u.name});
        if(important){ctx.fillStyle="#060d17cd";ctx.fillRect(lx-half,ly-9,half*2,18);}
        ctx.strokeStyle="#030609eb";ctx.lineWidth=3;ctx.strokeText(text,lx,ly+4);
        ctx.fillStyle=u.selected?"#fff":u.dead?"#d8dee8":u.color;
        ctx.fillText(text,lx,ly+4);
        break;
      }
    }
    if(mini){
      if(atlas?.naturalWidth)for(const m of markers)if(m.icon&&markerVisible(m,t)){
        const i=m.icon-1,size=atlas.naturalWidth/4;
        ctx.drawImage(atlas,i%4*size,Math.floor(i/4)*size,size,size,ox-m.point![1]*scale-12,oy-m.point![0]*scale-12,24,24);
      }
      return;
    }
    note.hidden=true;
    if(pointer&&!planning&&!presenting){
      const hit=nearest(pointer.x,pointer.y);
      const u=hit&&units.find(v=>v.id===hit.id);
      let label="";
      if(u){
        circle(u.x,u.y,u.r+3);ctx.lineWidth=1.5;ctx.strokeStyle="white";ctx.stroke();
        const spec=art.specs.get(u.id);
        const hp=u.enemy&&atTime(healthByKey.get(u.id)??[],t);
        const active=layout.find(p=>p.u===u&&p.compact&&p.cast);
        label=[u.name,hp&&hp[2]>0&&!u.dead?Math.ceil(100*hp[1]/hp[2])+"%":undefined,spec?.name,u.player?stats.actors.find(a=>a.id===u.id)?.role:undefined,
          active?.cast?active.spellName+" · "+((active.cast.end-t)/1000).toFixed(1)+"s":undefined,
          u.dead?"Dead":undefined,subject&&subject!==u?(Math.hypot(u.x-subject.x,u.y-subject.y)/scale).toFixed(1)+" yd from "+subject.name:undefined].filter(Boolean).join(" · ");
      }else{
        let best=16;
        for(const v of points){
          if(t<v.start||t>=v.end)continue;
          const p=v.ground!.point!,x=ox-p.y*scale,y=oy-p.x*scale;
          const d=Math.hypot(x-pointer.x,y-pointer.y);
          if(d>=best)continue;
          best=d;
          label=(scene.spellNames[v.spell]??stats.combat.spells[v.spell]?.name??"Ground effect")+(p.estimated?" · Estimated position":"");
          const area=footprint(v.spell,scene.version);
          if(area&&!area.angle)label+=" · "+area.radii.join(" / ")+" yd";
        }
      }
      if(label){
        if(note.textContent!==label)note.textContent=label;
        note.style.left=Math.max(8,Math.min(w-324,pointer.x+18))+"px";
        note.style.top=Math.max(48,pointer.y-46)+"px";note.hidden=false;
      }
    }
  }
  return {camera,draw,fitRaid,home,frameMarkers,tools,boxes,syncNames,pick:(x:number,y:number)=>nearest(x,y)?.id,playerSpells:()=>playerEffects,tracking:()=>tracking,follow(){fitNext=false;tracking=true;},
    pan(x:number,y:number){
      // Move one visible span per second at normal flight speed, at any zoom.
      const dx=x*span/100,dy=y*span/100;
      tracking=false;centerX+=dx;centerY+=dy;baseX+=dx;baseY+=dy;refresh();
    },
    center(x:number,y:number){tracking=false;centerX=x;centerY=y;refresh();},
    resume(saved:Overhead){
      centerX=saved.x;centerY=saved.y;span=saved.span;tracking=saved.tracking;
    },
    enable(on:boolean){
      surface.hidden=tools.hidden=!on;tracking=true;
      fitNext=on&&!root.classList.contains("planning");
      pointer=undefined;note.hidden=true;
    },
    snapshot:():Overhead=>({x:centerX,y:centerY,span,tracking,filter:filter.value,names:showNames,grid:showGrid,radius:Number(radius.value)}),
    restore(saved:Overhead){
      fitNext=false;
      centerX=saved.x;centerY=saved.y;span=saved.span;tracking=saved.tracking;
      if(actions.toggleNames&&saved.names!==showNames)actions.toggleNames();
      showNames=saved.names;showGrid=saved.grid;filter.value=saved.filter;radius.value=String(saved.radius);
      b("names").setAttribute("aria-pressed",String(showNames));b("grid").setAttribute("aria-pressed",String(showGrid));
    },
    dispose(){art.dispose();if(atlas)atlas.onload=null;resize.disconnect();cancelAnimationFrame(request);}};
}
