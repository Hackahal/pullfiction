import {recordingLabels,recordingOptions} from "./plan-recording.ts";
import type {Anchor,Mark,Layer} from "./plan-document.ts";
import type {Evidence} from "./plan-timing.ts";
import type {PlanArena} from "./plan-arena.ts";
import {bearerLayer} from "./plan-anchor.ts";

export function anchorMenu(root:HTMLElement,button:HTMLButtonElement,e:Evidence,room:PlanArena|undefined,
  signal:AbortSignal,selectedUnit:()=>number,popup:(panel:HTMLElement,anchor:HTMLElement)=>void,
  place:(mark:Mark,next?:Anchor,here?:boolean,replay?:Mark["replay"])=>void){
  const panel=document.createElement("section");
  panel.className="planFiles anchorMenu smoke";panel.hidden=true;root.append(panel);
  const bosses=new Map<number,string>();
  for(const opt of room?.options??[]){
    const t=opt.rule.trigger;
    if(t.kind==="health")bosses.set(t.entry,opt.group);
  }
  const units=new Map<number,Anchor>();
  for(const boss of e.stats.bosses){
    const u=e.scene.units.find(u=>u.type==="NPC"&&u.id===boss.id);
    if(u?.entry){bosses.set(u.entry,boss.name);units.set(boss.id,{kind:"boss",entry:u.entry});}
  }
  const players=e.stats.actors.slice().sort((a,b)=>a.name.localeCompare(b.name));
  for(const a of players)if(players.filter(b=>b.name===a.name).length===1)units.set(a.id,{kind:"player",name:a.name});
  // A unique encounter NPC (for example a second phase target) may not
  // be classified as a boss in this report. Still allow a portable anchor.
  for(const enemy of e.stats.enemies??[]){
    const u=e.scene.units.find(u=>u.type==="NPC"&&u.id===enemy.actor&&u.instance===enemy.instance);
    if(!u?.entry||bosses.has(u.entry)||e.scene.units.some(v=>v!==u&&v.type==="NPC"&&v.entry===u.entry))continue;
    bosses.set(u.entry,enemy.name);units.set(enemy.id,{kind:"boss",entry:u.entry});
  }
  const label=(a:Anchor)=>a.kind==="density"?"Raid density":a.kind==="affected"?a.timer==="duration"?"Aura bearer · Spell countdown":a.timer?"Aura bearer · Stacks and time":a.range?"Aura bearer · Range check":"Aura bearer":a.kind==="boss"?(a.tip?"Arrow to ":"")+(bosses.get(a.entry)??"Boss "+a.entry):a.name;
  let mark:Mark|undefined,layer:Layer|undefined;
  const close=()=>{panel.hidden=true;button.setAttribute("aria-expanded","false");};
  window.addEventListener("pointerdown",ev=>{
    if(!panel.contains(ev.target as Node)&&ev.target!==button)close();
  },{signal,capture:true});
  window.addEventListener("keydown",ev=>{
    if(!panel.hidden&&ev.key==="Escape"){ev.stopImmediatePropagation();close();button.focus();}
  },{signal,capture:true});
  button.onclick=()=>{
    if(!mark||!layer)return;
    if(!panel.hidden){close();return;}
    panel.replaceChildren();
    const current=mark;
    const heading=document.createElement("b");
    heading.textContent=current.replay?recordingLabels[current.replay]:current.anchor?"Following "+label(current.anchor):"Drawing position";
    panel.append(heading);
    const option=(title:string,value?:Anchor,here=false)=>{
      const b=document.createElement("button");b.textContent=title;
      b.onclick=()=>{close();place(current,value,here);};
      panel.append(b);
      return b;
    };
    if(current.replay)option("Use drawn position");
    for(const mode of recordingOptions(current,layer)){
      if(mode==="toAdd"&&e.stats.bosses.length!==1&&!room)continue;
      const b=option(recordingLabels[mode]+(current.replay===mode?"  ✓":""));
      b.onclick=()=>{close();place(current,undefined,false,mode);};

      if(mode==="groups")b.title="Show up to two groups of four or more within the ring radius";

      if(mode==="crossing")b.title="Draw the first edge along the charge. Extend the layer past release to include the movement. Attach arrows to follow the same lane.";
      if(mode==="impactMove")b.title="Show one nearby player’s recorded movement away from each ground impact. Skip gaps and unknown landings.";
      if(mode==="toRemoval")b.title="Follow each player to the position where their aura was removed. Skip incomplete auras and deaths.";
      if(mode==="paths")b.title="Draw recorded movement during each aura. Gaps stay blank.";
      if(mode==="caster")b.title="Move and turn with the caster throughout the warning and cast";
      if(mode==="facing")b.title="Use the facing at cast release or channel start";
      if(mode==="toAdd")b.title="Connect the encounter boss to each living add on this pull";
      if(mode==="addAura")b.title="Use this spell’s actual application and removal on each add";
      if(mode==="recipient")b.title="Track the target recorded at release, including a player or add";
      if(mode==="example")b.title="Keep this illustration out of live and timed replays";
    }
    if(current.token){popup(panel,button);button.setAttribute("aria-expanded","true");return;}
    if(current.anchor){
      if(!room&&current.anchor.kind!=="density")option("Fix at current position",undefined,true);
      option(room?"Stop following":"Restore drawn position");
    }
    const selected=units.get(selectedUnit());
    if(selected)option("Selected · "+label(selected),selected);
    const bearer=option("Follow aura bearer",{kind:"affected"});
    bearer.disabled=!bearerLayer(layer);
    bearer.title=bearer.disabled?"Link the layer to a player buff or debuff first":"One copy per active bearer";
    const trigger=layer.rule.trigger;
    if(!bearer.disabled&&(trigger.kind==="debuff"||trigger.kind==="buff")){
      const duration=room?.spells[trigger.spell]?.durationMs??e.stats.combat.spells[trigger.spell]?.durationMs;
      if(duration&&duration>0){
        const expiry=option("Spell countdown · "+duration/1000+"s",{kind:"affected",timer:"duration"});
        expiry.title="Count down from the spell’s full duration. Hide on early removal or dispel.";
      }
      const timer=option("Stacks and recorded time left",{kind:"affected",timer:true});
      timer.title="Follow each player with the aura. Count down to recorded removal, including early dispels.";
    }
    if(trigger.kind==="debuff"&&!bearer.disabled){
      const ids=new Set<number>();
      for(const opt of room?.options??[]){
        const t=opt.rule.trigger;
        if(t.kind==="debuff"&&t.subject.kind!=="boss")ids.add(t.spell);
      }
      for(const p of players)for(const a of e.stats.combat.units[p.id]?.auras??[])if(a.harmful)ids.add(a.spell);
      ids.delete(trigger.spell);
      const selected=current.anchor?.kind==="affected"?current.anchor.dispelFirstWith:undefined;
      if(selected)ids.add(selected);
      if(ids.size){
        const select=document.createElement("select");
        select.setAttribute("aria-label","Dispel first when also affected by");
        select.add(new Option("Dispel first when also affected by…",""));
        const name=(id:number)=>e.stats.combat.spells[id]?.name??"Spell "+id;
        for(const id of [...ids].sort((a,b)=>name(a).localeCompare(name(b))))
          select.add(new Option("Dispel first with "+name(id),String(id),false,id===selected));
        select.onchange=()=>{
          close();place(current,{kind:"affected",dispelFirstWith:Number(select.value)||undefined});
        };
        panel.append(select);
      }
    }
    if(current.radius){
      if(!current.to&&!current.shape&&!current.stamp&&!current.marker&&!current.creature&&!current.groundSpell){
        const density=option("Raid density · "+Number(current.radius.toFixed(2))+" yd",{kind:"density"});
        density.title="Nearby players per circle · Green 0 · Yellow 1–2 · Orange 3–4 · Red 5+";
      }
      const check=option("Range check · "+current.radius+" yd",{kind:"affected",range:true});
      check.disabled=bearer.disabled;
      check.title=check.disabled?bearer.title:"Red when another player is in range, green when clear, amber if positions are missing";
    }
    for(const [entry,name] of bosses){
      option("Follow "+name,{kind:"boss",entry});
      if(current.to)option("Point arrow at "+name,{kind:"boss",entry,tip:true});
    }
    const note=document.createElement("small");
    note.textContent=room?"The drawing is an example here. A replay places it on the chosen unit.":
      "The center follows the unit. The drawing keeps its direction. Missing positions stay hidden.";
    if(!bearerLayer(layer))note.textContent+=" Link a player aura to follow its bearer.";
    panel.append(note);
    if(room){
      const field=document.createElement("input");field.placeholder="Exact player name";field.maxLength=80;
      field.setAttribute("aria-label",field.placeholder);panel.append(field);
      const add=option("Follow player");add.disabled=true;
      field.oninput=()=>add.disabled=!field.value.trim();
      field.onkeydown=ev=>{if(ev.key==="Enter")add.click();};
      add.onclick=()=>{close();place(current,{kind:"player",name:field.value.trim()});};
    }else{
      const select=document.createElement("select");
      select.setAttribute("aria-label","Follow player");
      select.add(new Option("Choose a player…",""));
      for(const player of players){
        const opt=new Option(player.name,String(player.id));opt.disabled=!units.has(player.id);select.add(opt);
      }
      select.onchange=()=>{
        const value=units.get(Number(select.value));
        if(value){close();place(current,value);}
      };
      panel.append(select);
    }
    popup(panel,button);button.setAttribute("aria-expanded","true");
  };
  return {close,label,edit(next:Mark|undefined,owner:Layer){
    close();mark=next;layer=owner;
    button.hidden=!next;
    button.textContent=next?.replay?"Replay ▾":next?.anchor?"Following ▾":"Follow ▾";
    button.title=next?.replay?recordingLabels[next.replay]:next?.anchor?"Following "+label(next.anchor):"Attach drawing to a moving unit";
    button.setAttribute("aria-pressed",String(!!next?.anchor||!!next?.replay));
  }};
}
