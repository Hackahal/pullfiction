import {runURL} from "./run-url.ts";
import {attemptAt,castReview,eventOf,type CastReview,type SpellCast} from "./cast-review.ts";
import {involves,reviewSubject} from "./review-subject.ts";
import {combatLog,logState} from "./hud-combat-log.ts";
import {ruleForUnit,type Rule} from "./plan-timing.ts";
import {markerRule,type PlanAction} from "./hud-timing.ts";
import {castBrowser,castDetail} from "./hud-casts.ts";
import {meleeHistory,meleeSources,lastSwing,tauntRecord} from "./melee-history.ts";
import {meleePage} from "./hud-melee.ts";
import {comparisonPage} from "./hud-compare.ts";
import {comparisonSource} from "./hud-comparison-file.ts";
import {auraLedger,type AuraLedger} from "./aura-ledger.ts";
import {auraBrowser} from "./hud-auras.ts";
import {eventChannel,eventGroups,responseChannel} from "./event-tracks.ts";
import {editQuery,queryText,trackCondition} from "./hud-event-query.ts";
import {defenses} from "./hud-incoming.ts";
import {mechanicMenu,mechanicPage} from "./hud-mechanics.ts";
import {outcome,schoolName} from "./incoming.ts";
import {compileQuery,lastEventIndex,resultTotals,type Query} from "./event-query.ts";
import type {Chapter} from "./raid.ts";
import type {Filters,Group} from "./comparison.ts";
import type {Hostile} from "./hud-hostiles.ts";
import type {Engagement} from "./engagements.ts";
import {playerInspection,type InspectTab} from "./hud-inspect.ts";
import type {StatsSeed,Slice} from "./statistics.ts";
import {resourceName} from "./inspection.ts";
import {ability,breakdown,contributions,metrics,participant,type Contribution,type Evidence,type Metric,type RecordEvent} from "./evidence.ts";
import {node,action,choice,eventList,histogram} from "./hud-evidence-list.ts";
import {atTime,type HudData} from "./hud-data.ts";
import {gameIcon} from "./hud-unit.ts";
import {stamp,timecode} from "./hud-track.ts";
import type {Interval} from "./hud-raid.ts";
import {lifetimeTrack,type Channel} from "./hud-channels.ts";
import type {Scene} from "./scene.ts";
import {markerName} from "./world-markers.ts";
import {raidMark,type WorldOverlay} from "./hud-markers.ts";

type Controls={chapters:Chapter[];change:(id:number,t:number)=>void;seek:(t:number)=>void;select:(id:number)=>void;replay:(end:number,start?:number)=>void;
  showPlayer:(id:number,tab:InspectTab,cooldown?:number)=>void;showMelee:(key:string)=>void;
  showStatistics:(seed:StatsSeed)=>void;
  showRankings:(id:number)=>void;selected:()=>number;
  inspectModel:import("./inspect-model.ts").InspectModel;
  raid:import("./raid.ts").Raid;phases:()=>Channel[];
  locateMarkers:(time:number)=>void;
  pin:(channel:Channel)=>void;time:()=>number;range:()=>Interval|undefined;plan:(rule:Rule)=>void};
type FilterTag=ReturnType<typeof trackCondition>;
type EventSeed={kind?:string;search?:string;source?:string;target?:string;query?:Query;inherited?:FilterTag};
const num=(n:number)=>n.toLocaleString("en-US");
const period=([start,end]:Interval)=>timecode(start)+" – "+timecode(end);
const label=(s:string)=>s.replace(/^worldmarker(placed|removed)$/,"World marker $1").replace(/^(apply|remove|refresh|begin)(.+)$/,"$1 $2").replace(/(buff)stack$/,"$1 stack").replace(/^./,c=>c.toUpperCase());
const isMarker=(e:RecordEvent):e is RecordEvent&{icon:number}=>typeof e.icon==="number"&&(e.type==="worldmarkerplaced"||e.type==="worldmarkerremoved");
const tint:Record<string,string>={damage:"#ff9991",heal:"#8ae2ab",absorbed:"#9dd4ff",death:"#ff8584",instakill:"#ff8584"};
function value(e:RecordEvent){
  if(e.amount===0)return "0";
  if(e.amount!=null)return (e.type==="heal"?"+":e.type==="damage"?"−":"")+num(e.amount);
  if(e.stack)return "×"+e.stack;
  if(e.resourceChange!=null)return String(e.resourceChange);
  return "";
}

export function investigation(root:HTMLElement,stats:HudData,scene:Scene,colors:Map<number,string>,signal:AbortSignal,ops:Controls,lives:Engagement[],markers?:WorldOverlay){
  const reference=comparisonSource(signal);
  const host=node("section","panel smoke investigation"),nav=root.querySelector<HTMLButtonElement>(".journal")!;
  host.setAttribute("aria-label","Combat review");
  const head=node("div","head"),title=node("b"),body=node("div","evBody");
  const back=action("‹ Back",()=>{stack.pop();show();},"evBack");
  const dismiss=action("×",close,"close");
  dismiss.setAttribute("aria-label","Close combat review");
  const effects=action("Auras",()=>auras());
  const casts=action("Casts",()=>castBrowser(castView()));
  head.append(back,title,node("span","push"),casts,effects,dismiss);
  host.append(head,body);root.append(host);
  const {combat:c}=stats,full:Interval=[0,scene.duration];
  const sides=["source","target"] as const;
  const spell=(id:number)=>c.spells[id]?.name||"Spell "+id;
  const icon=(id:number)=>{const a=gameIcon(c,id);a.setAttribute("aria-hidden","true");return a;};
  const instances=new Set<number>();
  const who=(id:number,instance=1)=>(c.names[id]||(id>0?"Actor "+id:"Unknown"))+(instances.has(id)?" #"+instance:"");
  const local=(e:RecordEvent)=>e.timestamp-data.start;
  const actor=(e:RecordEvent,side:typeof sides[number])=>who(...participant(e,side));
  const spellText=(e:RecordEvent)=>isMarker(e)?markerName(e.icon)+" · "+label(e.type):ability(e)?spell(ability(e)):label(e.type);
  let request:Promise<Evidence>|undefined,data:Evidence,generation=0;
  let ledger:AuraLedger|undefined;
  const indexed=()=>ledger??=auraLedger(data,stats);
  const planAction:PlanAction=(id,spell,kind)=>{
    const rule=ruleForUnit({scene,stats},id,spell,kind);
    if(!rule)return;
    const b=action("Plan…",()=>{close();ops.plan(rule);},"sendPlan");
    b.title="Preview layer timing for "+rule.title+" · "+kind+" · "+c.names[id];
    return b;
  };
  let castIndex:CastReview|undefined;
  function castView(){
    const index=castIndex??=castReview(indexed(),stats);
    return {body,ledger:indexed(),index,actor,spell,icon,push,detail,browse,auras,planAction,...ops,
      markers:(event:RecordEvent)=>ops.pin(responseChannel(data,event,{
        title:e=>spellText(e)+" · "+spell(e.extraAbilityGameID??0),kind:label,unit:actor,value},spell)),
      watch(range:()=>void,stop:()=>void){rangeChanged=range;dispose=stop;}
    };
  }
  function auras(initial?:Parameters<typeof auraBrowser>[1]){
    const roster=root.querySelectorAll<HTMLButtonElement>(".roster button");
    auraBrowser({
      body,stats,ledger:indexed(),colors,spell,icon,push,detail,browse,planAction,...ops,
      mark:ids=>stats.actors.forEach((a,i)=>roster[i]?.classList.toggle("affected",ids.has(a.id))),
      score:(metric,range,rows,name,estimated)=>scored(metric,range,rows,undefined,name,estimated),
      watch(time,range,stop){inspectTick=time;rangeChanged=range;dispose=()=>{inspectTick=undefined;stop();};}
    },initial);
  }
  type Page={title:string;render:()=>void;scroll:number};
  const stack:Page[]=[];
  let dispose:(()=>void)|undefined;
  let inspectTick:((t:number)=>void)|undefined;
  let liveLog:((t:number)=>void)|undefined;
  let rangeChanged:(()=>void)|undefined;
  const scroll=()=>body.querySelector<HTMLElement>(".evScroll");
  function close(){
    ++generation;dispose?.();dispose=undefined;rangeChanged=undefined;stack.length=0;
    body.replaceChildren();host.hidden=true;nav.setAttribute("aria-pressed","false");
  }
  close();
  // Fit the initial window to the free area above the timeline. Native resize
  // and explicit tool positions take precedence over this automatic layout.
  const timeline=root.querySelector<HTMLElement>(".transport")!;
  function fit(){
    if(host.hidden||host.classList.contains('undocked'))return;
    const edge=timeline.getBoundingClientRect().top-10;
    const y=Math.min(140,Math.max(52,edge-320));
    host.style.setProperty("--review-y",y+"px");
    host.style.setProperty("--review-h",Math.min(550,Math.max(270,edge-y))+"px");
  }
  const sizing=new ResizeObserver(fit);sizing.observe(timeline);
  window.addEventListener("resize",fit,{signal});
  signal.addEventListener("abort",()=>{close();sizing.disconnect();},{once:true});
  function show(){
    dispose?.();dispose=undefined;rangeChanged=undefined;body.replaceChildren();
    const page=stack.at(-1)!;
    title.title=page.title;
    const crumbs=page.title.split("  ›  ");
    title.textContent=crumbs.at(-1)!;
    if(crumbs.length>1){
      const subtitle=node("small","",crumbs.slice(0,-1).join(" › "));
      subtitle.title=page.title;title.append(subtitle);
    }back.hidden=stack.length<2;
    casts.hidden=page.title==="Cast history";
    effects.hidden=page.title==="Auras";
    page.render();
    if(page.scroll>=0&&scroll())scroll()!.scrollTop=page.scroll;
  }
  function push(name:string,render:()=>void){
    if(stack.length)stack.at(-1)!.scroll=scroll()?.scrollTop??0;
    stack.push({title:name,render,scroll:-1});show();
  }
  async function records(){
    try{
      request??=fetch(runURL("/evidence/"+scene.fight),{signal}).then(async res=>{
        if(!res.ok)throw Error("Combat records unavailable · "+res.status);
        const result:Evidence=await res.json();
        if(result.fight!==scene.fight||result.duration!==scene.duration||!Array.isArray(result.events))throw Error("Combat records do not match this pull");
        for(const e of result.events)for(const side of sides){
          const [id,n]=participant(e,side);if(n>1)instances.add(id);
        }
        return result;
      });
      return data=await request;
    }catch(error){request=undefined;throw error;}
  }
  async function open(ready:()=>void){
    close();host.hidden=false;nav.setAttribute("aria-pressed","true");back.hidden=effects.hidden=casts.hidden=true;
    fit();host.dispatchEvent(new Event("revealTool"));
    const token=generation;
    title.textContent="Loading combat records…";
    try{
      await records();
    }catch(error){
      request=undefined;
      if(token!==generation)return;
      title.textContent="Could not open records";
      body.append(node("p","evEmpty",String(error)),action("Retry",()=>void open(ready)));return;
    }
    if(token===generation)ready();
  }
  const jump=(t:number)=>action(timecode(t),()=>ops.seek(t),"evTime");
  function eventRow(e:RecordEvent){
    const row=node("div","evRow"),t=local(e),id=ability(e);
    const open=action("",()=>{ops.seek(t);detail(e);},"evHit");
    const amount=node("strong","",value(e)),copy=node("div","evCopy");
    const primary=spellText(e)+(e.extraAbilityGameID?"  ·  "+spell(e.extraAbilityGameID):"");
    const [src]=participant(e,"source"),[dst]=participant(e,"target");
    const from=src>0?actor(e,"source"):src<0?"Unknown":"",to=dst>0?actor(e,"target"):"";
    const result=e.type==="damage"&&e.amount===0?e.absorbed?"Absorbed":outcome(e):label(e.type);
    const note=isMarker(e)?"Recorded · ID "+e.icon:(id?result+"  ·  ":"")+[from,to].filter(Boolean).join(" → ");
    copy.append(node("b","",primary),node("small","",note));
    amount.style.color=tint[e.type]??"";
    const hp=e.targetResources??(e.resourceActor===2?e:undefined);
    const hpText=hp?.hitPoints!=null?num(hp.hitPoints)+" HP":"";
    const numbers=node("div","evNumbers");
    numbers.append(amount,node("small","",e.overkill?num(e.overkill)+" overkill":e.overheal?num(e.overheal)+" excess":hpText));
    open.append(isMarker(e)?raidMark(e.icon):id?icon(id):node("span","evGlyph",e.type==="death"?"†":"·"),copy,numbers);
    open.title=[primary,note,value(e),hpText,"Seek and inspect"].filter(Boolean).join(" · ");
    row.append(jump(t),open);return row;
  }
  function list(){
    const view=eventList(eventRow);dispose=view.dispose;
    body.append(view.box);return view;
  }
  let meleeUnits:ReturnType<typeof meleeSources>|undefined;
  const sourcesForMelee=()=>meleeUnits??=meleeSources(data,stats.enemies??[],c.names);
  function targets(h:ReturnType<typeof meleeHistory>){
    ops.showMelee(h.enemy.actor+"/"+h.enemy.instance);
  }
  // Supporting evidence opens beside the tool and retains the previous
  // investigation's back stack. Only call after records() resolves.
  function supporting(ready:()=>void){
    if(host.hidden||!stack.length)return void open(ready);
    host.dispatchEvent(new Event("raiseTool"));
    ready();
  }
  function related(events:RecordEvent[],name:string,range:Interval){
    supporting(()=>browse(events,name,range));
  }
  function mountMelee(el:HTMLElement,key?:string){
    const sources=sourcesForMelee();
    const unit=(key?sources.get(key):undefined)??[...sources.values()].find(m=>!data.players[m.actor]&&!data.owners[m.actor]);
    if(!unit){el.append(node("p","evEmpty","No enemy melee or taunt records in this pull"));return {};}
    return meleePage({...ops,body:el,data,colors,actor,spell,icon,sources,browse:related,
      detail:e=>supporting(()=>detail(e)),
      openChange:(title,render)=>supporting(()=>push(title,()=>render(body)))
    },meleeHistory(data,unit));
  }
  function enemy(unit:Hostile){
    const same=(e:RecordEvent,side:"source"|"target")=>{
      const [id,n]=participant(e,side);return id===unit.actor&&n===unit.instance;
    };
    const records=data.events.filter(e=>same(e,"source")||same(e,"target")||
      e.attackerID===unit.actor&&(e.attackerInstance||1)===unit.instance);
    const lifetime=lives.filter(m=>m.id===unit.actor&&m.instance===unit.instance&&m.fight===scene.fight);
    const positioned=scene.units.find(a=>a.id===unit.actor&&a.instance===unit.instance);
    const appearance=scene.appearances.find(a=>a.id===unit.actor&&a.instance===unit.instance);
    const history=meleeHistory(data,unit);
    const abilities=new Map<number,RecordEvent[]>();
    for(const row of records){
      const k=ability(row);
      if(!k||!same(row,"source"))continue;
      const list=abilities.get(k)??[];list.push(row);abilities.set(k,list);
    }
    const forms=appearance?.forms??[];
    push(unit.name,()=>{
      const bar=node("div","evTools"),main=node("div","evScroll evFields");
      const select=action("Select",()=>ops.select(unit.id));
      const health=action("Health",()=>ops.pin({actor:unit.id,mode:"health"}));health.disabled=!unit.hp.length;
      const casts=action("Casts",()=>ops.pin({actor:unit.id,mode:"cast"}));
      const all=action(num(records.length)+" events ›",()=>browse(records,unit.name,full));
      bar.append(select,action("Lifetime",()=>ops.pin(lifetimeTrack(unit))),health,casts,node("span","push"),all);
      body.append(bar,main);
      const heading=(s:string)=>main.append(node("div","inspectSection",s));
      const line=(...children:HTMLElement[])=>{const row=node("div","evLine");row.append(...children);main.append(row);};
      const value=(s:string)=>node("span","",s);
      heading((unit.boss?"Boss":"Enemy")+"  ·  Instance "+unit.instance);
      for(const m of lifetime){
        line(value(m.first==="summon"?"Summoned":"First seen"),jump(m.start-data.start),value(label(m.last)),jump(Math.min(data.duration,m.end-data.start)));
      }
      if(!positioned)line(value("No position track in this pull"));
      const hp=node("b"),at=value("");
      line(hp,at);
      const last=node("small");
      if(history.swings.length||history.taunts.length){
        const open=action("",()=>targets(history),"meleeOpen");
        const copy=node("div","evCopy");
        copy.append(node("b","","Melee targets"),last);
        open.append(icon(1),copy,node("strong","",history.changes.length+(history.changes.length===1?" change":" changes")),node("span","","›"));
        open.title="Observed swings, target changes and taunts · Threat values unavailable";
        main.append(open);
      }
      if(positioned?.track.stationary){
        const {start,end}=positioned.track.stationary;
        line(value("Reconstructed display"),jump(start),jump(Math.min(end,data.duration)));
      }
      for(const e of records.filter(e=>e.type==="summon")){
        const other=same(e,"target")?"source":"target";
        const text=(other==="source"?"Summoned by ":"Summoned ")+actor(e,other);
        const inspect=action(text,()=>{ops.seek(local(e));detail(e);},"enemyLink");
        inspect.title=text;line(inspect,jump(local(e)));
      }
      if(forms.length){
        heading("Forms");
        for(const f of forms)line(icon(f.spell),node("b","",spell(f.spell)),jump(f.start),jump(Math.min(f.end,data.duration)));
      }
      if(abilities.size)heading("Abilities · click the count for records");
      for(const [k,rows] of abilities){
        const uses=rows.filter(e=>e.type==="cast"||e.type==="begincast");
        const abilityName=k===1&&history.swings.length?action(spell(k),()=>targets(history),"enemyLink"):
          uses.length&&k!==1?action(spell(k),()=>castBrowser(castView(),{actor:unit.id,spell:k}),"enemyLink"):node("b","",spell(k));
        if(uses.length&&k!==1)abilityName.title="Review "+spell(k)+" casts by "+unit.name;
        const count=action(num(rows.length)+" ›",()=>browse(rows,unit.name+"  ›  "+spell(k),full));
        const track=action("Track",()=>ops.pin({actor:unit.id,spell:k,mode:"cast"}));
        track.hidden=!uses.length||k===1;
        line(icon(k),abilityName,node("span","push"),track,count);
      }
      let prior:ReturnType<typeof lastSwing>|undefined;
      inspectTick=t=>{
        const sample=lastSwing(history,t);
        if(sample!==prior||!last.textContent){
          prior=sample;
          last.textContent=sample?"Last · "+timecode(sample.t)+" · "+(sample.ambiguous?"Ambiguous":actor(sample.event,"target")):"No melee result yet";
          last.title=last.textContent;
        }
        const current=atTime(unit.hp,t);
        hp.textContent=current?num(current[1])+" / "+num(current[2])+" HP":"No health sample yet";
        at.textContent=current?"Observed "+timecode(current[0]):"";
      };
      inspectTick(ops.time());dispose=()=>{inspectTick=undefined;};
    });
  }
  function defense(range:Interval,id?:number){
    defenses({body,data,players:stats.actors.map(p=>p.id),who,source:e=>actor(e,"source"),spell,icon,push,browse,
      seek:ops.seek,range:ops.range,watch:fn=>{rangeChanged=fn;}},range,id);
  }
  function mechanicView(current:()=>Interval,follow=true){
    let original=ops.range();
    let period=current();
    const update=()=>{
      if(follow&&ops.range()!==original){
        original=ops.range();period=original??full;
      }
      return period;
    };
    return {body,data,ledger:indexed(),casts:()=>castView().index,timing:{scene,stats,raid:ops.raid},phases:ops.phases,icon,push,seek:ops.seek,pin:ops.pin,
      time:ops.time,range:update,watch:(move:(t:number)=>void)=>{
        inspectTick=move;dispose=()=>{inspectTick=undefined;};
        if(follow)rangeChanged=()=>{stack.at(-1)!.scroll=0;show();};
      },
      browse:(events:RecordEvent[],name:string,range:Interval,inherited:NonNullable<FilterTag>)=>browse(events,name,range,false,{inherited}),
      plan:(rule:Rule)=>{close();ops.plan(rule);}};
  }
  function inspect(id:number,tab:InspectTab="Gear"){
    const npc=stats.enemies?.find(m=>m.id===id);
    if(npc)void open(()=>enemy(npc));
    else if(colors.has(id))ops.showPlayer(id,tab);
  }
  function mountPlayer(el:HTMLElement,id:number,tab:InspectTab,cooldown?:number){
    const profile=playerInspection(el,stats,data,id,{...ops,browse:related,
      detail:e=>supporting(()=>detail(e)),defense:()=>supporting(()=>defense(ops.range()??full,id)),
      affected:(target,spell,harmful)=>supporting(()=>auras({target,spell,harmful}))},tab,cooldown);
    profile.render();
    return profile;
  }
  function detail(e:RecordEvent){
    const t=local(e),id=ability(e);
    const expanded=new Set<string>();
    push("Event details",()=>{
      const main=node("div","evScroll evFields"),line=node("div","evLine");
      line.append(jump(t));if(id)line.append(icon(id));else if(isMarker(e))line.append(raidMark(e.icon));
      line.append(node("b","",spellText(e)),node("span","push"),node("strong","",value(e)));
      body.append(line,main);
      const field=(k:string,v:string)=>{
        const el=node("div","evLine");el.append(node("span","",k),node("b","",v));main.append(el);
      };
      if(isMarker(e)){
        const row=markers?.spans.find(m=>data.events[m.record]===e);
        const track=markers?.tracks.find(ch=>ch.marks?.marker===e.icon);
        field("Recorded marker","ID "+e.icon+" · "+timecode(t));
        if(row?.map!==undefined)field("Map",String(row.map));
        if(row?.x!==undefined&&row.y!==undefined)field("Log X, Y",row.x+", "+row.y);
        if(row?.point)field("World X, Y",row.point.slice(0,2).map(n=>n.toFixed(2)).join(", "));
        if(row?.gap)field("Position",row.gap);
        if(row?.placed&&row.closed===undefined)field("Removal","None recorded before pull end");
        if(row?.point&&(row.end>row.t||row.closed===undefined))
          main.append(action("Show on map",()=>{close();ops.locateMarkers(t);},"enemyLink"));
        if(track)main.append(action("Track "+markerName(e.icon),()=>ops.pin(track),"enemyLink"));
        if(row?.placed&&e.icon>=1&&e.icon<=8)
          main.append(action("Plan while "+markerName(e.icon)+" is down…",()=>{close();ops.plan(markerRule(e.icon));},"sendPlan"));
        for(const m of markers?.spans??[]){
          if(m.icon!==e.icon||m===row)continue;
          main.append(action((m.placed?"Placement":"Removal")+" · "+timecode(m.t),()=>{ops.seek(m.t);detail(data.events[m.record]);},"enemyLink"));
        }
      }else field(label(e.type),id?"Spell "+id:"No ability recorded");
      const related=node("select","relatedEvents");
      related.setAttribute("aria-label","Find related events");
      related.add(new Option("Find related events…",""));
      const seeds=new Map<string,EventSeed>();
      const add=(parent:HTMLElement,label:string,seed:EventSeed)=>{
        const key=String(seeds.size+1);
        seeds.set(key,seed);parent.append(new Option(label,key));
      };
      const unitKey=(side:"source"|"target")=>{
        const [actor,instance]=participant(e,side);
        return actor<=0?"":instances.has(actor)?actor+"/"+instance:String(actor);
      };
      if(id){
        add(related,spell(id)+" · "+label(e.type),{search:String(id),kind:e.type});
        add(related,spell(id)+" · All actions",{search:String(id)});
      }
      if(unitKey("source"))add(related,"From "+actor(e,"source"),{source:unitKey("source")});
      if(unitKey("target"))add(related,"To "+actor(e,"target"),{target:unitKey("target")});
      if(unitKey("source")&&unitKey("target"))add(related,actor(e,"source")+" → "+actor(e,"target"),{source:unitKey("source"),target:unitKey("target")});
      if(e.type==="damage"&&unitKey("target")){
        const options=node("optgroup");options.label="Damage to "+actor(e,"target");
        for(const test of ["school","outcome"] as const){
          const match=test==="school"?schoolName(data,e):outcome(e);
          add(options,(test==="school"?"School · ":"Outcome · ")+match,{
            target:unitKey("target"),kind:"damage",query:{join:"all",conditions:[{kind:"rule",test,match,minimum:1}]}
          });
        }
        related.append(options);
      }
      related.onchange=()=>{
        const seed=seeds.get(related.value);
        if(!seed)return;
        const range=ops.range();
        browse(data.events,"Related events",range&&t>=range[0]&&t<=range[1]?range:full,true,seed);
      };
      if(seeds.size)main.append(related);
      if(e.type==="damage"){
        field("School",schoolName(data,e));
        field("Outcome",outcome(e));
      }
      if(["damage","heal","absorbed"].includes(e.type)&&e.targetID&&data.players[e.targetID]){
        main.append(action("Defenses · "+who(e.targetID),()=>{
          const current=ops.range();
          defense(current&&t>=current[0]&&t<=current[1]?current:full,e.targetID);
        },"enemyLink"));
      }
      if(id===1||tauntRecord(e)){
        const [raw,n]=participant(e,id===1?"source":"target");
        const unit=sourcesForMelee().get(raw+"/"+n);
        if(unit)main.append(action("Melee targets · "+unit.name,()=>targets(meleeHistory(data,unit)),"enemyLink"));
      }
      if(e.type.endsWith("cast")||e.type==="interrupt"||e.type==="dispel"||e.type.startsWith("remove")){
        const v=castView(),entry=v.index.cleared.get(e)??v.index.related.get(e);
        if(entry)main.append(action("event" in entry?"Dispel timing":"Cast timing",()=>castDetail(v,entry)));
      }
      if(id&&e.type.includes("buff")){
        const target=indexed().resolveAura(e.targetID??0,e.targetInstance);
        if(target)main.append(action("Show affected units",()=>auras({target,spell:id,harmful:e.type.includes("debuff")})));
      }
      for(const side of sides){
        const [raw,n]=participant(e,side);if(!raw)continue;
        const npc=stats.enemies?.find(m=>m.actor===raw&&m.instance===n);
        const unit=npc?.id??raw;
        const row=node("div","evLine"),name=node("b","",who(raw,n));
        name.style.color=colors.get(unit)??"";
        row.append(node("span","",side==="source"&&e.type==="death"?"Killer":label(side)),name);
        if(data.owners[unit])row.append(node("small","","Pet of "+who(data.owners[unit])));
        if(colors.has(unit)||npc)row.append(action("Select",()=>ops.select(unit)),action("Inspect",()=>npc?enemy(npc):inspect(unit)));
        if(c.units[unit]&&id&&(side==="source"&&e.type.endsWith("cast")||side==="target"&&e.type.includes("buff")))
          row.append(action("Pin",()=>ops.pin({actor:unit,spell:id,mode:side==="source"?"cast":e.type.includes("debuff")?"debuff":"buff"})));
        main.append(row);
      }
      if(e.extraAbilityGameID)field("Related ability",spell(e.extraAbilityGameID)+" · "+e.extraAbilityGameID);
      for(const k of ["amount","unmitigatedAmount","mitigated","resisted","blocked","absorbed","overkill","overheal","hitType","stack","resourceChange","waste"]){
        const v=e[k];if(typeof v==="number")field(label(k.replace(/[A-Z]/g,m=>" "+m.toLowerCase())),num(v));
      }
      if(Array.isArray(e.classResources))for(const r of e.classResources){
        if(!r||typeof r.type!=="number")continue;
        field(resourceName(r.type)+" · raw",num(r.amount)+" / "+num(r.max)+(r.cost?" · cost "+num(r.cost):""));
      }
      const resourceId=e.type==="resourcechange"?e.targetID:e.sourceID;
      if(resourceId&&colors.has(resourceId)&&(e.type==="resourcechange"||Array.isArray(e.classResources)&&e.classResources.some(r=>r.cost))){
        const nearby=node("details");nearby.open=true;
        nearby.append(node("summary","",who(resourceId)+" · casts within 2s"));
        const casts=c.units[resourceId].releases.filter(([ms])=>Math.abs(ms-t)<=2000);
        for(const [ms,k] of casts){
          const row=node("div","evLine");row.append(icon(k),node("b","",spell(k)),jump(ms));nearby.append(row);
        }
        if(!casts.length)nearby.append(node("small","","No releases recorded nearby"));
        main.append(nearby);
      }
      const hp=e.targetResources??(e.resourceActor===2?e:undefined);
      if(hp?.hitPoints!=null)field("Target health",num(hp.hitPoints)+(hp.maxHitPoints?" / "+num(hp.maxHitPoints):""));
      for(const side of sides){
        const [raw,n]=participant(e,side);
        const unit=indexed().resolveAura(raw,n);
        if(!unit||side==="source"&&raw===e.targetID&&n===(e.targetInstance||1))continue;
        const active=indexed().before(unit,e);
        const group=node("details"),summary=node("summary","",who(raw,n)+" · "+active.length+" tracked auras before this record");
        group.open=expanded.has(side);
        group.ontoggle=()=>{if(group.open)expanded.add(side);else expanded.delete(side);};
        group.append(summary);
        const options=node("optgroup");
        options.label=side==="target"?"Damage to "+who(raw,n)+" during…":"Damage from "+who(raw,n)+" during…";
        for(const {run,stack:n,open} of active.sort((x,y)=>Number(y.run.aura.harmful)-Number(x.run.aura.harmful)||y.run.aura.start-x.run.aura.start)){
          const a=run.aura,row=node("div","evLine");
          const [caster,instance]=run.source.split("/").map(Number);
          const from=caster>0?who(caster,instance):"Unknown caster";
          add(options,spell(a.spell)+" · "+from+(open?" · uncertain":""),{
            kind:"damage",[side]:unitKey(side),query:{join:"all",conditions:[{kind:"aura",side,
              spell:a.spell,harmful:a.harmful,caster:run.source,minimum:1,status:open?"unknown":"active"}]}
          });
          const name=action("",()=>auras({target:unit,spell:a.spell,harmful:a.harmful}),"auraDetails");
          name.append(node("b","",spell(a.spell)+(n>1?" ×"+n:"")+(open?" ?":"")));
          name.title=(open?"End unknown · ":"")+"Show affected units";
          if(a.harmful)name.style.color=tint.damage;
          row.append(icon(a.spell),name,node("small","",from),node("span","push"),jump(a.start),
            action("Pin",()=>ops.pin({actor:unit,spell:a.spell,mode:a.harmful?"debuff":"buff"})));
          group.append(row);
        }
        if(options.childElementCount)related.append(options);
        main.append(group);
      }
      const raw=node("details");raw.append(node("summary","","Recorded fields"),node("pre","",JSON.stringify(e,null,2)));main.append(raw);
    });
  }
  function browse(source:RecordEvent[],name:string,range:Interval,free=false,seed?:EventSeed){
    // Only the main log follows the target. An explicit drilldown is a
    // snapshot of the records requested by its originating tool.
    const followsTarget=free&&!seed;
    let selected=followsTarget?ops.selected():0,subject=reviewSubject(stats,selected);
    let search=seed?.search??"",kind=seed?.kind??"",src=seed?.source??"",dst=seed?.target??"",span=range,following=free;
    let query:Query=seed?.query??{join:"all",conditions:[]};
    let predicate=seed?.query?compileQuery(indexed(),query):undefined;
    const conditions=()=>queryText(query,{spell,unit:who});
    const tag=()=>trackCondition(query)??seed?.inherited;
    const matches=source.map(e=>({e,text:[e.type,label(e.type),actor(e,"source"),actor(e,"target"),spellText(e),ability(e),
      e.extraAbilityGameID?spell(e.extraAbilityGameID)+" "+e.extraAbilityGameID:""].join(" ").toLowerCase()}));
    const actors=(side:"source"|"target")=>{
      const unique=new Map<string,string>();
      for(const e of source){
        const [id,n]=participant(e,side);
        if(id<=0)continue;
        unique.set(String(id),c.names[id]||"Actor "+id);
        if(instances.has(id))unique.set(id+"/"+n,who(id,n));
      }
      return [...unique].sort((a,b)=>a[1].localeCompare(b[1],"en",{numeric:true})).map(([k,v]):[string,string]=>[String(k),v]);
    };
    const sources=actors("source"),targets=actors("target");
    const scope=()=>[subject?.name,search,kind&&label(kind),sources.find(([k])=>k===src)?.[1],targets.find(([k])=>k===dst)?.[1],conditions()].filter(Boolean).join(" · ");
    function summarize(items:RecordEvent[]){
      const interval=span,summary=[!free&&name,scope()].filter(Boolean).join(" · ")||name;
      const inherited=tag();
      const totals=resultTotals(data,items),groups=eventGroups(items);
      push(summary+"  ›  Results",()=>{
        const info=node("div","evLine"),content=node("div","evScroll querySummary");
        info.append(node("b","",num(items.length)+" records"),node("span","push"),node("small","",period(interval)));
        const detail=node("p","queryHelp",summary);content.append(detail);
        for(const key of Object.keys(metrics) as Metric[]){
          const result=totals.get(key);if(!result)continue;
          const row=action("",()=>scored(key,interval,result.rows,undefined,summary+"  ›  "+metrics[key],false,inherited),"evRank");
          row.append(node("b","",metrics[key]),node("span","push"),node("small","",num(result.rows.length)+" ×"),
            node("strong","",num(result.total)),node("span","","›"));content.append(row);
        }
        const note=[totals.has("healing")&&"Healing includes absorbs.",
          [...totals.keys()].some(k=>k!=="taken")&&"Pets count toward owners."].filter(Boolean).join(" ");
        if(note)content.append(node("p","queryHelp",note));
        content.append(node("b","querySection","By action"));
        for(const events of groups){
          const e=events[0],id=ability(e);
          const title=spellText(e)+(e.extraAbilityGameID?" · "+spell(e.extraAbilityGameID):"");
          const row=action("",()=>browse(events,summary+"  ›  "+title,interval,false,{inherited}),"evRank");
          if(id)row.append(icon(id));else if(isMarker(e))row.append(raidMark(e.icon));
          row.append(node("b","",title),node("span","push"),node("small","",label(e.type)),node("strong","",num(events.length)),node("span","","›"));
          content.append(row);
        }
        body.append(info,content);
      });
    }
    function pinResults(items:RecordEvent[]){
      const sets=eventGroups(items);
      const title=(e:RecordEvent)=>spellText(e)+(e.extraAbilityGameID?" · "+spell(e.extraAbilityGameID):"");
      const context=[!free&&name,scope(),period(span)].filter(Boolean).join(" · ");
      const pin=(group:RecordEvent[])=>ops.pin(eventChannel(data,group,context,{title,kind:label,unit:actor,value},tag()));
      if(sets.length===1){pin(sets[0]);return;}
      let query="";
      push(name+"  ›  Track one event",()=>{
        const tools=node("div","evTools"),field=node("input");
        field.type="search";field.placeholder="Find an ability or event type";field.value=query;
        field.setAttribute("aria-label","Find an event track");
        tools.append(field,node("small","",num(sets.length)+" tracks"));
        const view=eventList<RecordEvent[]>(group=>{
          const first=group[0],spellId=ability(first);
          const row=node("div","evRow"),copy=node("div","evCopy");
          const button=action("",()=>{pin(group);stack.pop();show();},"evHit");
          if(spellId)button.append(icon(spellId));else if(isMarker(first))button.append(raidMark(first.icon));
          copy.append(node("b","",title(first)),node("small","",label(first.type)+" · "+num(group.length)+" in results"));
          button.append(copy,node("span","push"),node("span","","＋ Track"));
          row.append(button);return row;
        });
        const update=()=>view.set(sets.filter(([e])=>[title(e),label(e.type),ability(e)].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
        field.oninput=()=>{query=field.value;update();};
        body.append(tools,view.box);dispose=view.dispose;update();field.focus();
      });
    }
    const test=(e:RecordEvent,side:"source"|"target",pick:string)=>{
      const [id,n]=participant(e,side);return pick===String(id)||pick===id+"/"+n;
    };
    push(name,()=>{
      const tools=node("div","evTools"),fields=node("div","evFilters"),searchbox=node("input"),foot=node("div","evFoot");
      searchbox.type="search";searchbox.placeholder="Player, enemy, spell or ID";searchbox.value=search;searchbox.setAttribute("aria-label","Search events");
      searchbox.oninput=()=>{search=searchbox.value;update(false);};
      const current=action("Now",()=>follow(!following),"queryLive");
      let results:RecordEvent[]=[];
      const pin=action("＋ Track",()=>pinResults(results),"pinQuery");
      pin.title="Pin one event type and ability from these results to the timeline";
      const target=action("",()=>ops.select(0),"reviewSubject");
      target.title="Show events for the entire raid";
      tools.append(searchbox,current,pin);
      if(free){
        const range=action(span===full?"Full pull":"Selection",()=>{
          span=span===full?ops.range()??full:full;
          range.textContent=span===full?"Full pull":"Selection";update(false);
        });
        range.title="Switch between the full pull and a marked timeline range";
        rangeChanged=()=>{
          span=ops.range()??full;
          range.textContent=span===full?"Full pull":"Selection";
          range.disabled=!ops.range();update(false);
        };
        range.disabled=span===full&&!ops.range();
        tools.append(range);
      }
      const types=[...new Set(source.map(e=>e.type))].sort().map((k):[string,string]=>[k,label(k)]);
      fields.append(choice("Event type",[["","Type"],...types],kind,v=>{kind=v;update(false);}),
        choice("Event source",[["","Source"],...sources],src,v=>{src=v;update(false);}),
        choice("Event target",[["","Target"],...targets],dst,v=>{dst=v;update(false);}));
      const refine=action(query.conditions.length?"Filters "+query.conditions.length:"Filters",()=>{
        const current=baseRows();
        editQuery({body,ledger:indexed(),spell,icon,unit:who,push,back:()=>{stack.pop();show();}},query,current,(q,test)=>{
          query=q;predicate=q.conditions.length?test:undefined;
          stack.at(-2)!.scroll=0;
        });
      },"refineQuery");
      refine.title=conditions()||"Filter by active auras, stacks, caster, amounts or pets";
      refine.setAttribute("aria-pressed",String(!!predicate));fields.append(refine);
      body.append(target,tools,fields);
      if(predicate){
        const active=node("div","queryApplied"),text=action("",()=>refine.click()),clear=action("×",()=>{
          predicate=undefined;query.conditions=[];stack.at(-1)!.scroll=0;show();
        });
        clear.setAttribute("aria-label","Clear conditions");
        const first=query.conditions.find(c=>c.kind==="aura");
        if(first)text.append(icon(first.spell));
        text.append(node("b","",conditions()));text.title=conditions();
        active.append(text,clear);body.append(active);
      }
      const view=list();body.append(foot);
      const tick=(t:number)=>{if(following)view.follow(lastEventIndex(results,data.start+t));};
      function follow(on:boolean){
        following=on;
        current.textContent=on?"Live":"Now";
        current.title=on?"Following playback · dim rows are upcoming · click to stop following":"Jump to the playhead and follow playback";
        current.setAttribute("aria-pressed",String(on));
        if(on)tick(ops.time());else view.follow();
      }
      const pauseFollow=()=>{if(following)follow(false);};
      view.box.addEventListener("wheel",pauseFollow,{passive:true});
      view.box.onpointerdown=pauseFollow;
      view.box.onkeydown=e=>{if(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End","Tab"].includes(e.key))pauseFollow();};
      inspectTick=t=>{
        if(followsTarget&&selected!==ops.selected()){update(true);return;}
        tick(t);
      };
      dispose=()=>{inspectTick=undefined;view.dispose();};
      const summary=action("Totals",()=>summarize(results),"queryTotals");
      const mechanics=action("Mechanics",()=>{
        const base=free?baseRows(full):results;
        mechanicMenu(mechanicView(()=>span,free),free&&predicate?base.filter(predicate):base,
          [!free&&name,scope()].filter(Boolean).join(" · "));
      },"queryTotals");
      mechanics.title="Compare these records during phases, boss casts, debuffs and adds";
      summary.title="Break down just these records by metric, player and ability";
      function baseRows(period=span){
        const words=search.toLowerCase().split(/\s+/).filter(Boolean);
        const items:RecordEvent[]=[];
        for(const {e,text} of matches){
          if(local(e)<period[0]||local(e)>period[1]||kind&&kind!==e.type||subject&&!involves(e,subject)||
            src&&!test(e,"source",src)||dst&&!test(e,"target",dst)||!words.every(w=>/^#\d+$/.test(w)?text.split(" ").includes(w):
              /^\d+$/.test(w)?Number(w)===ability(e)||Number(w)===e.extraAbilityGameID:text.includes(w)))continue;
          items.push(e);
        }
        return items;
      }
      function update(atPlayhead:boolean){
        if(followsTarget&&selected!==ops.selected()){
          selected=ops.selected();subject=reviewSubject(stats,selected);
          stack.at(-1)!.scroll=-1;
        }
        target.hidden=!subject;
        if(subject){
          target.textContent=subject.name+"  ×";
          target.style.color=colors.get(selected)??"";
        }
        const base=baseRows(),items=predicate?base.filter(predicate):base;
        results=items;summary.disabled=pin.disabled=!items.length;
        foot.classList.add("eventActions");
        foot.replaceChildren(node("span","",num(items.length)+" records"),summary,mechanics,node("span","",period(span)));
        current.disabled=!items.length;
        view.set(items,following?Math.max(0,lastEventIndex(items,data.start+ops.time())):0);
        follow(following);
        if(atPlayhead&&following)stack.at(-1)!.scroll=-1;
      }
      update(free);
    });
  }
  function meter(metric:Metric,range:Interval,id?:number){
    void open(()=>scored(metric,range,contributions(data,metric,range,id),id));
  }
  function scored(metric:Metric,range:Interval,all:Contribution[],id?:number,context?:string,estimated=false,inherited?:FilterTag){
      const other=metric==="taken"?"source":"target";
      type Mode="actor"|"spell"|"other"|"source";
      const names={actor:"Player",spell:"Ability",other:other==="source"?"Attacker":"Target",source:"Source"};
      const key=(mode:Mode,r:Contribution)=>mode==="actor"?String(r.actor):mode==="spell"?String(ability(r.event)):
        participant(r.event,mode==="other"?other:"source").join("/");
      const caption=(mode:Mode,r:Contribution)=>mode==="actor"?who(r.actor):mode==="spell"?spellText(r.event):
        actor(r.event,mode==="other"?other:"source");
      function group(rows:Contribution[],trail:string,modes:Mode[],actor=id,filters:Filters={},scope=""){
        let mode=modes[0];
        const sum=rows.reduce((a,r)=>a+r.value,0);
        const pets=rows.reduce((a,r)=>a+(data.owners[r.event.sourceID??0]&&metric!=="taken"?r.value:0),0);
        const openEvents=(r:Contribution[],name:string)=>browse(r.map(i=>i.event),name,range,false,{inherited});
        push(trail,()=>{
          const info=node("div","evLine evScore"),tools=node("div","evTools"),list=node("div","evScroll evRanks"),foot=node("div","evFoot");
          const by=(k:Mode):Group=>k==="other"?other:k;
          const compare=action("Compare",()=>comparisonPage({
            body,reference,map:scene.map,chapters:ops.chapters,sample:{data,stats},metric,range,actor,filters,trail:scope,initialGroup:by(mode),
            open:(title,render)=>push(title,()=>{dispose=render();}),
            localEvents:(events,title,period)=>browse(events,title,period),
            seek:(fight,t)=>fight===scene.fight?ops.seek(t):ops.change(fight,t)
          }),"compareAction");
          compare.hidden=!!context;
          info.append(node("b","",metrics[metric]),node("strong","",(estimated?"~ ":"")+num(sum)),node("span","push"),compare,action("Events  ›",()=>openEvents(rows,trail)));
          if(metric==="taken"&&!context&&modes.includes("other")&&modes.includes("spell")){
            const button=action("Defenses",()=>defense(range,actor),"queryTotals");
            const name=info.querySelector("b")!;
            name.title=metrics.taken;
            name.replaceChildren(node("span","takenPrefix","Damage "),"taken");
            button.title="Incoming attacks including misses, mitigation, shields and healing";
            info.insertBefore(button,compare);
          }
          const chart=histogram(range[0],range[1],rows.map(r=>[local(r.event),r.value]),ops.seek,stamp,metrics[metric]);
          for(const k of modes){
            const tab=action(names[k],()=>{mode=k;show();});tab.setAttribute("aria-pressed",String(k===mode));tools.append(tab);
          }
          const remaining=modes.filter(k=>k!==mode);
          const parts=breakdown(rows,r=>key(mode,r));
          for(const g of parts){
            const first=g.rows[0],text=caption(mode,first);
            const next=()=>{
              const steps=remaining.filter(k=>k!=="source"||g.rows.some(r=>key("source",r)!==key("source",first)));
              const path=trail+"  ›  "+text;
              if(steps.length){
                if(mode==="actor")group(g.rows,path,steps,first.actor,filters,scope);
                else group(g.rows,path,steps,actor,{...filters,[by(mode)]:key(mode,first)},[scope,text].filter(Boolean).join(" · "));
              }else openEvents(g.rows,path);
            };
            const row=action("",next,"evRank"),amount=node("strong","",num(g.value)),pct=g.value*100/sum;
            const name=node("b","",text);
            row.style.setProperty("--share",pct+"%");
            if(mode==="spell"&&ability(first.event))row.append(icon(ability(first.event)));
            if(mode==="actor")name.style.color=colors.get(first.actor)??"";
            row.append(name,node("span","push"),node("small","evCount",g.rows.length+" ×"),amount,node("small","",pct.toFixed(1)+"%"),node("span","","›"));
            row.title=text+" · "+g.rows.length+(g.rows.length===1?" record · ":" records · ")+(remaining.length?"By "+names[remaining[0]].toLowerCase():"View events");
            list.append(row);
          }
          if(!sum)list.append(node("p","evEmpty","No contributions in this period"));
          foot.append(node("span","",pets?num(pets)+" from pets":num(rows.length)+" records"),node("span","",period(range)));
          if(!context&&!inherited&&!estimated){
            const table=action("Statistics",()=>{
              const slices:Slice[]=actor?[{pivot:"player",key:String(actor)}]:[];
              for(const pivot of ["spell","target","source"] as const){
                const key=filters[pivot];if(key)slices.push({pivot,key});
              }
              ops.showStatistics({metric,range,filters:slices,pivot:mode==="actor"?"player":mode==="other"?other:mode});
            },"queryTotals");
            table.title="Open this breakdown in Statistics · Include explicit zeroes";
            foot.insertBefore(table,foot.lastChild);
            if(metric==="damage"&&actor&&!scope){
              const rankings=action("Rankings",()=>ops.showRankings(actor),"queryTotals");
              rankings.title="Compare full-pull DPS and Warcraft Logs results";
              foot.classList.add("rankActions");foot.insertBefore(rankings,foot.lastChild);
            }
          }
          body.append(info,chart,tools,list,foot);
        });
      }
      const modes:Mode[]=id?["spell","other"]:["actor","spell","other"];
      if(metric!=="taken"&&all.some(r=>data.owners[r.event.sourceID??0]))modes.push("source");
      group(all,context??(id?who(id):"Raid total"),modes);
  }
  function mainLog(){
    const state=logState();
    push("Combat log",()=>{
      casts.hidden=effects.hidden=true;
      if(state.live)stack.at(-1)!.scroll=-1;
      const log=combatLog({host,body,dismiss,data,stats,colors,spellText,spell,label,actor,value,tint,detail,isMarker,
        advanced:(rows,span)=>browse(rows,"Advanced events",span),...ops},state);
      liveLog=log.update;
      rangeChanged=log.refresh;
      dispose=()=>{liveLog=undefined;log.dispose();};
    });
  }
  nav.onclick=()=>host.hidden?void open(mainLog):close();
  return {meter,records,phases:ops.phases,casts:(actor:number,spell:number)=>open(()=>castBrowser(castView(),{actor,spell})),
    // Independent watchers share the same record objects and indexes as the
    // detailed views. Reading a list must never change the review stack.
    watchIndex:()=>({ledger:indexed(),casts:castView().index}),
    watchLedger:indexed,
    watchDetail:(item:Parameters<typeof castDetail>[1])=>open(()=>castDetail(castView(),item)),
    watchGroup:(items:SpellCast[])=>open(()=>{
      const source=items.map(eventOf);
      browse(source,actor(source[0],"source")+" · "+items.length+" casts",[local(source[0]),local(source.at(-1)!)]);
    }),
    mountMelee,mountPlayer,related,
    cooldown:(actor:number,spell:number)=>ops.showPlayer(actor,"Cooldowns",spell),
    pin:ops.pin,
    scoreRows:(metric:Metric,rows:Contribution[],name:string,span:Interval)=>open(()=>scored(metric,span,rows,undefined,name)),
    phase:(track:Channel)=>open(()=>{
      const marks=track.marks!;
      mechanicPage(mechanicView(()=>ops.range()??full),{name:marks.title,category:marks.subtitle,rule:marks.phase!,track},data.events,"");
    }),
    trackedRecord:(index:number)=>open(()=>detail(data.events[index])),
    moment:(actor:number,spell:number,t:number,mode:"cast"|"channel"|"buff"|"debuff",source?:number)=>open(()=>{
      if(mode==="buff"||mode==="debuff")return auras({target:actor,spell,harmful:mode==="debuff",source,at:t});
      const v=castView(),entry=attemptAt(v.index,v.ledger,actor,spell,t,mode==="channel");
      castBrowser(v,{actor,spell});
      if(entry)castDetail(v,entry);
    }),
    auras:(target:number,spell:number,harmful:boolean)=>open(()=>auras({target,spell,harmful})),record:(e:RecordEvent)=>void open(()=>detail(e)),
    describe:(e:RecordEvent)=>[actor(e,"source"),label(e.type),ability(e)?spellText(e):"",e.targetID?"→ "+actor(e,"target"):"",value(e)].filter(Boolean).join(" "),
    inspect,update:(t:number)=>inspectTick?.(t),updateLog:(t:number)=>liveLog?.(t),rangeChanged:()=>rangeChanged?.(),
    replay:ops.replay,supportRecord:(e:RecordEvent)=>supporting(()=>detail(e)),
    visible:()=>!host.hidden,close,reset(){close();host.removeAttribute("style");}};
}
