import {runURL} from "./run-url.ts";
import {action,choice,node,eventList} from "./hud-evidence-list.ts";
import {gameIcon} from "./hud-unit.ts";
import type {HudData} from "./hud-data.ts";
import {timecode,stamp} from "./hud-track.ts";
import {countdown,recoveryAt,recoveryHistory,recoverySpans,type CooldownTrack,type Use} from "./cooldowns.ts";
import {playerTimers,visibleTimerRows,type ReportCooldowns} from "./report-cooldowns.ts";
import {ability,type Evidence} from "./evidence.ts";
import type {InspectionOps} from "./hud-inspect.ts";

const durationLabel=(ms:number)=>ms>=60000?stamp(ms):(ms/1000).toFixed(ms%1000?1:0)+"s";
function put(el:HTMLElement,value:string){if(el.textContent!==value)el.textContent=value;}

// Only load the compact report index when someone asks for timers. A new
// recording or different client catalog gets a different content key.
let cache:{key:string;request:Promise<ReportCooldowns>}|undefined;
export function loadCooldowns(key:string){
  if(cache?.key===key)return cache.request;
  if(!/^[a-f0-9]{64}$/.test(key))return Promise.reject(Error("Invalid cooldown catalog key"));
  const request=fetch(runURL("/cooldowns/"+key)).then(async response=>{
    if(!response.ok)throw Error("Cooldown history unavailable · HTTP "+response.status);
    const result:ReportCooldowns=await response.json();
    if(!result.players||!result.spells)throw Error("Invalid cooldown history");
    return result;
  }).catch(error=>{if(cache?.key===key)cache=undefined;throw error;});
  cache={key,request};return request;
}

export function cooldownInspector(view:HTMLElement,stats:HudData,data:Evidence,id:number,ops:InspectionOps,initialSpell?:number){
  const actor=stats.actors.find(a=>a.id===id)!,key=data.inspection?.recoveryKey;
  const chapters=new Map(ops.chapters.map(ch=>[ch.id,ch]));
  const full=[0,data.duration] as const;
  let c=stats.combat,report:ReportCooldowns|undefined;
  const name=(key:number)=>c.spells[key]?.name??"Spell "+key;
  let watch:((t:number)=>void)|undefined,cleanup:(()=>void)|undefined;
  let raid=false,mode="any",query="",showReport=false,scroll=0;
  type CDRow={player:typeof actor;track:CooldownTrack;tick?:(t:number)=>void};
  let opened:CDRow|undefined;
  const books=new Map<number,ReturnType<typeof playerTimers>>();
  function timers(player:number){
    let result=books.get(player);
    if(!result){
      result=playerTimers(c.units[player].releases,c.spells,data,report?.players[player]);
      books.set(player,result);
    }
    return result;
  }
  function origin(use:Use){
    const ch=chapters.get(use.fight??data.fight);
    const local=use.at+data.start-(ch?.start??0);
    const playable=ch&&!ch.reason&&ch.duration>0&&local>=0&&local<=ch.duration;
    const time=ch?timecode(local):"Report "+timecode(use.at+data.start);
    const label=ch?"Pull "+ch.id+" · "+ch.title+" · "+time:time;
    return {ch,local,playable,time,label};
  }
  function seek(use:Use){
    if(use.fight===undefined){ops.seek(use.at);return;}
    const {ch,local,playable}=origin(use);
    if(playable&&ch)ops.change(ch.id,local);
  }
  function describe(use:Use){
    const {playable,label}=origin(use);
    return (playable?use.fight===undefined?"Seek to ":"Open ":"Replay unavailable · ")+label;
  }
  function history({player,track}:CDRow){
    const {book}=timers(player.id);
    const all=recoveryHistory(book,track);
    const prev=all.findLast(s=>s.use.at<0);
    const own=track.uses.findLast(use=>use.at<0);
    const local=all.filter(s=>s.use.fight===undefined||s.use.at===prev?.use.at||s.use.at===own?.at);
    const stages=showReport?all:local;
    const controls=node("div","evLine cdHeading");
    const back=action("‹ Timers",()=>{opened=undefined;render();});
    const label=node("b","",player.name+" · "+name(track.spell));
    label.title=label.textContent!;
    controls.append(back,label,node("span","push"));
    if(report&&all.some(s=>s.use.fight!==undefined)){
      const range=choice("Release history",[["pull","This pull"],["report","Full log"]],showReport?"report":"pull",
        val=>{showReport=val==="report";render();});
      range.title="This pull includes preceding spell and shared uses for context";
      controls.append(range);
    }
    const indices:number[]=[];
    const records=data.events.filter((e,i)=>{
      if(e.sourceID!==player.id||e.type!=="cast"||!(e.abilityGameID||e.ability?.guid))return false;
      indices.push(i);return true;
    });
    const byName=new Map<string,number>(),duplicates=new Set<string>();
    for(const {use} of stages){
      const key=name(use.spell);
      if(byName.has(key)&&byName.get(key)!==use.spell)duplicates.add(key);
      byName.set(key,use.spell);
    }
    const list=eventList<typeof stages[number]>(item=>{
      const {use,earlier,prior,gap}=item;
      const row=node("div","evRow evLine inspectCD cdUse");
      const external=use.fight!==undefined;
      const {ch,playable,time}=origin(use);
      const at=action(time,()=>seek(use),"evTime");
      at.title=describe(use);at.disabled=!playable;
      if(external||showReport){
        at.replaceChildren(node("b","",ch?"Pull "+ch.id:"Gap"),node("small","",time));
        at.classList.add("cdClock");at.setAttribute("aria-label",at.title);
      }
      const event=records[use.index],caption=node("div","evCopy");
      const label=action("",()=>external?seek(use):ops.detail(event),"inspectAbility");
      const matches=event&&event.timestamp-data.start===use.at&&ability(event)===use.spell;
      label.disabled=external?!playable:!matches;
      const title=name(use.spell)+(duplicates.has(name(use.spell))?" #"+use.spell:"");
      const elapsed=gap===undefined?"First observed":gap===0?"Same timestamp":(gap/1000).toFixed(3)+"s gap";
      const reason=earlier&&prior?" · "+(earlier/1000).toFixed(3)+"s before "+name(prior.spell)+" estimate":"";
      const delta=earlier<1000?earlier+"ms":(earlier/1000).toFixed(3)+"s";
      const text=external&&!showReport?timecode(-use.at)+" before pull":elapsed+(earlier?" · "+delta+" early":"");
      caption.append(node("b","",title),node("small","",text));
      label.append(gameIcon(c,use.spell),caption);
      label.title=title+" · "+elapsed+reason+" · "+(external?describe(use):matches?"Open cast record":"Cast record unavailable");
      label.setAttribute("aria-label",label.title);
      row.classList.toggle("cdEarly",!!earlier&&(!external||showReport));
      row.classList.toggle("cdChosen",!external&&(showReport||track.spell===use.spell));
      const base=use.base;
      const timer=node("span","cdLength",base?durationLabel(Math.max(base.categoryMs,base.recoveryMs)):"—");
      timer.title=base?"Base "+durationLabel(base.recoveryMs)+" · Category "+durationLabel(base.categoryMs):"No client timer";
      row.append(at,label,timer);
      if(!external){
        const pin=action("＋",()=>ops.pin({actor:player.id,spell:use.spell,mode:"cast"}));
        pin.title="Track "+title+" casts on "+player.name;pin.setAttribute("aria-label",pin.title);
        row.append(pin);
      }else row.append(node("span","cdJump",playable?"↗":"—"));
      return row;
    });
    const main=stages.filter(s=>showReport||s.use.fight===undefined);
    const foot=node("div","evFoot cdFoot"),earlier=main.filter(s=>s.earlier).length;
    const scope=showReport?"in log":"in pull";
    foot.append(node("span","",main.length+" "+scope+(main.some(r=>r.use.spell!==track.spell)?" · Shared uses":"")+
      (earlier?" · "+earlier+" before estimate":"")));
    foot.title="Gaps include downtime. Earlier releases do not establish the cause. Resets and talent changes are unknown.";
    const spans=recoverySpans(track,data.duration);
    if(spans.length){
      const spell=track.spell,title=name(spell);
      const pin=action("Track cooldown",()=>{
        const items=spans.map(({t,end,estimate,source,cut})=>{
          const event=records[source.index];
          const record=source.fight===undefined&&event&&event.timestamp-data.start===source.at&&ability(event)===source.spell?
            indices[source.index]:undefined;
          const label=source.at<0?(source.fight?"Pull "+source.fight:"Before pull"):
            source.at===t?timecode(t):"Updated "+timecode(t);
          const nameAtStart=source.spell!==spell?"Via "+name(source.spell):label;
          const note=name(source.spell)+" · "+origin(source).label+"\nEstimated end "+timecode(estimate)+
            (cut?" · Updated by a new use":estimate>end?" · Beyond pull":"")+"\nResets and modifiers unknown";
          return {t,end,record,name:nameAtStart,note,open:estimate>end,cut};
        });
        const who=player.name.split(" ")[0];
        ops.pin({mode:"event",actor:player.id,spell,pull:data.fight,marks:{
          key:"recovery/"+data.fight+"/"+player.id+"/"+spell,title,subtitle:"Cooldown · "+who,
          description:title+" · Estimated cooldown · "+player.name,items,
          recovery:{icon:c.spells[spell]?.icon,player:who,windows:spans.map(s=>[s.t,s.end,s.estimate])}
        }});
      });
      pin.title="Track estimated "+title+" recovery for "+player.name+" in this pull";
      foot.append(pin);
    }
    view.append(controls,list.box,foot);
    list.set(stages,Math.max(0,stages.findLastIndex(r=>r.use.at<=ops.time())));
    if(!stages.length)list.box.querySelector(".evEmpty")!.textContent="First used later in the log. Choose Full log to see it.";
    cleanup=list.dispose;
  }
  function cooldowns(){
    if(initialSpell){
      const {book,localCounts}=timers(actor.id);
      const track=book.get(initialSpell);
      if(track){opened={player:actor,track};showReport=!localCounts.has(initialSpell);}
      initialSpell=undefined;
    }
    if(opened){history(opened);return;}
    const filter=node("div","evLine cdFilters"),foot=node("div","evFoot cdFoot");
    const search=node("input");
    search.type="search";search.placeholder=raid?"Spell or player":"Find spell";search.value=query;
    search.setAttribute("aria-label","Find cooldown");
    const options:[string,string][]=[["long","30s or longer"],["any","All cooldowns"],["casts","All releases"]];
    if(report)options.push(["opening","At pull start"],["report","Full log timers"]);
    filter.append(choice("Cooldown scope",[["player",actor.name],["raid","Whole raid"]],raid?"raid":"player",v=>{
      raid=v==="raid";if(raid)mode="long";query="";scroll=0;render();
    }),search,choice("Show abilities",options,mode,v=>{mode=v;scroll=0;render();}));
    foot.append(node("span","",mode==="opening"?"~ Carried in · Timers follow playback · Resets unknown":
      mode==="report"?"~ At playhead · Counts in this pull · Click a timer for log":"~ Estimate · Click a timer for uses and gaps"));
    foot.title="Earlier uses include report downtime. Talents, charges, missing casts and resets can change readiness.";
    const entries:CDRow[]=[];
    for(const player of raid?stats.actors:[actor]){
      const group=timers(player.id);
      for(const track of visibleTimerRows(group,mode==="report")){
        const cd=track.base;
        if(mode==="opening"&&!group.carried.has(track.spell))continue;
        if(mode!=="casts"&&(!cd||mode==="long"&&Math.max(cd.recoveryMs,cd.categoryMs)<30000))continue;
        entries.push({player,track});
      }
    }
    const list=eventList<CDRow>(entry=>{
        const {player,track}=entry,k=track.spell,current=c.units[player.id],base=track.base;
        const row=node("div","evLine inspectCD"),caption=node("div","evCopy"),details=node("small");
        const count=timers(player.id).localCounts.get(k)??0;
        const open=()=>{scroll=list.box.scrollTop;opened=entry;showReport=mode==="report";render();};
        const primary=action("",count?()=>ops.pin({actor:player.id,spell:k,mode:"cast"}):open,"inspectAbility");
        caption.append(node("b","",name(k)),details);
        primary.append(gameIcon(c,k),caption);primary.title=count?"Add "+name(k)+" casts to the timeline":"Review "+name(k)+" uses";
        const last=action("",()=>{},"evTime");
        const timer=action("",open,"cdTimer");
        const time=node("strong");timer.append(time);
        const history=action(count+" ×",count?()=>{
          const events=data.events.filter(e=>e.sourceID===player.id&&e.type==="cast"&&ability(e)===k);
          ops.browse(events,player.name+"  ›  "+name(k),full);
        }:open);
        history.title=player.name+" · "+count+" recorded releases of "+name(k)+" in this pull";
        row.append(primary,last,timer,history);row.classList.add("evRow");
        const auras=current.auras.filter(a=>a.spell===k&&a.source===player.id);
        const ms=base?Math.max(base.categoryMs,base.recoveryMs):0;
        const duration=ms?durationLabel(ms)+(base?.category&&base.categoryMs>=base.recoveryMs?" category":" base"):"No base timer";
        let used:Use|undefined,linked=0;last.disabled=true;
        last.title="No recorded use yet";
        last.onclick=()=>{if(used)seek(used);};
        timer.setAttribute("aria-label","Review "+name(k)+" cooldown for "+player.name);
        entry.tick=t=>{
          const state=recoveryAt(track,t),active=auras.find(a=>a.start<=t&&t<a.end);
          const source=state.source;
          const previous=source&&source.at<0;
          const relevant=mode==="report"||timers(player.id).carried.has(k);
          const own=state.own&&(state.own.at>=0||relevant)?state.own:undefined;
          if(used!==own||!last.textContent){
            used=own;
            put(last,!own?"—":own.fight===undefined?timecode(own.at):own.fight?"Pull "+own.fight:"Gap");
            last.title=own?describe(own):"No recorded use yet";
            last.disabled=!own||!origin(own).playable;
          }
          const other=state.remaining&&source&&source.spell!==k?source.spell:0;
          if(linked!==other){
            linked=other;timer.replaceChildren(time);
            if(other)timer.prepend(gameIcon(c,other));
            timer.classList.toggle("sharedTimer",!!other);
          }
          const text=state.ambiguous?"Same-time uses":state.uncertain?"Readiness unknown":other?"Via "+name(other):
            previous&&state.remaining?"Before pull · "+duration:duration;
          const known=state.remaining===0&&(!previous||relevant);
          put(time,state.uncertain?"?":state.remaining?"~"+countdown(state.remaining):known?"Elapsed":"—");
          const effect=active?(active.last==="unknown"?" · aura end unknown":" · aura "+durationLabel(active.end-t)):"";
          put(details,(raid?player.name+" · ":"")+text+effect);
          timer.title=text+(source&&(known||state.remaining)?" · "+name(source.spell)+" · "+origin(source).label:"")+" · Review uses and gaps";
        };
        entry.tick(ops.time());return row;
    });
    view.append(filter,list.box,foot);
    function apply(){
      const q=query.trim().toLowerCase();
      const items=entries.filter(({player,track})=>!q||[name(track.spell),player.name,track.spell].join(" ").toLowerCase().includes(q));
      list.set(items);
      if(!items.length)list.box.querySelector(".evEmpty")!.textContent=mode==="long"?"No matching long cooldowns. Try All cooldowns.":
        mode==="opening"?"No matching timer extends into this pull. Earlier coverage and resets may be unknown.":"No matching releases";
    }
    search.oninput=()=>{query=search.value;apply();};
    apply();list.box.scrollTop=scroll;
    watch=t=>list.forEachVisible(r=>r.tick?.(t));
    cleanup=list.dispose;
  }
  function stop(){cleanup?.();cleanup=undefined;watch=undefined;}
  function render(){
    stop();view.replaceChildren();
    if(key&&!report){
      const status=node("p","evEmpty","Loading cooldown history…");
      view.append(status);
      let current=true;
      cleanup=()=>{current=false;};
      loadCooldowns(key).then(result=>{
        if(!current)return;
        report=result;
        c={...stats.combat,spells:{...result.spells,...stats.combat.spells}};
        render();
      },error=>{
        if(current)status.replaceChildren(String(error),action("Retry",render));
      });
      return;
    }
    cooldowns();
  }
  return {render,stop,update:(t:number)=>watch?.(t)};
}
