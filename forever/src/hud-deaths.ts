import {deathVisual} from "./hud-death-visual.ts";
import {deathReplayEnd,incomingSummary,recordedDeaths,victimHealth,type Death} from "./death-review.ts";
import {ability,leadUp,participant,type Evidence,type RecordEvent} from "./evidence.ts";
import {action,choice,eventList,node} from "./hud-evidence-list.ts";
import type {PanelContext} from "./hud-panels.ts";
import {timecode} from "./hud-track.ts";
import {gameIcon} from "./hud-unit.ts";

export type DeathRef={id:number;t:number};
const num=(n:number)=>n.toLocaleString("en-US");
const seconds=(ms:number)=>(ms/1000).toFixed(ms<100?3:1)+"s";

export function deathPanel(body:HTMLElement,data:Evidence,ctx:PanelContext,initial:DeathRef){
  const c=ctx.stats.combat,items=recordedDeaths(data,ctx.stats.actors);
  const spell=(n:number)=>c.spells[n]?.name||(n===1?"Melee":n?"Spell "+n:"Unknown ability");
  const art=(n:number)=>{
    const el=n?gameIcon(c,n):node("span","missingArt","?");
    el.setAttribute("aria-hidden","true");return el;
  };
  const who=(d:Death)=>c.names[d.source]||"Unknown source";
  const d=items.find(item=>item.t===initial.t&&item.id===initial.id);
  if(!d){
    body.append(node("p","evEmpty","No death record for this player at that time"));
    return {};
  }
  const detail=node("div","evBody deathDetail");
  body.append(detail);
  let length=5,all=false,view:ReturnType<typeof eventList<RecordEvent>>|undefined;
  let visual:ReturnType<typeof deathVisual>|undefined;
  let followRows:(t:number)=>void;
  function recap(d:Death){
    view?.dispose();visual?.dispose();detail.replaceChildren();
    const {id,t}=d,unit=ctx.scene.units.find(u=>u.id===id&&u.type==="Player"),windows=unit?.deaths??[];
    const life=windows.find(w=>w.start===t),prev=windows.findLast(w=>w.start<t&&w.end<=t);
    const {start,rows}=leadUp(data,id,t,length,prev?.end??0,all);
    const events=all?rows:rows.filter(e=>!e.type.startsWith("remove"));
    const {damage,healing,absorbed}=incomingSummary(events,id);
    const top=node("div","evTools"),lead=node("div","evLine evLethal"),bar=node("div","evLine deathNumbers");
    const player=node("b","deathSubject",d.name);
    player.style.color=ctx.colors.get(id)??"";
    const stop=deathReplayEnd(t,unit&&ctx.fallDuration(unit,t),data.duration,life?.end);
    const replay=action("Replay",()=>{ctx.follow(id);ctx.review.replay(stop,start);},"evAccent");
    replay.title="Follow "+d.name+" · "+timecode(start)+" – "+timecode(stop);
    top.append(player,node("span","push"),replay);
    const jump=(ms:number)=>action(timecode(ms),()=>ctx.seek(ms),"evTime");
    lead.append(art(d.spell),node("b","",spell(d.spell)),node("span","",who(d)),node("span","push"),jump(t));
    lead.dataset.tip=spell(d.spell)+"\nKilling blow · "+who(d);
    lead.title=spell(d.spell)+" · "+who(d)+" · "+timecode(t);
    const duration=choice("Lead-up",["5","10","20"].map(n=>[n,n+"s"]),String(length),v=>{length=Number(v);recap(d);});
    top.insertBefore(duration,replay);
    bar.append(node("strong","taken",num(damage)+" taken"),node("strong","healed",healing?num(healing)+" healed":"No healing"));
    if(absorbed)bar.append(node("strong","shielded",num(absorbed)+" shielded"));
    bar.title="Recorded in the last "+seconds(t-start)+" of this life";
    detail.append(top,lead);
    visual=deathVisual(detail,ctx,id,start,t,events,data.start,prev?.end??0,stop);
    detail.append(bar);
    function render(e:RecordEvent){
      const at=e.timestamp-data.start,abilityId=ability(e),incoming=e.targetID===id;
      const row=node("div","evRow deathRecord");
      const when=action(at===t?"0.00":"−"+((t-at)/1000).toFixed(2),()=>ctx.seek(at),"evTime");
      when.title=timecode(at)+" · Seconds before death";
      const hit=action("",()=>ctx.seek(at),"evHit");
      hit.oncontextmenu=e2=>{e2.preventDefault();ctx.review.supportRecord(e);};
      const label=node("div","evCopy");
      const actor=participant(e,incoming?"source":"target")[0];
      const kind=e.type.replace(/^(apply|remove|refresh|begin)(.+)$/,"$1 $2").replace(/buffstack$/,"buff stack");
      const info=[kind,c.names[actor]?(incoming?"":"→ ")+c.names[actor]:"",e.overkill?num(e.overkill)+" overkill":"",e.overheal?num(e.overheal)+" excess":""].filter(Boolean).join(" · ");
      label.append(node("b","",abilityId?spell(abilityId):kind),node("small","",info));
      const hp=victimHealth(e,id),amount=e.amount==null?"":(e.type==="heal"?"+":e.type==="damage"?"−":"")+num(e.amount);
      const value=e.stack!=null?node("strong","stacks",e.stack+" stack"+(e.stack===1?"":"s")):
        node("strong",e.type==="heal"?"healed":e.type==="damage"?"taken":"",amount);
      const health=node("span","deathHp",hp?num(hp.hp):"—");
      if(hp)health.style.setProperty("--hp",100*hp.hp/hp.max+"%");
      health.title=hp?num(hp.hp)+" / "+num(hp.max)+" HP":"No health sample";
      hit.append(abilityId?art(abilityId):node("span","evGlyph","·"),label,value,health);
      hit.title=[ctx.review.describe(e),info,health.title,"Click to seek · Right-click to inspect event"].join(" · ");
      row.append(when,hit);return row;
    }
    const labels=node("div","deathLabels");
    labels.append(node("span","","Time"),node("span","","Event"),node("span","push"),node("span","","Amount"),node("span","","HP"));
    const bottom=node("div","evLine evLife");
    bottom.append(node("span","",life?.returnBy?(life.returnBy==="resurrect"?"Resurrected":"Alive again"):"No return recorded"));
    if(life?.returnBy)bottom.append(jump(life.end));
    bottom.append(node("span","push"),choice("Recap events",[["0","Incoming"],["1","All actions"]],all?"1":"0",v=>{all=v==="1";recap(d);}));
    view=eventList(render);detail.append(labels,view.box,bottom);
    view.set(events,events.length);
    followRows=ms=>{
      if(ms<start||ms>stop)return;
      view?.follow(events.findLastIndex(e=>e.timestamp<=ms+data.start));
    };
  }
  recap(d);
  return {frame(ms:number){visual?.frame(ms);},update(ms:number){followRows(ms);},
    dispose(){view?.dispose();visual?.dispose();}};
}
