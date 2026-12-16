import {categories,pullSupplies,supplyView,type Category} from "./consumables.ts";
import type {Evidence} from "./evidence.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import type {PanelContext} from "./hud-panels.ts";
import {stamp,timecode} from "./hud-track.ts";
import {gameIcon} from "./hud-unit.ts";

export function consumablesPanel(body:HTMLElement,data:Evidence,ctx:PanelContext,inspect:(id:number)=>void,initial?:number){
  const catalog=data.inspection?.consumables;
  if(!catalog){
    body.append(node("p","evEmpty","Item links unavailable. This replay needs the matching Forever item use catalog."));
    return {};
  }
  const {actors,combat}=ctx.stats;
  const rows=pullSupplies(data,actors.map(p=>p.id),catalog);
  const links=catalog;
  const player=(id:number)=>combat.names[id]||"Player "+id;
  const name=(id:number)=>combat.spells[id]?.name||"Spell "+id;
  const snapshots=rows.filter(r=>r.snapshots.length).length;
  let id=initial&&rows.some(r=>r.id===initial)?initial:undefined;
  let mode:"prep"|"uses"=snapshots?"prep":"uses";
  let filter="",top=0;
  const wrap=node("div","evBody supplyView"),line=node("div","evTools"),toolbar=node("div","evTools");
  const list=node("div","supplyRows evScroll"),foot=node("div","evFoot");
  const prep=action("Preparation",()=>switchTo("prep")),casts=action("Uses",()=>switchTo("uses"));
  const pick=choice("Filter consumables",[],"",v=>{filter=v;top=0;render();});
  const search=node("input");search.type="search";search.placeholder="Player";search.setAttribute("aria-label","Find player in consumables");
  search.oninput=()=>{top=0;render();};
  toolbar.append(pick,search);wrap.append(line,toolbar,list,foot);body.append(wrap);
  const moments:{t:number;el:HTMLElement}[]=[];
  let current=-1;
  function switchTo(next:typeof mode){
    if(mode===next)return;
    filter="";mode=next;top=0;render();
  }
  function update(time:number){
    if(!moments.length)return;
    let lo=0,hi=moments.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(moments[mid].t<=time)lo=mid+1;else hi=mid;
    }
    if(lo-1===current)return;
    moments[current]?.el.classList.remove("now");
    current=lo-1;moments[current]?.el.classList.add("now");
  }
  function label(spell:number){
    const link=links[spell];
    return name(spell)+" · "+spell+(link?" · "+categories[link.category]+
      (link.indirect?" · Triggered effect":"")+" · "+link.items.length+" possible item"+(link.items.length===1?"":"s")+
      " ("+link.items.join(", ")+")":"");
  }
  function icon(spell:number){
    const el=gameIcon(combat,spell);el.title=label(spell);return el;
  }
  function face(id:number){
    const el=node("b","supplyPlayer",player(id));el.style.color=ctx.colors.get(id)??"";el.title=player(id);return el;
  }
  function icons(spells:number[]){
    const stack=node("span","supplyIcons");
    const counts=new Map<number,number>();
    for(const spell of spells)counts.set(spell,(counts.get(spell)??0)+1);
    for(const [spell,n] of counts){
      const box=node("span");box.append(icon(spell));
      if(n>1)box.append(node("small","",String(n)));
      stack.append(box);
    }
    if(!spells.length)stack.textContent="–";
    return stack;
  }
  function group(button:HTMLElement,title:string,spells:number[]){
    const cell=icons(spells);cell.title=title+(spells.length?" · "+spells.map(name).join(", "):" · No matching record");
    button.append(cell);
  }
  function compare(spell:number){
    filter="s"+spell;id=undefined;top=0;render();
  }
  function render(){
    const atPrep=mode==="prep",detail=id!==undefined;
    const span=ctx.range()??[0,data.duration];
    moments.length=0;current=-1;list.replaceChildren();list.scrollTop=0;
    line.replaceChildren();foot.replaceChildren();
    const available=new Set(rows.flatMap(r=>atPrep?r.snapshots.flatMap(s=>s.buffs.map(b=>b.spell).filter(s=>links[s])):
      r.casts.map(c=>c.spell)));
    const groups=new Set([...available].map(s=>links[s].category));
    const choices=[new Option("All consumables","")];
    for(const [key,title] of Object.entries(categories))if(groups.has(key as Category))choices.push(new Option(title,key));
    const spells=document.createElement("optgroup");spells.label="By spell";
    for(const spell of [...available].sort((a,b)=>name(a).localeCompare(name(b))))
      spells.append(new Option(name(spell)+" · "+spell,"s"+spell));
    pick.replaceChildren(...choices,spells);pick.value=filter;
    const category=filter in categories?filter as Category:undefined;
    const spell=filter.startsWith("s")?Number(filter.slice(1)):undefined;
    const view=supplyView(rows,links,span,category,spell);
    prep.setAttribute("aria-pressed",String(atPrep));casts.setAttribute("aria-pressed",String(!atPrep));
    casts.textContent="Uses";
    if(detail){
      const who=id!;
      const back=action("‹ Raid",()=>{id=undefined;render();});
      line.append(back,face(who),node("span","push"),action("Inspect",()=>inspect(who)),action("Select",()=>ctx.select(who)));
      toolbar.replaceChildren(prep,casts,pick);
    }else{
      line.append(prep,casts,node("span","push"),node("small","",atPrep?snapshots+" / "+rows.length+" snapshots":
        ctx.range()?stamp(span[0])+" – "+stamp(span[1]):"Full pull"));
      toolbar.replaceChildren(pick,search);
    }
    const query=search.value.trim().toLowerCase();
    const matches=view.filter(r=>detail?r.id===id:player(r.id).toLowerCase().includes(query));
    if(!matches.length){list.append(node("p","evEmpty","No matching players"));return;}
    if(!atPrep)casts.textContent="Uses · "+matches.reduce((n,r)=>n+r.uses.length,0);
    if(detail){
      const r=matches[0];
      if(atPrep){
        if(!r.snapshots.length)list.append(node("p","evEmpty","No buff snapshot for this player in this pull."));
        for(const snap of r.snapshots){
          const jump=action("Snapshot · "+timecode(snap.at),()=>ctx.seek(snap.at),"supplyJump");
          jump.title="Seek to this observation";list.append(jump);
          const other=node("details","supplyOther");
          other.append(node("summary","","Other recorded buffs"));
          let count=0;
          for(const buff of snap.buffs){
            const s=buff.spell,link=links[s];
            const title=name(s)+(buff.stacks&&buff.stacks>1?" ×"+buff.stacks:"");
            if(link&&(category&&link.category!==category||spell&&spell!==s))continue;
            const row=link?action("",()=>compare(s),"supplyEntry"):node("div","supplyEntry");
            row.title=label(s)+(link?" · Compare across raid":"");
            row.append(icon(s),node("b","",title),node("span","push"),node("small","",link?categories[link.category]:"ID "+s));
            if(link){row.append(node("span","","›"));list.append(row);count++;}
            else other.append(row);
          }
          if(!count)list.append(node("p","evEmpty","No matching item effects in this snapshot."));
          if(other.childElementCount>1)list.append(other);
        }
        foot.textContent="Snapshot only · Choose an effect to compare the raid.";
      }else{
        if(!r.uses.length)list.append(node("p","evEmpty","No matching item casts recorded in this period."));
        for(const use of r.uses){
          const row=node("div","supplyEntry");
          const jump=action(timecode(use.at),()=>ctx.seek(use.at),"supplyJump");
          jump.title="Seek to cast";
          const bySpell=action("",()=>compare(use.spell),"supplySpell");
          bySpell.append(icon(use.spell),node("b","",name(use.spell)));
          bySpell.title=label(use.spell)+" · Compare across raid";
          const evidence=action("Record",()=>ctx.review.record(use.event));
          row.append(jump,bySpell,evidence);list.append(row);
          moments.push({t:use.at,el:row});
        }
        foot.textContent=r.uses.length+" casts · "+(ctx.range()?stamp(span[0])+" – "+stamp(span[1]):"Full pull")+" · Time seeks to cast";
        update(ctx.time());
      }
      return;
    }
    const grouped=atPrep&&!filter;
    const header=node("div","supplyHeader"+(grouped?" grouped":""));
    header.append(node("span","","Player"));
    if(grouped){
      for(const key of ["flask","food","elixir"] as const){
        const n=matches.filter(r=>r.buffs?.some(b=>links[b.spell].category===key)).length;
        const title=key==="food"?"Food":categories[key];
        const jump=action(title,()=>{filter=key;top=0;render();});
        jump.append(node("small","",String(n)));
        jump.title="Compare "+categories[key].toLowerCase()+" · "+n+" players";
        jump.disabled=!groups.has(key);header.append(jump);
      }
      header.append(node("span","","Other"));
    }else header.append(node("span","",atPrep?"Effects":"Item casts"),node("span","",atPrep?"Buffs":"Uses"));
    list.append(header);
    if(!atPrep)matches.sort((a,b)=>b.uses.length-a.uses.length);
    else if(filter)matches.sort((a,b)=>(a.buffs?.length??Infinity)-(b.buffs?.length??Infinity));
    let known=0,users=0,count=0;
    for(const r of matches){
      const button=action("",()=>{top=list.scrollTop;id=r.id;render();},"supplyRow"+(grouped?" grouped":""));
      button.setAttribute("aria-label","View "+player(r.id)+" "+(atPrep?"preparation":"item casts"));
      button.append(face(r.id));
      const ids=atPrep?r.buffs?.map(b=>b.spell):r.uses.map(u=>u.spell);
      if(!ids)button.append(node("small","noSnapshot","No snapshot"));
      else{
        known++;if(ids.length)users++;count+=ids.length;
        if(grouped){
          const kind=(s:number)=>links[s].category;
          for(const cat of ["flask","food","elixir"] as const)group(button,categories[cat],ids.filter(s=>kind(s)===cat));
          group(button,"Other effects",ids.filter(s=>kind(s)==="other"||kind(s)==="potion"));
        }else button.append(icons(ids),node("strong","",String(ids.length)));
      }
      list.append(button);
    }
    list.scrollTop=top;
    foot.textContent=!known?"No buff snapshots recorded for these players.":grouped?
      count+" effects · First snapshot only · Pick a column to compare":
      users+" / "+known+" with matches · "+count+(atPrep?" effects · First snapshot only":" item-linked casts");
    foot.title=atPrep?"Only the first reported buff list per player. A missing effect does not prove non-use.":
      "Release records linked to consumable items. They do not prove which item was spent.";
  }
  render();
  return {rangeChanged:render,update};
}
