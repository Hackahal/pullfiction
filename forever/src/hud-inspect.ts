import {action,node} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import {powerChart} from "./hud-power.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {timecode,stamp} from "./hud-track.ts";
import {cooldownInspector} from "./hud-cooldowns.ts";
import type {Chapter} from "./raid.ts";
import {equipmentSlots,slotOrder,type Snapshot} from "./inspection.ts";
import {type Evidence,type RecordEvent} from "./evidence.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";

export type InspectTab="Gear"|"Talents"|"Resources"|"Cooldowns"|"Auras";
export type InspectionOps={chapters:Chapter[];change:(id:number,t:number)=>void;time:()=>number;range:()=>Interval|undefined;seek:(t:number)=>void;pin:(c:Channel)=>void;
  inspectModel:import("./inspect-model.ts").InspectModel;
  defense:()=>void;
  affected:(target:number,spell:number,harmful:boolean)=>void;
  detail:(e:RecordEvent)=>void;browse:(rows:RecordEvent[],name:string,range:Interval)=>void};
const quality=["#adb3b6","#edf2f6","#75dd72","#70bcff","#c99bff","#ffa669"];
export const characterSlots={left:[0,1,2,14,4,3,18,8],right:[9,5,6,7,10,11,12,13],hands:[15,16,17]};
function emptySlot(k:number){
  const shape=k===3?"M8 3 2 7l2 5 3-2v11h10V10l3 2 2-5-6-4q-4 6-8 0Z":
    k===18?"M5 3h4q3 4 6 0h4v18l-7-4-7 4ZM5 9h14":
    k===16?"M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM12 3v17":
    "M12 4 4 12l8 8 8-8Z";
  const icon=node("span","vacant");
  icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="'+shape+'"/></svg>';
  return icon;
}
function art(file:number|undefined){
  if(!file)return node("span","missingArt","?");
  const img=node("img");img.src="/icon/"+file+".png";img.alt="";img.draggable=false;return img;
}
function describe(s:Snapshot,data:Evidence){
  const t=s.timestamp-data.start;
  return t<0?"Previous snapshot · "+(s.fight?"Pull "+s.fight+" · ":"")+stamp(-t)+" earlier":
    "Pull "+data.fight+" · Recorded at "+timecode(t);
}
const lengthLabel=(ms:number)=>ms>=60000?stamp(ms):(ms/1000).toFixed(ms%1000?1:0)+"s";
function put(el:HTMLElement,value:string){if(el.textContent!==value)el.textContent=value;}

export function playerInspection(body:HTMLElement,stats:HudData,data:Evidence,id:number,ops:InspectionOps,initial:InspectTab,cooldown?:number){
  const profile=data.inspection,actor=stats.actors.find(a=>a.id===id)!,c=stats.combat,unit=c.units[id];
  const history=profile?.history[id]??[];
  const name=(key:number)=>c.spells[key]?.name??"Spell "+key;
  const jump=(t:number)=>action(timecode(t),()=>ops.seek(t),"evTime");
  let tab=initial,watch:((t:number)=>void)|undefined,cleanup:(()=>void)|undefined,resource:number|undefined;
  const full:Interval=[0,data.duration];
  const tools=node("div","evTools inspectTabs"),view=node("div","inspectView");
  const tabs=new Map<InspectTab,HTMLButtonElement>();
  for(const key of ["Gear","Talents","Resources","Cooldowns","Auras"] as const){
    const button=action(key,()=>{tab=key;render();});tabs.set(key,button);tools.append(button);
  }

  function outfit(gear:boolean){
    const identity=profile?.identity[id];
    const info=node("div","evLine inspectBio");
    const bio=node("div","inspectIdentity"),evidence:string[]=[];
    const heading=identity?.raceName?identity.raceName+" · "+actor.role:actor.role;
    if(identity){
      if(identity.raceName)evidence.push(identity.raceSource==="spell"?"racial cast":identity.raceSource==="report"?"report":
        identity.raceSource==="wcl"?"character profile":"preview estimate");
      else evidence.push(identity.conflict?"Conflicting race evidence":"Race unknown");
      evidence.push(identity.sex==null?"Body estimated":(identity.sex===0?"Male":"Female")+(identity.sexSource==="wcl"?" · profile":" · report"));
    }else evidence.push("Identity unavailable");
    bio.title=[heading,...evidence].join(" · ");
    bio.append(node("b","",heading),node("small","",evidence.join(" · ")));
    info.append(bio,action("Defenses",ops.defense,"queryTotals"));
    const foot=node("div","evFoot"),main=node("div","evScroll");
    view.append(info,main,foot);
    const paper=node("div","paperDoll"),model=node("div","modelStage"),canvas=node("canvas");
    const left=node("div","gearColumn"),right=node("div","gearColumn"),hands=node("div","gearHands");
    const details=node("div","gearDetails"),grid=node("div","inspectGear");
    if(gear){
      main.classList.add("gearView");
      canvas.tabIndex=0;
      canvas.title="Replay appearance · Drag to turn · Scroll to zoom · Double-click to reset";
      canvas.setAttribute("aria-label",actor.name+" in 3D · Arrow keys to turn, Home to reset");
      model.append(canvas);
      paper.append(left,model,right,hands);
      main.append(paper,details,grid);
      grid.hidden=true;
      const toggle=action("List",()=>{
        grid.hidden=!grid.hidden;paper.hidden=details.hidden=!grid.hidden;
        toggle.textContent=grid.hidden?"List":"Character";main.scrollTop=0;
      },"queryTotals");
      info.append(toggle);
      try{cleanup=ops.inspectModel(id,canvas);}
      catch(error){model.replaceChildren(node("p","evEmpty",error instanceof Error?error.message:String(error)));}
    }
    let previous:Snapshot|null|undefined=null;
    watch=t=>{
      const s=history.findLast(r=>r.timestamp<=data.start+t&&(gear?r.gear:r.talentTree));
      if(previous===s)return;
      previous=s;foot.replaceChildren();
      if(gear){
        for(const el of [left,right,hands,details,grid])el.replaceChildren();
      }else main.replaceChildren();
      if(!s||!profile){
        const message="No "+(gear?"gear":"talent")+" snapshot at this time";
        (gear?details:main).append(node("p","evEmpty",message));
        if(gear)grid.append(node("p","evEmpty",message));
        return;
      }
      foot.append(node("span","",describe(s,data)));
      if(gear){
        const slots=s.gear!;
        const buttons=new Map<number,HTMLButtonElement>();
        let picked:HTMLButtonElement|undefined;
        const show=(b:HTMLButtonElement)=>{
          const item=grid.children[slotOrder.indexOf(Number(b.dataset.slot))];
          details.replaceChildren(item.cloneNode(true));
        };
        for(const k of slotOrder){
          const g=slots[k],meta=g?.id?profile.gear[g.id]:undefined;
          const slot=node("div","inspectSlot"),copy=node("div","evCopy");
          const title=meta?meta.name||"Item "+g.id:g?.id===0?"Empty":"Unavailable";
          const heading=node("b","",title);heading.style.color=meta?quality[g.quality??1]??"": "var(--dim)";
          const level=g?.id&&g.itemLevel?" · "+g.itemLevel:"";
          const notes=[g?.permanentEnchant,g?.temporaryEnchant].flatMap(x=>x?[profile.enchants[x]||"Enchant "+x]:[]);
          copy.append(node("small","",equipmentSlots[k]+level),heading);
          if(meta&&notes.length)copy.append(node("small","enchant",notes.join(" · ")));
          slot.append(meta?art(meta.icon):node("span","emptySlot","—"),copy);
          slot.title=[equipmentSlots[k]+level,title,...notes,...(g?.id?["Item "+g.id]:[]),
            ...(g?.bonusIDs?.length?["Bonuses "+g.bonusIDs.join(", ")]:[])].join("\n");
          grid.append(slot);
          const button=action("",()=>{
            picked?.setAttribute("aria-pressed","false");picked=button;
            button.setAttribute("aria-pressed","true");show(button);
          },"gearButton");
          button.dataset.slot=String(k);button.title=slot.title;
          if(g?.id){
            for(const control of [button,slot]){
              control.dataset.item=String(g.id);
              control.dataset.tip=[title,equipmentSlots[k]+level,...notes,"Item "+g.id].join("\n");
              control.dataset.tipColor=quality[g.quality??1]??"";
            }
          }
          button.setAttribute("aria-label",equipmentSlots[k]+" · "+title);
          button.style.setProperty("--quality",g?.id?quality[g.quality??1]??quality[1]:"#68727b");
          button.append(g?.id?art(meta?.icon):emptySlot(k));
          if(g?.permanentEnchant||g?.temporaryEnchant)button.append(node("i"));
          button.onpointerenter=button.onfocus=()=>show(button);
          button.onpointerleave=button.onblur=()=>{if(picked)show(picked);};
          buttons.set(k,button);
        }
        for(const k of characterSlots.left)left.append(buttons.get(k)!);
        for(const k of characterSlots.right)right.append(buttons.get(k)!);
        for(const k of characterSlots.hands)hands.append(buttons.get(k)!);
        const first=slotOrder.find(k=>slots[k]?.id)??0;
        picked=buttons.get(first)!;
        picked.setAttribute("aria-pressed","true");show(picked);
        foot.append(node("span","",slots.filter(g=>g?.id).length+" equipped"));
      }else{
        const groups=new Map<string,typeof s.talentTree>();
        for(const pick of s.talentTree??[]){
          const trait=profile.talents[pick.id];
          const title=trait&&trait.node===pick.nodeID?trait.tree:"Unresolved entries";
          const items=groups.get(title)??[];items.push(pick);groups.set(title,items);
        }
        if(!groups.size)main.append(node("p","evEmpty","No talent ranks recorded"));
        for(const [tree,items] of groups){
          if(!items)continue;
          main.append(node("div","inspectSection",tree+"  ·  "+items.reduce((sum,p)=>sum+p.rank,0)));
          for(const pick of items){
            const meta=profile.talents[pick.id],found=meta?.node===pick.nodeID;
            const row=node("div","evLine inspectTrait");
            if(found){
              row.dataset.spell=String(meta.spell);
              row.dataset.tip=(meta.name??"Spell "+meta.spell)+"\n"+tree+" · Rank "+pick.rank+" / "+meta.max+"\nBase spell description";
            }
            row.append(art(found?meta.icon:undefined),node("b","",found?meta.name??"Spell "+meta.spell:"Talent "+pick.id),
              node("span","push"),node("strong","",pick.rank+" / "+(found?meta.max:"?")));
            row.title="Entry "+pick.id+" · Node "+pick.nodeID+(found?" · Spell "+meta.spell:"");
            main.append(row);
          }
        }
        foot.append(node("span","",s.talentTree?.reduce((n,r)=>n+r.rank,0)+" points"));
      }
    };
  }
  const cooldowns=cooldownInspector(view,stats,data,id,ops,cooldown);
  function auras(){
    const rows=node("div","evScroll"),info=node("div","evFoot");
    view.append(rows,info);
    let prior="";
    const entries=new Map<number,{stack:HTMLElement;duration:HTMLElement}>();
    watch=t=>{
      const active=unit.auras.map((a,i)=>a.start<=t&&t<a.end?i:-1).filter(i=>i>=0)
        .sort((i,j)=>Number(unit.auras[j].harmful)-Number(unit.auras[i].harmful)||unit.auras[j].start-unit.auras[i].start);
      const key=active.map(i=>i+"."+unit.auras[i].refresh.filter(ms=>ms<=t).length).join("/");
      if(key!==prior||!rows.childElementCount){
        rows.replaceChildren();entries.clear();prior=key;
        let heading="";
        if(!active.length)rows.append(node("p","evEmpty","No tracked auras at this time"));
        for(const i of active){
          const a=unit.auras[i],kind=a.harmful?"Debuffs":"Buffs";
          if(heading!==kind){heading=kind;rows.append(node("div","inspectSection",kind));}
          const row=node("div","evLine inspectCD"),caption=node("div","evCopy");
          const source=c.names[a.source]??"Source unknown";
          caption.append(node("b","",name(a.spell)),node("small","",source+" · "+a.refresh.filter(ms=>ms<=t).length+" refreshes"));
          const pin=action("",()=>ops.pin({actor:id,spell:a.spell,mode:a.harmful?"debuff":"buff"}),"inspectAbility");
          pin.title="Add "+name(a.spell)+" to the timeline";
          pin.dataset.aura="";
          pin.append(gameIcon(c,a.spell),caption);
          const stack=node("span"),duration=node("strong");
          const start=jump(a.start);start.title=a.first==="apply"?"Applied":"First observation · "+a.first;
          const affected=action("›",()=>ops.affected(id,a.spell,a.harmful));
          affected.title="Show affected units · "+name(a.spell);affected.setAttribute("aria-label",affected.title);
          row.append(pin,stack,start,duration,affected);entries.set(i,{stack,duration});rows.append(row);
        }
      }
      for(const [i,entry] of entries){
        const a=unit.auras[i],n=atTime(a.changes,t)?.[1]??1;
        put(entry.stack,n>1?"×"+n:"");put(entry.duration,a.last==="unknown"?"?":lengthLabel(a.end-t));
      }
      put(info,active.length+" tracked · click an ability to pin it · ? unknown end");
    };
  }
  function stop(){cleanup?.();cleanup=undefined;watch=undefined;}
  function render(){
    stop();view.replaceChildren();
    for(const [key,button] of tabs)button.setAttribute("aria-pressed",String(key===tab));
    body.append(tools,view);
    if(tab==="Gear"||tab==="Talents")outfit(tab==="Gear");
    else if(tab==="Resources"){
      const chart=powerChart(view,data,stats,id,ops.range()??full,ops.seek,ops.detail,resource);
      if(chart){
        chart.update(ops.time(),true);
        watch=chart.update;cleanup=()=>{resource=chart.type();chart.dispose();};
      }
    }else if(tab==="Cooldowns"){cooldowns.render();cleanup=cooldowns.stop;watch=cooldowns.update;}
    else auras();
    watch?.(ops.time());
  }
  return {render,stop,tab:()=>tab,update:(t:number)=>watch?.(t),range:()=>{if(tab==="Resources")render();}};
}
