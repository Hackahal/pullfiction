import {affected,clipEffect,during,effectKey,effectRecords,type AuraLedger,type Effect,type During} from "./aura-ledger.ts";
import type {Contribution,Metric,RecordEvent} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";
import {node,action,choice} from "./hud-evidence-list.ts";
import {timecode} from "./hud-track.ts";

type View={
  planAction:import("./hud-timing.ts").PlanAction;
  body:HTMLElement;stats:HudData;ledger:AuraLedger;colors:Map<number,string>;
  icon:(id:number)=>HTMLElement;spell:(id:number)=>string;
  push:(title:string,render:()=>void)=>void;
  watch:(time:(t:number)=>void,range:()=>void,stop:()=>void)=>void;
  time:()=>number;range:()=>Interval|undefined;seek:(t:number)=>void;
  mark:(units:Set<number>)=>void;pin:(ch:Channel)=>void;
  detail:(e:RecordEvent)=>void;browse:(rows:RecordEvent[],name:string,range:Interval)=>void;
  score:(metric:Metric,range:Interval,rows:Contribution[],name:string,estimated:boolean)=>void;
};
type Item=ReturnType<typeof affected>[number];
const seconds=(ms:number)=>(ms/1000).toFixed(ms<1000?3:1)+"s";
const percent=(r:Item)=>r.ratio===undefined||!r.runs.length||!r.ms&&r.open?"—":(100*r.ratio).toFixed(1)+"%";
const windowText=([a,b]:Interval)=>timecode(a)+" – "+timecode(b);
const metricNames={external:"Other players’ healing",healing:"All healing in",taken:"Damage taken",casts:"Casts",damage:"Damage done",incoming:"Raid damage to affected"};
const tone=(e:Effect)=>e.harmful?"Debuff":"Buff";
export function trackAura(effect:Effect,target:number,source:string,fight:number,title:string,unitName:string,sourceName:string,pin:View["pin"]){
  const {spell:id,harmful}=effect,mode=harmful?"debuff":"buff";
  if(!source&&target>0){pin({actor:target,spell:id,mode});return;}
  const runs=effect.runs.filter(r=>r.target===target&&(!source||r.source===source));
  if(!runs.length)return;
  const subtitle=unitName+(source?" ← "+sourceName:"");
  pin({actor:target,spell:id,mode,pull:fight,marks:{
    key:[mode,target,id,source,fight].join("/"),title,subtitle,
    description:title+" · "+tone(effect)+" · "+subtitle,
    filteredAuras:{runs:runs.map(r=>r.aura),source:source?sourceName:undefined},
    items:runs.map(({aura:a})=>({t:a.start,end:a.end,name:title,spell:id,note:a.last==="unknown"?"End unknown":""}))
  }});
}
export function auraBrowser(view:View,initial?:{spell:number;harmful:boolean;target:number;source?:number;at?:number}){
  const {ledger,stats,body,colors,spell,icon,push,seek,pin}=view;
  const full:Interval=[0,ledger.data.duration];
  const unitName=(id:number)=>{
    const other=ledger.otherTargets.get(id);
    if(other)return "#"+other.actor+"."+other.instance+" · "+(stats.combat.names[other.actor]||"Unknown");
    return stats.combat.names[id]||"Unknown";
  };
  const counts=new Map<string,number>();
  for(const name of Object.values(stats.combat.names))counts.set(name,1+(counts.get(name)??0));
  const sourceName=(k:string)=>{
    const [id,n]=k.split("/").map(Number);
    if(id<=0)return "Unknown source";
    const name=unitName(id);
    const repeated=(counts.get(name)??0)>1;
    return name+(repeated?" · "+id:"")+(n>1||repeated?" #"+n:"");
  };
  const who=(id:number)=>{const b=node("b","",unitName(id));b.style.color=colors.get(id)??"";b.title=b.textContent!;return b;};
  const targets:[string,string][]=[["players","Raid"],["enemies","Enemies"],["all","Everyone"]];
  if(ledger.otherTargets.size)targets.push(["others","Other targets"]);
  for(const u of [...stats.actors,...stats.enemies??[]])targets.push([String(u.id),u.name]);
  for(const id of ledger.otherTargets.keys())targets.push([String(id),unitName(id)]);
  const matches=(scope:string,id:number)=>scope==="all"||(scope==="players"?ledger.players.has(id):
    scope==="enemies"?id>0&&!ledger.players.has(id):scope==="others"?id<0:Number(scope)===id);
  let scope=initial?"all":"players",harmful=initial?.harmful??true,query="";
  let follow=true;
  const period=()=>follow?view.range()??full:full;
  const periodButton=(redraw:()=>void)=>{
    const b=action("",()=>{follow=!follow;redraw();});
    b.title="Use the timeline selection or the full pull";
    return {b,update(){b.textContent=period()===full?"Full pull":"Selection";b.disabled=!view.range();}};
  };
  function catalog(){
    push("Auras",()=>{
      const tools=node("div","evTools"),filters=node("div","evFilters"),search=node("input");
      const list=node("div","evScroll"),foot=node("div","evFoot");
      const polarity=[true,false].map(flag=>action(flag?"Debuffs":"Buffs",()=>{harmful=flag;paint();}));
      const range=periodButton(paint);
      const recipients=choice("Aura targets",targets,scope,v=>{scope=v;paint();});
      search.type="search";search.value=query;search.placeholder="Ability or ID";search.setAttribute("aria-label","Find an aura");
      search.oninput=()=>{query=search.value;paint();};
      tools.append(search,...polarity);filters.append(recipients,range.b);
      function paint(){
        range.update();
        polarity.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===0?harmful:!harmful)));
        const interval=period(),text=query.toLowerCase().trim();
        const results=[];
        for(const e of ledger.effects.values()){
          if(e.harmful!==harmful||!(spell(e.spell)+" "+e.spell).toLowerCase().includes(text))continue;
          const part=clipEffect(ledger,e,interval,id=>matches(scope,id));
          if(!part.runs.length&&!part.unpaired.length)continue;
          const units=new Set(part.runs.map(r=>r.target));
          results.push({e,part,count:units.size});
        }
        results.sort((a,b)=>b.count-a.count||b.part.runs.length-a.part.runs.length||a.e.spell-b.e.spell);
        list.replaceChildren();list.scrollTop=0;
        for(const {e,part,count} of results){
          const btn=action("",()=>explore(e,scope),"evRank auraChoice");
          btn.title=spell(e.spell)+" · "+e.spell+" · "+part.unpaired.length+" unmatched removals";
          const name=node("b","",spell(e.spell));
          btn.append(icon(e.spell),name,node("small","auraId",String(e.spell)),node("span","push"),
            node("small","",count?count+(count===1?" unit":" units"):"Removal only"),node("span","","›"));
          list.append(btn);
        }
        if(!results.length)list.append(node("p","evEmpty","No matching tracked effects in this period"));
        const info=node("span","",results.length+" effects");
        info.title=ledger.otherTargets.size+" other targets · "+ledger.untracked+" aura records without a target in this pull";
        foot.replaceChildren(info,node("span","",windowText(interval)));
      }
      body.append(tools,filters,list,foot);paint();
      view.watch(()=>{},paint,()=>{});
    });
  }

  function track(effect:Effect,target:number,source:string){
    trackAura(effect,target,source,ledger.data.fight,spell(effect.spell),unitName(target),sourceName(source),pin);
  }
  function explore(effect:Effect,initialScope:string,focus?:number,initialSource=""){
    let target=initialScope,source=initialSource,metric:During|undefined,estimate=false;
    const name=spell(effect.spell);
    const sources=[...new Set([...effect.runs,...effect.unpaired].map(r=>r.source))].sort((a,b)=>sourceName(a).localeCompare(sourceName(b)));
    push(tone(effect)+" · "+effect.spell+"  ›  "+name,()=>{
      const bar=node("div","evTools auraBar"),line=node("div","evTools auraLine"),list=node("div","evScroll auraList"),foot=node("div","evFoot");
      const targetsBox=choice("Affected units",targets,target,v=>{target=v;paint();});
      const sourceBox=choice("Aura source",[["","All sources"],...sources.map(k=>[k,sourceName(k)] as [string,string])],source,v=>{source=v;paint();});
      const range=periodButton(paint);
      bar.append(icon(effect.spell),targetsBox,sourceBox,range.b);
      const tools=node("div","evTools auraQuery");
      body.append(bar,line,list,tools,foot);
      let current:Item[]=[],span:Interval,previous=-1;
      const visible=new Map<number,HTMLElement>();
      const marked=new Set<number>();
      function move(t:number){
        if(t===previous)return;
        previous=t;
        const x=(t-span[0])/(span[1]-span[0]||1);
        list.style.setProperty("--now",x>=0&&x<=1?x*100+"%":"-5px");
        let changed=false;
        for(const item of current){
          const on=item.runs.some(r=>r.aura.start<=t&&t<r.aura.end&&t<=r.until)&&t>=span[0]&&t<=span[1];
          if(on===marked.has(item.target))continue;
          if(on)marked.add(item.target);else marked.delete(item.target);
          visible.get(item.target)?.classList.toggle("on",on);changed=true;
        }
        if(changed)view.mark(marked);
      }
      function paint(){
        range.update();span=period();previous=-1;
        const part=clipEffect(ledger,effect,span,id=>matches(target,id),source);
        current=affected(part,span);visible.clear();marked.clear();view.mark(marked);
        const issues=part.unpaired.length+current.reduce((n,r)=>n+r.partial,0);
        const hasOpen=current.some(r=>r.open);
        const summary=node("small","",current.filter(r=>r.runs.length).length+" affected"+(issues?" · "+issues+" partial":""));
        summary.title="Partial records start with a refresh, a stack change or an unmatched removal";
        const records=action("Records ›",()=>view.browse(effectRecords(ledger,part),name,span));
        records.disabled=!current.length;
        const legend=node("small","",hasOpen?"Striped · end unknown":"Uptime");
        legend.title="Time covered by one or more sources in the period. Unobserved tails are excluded.";
        line.replaceChildren(summary,node("span","push"),legend,records);
        list.replaceChildren();list.scrollTop=0;
        const pct=(t:number)=>100*(t-span[0])/Math.max(1,span[1]-span[0]);
        for(const item of current){
          const {target:id}=item;
          const row=node("div","auraRow"),whoBtn=action("",()=>history(effect,item,span,source),"auraWho");
          whoBtn.append(who(id));
          whoBtn.title="Applications and stacks · "+unitName(id);
          if(item.peak>1)whoBtn.append(node("small","","×"+item.peak));
          const strip=node("div","auraStrip");
          for(const [kind,bands] of [["possible",item.possible],["known",item.known]] as const)for(const [a,b] of bands){
            const seg=node("i",kind);seg.style.left=pct(a)+"%";seg.style.width=(pct(b)-pct(a))+"%";strip.append(seg);
          }
          strip.onpointermove=e=>{
            const t=span[0]+Math.round(e.offsetX/strip.clientWidth*(span[1]-span[0]));
            const runs=item.runs.filter(r=>r.aura.start<=t&&t<r.aura.end);
            strip.title=timecode(t)+" · "+(runs.map(r=>sourceName(r.source)+(r.until<t?" (end unknown)":"")).join(", ")||"No tracked interval")+" · Click to seek";
          };
          strip.onclick=e=>seek(span[0]+Math.round(e.offsetX/strip.clientWidth*(span[1]-span[0])));
          const amount=action(percent(item),()=>history(effect,item,span,source),"auraAmount");
          amount.title=seconds(item.ms)+" covered · "+seconds(item.open)+" open · "+item.applies+" applications · "+item.refreshes+" refreshes · "+item.unpaired.length+" unmatched removals";
          const add=action("＋",()=>track(effect,id,source),"auraAdd");
          add.disabled=!item.runs.length;
          add.title="Track "+name+" on "+unitName(id)+" · "+(source?sourceName(source):"all sources");add.setAttribute("aria-label",add.title);
          row.append(whoBtn,strip,amount,add);list.append(row);visible.set(id,row);
          if(id===focus)row.classList.add("focused");
        }
        if(!current.length)list.append(node("p","evEmpty","No matches in this period"));
        if(focus&&visible.has(focus))list.scrollTop=visible.get(focus)!.offsetTop;
        const clock=node("span","",windowText(span));
        foot.replaceChildren(node("span","",source?sourceName(source):"All sources"),clock);
        const hasPlayers=current.some(r=>ledger.players.has(r.target));
        const hasNPCs=current.some(r=>!ledger.players.has(r.target));
        const choices=Object.entries(metricNames).filter(([k])=>k==="incoming"?hasNPCs:k==="healing"||hasPlayers);
        if(!choices.some(([k])=>k===metric))metric=hasNPCs?"incoming":"external";
        tools.hidden=!part.runs.length;
        function updateQuery(){
          const chosen=metric!;
          const result=during(ledger,part,span,chosen,estimate);
          const uncertain=!!(estimate&&result.uncertain);
          const total=result.rows.reduce((s,r)=>s+r.value,0).toLocaleString("en-US");
          const score=action(result.rows.length?(uncertain?"~ ":"")+total+"  ›":"—",()=>{
            const caption=name+" · "+(source?sourceName(source):"All sources")+" · "+targetsBox.selectedOptions[0].text+
              "  ›  "+(uncertain?"Estimated · ":"")+metricNames[chosen];
            view.score(result.metric,span,result.rows,caption,uncertain);
          },"auraValue");
          score.disabled=!result.rows.length;
          score.title=result.rows.length?result.rows.length+" contributions"+(uncertain?" · "+result.uncertain+" uncertain":"")+" · Open breakdown":
            result.uncertain?"No confirmed records · "+result.uncertain+" possible records":"No qualifying records";
          const filter=choice("Activity during aura",choices,chosen,v=>{metric=v as During;updateQuery();});
          filter.title=chosen==="incoming"?"Damage by raid members and their pets to affected NPCs":
            "Player metrics while affected. Other players’ healing includes absorbs and excludes self and own pets.";
          tools.replaceChildren(node("small","","During"),filter);
          if(result.uncertain){
            const toggle=action("Open ends",()=>{estimate=!estimate;updateQuery();});
            toggle.title=(estimate?"Exclude ":"Include ")+result.uncertain+" possible records after the last observation";
            toggle.setAttribute("aria-pressed",String(estimate));tools.append(toggle);
          }
          tools.append(score);
        }
        updateQuery();move(view.time());
      }
      paint();view.watch(move,paint,()=>view.mark(new Set()));
    });
  }
  function history(e:Effect,row:Item,span:Interval,source:string){
    push(spell(e.spell)+"  ›  "+unitName(row.target),()=>{
      const info=node("div","evLine"),list=node("div","evScroll auraHistory");
      info.append(icon(e.spell),node("b","",percent(row)),node("small","",seconds(row.ms)+" covered"),
        node("span","push"),action("Track",()=>track(e,row.target,source)));
      const add=info.lastChild as HTMLButtonElement;
      add.title="Track "+(source?sourceName(source):"all sources");add.disabled=!row.runs.length;
      const plan=row.target>0?view.planAction(row.target,e.spell,e.harmful?"debuff":"buff"):undefined;
      if(plan&&row.runs.length)info.append(plan);
      const foot=node("div","evFoot");
      foot.append(node("span","",source?sourceName(source):"All sources"),node("span","",windowText(span)));
      body.append(info,list,foot);
      const notes=[row.applies+" applied",row.refreshes+" refreshes"];
      if(row.peak)notes.push("Peak ×"+row.peak);
      if(row.open)notes.push(seconds(row.open)+" uncertain");
      list.append(node("div","auraNotes",notes.join(" · ")));
      const records=effectRecords(ledger,{...e,runs:row.runs,unpaired:row.unpaired});
      for(const event of records){
        const t=event.timestamp-ledger.data.start,src=sourceName([event.sourceID??0,event.sourceInstance||1].join("/"));
        const entry=node("div","evLine");
        const death=event.type==="death"||event.type==="instakill";
        const what=death?"Death":event.type.startsWith("refresh")?"Refresh":event.type.endsWith("stack")?
          (event.type.startsWith("remove")?"Stack lost":"Stack gained")+(event.stack!=null?" ×"+event.stack:""):
          event.type.startsWith("remove")?"Removed":"Applied";
        const jump=action(timecode(t),()=>seek(t),"evTime");
        const more=action("",()=>view.detail(event),"auraDetails");
        const unpaired=row.unpaired.some(r=>ledger.data.events[r.index]===event);
        more.append(node("b","",what+(unpaired?" · unmatched":"")),node("span","push"),node("small","",death?"":src),node("span","","›"));
        if(t<span[0]||t>span[1]){entry.classList.add("outside");entry.title="Outside selected period · boundary context";}
        entry.append(jump,more);list.append(entry);
      }
      if(row.partial||row.unpaired.length)list.append(node("p","auraNotes","Missing applications have no inferred start time."));
      if(row.runs.some(r=>r.aura.last==="unknown"))list.append(node("p","auraNotes","No recorded end for one or more applications. Uptime stops at the last observation."));
    });
  }
  const picked=initial&&ledger.effects.get(effectKey(initial.spell,initial.harmful));
  if(initial&&picked){
    const matches=initial.source?picked.runs.filter(r=>r.target===initial.target&&
      r.aura.start===initial.at&&r.aura.source===initial.source):[];
    const source=matches.length===1?matches[0].source:"";
    explore(picked,source||initial.target<0?String(initial.target):"all",initial.target,source);
  }
  else catalog();
}
