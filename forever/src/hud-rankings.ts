import type {PanelContext} from "./hud-panels.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import {stamp} from "./hud-track.ts";
import {defaultRanks,linkRanks,standing,type RankResult,type Options} from "./rankings.ts";

const fmt=new Intl.NumberFormat("en-US",{maximumFractionDigits:1});
const pct=(v?:number|null)=>v==null?"—":v.toFixed(1)+"%";
const badge=(v?:number|null)=>v==null?"":v>=100?"#fbd99c":v>=99?"#fa8db8":v>=95?"#ffae63":v>=75?"#cf9bff":v>=50?"#7ebdff":v>=25?"#87ee87":"#bfc4cb";
const login=typeof STATIC_FOREVER!=="undefined"&&STATIC_FOREVER?location.origin:"http://127.0.0.1:8096";
export function rankingsPanel(body:HTMLElement,ctx:PanelContext,initial?:number){
  const {stats,raid,scene}=ctx;
  const chapter=raid.chapters.find(c=>c.id===scene.fight)!;
  const eligible=chapter.kind==="Kill"&&!!chapter.encounterID&&!!raid.recording;
  const view=node("div","evBody rankView"),line=node("div","evTools"),who=node("div","rankWho");
  const desc=node("small","rankNote"),live=node("span","rankClock"),list=node("div","evScroll rankList");
  const foot=node("div","evFoot"),source=node("div","rankSource"),state=node("div","rankState");
  const chooser=node("input");chooser.type="file";chooser.accept=".json,application/json";chooser.hidden=true;
  const players=stats.actors;
  let pinned=players.find(a=>a.id===(initial??ctx.selected()))?.id;
  let result:RankResult|undefined,linked:ReturnType<typeof linkRanks>|undefined,fromFile=false;
  const options={...defaultRanks};
  const subject=choice("Ranking player",[["0","Whole raid"],...players.map(a=>[String(a.id),a.name] as [string,string])],String(pinned??0),
    v=>{pinned=Number(v)||undefined;paint(ctx.time(),true);});
  const select=action("Select",()=>{if(pinned)ctx.select(pinned);});
  const show=action("Damage",()=>{if(pinned)ctx.review.meter("damage",[0,ctx.time()],pinned);});
  show.title="Inspect damage to the playhead including pets";
  const config=action("WCL ▾",()=>{source.hidden=!source.hidden;config.setAttribute("aria-expanded",String(!source.hidden));});
  config.setAttribute("aria-label","Warcraft Logs ranking options");config.setAttribute("aria-expanded","false");
  config.hidden=!eligible;
  line.append(subject,select,show,config);
  const title=node("b","",chapter.title),category=node("small","",chapter.kind+" · "+stamp(scene.duration));
  const lead=node("div","rankLead");lead.append(title,category,live);
  const fields=node("div","rankFields");
  const option=<K extends keyof Options>(key:K,label:string,choices:[Options[K],string][])=>{
    const pick=choice(label,choices,options[key],v=>{options[key]=v as Options[K];explain();});
    fields.append(pick);return pick;
  };
  const group=option("compare","Compare against",[["Parses","Parses"],["Rankings","Rankings"]]);
  const date=option("timeframe","Comparison date",[["Today","Today"],["Historical","Historical"]]);
  const bracket=option("bracket","Comparison bracket",[["overall","Overall"],["itemLevel","Item level"]]);
  const help=node("small","rankHelp");
  function explain(){
    help.textContent=options.compare==="Rankings"&&options.timeframe==="Today"?
      "Request sampled DPS estimates and reported results. Raid-wide estimates use more WCL requests.":
      "Reported results only. For DPS estimates choose Rankings and Today.";
  }
  const load=action("Load WCL",connect,"queryTotals");
  const file=action("Open copy",()=>chooser.click());
  const clear=action("Clear",()=>{linked=result=undefined;paint(ctx.time(),true);});
  clear.hidden=true;
  const controls=node("div","evTools");controls.append(load,file,clear);
  source.append(fields,help,controls,chooser);source.hidden=true;explain();
  const header=node("div","rankHead"),score=node("span"),share=node("span");
  header.append(node("span","","Raid"),node("span","","Player"),node("span","","DPS"),score,share);
  header.title="Raid position by damage to the playhead, including pets";
  list.append(header);
  view.append(lead,line,source,state,who,desc,list,foot);body.append(view);
  const focus=node("span"),scope=node("span","","Pull start to playhead · Pets included");
  foot.append(focus,scope);
  const rows=new Map(players.map(p=>{
    const button=action("",()=>{pinned=p.id===pinned?undefined:p.id;subject.value=String(pinned??0);paint(ctx.time(),true);},"rankRow");
    button.setAttribute("aria-label","Pin rankings for "+p.name);
    const pos=node("span"),name=node("b","",p.name),rate=node("span"),estimate=node("span"),rank=node("span");
    name.style.color=ctx.colors.get(p.id)??"";
    button.append(pos,name,rate,estimate,rank);list.append(button);
    return [p.id,{button,pos,rate,estimate,rank}] as const;
  }));
  function note(text:string){state.textContent=text;state.hidden=!text;}
  note("");
  let popup:Window|null=null,watch:number|undefined,ready=false;
  function end(){
    window.removeEventListener("message",receive);
    clearInterval(watch);popup=null;load.disabled=false;file.disabled=false;
  }
  function accept(packet:RankResult,local:boolean){
    const checked=linkRanks(packet,chapter,raid.recording!,stats);
    if(!checked.size)throw Error("No unambiguous player matches for this pull.");
    linked=checked;result=packet;fromFile=local;
    Object.assign(options,{compare:packet.options.compare,timeframe:packet.options.timeframe,bracket:packet.options.bracket});
    group.value=options.compare;date.value=options.timeframe;bracket.value=options.bracket;explain();
    source.hidden=true;config.setAttribute("aria-expanded","false");note("");paint(ctx.time(),true);
  }
  let request:unknown;
  function receive(e:MessageEvent){
    if(!popup||e.source!==popup||e.origin!==login||e.data?.kind!=="pf-rank")return;
    if(e.data.ready){
      ready=true;popup.postMessage({kind:"pf-rank-query",request},login);
      note("Continue in the Warcraft Logs window.");return;
    }
    try{
      if(e.data.error)throw Error(String(e.data.error));
      accept(e.data.packet,false);
    }catch(error){note(String(error));}
    end();
  }
  function connect(){
    if(!eligible)return;
    const player=players.find(a=>a.id===pinned);
    request={options:{...options},fight:scene.fight,encounterID:chapter.encounterID,recording:raid.recording,
      run:new URLSearchParams(location.search).get("run"),
      player:player?{name:player.name,className:player.role}:undefined};
    window.addEventListener("message",receive);
    popup=window.open(login+"/?forever-rankings&from="+encodeURIComponent(location.origin),"_blank","popup,width=520,height=640");
    if(!popup){end();note("Allow the sign-in window or open a saved rankings copy.");return;}
    load.disabled=file.disabled=true;ready=false;
    const start=performance.now();note("Opening Warcraft Logs rankings…");
    watch=window.setInterval(()=>{
      if(popup?.closed||performance.now()-start>(ready?600000:10000)){
        note(ready?"Sign-in window closed. You can also open a saved copy.":"Rankings are unavailable. You can still compare local DPS.");
        end();
      }
    },500);
  }
  chooser.onchange=async()=>{
    const f=chooser.files?.[0];chooser.value="";if(!f)return;
    try{
      if(f.size>8000000)throw Error("Ranking copy exceeds 8 MB.");
      const text=await f.text();
      if(body.contains(view))accept(JSON.parse(text),true);
    }catch(error){note("Could not read rankings. "+String(error));}
  };
  const set=(el:HTMLElement,value:string)=>{if(el.textContent!==value)el.textContent=value;};
  let last=-1;
  function paint(time:number,refresh=false){
    const t=Math.max(0,Math.min(time,scene.duration));
    // Local prefix sums are immutable and include owners' pets. Never apply
    // a selected sub-range to a full encounter leaderboard.
    if(!refresh&&last===t)return;
    last=t;
    set(live,"At "+stamp(t));
    const ordered=standing(players,t),sum=ordered.reduce((n,r)=>n+r.total,0);
    const current=ordered.find(r=>r.player.id===pinned);
    const finished=t===scene.duration;
    const match=current&&linked?.get(current.player.id);
    set(focus,current?"#"+(current.position??"—")+" · "+(current.dps===undefined?"—":fmt.format(current.dps))+" DPS":"");
    for(const [i,{player:p,position,dps,total}] of ordered.entries()){
      const {button,pos,rate,estimate,rank}=rows.get(p.id)!;
      const ref=linked?.get(p.id);
      const prediction=!finished&&dps!==undefined?ref?.project?.(dps):undefined;
      set(pos,position?"#"+position:"—");set(rate,dps===undefined?"—":fmt.format(dps));
      if(button.style.order!==String(i))button.style.order=String(i);
      if(!result){
        set(estimate,fmt.format(total));set(rank,pct(sum?100*total/sum:undefined));
        if(refresh){estimate.style.color="";rank.style.color="";}
      }else if(refresh||estimate.textContent!==pct(prediction)){
        set(estimate,pct(prediction));estimate.style.color=badge(prediction);
      }
      if(refresh){
        button.setAttribute("aria-pressed",String(p.id===pinned));
        if(result){set(rank,pct(ref?.recorded));rank.style.color=badge(ref?.recorded);}
        button.title=p.name+(ref?" · "+ref.entry.player.spec:"")+(ref?.entry.note?" · "+ref.entry.note:"");
      }
    }
    if(!refresh)return;
    score.textContent=result?"Estimate":"Damage";
    score.title=result?"Estimated percentile at this DPS on the sampled leaderboard":"Local damage total";
    share.textContent=result?(fromFile?"Saved":"WCL"):"Share";
    share.title=result?"Full-kill percentile":"Share of raid damage";
    select.hidden=show.hidden=!current;
    subject.style.color=ctx.colors.get(pinned??0)??"";
    clear.hidden=!result;
    const parts:string[]=[];
    if(result&&linked){
      const o=result.options,c=result.data.category;
      parts.push((fromFile?"Saved copy":"WCL")+" · "+o.compare+" · "+o.timeframe+" · "+(o.bracket==="overall"?"Overall":"Item level"));
      parts.push("Difficulty "+c.difficulty+" · Size "+c.size+" · Partition "+c.partition+" · Retrieved "+new Date(result.data.fetchedAt).toLocaleDateString());
      if(match){
        const p=match.entry.player;
        parts.push([p.spec,p.className].join(" ")+" · "+(p.population?fmt.format(p.population)+" overall":"Population unknown")+
          (o.bracket==="itemLevel"?" · Bracket "+(p.bracket??"unknown"):""));
        if(p.role==="healers")parts.push("Healing role · No damage percentile.");
        else if(match.entry.note)parts.push(match.entry.note);
        else if(!match.project)parts.push("No verified projection for this player.");
      }else if(pinned)parts.push("No unique matching WCL character.");
      else parts.push(linked.size+" / "+players.length+" matched");
    }
    who.replaceChildren(...parts.map(text=>node("div","",text)));who.hidden=!parts.length;
    desc.textContent=result?(fromFile?"Saved percentiles are imported and unverified.":"Estimates follow DPS · WCL shows the full kill."):eligible?
      "Local standings only. Open WCL to compare this kill.":chapter.kind==="Trash"?"Trash · No encounter rankings.":chapter.kind==="Wipe"?
      "Wipe · Local standings only. WCL rankings require a kill.":"No report reference for this encounter.";
  }
  paint(ctx.time(),true);
  return {update:(t:number)=>paint(t),dispose:end,pinPlayer(id:number){
    pinned=id;subject.value=String(id);paint(ctx.time(),true);
  }};
}
