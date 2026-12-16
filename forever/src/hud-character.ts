import type {PanelContext} from "./hud-panels.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import type {Evidence,RecordEvent} from "./evidence.ts";
import {slots,slotInfo,snapshotAt,talentPositions,talentSummary} from "./character-sheet.ts";
import type {Snapshot,Inspection,Equipment} from "./inspection.ts";
import {pullSupplies,categories} from "./consumables.ts";
import {gameIcon} from "./hud-unit.ts";
import {timecode,stamp} from "./hud-track.ts";

export type SheetSettings={actor:number;pinned:boolean;tab:"Gear"|"Talents"|"Consumables"};
const paths={
  pin:"M8 4h8M10 4l-1 7-3 4h12l-3-4-1-7M12 15v6",
  plus:"M12 5v14M5 12h14",
  expand:"M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"
};
function art(file?:number){
  if(!file)return node("span","sheetUnknown","?");
  const img=node("img");img.alt="";img.src="/icon/"+file+".png";img.draggable=false;return img;
}
function tool(key:keyof typeof paths,tip:string,fn:()=>void){
  const button=action("",fn,"sheetControl");
  button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
  button.dataset.tip=tip;button.setAttribute("aria-label",tip);return button;
}
function characterBody(host:HTMLElement,profile:Inspection,gear:Equipment[]|undefined,ctx:PanelContext,id:number,stats?:RecordEvent){
  const stage=node("div","sheetStage"),model=node("div","sheetModel"),canvas=node("canvas");
  const help=node("span","sheetTurn","Drag to turn  ·  Scroll to zoom");
  canvas.setAttribute("aria-label","3D character · "+ctx.stats.combat.names[id]);
  canvas.title="Drag to turn · Wheel to zoom · Double-click to reset";
  canvas.tabIndex=0;
  model.append(canvas,help);stage.append(model);
  const info=node("div","sheetItem");
  const statBar=node("div","sheetStats");
  if(stats)for(const key of ["strength","agility","stamina","intellect","spirit","armor"]){
    const value=stats[key];if(typeof value!=="number")continue;
    const item=node("div"),name=key[0].toUpperCase()+key.slice(1);
    item.dataset.tip=name+" · "+value+"\nRecorded character stat at "+timecode(stats.timestamp-(ctx.raid.chapters.find(c=>c.id===ctx.scene.fight)?.start??stats.timestamp));
    item.append(node("small","",name),node("b","",value.toLocaleString("en")));statBar.append(item);
  }
  statBar.hidden=!statBar.childElementCount;
  host.append(stage,info,statBar);
  if(!gear)info.textContent="No gear snapshot at this time";
  else{
    const pieces=slots.flat().map(k=>slotInfo(k,gear,profile));
    let current:HTMLButtonElement|undefined;
    for(const [i,group] of slots.entries()){
      const rail=node("div","sheetSlots "+["west","east","south"][i]);
      for(const slot of group){
        const piece=pieces.find(p=>p.slot===slot)!;
        const {item,name,label,color,enchants,tip,icon}=piece;
        function identify(el:HTMLElement){
          el.dataset.tip=tip;el.dataset.tipColor=color;
          if(item?.id)el.dataset.item=String(item.id);
          else delete el.dataset.item;
          el.dataset.replayTip=piece.replayTip;
          if(piece.setCount!=null)el.dataset.setCount=String(piece.setCount);
          else delete el.dataset.setCount;
        }
        const b=action("",()=>{
          current?.setAttribute("aria-pressed","false");current=b;b.setAttribute("aria-pressed","true");
          const title=node("b","",name),copy=node("div");
          title.style.color=color;
          copy.append(title,node("small","",[label,item?.itemLevel?"Item level "+item.itemLevel:"",...enchants].filter(Boolean).join("  ·  ")));
          info.replaceChildren(...(item?.id?[art(icon)]:[]),copy);
          identify(info);
        },"sheetSlot");
        b.style.setProperty("--quality",color);identify(b);
        b.setAttribute("aria-label",label+" · "+name);
        if(item?.id){
          b.append(art(icon));
          if(item.itemLevel)b.append(node("small","",String(item.itemLevel)));
          if(enchants.length)b.append(node("i"));
        }else{
          b.classList.add("vacantSlot");
          b.append(node("span","",label.replace("Off hand","Offhand")));
        }
        rail.append(b);if(item?.id&&!current)b.click();
      }
      stage.append(rail);
    }
    if(!current)info.textContent="No equipped items recorded";
  }
  try{return ctx.inspectModel(id,canvas);}
  catch(error){model.replaceChildren(node("p","evEmpty",error instanceof Error?error.message:String(error)));}
}

function talentView(host:HTMLElement,summary:ReturnType<typeof talentSummary>,profile:Inspection){
  const {branches,totals,ranks,unknown}=summary;
  const scroll=node("div","sheetTalentScroll"),trees=node("div","sheetTrees");
  const details=node("div","sheetTraitInfo");
  scroll.append(trees);host.append(scroll,details);
  let picked:HTMLButtonElement|undefined;
  const branchesShown=branches.length?branches:[...totals].map(([name])=>({name,icon:undefined,entries:
    [...ranks.keys()].flatMap(id=>profile.talents[id]?.tree===name?[{...profile.talents[id],id,x:0,y:0,links:[]}]:[])}));
  for(const branch of branchesShown){
    const column=node("div","sheetBranch"),header=node("div","sheetBranchTitle");
    if(branch.icon)header.append(art(branch.icon));
    const points=totals.get(branch.name)??0;
    header.append(node("span","",branch.name),node("b","",String(points)));
    header.dataset.tip=branch.name+" · "+points+" points";
    const grid=node("div","sheetNodes");
    column.append(header,grid);trees.append(column);
    const positions=branches.length?talentPositions(branch):undefined;
    if(!positions)grid.classList.add("sheetFlat");
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("aria-hidden","true");grid.append(svg);
    for(const trait of branch.entries){
      const pos=positions?.get(trait.node),rank=ranks.get(trait.id)??0;
      if(pos)for(const edge of trait.links){
        const to=positions?.get(edge.to);
        if(!to)continue;
        const line=document.createElementNS(svg.namespaceURI,"line");
        for(const [k,v] of Object.entries({x1:pos.x,y1:pos.y,x2:to.x,y2:to.y}))line.setAttribute(k,v+"%");
        line.setAttribute("stroke",rank>=trait.max?"#debd73":"#596371");
        line.setAttribute("stroke-width","2");svg.append(line);
      }
      const text=trait.name??"Spell "+trait.spell,level=rank+" / "+trait.max;
      const desc=trait.description;
      const b=action("",()=>{
        picked?.setAttribute("aria-pressed","false");picked=b;b.setAttribute("aria-pressed","true");
        const copy=node("div");copy.append(node("b","",text+"   ·   "+level),
          node("span","",desc??"No description in this catalog"));
        details.replaceChildren(art(trait.icon),copy);
        Object.assign(details.dataset,b.dataset);
      },"sheetNode");
      b.dataset.tip=[text,branch.name+"  ·  Rank "+level,desc,desc?"Base spell · "+trait.spell:"Spell "+trait.spell].filter(Boolean).join("\n");
      b.dataset.tipColor=rank?"#f6d78e":"#d2d7de";
      b.dataset.spell=String(trait.spell);
      b.dataset.replayTip=branch.name+"  ·  Rank "+level+"\nBase spell description";
      b.setAttribute("aria-label",text+" · Rank "+level);
      if(pos){b.style.left=pos.x+"%";b.style.top=pos.y+"%";}
      b.classList.toggle("learned",rank>0);b.classList.toggle("complete",rank===trait.max);
      b.append(art(trait.icon),node("small","",rank+"/"+trait.max));grid.append(b);
      if(rank&&!picked)b.click();
    }
  }
  if(!picked)details.textContent="No learned talent ranks recorded";
  if(unknown.length)details.append(node("span","sheetWarning",unknown.length+" unknown talent IDs"));
  if(!branches.length)host.append(node("div","sheetWarning","Learned talents only · client layout unavailable"));
}

function consumablesView(host:HTMLElement,ctx:PanelContext,data:Evidence,id:number,gear?:Equipment[]){
  const catalog=data.inspection?.consumables??{},combat=ctx.stats.combat;
  const row=pullSupplies(data,[id],catalog)[0],snapshot=row.snapshots[0];
  const scroll=node("div","sheetPrep");host.append(scroll);
  const section=(title:string)=>scroll.append(node("h4","",title));
  const spell=(key:number)=>combat.spells[key]?.name??"Spell "+key;
  section(snapshot?"Recorded at "+timecode(snapshot.at):"No starting buffs recorded");
  for(const category of ["flask","elixir","food"] as const){
    const line=node("div","sheetSupply");
    line.append(node("small","",categories[category]));
    const hits=snapshot?.buffs.filter(b=>catalog[b.spell]?.category===category)??[];
    if(!hits.length)line.append(node("span","sheetMuted","Not observed"));
    for(const buff of hits){
      const tag=node("span","sheetTag",spell(buff.spell));tag.prepend(gameIcon(combat,buff.spell));
      tag.dataset.aura="";tag.dataset.tip=spell(buff.spell)+"\nPresent in the opening snapshot";line.append(tag);
    }
    scroll.append(line);
  }
  const oils=node("div","sheetSupply");oils.append(node("small","","Weapon buffs"));
  for(const k of slots[2]){
    const effect=gear?.[k]?.temporaryEnchant;
    if(effect){
      const tag=node("span","sheetTag",data.inspection?.enchants[effect]||"Enchant "+effect);
      tag.prepend(art(data.inspection?.gear[gear![k].id]?.icon));
      tag.dataset.tip=tag.textContent+"\n"+["Main hand","Off hand","Ranged"][k-15];oils.append(tag);
    }
  }
  if(oils.childElementCount===1)oils.append(node("span","sheetMuted","Not observed"));
  scroll.append(oils);
  if(snapshot){
    const more=snapshot.buffs.filter(b=>!["flask","elixir","food"].includes(catalog[b.spell]?.category));
    if(more.length){
      section("Other starting buffs");
      const icons=node("div","sheetOther");
      for(const b of more){
        const wrap=node("span");wrap.dataset.tip=spell(b.spell)+(b.stacks&&b.stacks>1?" ×"+b.stacks:"");
        wrap.dataset.aura="";wrap.append(gameIcon(combat,b.spell));icons.append(wrap);
      }
      scroll.append(icons);
    }
  }
  section("Uses during this pull");
  if(!row.casts.length)scroll.append(node("span","sheetMuted","No recorded item uses"));
  for(const cast of row.casts){
    const use=action("",()=>ctx.seek(Math.max(0,cast.at-1000)),"sheetUse");
    use.append(node("small","",timecode(cast.at)),gameIcon(combat,cast.spell),node("span","",spell(cast.spell)));
    use.dataset.tip=spell(cast.spell)+"\nJump to one second before use";scroll.append(use);
  }
}

export function characterSheet(body:HTMLElement,ctx:PanelContext,data:Evidence,state:SheetSettings,add:()=>void){
  const el=body.parentElement!,head=el.querySelector<HTMLElement>(".head")!;
  const actors=ctx.stats.actors,profile=data.inspection;
  if(!actors.length||!profile){body.append(node("p","evEmpty","No character data recorded in this pull"));return {};}
  const roster=new Map(actors.map(a=>[a.id,a]));
  let observed=ctx.selected(),stop:(()=>void)|undefined;
  if(!state.pinned&&roster.has(observed)&&!state.actor)state.actor=observed;
  if(!roster.has(state.actor)){state.actor=actors[0].id;state.pinned=false;}
  const pin=tool("pin","Pin this character",()=>{
    state.pinned=!state.pinned;
    if(!state.pinned&&roster.has(ctx.selected()))show(ctx.selected());
    updatePin();
  });
  function updatePin(){
    pin.setAttribute("aria-pressed",String(state.pinned));
    pin.dataset.tip=state.pinned?"Unpin and follow selection":"Pin this character";
    pin.setAttribute("aria-label",pin.dataset.tip);
  }
  const controls=node("div","sheetControls");
  controls.append(pin,tool("plus","Open another Inspect window",()=>{state.pinned=true;updatePin();add();}),
    tool("expand","Expand or restore Inspect",()=>{el.classList.toggle("sheetWide");el.dispatchEvent(new Event("raiseTool"));}));
  head.querySelector(".close")!.before(controls);updatePin();
  const who=choice("Inspected player",actors.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>[String(p.id),p.name]),
    String(state.actor),v=>show(Number(v)));
  const top=node("div","sheetBio"),title=node("div","sheetTitle"),bio=node("span"),score=node("div","sheetScore");
  title.append(who,bio);top.append(title,score);
  const tabs=node("div","sheetTabs"),view=node("div","sheetPage"),foot=node("div","sheetFoot");
  const buttons=(["Gear","Talents","Consumables"] as const).map(tab=>{
    const button=action(tab,()=>{if(state.tab!==tab){state.tab=tab;render();}});
    tabs.append(button);return button;
  });
  body.append(top,tabs,view,foot);
  let gear:Snapshot|undefined,talents:Snapshot|undefined,stats:RecordEvent|undefined;
  const records=data.events.filter(e=>e.type==="combatantinfo");
  function render(){
    stop?.();stop=undefined;view.replaceChildren();
    buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.textContent===state.tab)));
    const id=state.actor,actor=roster.get(id)!,identity=profile!.identity[id];
    const summary=talentSummary(talents?.talentTree??[],profile!,actor.role);
    el.style.setProperty("--class",ctx.colors.get(id)??"#dce5f2");
    who.value=String(id);
    const inferred=!identity?.raceSource;
    bio.textContent=[identity?.raceName?(identity.raceName+(inferred?"*":"")):"Unknown race",actor.role,summary.spec].filter(Boolean).join("  ·  ");
    bio.dataset.tip=[actor.name,summary.spec?"Specialization inferred from talent points":"",
      inferred?"Estimated race":"Race evidence · "+identity?.raceSource,identity?.sex==null?"Body type estimated":"Recorded body type"].filter(Boolean).join("\n");
    score.replaceChildren(node("b","",talents?[...summary.totals.values()].join(" / "):"—"),node("small","","Talent points"));
    score.dataset.tip=[...summary.totals].map(([name,total])=>name+" · "+total).join("\n")||"No talent snapshot";
    view.className="sheetPage sheet"+state.tab;
    if(state.tab==="Gear")stop=characterBody(view,profile!,gear?.gear,ctx,id,stats);
    else if(state.tab==="Talents")talentView(view,summary,profile!);
    else consumablesView(view,ctx,data,id,gear?.gear);
    const snap=state.tab==="Talents"?talents:gear;
    const note=snap?(snap.timestamp<data.start?"Prior snapshot · "+stamp(data.start-snap.timestamp)+" earlier":
      "Snapshot · "+timecode(snap.timestamp-data.start)):"No snapshot";
    const text=state.tab==="Talents"?summary.points+" points · Base spell descriptions":
      state.tab==="Gear"?(gear?.gear?.filter(g=>g?.id).length??0)+" equipped":"Full pull · Recorded uses";
    foot.replaceChildren(node("span","",note),node("span","",text));
  }
  function update(t:number,force=false){
    const selected=ctx.selected();
    if(observed!==selected){
      observed=selected;
      if(!state.pinned&&roster.has(selected)&&state.actor!==selected){state.actor=selected;force=true;}
    }
    const rows=profile!.history[state.actor]??[],at=data.start+t;
    const equipment=snapshotAt(rows,at,"gear"),build=snapshotAt(rows,at,"talentTree");
    const info=records.findLast(r=>r.sourceID===state.actor&&r.timestamp<=at);
    if(force||equipment!==gear||talents!==build||stats!==info){
      gear=equipment;talents=build;stats=info;render();
    }
  }
  function show(id:number){
    if(!roster.has(id))return;
    state.actor=id;observed=ctx.selected();update(ctx.time(),true);
  }
  update(ctx.time(),true);
  return {update,show,dispose(){stop?.();controls.remove();el.classList.remove("sheetWide");}};
}
