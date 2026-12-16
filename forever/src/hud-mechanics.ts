import {metrics,type Evidence,type RecordEvent} from "./evidence.ts";
import {topics,recordedSlices,sharedIntervals,occurrences,type Topic,type Scope,type Measure} from "./mechanic-review.ts";
import {ruleLabel} from "./hud-timing.ts";
import {action,choice,node} from "./hud-evidence-list.ts";
import {raidMark} from "./hud-markers.ts";
import {timecode} from "./hud-track.ts";
import type {Evidence as Timing,Rule} from "./plan-timing.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";

type View={
  body:HTMLElement;data:Evidence;timing:Timing;phases:()=>Channel[];icon:(id:number)=>HTMLElement;
  ledger:import("./aura-ledger.ts").AuraLedger;casts:()=>import("./cast-review.ts").CastReview;
  range:()=>Interval;time:()=>number;watch:(move:(time:number)=>void)=>void;
  push:(name:string,draw:()=>void)=>void;
  browse:(events:RecordEvent[],name:string,range:Interval,tag:{spell?:number;text:string})=>void;
  seek:(t:number)=>void;pin:(ch:Channel)=>void;plan:(rule:Rule)=>void;
};
const num=(n:number)=>n.toLocaleString("en-US");
const seconds=(ms:number)=>(ms/1000).toFixed(ms<1000?3:1)+"s";
const period=([a,b]:Interval)=>timecode(a)+" – "+timecode(b);
const measures={events:"All events",...metrics};
const scopeText={all:"All units",target:"To affected",source:"By affected"};

function art(v:View,t:Topic){
  const trigger=t.rule.trigger;
  return "spell" in trigger?v.icon(trigger.spell):trigger.kind==="marker"?raidMark(trigger.icon):undefined;
}

export function mechanicMenu(v:View,events:RecordEvent[],context:string){
  const catalog=topics(v.timing,v.phases());
  let search="";
  v.push("Mechanics",()=>{
    const span=v.range();
    const tools=node("div","evTools"),field=node("input"),list=node("div","evScroll mechMenu"),foot=node("div","evFoot");
    field.type="search";field.value=search;field.placeholder="Find phase, cast, debuff or add";field.setAttribute("aria-label","Find mechanic");
    tools.append(field);
    const n=events.reduce((n,e)=>n+Number(e.timestamp>=v.data.start+span[0]&&e.timestamp<=v.data.start+span[1]),0);
    foot.append(node("span","",num(n)+" records"),node("span","",period(span)));
    function paint(){
      list.replaceChildren();let last="";
      for(const topic of catalog){
        const {trigger}=topic.rule;
        const id="spell" in trigger?trigger.spell:"";
        if(![topic.name,topic.category,id,ruleLabel(topic.rule)].join(" ").toLowerCase().includes(search.trim().toLowerCase()))continue;
        if(last!==topic.category){list.append(node("b","querySection",topic.category));last=topic.category;}
        const row=action("",()=>mechanicPage(v,topic,events,context),"evRank");
        row.setAttribute("aria-label",topic.name+" · "+topic.category+(id?" · "+id:""));
        const icon=art(v,topic);if(icon)row.append(icon);
        row.append(node("b","",topic.name),node("span","push"),node("small","",id?String(id):""),node("span","","›"));
        row.title=ruleLabel(topic.rule);
        list.append(row);
      }
      if(!last)list.append(node("p","evEmpty",search?"No matching mechanic":"No phases or supported mechanics on this pull"));
    }
    field.oninput=()=>{search=field.value;paint();};
    v.body.append(tools,list,foot);paint();field.focus();v.watch(()=>{});
  });
}

export function mechanicPage(v:View,topic:Topic,events:RecordEvent[],context:string){
  const {name,rule,category}=topic,{trigger}=rule;
  const player="subject" in trigger&&trigger.subject.kind!=="boss";
  const tag={spell:"spell" in trigger?trigger.spell:undefined,text:name};
  let scope:Scope=!topic.track&&trigger.kind==="debuff"?"target":"all",measure:Measure="events",includeOpen=false,rate=false;
  v.push(category+"  ›  "+name,()=>{
    const span=v.range();
    const {slices,open,reason,skipped,recorded,unpaired}=recordedSlices(v.ledger,topic,v.timing,span,v.casts);
    const extended=open&&recorded?recordedSlices(v.ledger,topic,v.timing,span,v.casts,true).slices:slices;
    if(!open)includeOpen=false;
    const active:{row:HTMLElement;start:number;end:number;through:boolean}[]=[];
    function move(time:number){
      for(const {row,start,end,through} of active){
        const current=time>=start&&(time<end||time===end&&through);
        if(row.classList.contains("atPlayhead")!==current)row.classList.toggle("atPlayhead",current);
      }
    }
    const info=node("div","evLine mechInfo"),tools=node("div","evTools mechTools"),list=node("div","evScroll mechRows");
    const foot=node("div","evFoot"),detail=node("details","mechNotes");
    const icon=art(v,topic);if(icon)info.append(icon);
    const subtitle=ruleLabel(rule);
    const label=node("b","",subtitle);
    label.title=subtitle;info.append(label,node("span","push"));
    if(topic.track)info.append(action("Track",()=>v.pin(topic.track!)));
    info.append(action("Plan…",()=>v.plan(rule),"sendPlan"));
    const metric=choice("Mechanic metric",Object.entries(measures),measure,k=>{measure=k as Measure;paint();});
    const who=choice("Mechanic participants",Object.entries(scopeText),scope,k=>{scope=k as Scope;paint();});
    const per=action("/s",()=>{rate=!rate;paint();});
    per.title="Per second of matched time";
    tools.append(metric);if(player)tools.append(who);
    tools.append(per);
    const all=node("div","mechAll");
    const convention=recorded?(trigger.kind==="debuff"?"From the record after application through removal or death. Unconfirmed tails stop at the last observation unless included.":"From the first cast or channel record through the recorded ending, in log order."):
      "Plan time includes the start, excludes the end except at a visible final frame. Tied events follow the frame clock.";
    const note=[context,period(span),convention,"Overlapping matches count once in the combined total. Each row uses its own duration.",
      player?"Affected refers to the player who triggered that occurrence. Source and target match the actual player, before pet credit.":"",
      unpaired?unpaired+" removals without starts.":"",
      skipped?skipped+" unmatched starts skipped.":""].filter(Boolean).join(" · ");
    const warnings=(skipped??0)+(unpaired??0);
    detail.append(node("summary","",[recorded?"Log order":"Plan time",context?"Filtered":"",warnings?warnings+" unmatched":""].filter(Boolean).join(" · ")),node("p","queryHelp",note));
    const uncertain=action("",()=>{includeOpen=!includeOpen;paint();},"mechOpen");
    const visible=recorded?slices:slices.filter(s=>!s.window.open);
    function paint(){
      active.length=0;
      list.replaceChildren();all.replaceChildren();foot.replaceChildren();
      per.setAttribute("aria-pressed",String(rate));
      const selected=includeOpen?extended:visible;
      const bands=scope==="all"?sharedIntervals(selected):selected;
      const result=occurrences(v.ledger,events,bands,scope,measure);
      const path=[context,category,name,scopeText[scope],measures[measure],includeOpen?"Includes open ends":""].filter(Boolean).join("  ›  ");
      const amount=(n:number,ms:number)=>!rate?num(n):ms?(1000*n/ms).toLocaleString("en-US",{maximumFractionDigits:1})+"/s":"—";
      if(open){
        uncertain.textContent=(includeOpen?"Exclude ":"Include ")+open+" unconfirmed "+(recorded?"tails":"intervals");
        uncertain.setAttribute("aria-pressed",String(includeOpen));
      }
      if(selected.length){
        const combined=action("",()=>v.browse(result.events,path,span,tag),"evRank");
        combined.disabled=!result.events.length;
        combined.append(node("b","","All matches"),node("small","",seconds(result.duration)),node("span","push"),
          node("strong","",amount(result.total,result.duration)),node("span","","›"));
        combined.title=num(result.events.length)+" unique records · "+num(result.total)+" total · Open events";
        all.append(combined);
      }
      if(!selected.length)list.append(node("p","evEmpty",reason??"No confirmed intervals in this period"));
      const value=(n:number,ms:number)=>rate?(ms?n/ms:0):n;
      const max=result.rows.reduce((n,r)=>Math.max(n,value(r.total,r.range[1]-r.range[0])),0);
      for(const r of result.rows){
        const [start,end]=r.range,ms=end-start;
        const unit=player&&scope!=="all"&&r.window.actor?v.timing.stats.combat.names[r.window.actor]:undefined;
        const number="#"+(r.index+1);
        const title=number+" · "+(unit??(r.members&&r.members>1?r.members+" overlapping matches":player?name:r.window.note??name));
        const row=node("div","evLine mechRow");
        active.push({row,start,end,through:r.inclusive});
        const jump=action(timecode(start),()=>v.seek(start),"evTime");
        jump.title="Seek to "+timecode(start);
        const openRecords=action("",()=>v.browse(r.events(),path+"  ›  "+title,r.range,tag),"evRank");
        openRecords.disabled=!r.count;
        openRecords.style.setProperty("--share",(max?value(r.total,ms)*100/max:0)+"%");
        const clipped=start!==r.window.start||end!==r.window.end;
        openRecords.title=[title,period(r.range),r.window.note,clipped?"Clipped to selection":"",r.window.open?"Unconfirmed end":"",
          num(r.count)+" records · "+num(r.total)+" total"].filter(Boolean).join(" · ");
        const caption=node("div","evCopy");
        const status=r.window.open?"open":r.window.clippedEnd?"pull end":clipped?"clipped":"";
        const source=unit&&recorded?r.window.note?.split(" · ")[0]:undefined;
        caption.append(node("b","",title),node("small","",[seconds(ms),status,source].filter(Boolean).join(" · ")));
        openRecords.append(caption,node("strong","",amount(r.total,ms)),node("span","","›"));
        row.append(jump,openRecords);list.append(row);
      }
      const summary=selected.length+(selected.length===1?" match":" matches")+(bands.length<selected.length?" · "+bands.length+(bands.length===1?" interval":" intervals"):"");
      foot.append(node("span","",summary),node("span","",period(span)));
      move(v.time());
    }
    v.body.append(info,tools,detail);
    if(open)v.body.append(uncertain);
    v.body.append(all,list,foot);paint();v.watch(move);
  });
}
