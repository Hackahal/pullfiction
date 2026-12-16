import {ability,type Evidence,type RecordEvent} from "./evidence.ts";
import {betweenSwings,lastSwing,meleeHistory,targetChannel,through,type Change,type MeleeHistory} from "./melee-history.ts";
import {action,choice,eventList,node} from "./hud-evidence-list.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";
import {timecode} from "./hud-track.ts";

type View={
  sources:Map<string,MeleeHistory["enemy"]>;
  body:HTMLElement;data:Evidence;colors:Map<number,string>;
  actor:(e:RecordEvent,side:"source"|"target")=>string;
  spell:(id:number)=>string;icon:(id:number)=>HTMLElement;
  openChange:(title:string,render:(host:HTMLElement)=>void)=>void;seek:(t:number)=>void;time:()=>number;range:()=>Interval|undefined;
  pin:(channel:Channel)=>void;replay:(end:number,start:number)=>void;
  detail:(e:RecordEvent)=>void;browse:(events:RecordEvent[],name:string,range:Interval)=>void;
};
type Item={e:RecordEvent;change?:Change;ambiguous?:boolean};
const tauntKind:Record<string,string>={cast:"Cast",applydebuff:"Applied",refreshdebuff:"Refreshed",removedebuff:"Removed",damage:"Damage record"};
const amount=(e:RecordEvent)=>e.amount!=null?e.amount.toLocaleString("en-US")+" damage":"No amount";
const gap=(change:Change)=>((change.to.t-change.from.t)/1000).toFixed(3)+"s between results";

export function meleePage(v:View,h:MeleeHistory){
  const {data,body,actor,icon,spell}=v;
  const target=(e:RecordEvent)=>actor(e,"target");
  const local=(e:RecordEvent)=>e.timestamp-data.start;
  const jump=(t:number)=>action(timecode(t),()=>v.seek(t),"evTime");
  const all:Interval=[0,data.duration];
  const ranges=()=>selection&&v.range()||all;
  const tabs=["Changes","Swings","Taunts"];
  const initialTab=()=>h.changes.length?0:h.swings.length?1:2;
  let tab=initialTab(),selection=true;
  const pools=():Item[][]=>[h.changes.map(change=>({e:change.to.event,change})),h.swings.map(s=>({e:s.event,ambiguous:s.ambiguous})),h.taunts.map(e=>({e}))];
  function context(change:Change){
    const {from,to}=change,first=from.event,last=to.event;
    v.openChange(h.enemy.name+"  ›  Target change",host=>{
      const main=node("div","evScroll castDetail"),tools=node("div","evTools");
      host.append(main,tools);
      const event=(e:RecordEvent,heading:string,note:string)=>{
        const row=node("div","evLine"),copy=node("div","evCopy");
        const inspect=action("",()=>v.detail(e),"castStep");
        copy.append(node("b","",heading),node("small","",note));
        if(ability(e))inspect.append(icon(ability(e)));
        inspect.append(copy,node("span","","›"));inspect.title=heading+" · "+note+" · View record";
        row.append(jump(local(e)),inspect);main.append(row);
      };
      event(first,"Previous · "+target(first),amount(first));
      for(const e of betweenSwings(h,change)){
        if(e.type==="death"||e.type==="instakill")event(e,target(e)+" died","Previous target");
        else event(e,spell(ability(e))+" · "+actor(e,"source"),tauntKind[e.type]+(e.type==="damage"?" · "+amount(e):""));
      }
      event(last,"Next · "+target(last),amount(last));
      main.append(node("p","castNote",gap(change)+". The exact switch time and threat values are unknown."));
      const start=Math.max(0,from.t-2000),end=Math.min(data.duration,to.t+1000);
      tools.append(action("Replay change",()=>v.replay(end,start),"evAccent"),
        action("Nearby events",()=>v.browse(data.events,"Around target change",[start,end])));
    });
  }
  const tools=node("div","evTools meleeTabs"),foot=node("div","evFoot meleeFoot"),now=node("span");
  const filter=action("",()=>{selection=!selection;paint();});
  const options=tabs.map((s,i)=>action(s,()=>{tab=i;paint();}));
  tools.append(...options,node("span","push"),filter);
  let rows=pools();
  const summary=node("div","evTools meleeSummary"),count=node("span");
  const unit=choice("Melee unit",[...v.sources].map(([key,m])=>[key,m.name]),h.enemy.actor+"/"+h.enemy.instance,key=>{
    h=meleeHistory(data,v.sources.get(key)!);rows=pools();tab=initialTab();paint();
  });
  const pin=action("Track changes",()=>v.pin(targetChannel(data,h,ranges(),target)));
  const events=action("Events ›",()=>v.browse(visible.map(x=>x.e),h.enemy.name+"  ›  "+tabs[tab],ranges()));
  summary.append(unit,pin,events);
  let visible:Item[]=[],at=-1;
  const time=(item:Item)=>local(item.e);
  const list=eventList<Item>(item=>{
    const {e,change,ambiguous}=item,t=time(item);
    const row=node("div","evRow meleeResult"),copy=node("div","evCopy");
    row.dataset.time=String(t);
    const main=action("",()=>{v.seek(t);if(change)context(change);else v.detail(e);},"evHit");
    const isTaunt=tab===2;
    const name=isTaunt?actor(e,"source"):target(e);
    const heading=node("b","",name);
    heading.style.color=v.colors.get((isTaunt?e.sourceID:e.targetID)??0)??"";
    const note=change?"From "+target(change.from.event):isTaunt?spell(ability(e)):ambiguous?"Multiple or unknown targets":"Melee";
    const meta=change?gap(change):isTaunt?tauntKind[e.type]:amount(e);
    copy.append(heading,node("small","",note));
    if(isTaunt)main.append(icon(ability(e)));
    const numbers=node("div","evNumbers");
    numbers.append(node("strong","",change?amount(e):meta));
    if(change)numbers.append(node("small","",meta));
    if(isTaunt&&e.type==="damage")numbers.append(node("small","",amount(e)));
    main.append(copy,numbers,node("span","","›"));
    main.title=name+" · "+note+" · "+meta+" · "+(change?"Inspect change":"View record");
    row.append(jump(t),main);
    row.classList.toggle("current",at>=0&&time(visible[at])===t);
    return row;
  });
  let last:ReturnType<typeof lastSwing>|undefined;
  function tick(t:number){
    const i=through(visible,t,time);
    if(i!==at){
      at=i;
      for(const row of list.box.querySelectorAll<HTMLElement>(".meleeResult"))
        row.classList.toggle("current",at>=0&&time(visible[at])===Number(row.dataset.time));
    }
    const s=lastSwing(h,t);
    if(s===last&&now.textContent)return;
    last=s;
    const text=!s?"No melee result yet":timecode(s.t)+" · "+(s.ambiguous?"Multiple or unknown targets":target(s.event));
    now.textContent=text;now.title="Last melee result in pull · "+text+" · Threat values unavailable";
  }
  function paint(){
    if(!v.range())selection=true;
    filter.hidden=!v.range();filter.textContent=selection?"Selection":"Full pull";filter.setAttribute("aria-pressed",String(selection));
    options.forEach((b,i)=>b.setAttribute("aria-pressed",String(tab===i)));
    const [start,end]=ranges();
    visible=rows[tab].filter(item=>time(item)>=start&&time(item)<=end);
    count.textContent=visible.length+" "+["change","result","record"][tab]+(visible.length===1?"":"s");
    unit.title=h.enemy.name+" · ID "+h.enemy.actor+" · Instance "+h.enemy.instance;
    pin.hidden=tab!==0;pin.disabled=events.disabled=!visible.length;
    count.title=["Different targets on successive unambiguous melee results. Each timestamp marks the new result.",
      "Melee damage records including zeroes. Cast records excluded.",
      "Taunt, Growl, Mocking Blow, Challenging Shout and Challenging Roar records on this instance. A cast alone cannot prove application."][tab];
    at=through(visible,v.time(),time);
    const empty="No "+tabs[tab].toLowerCase()+" recorded "+(selection&&v.range()?"in the selection":"in this pull");
    list.set(visible,Math.max(0,at),empty);tick(v.time());
  }
  foot.append(now,count,action("Now",()=>{list.box.scrollTop=Math.max(0,at*42-list.box.clientHeight/2+21);}));
  body.append(summary,tools,list.box,foot);
  paint();return {update:tick,rangeChanged:paint,dispose:list.dispose};
}
