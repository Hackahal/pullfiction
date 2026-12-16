import {ability,type Evidence,type RecordEvent} from "./evidence.ts";
import {groupIncoming,incoming,measured,type IncomingAxis,type IncomingField} from "./incoming.ts";
import {node,action,choice,histogram} from "./hud-evidence-list.ts";
import type {Interval} from "./hud-raid.ts";
import {stamp,timecode} from "./hud-track.ts";

type View={
  body:HTMLElement;data:Evidence;players:number[];who:(id:number)=>string;
  source:(event:RecordEvent)=>string;spell:(id:number)=>string;icon:(id:number)=>HTMLElement;
  push:(name:string,draw:()=>void)=>void;browse:(events:RecordEvent[],name:string,span:Interval)=>void;
  seek:(t:number)=>void;range:()=>Interval|undefined;watch:(change:()=>void)=>void;
};
const axisNames={attacker:"Attacker",healer:"Healer",ability:"Ability",recipient:"Recipient",school:"School",outcome:"Outcome",origin:"Self or other"};
const num=(n:number)=>n.toLocaleString("en-US");
const period=([a,b]:Interval)=>timecode(a)+" – "+timecode(b);

export function defenses(view:View,initial:Interval,player?:number){
  const {data,body,who,push,browse}=view;
  const full:Interval=[0,data.duration];
  const roster=[...new Set([...view.players,...data.events.flatMap(e=>e.targetID&&data.players[e.targetID]&&
    ["damage","heal","absorbed"].includes(e.type)?[e.targetID]:[])])].sort((a,b)=>who(a).localeCompare(who(b)));
  const title=()=>player?who(player):"Raid";
  let span=initial;
  function split(rows:RecordEvent[],field:IncomingField|"count",trail:string,range:Interval,axes:IncomingAxis[]){
    let axis=axes[0];
    push(trail,()=>{
      const tools=node("div","evTools"),list=node("div","evScroll evRanks"),foot=node("div","evFoot");
      const values=rows.map((e):[number,number]=>[e.timestamp-data.start,field==="count"?1:e[field]??0]);
      const total=values.reduce((n,[,v])=>n+v,0);
      const chart=histogram(range[0],range[1],values,view.seek,stamp,trail.split("  ›  ")[1]);
      const by=choice("Group records by",axes.map(k=>[k,axisNames[k]]),axis,v=>{axis=v as IncomingAxis;paint();});
      tools.append(by,node("strong","",num(total)),action("Events  ›",()=>browse(rows,trail,range)));
      function paint(){
        list.replaceChildren();list.scrollTop=0;
        const remaining=axes.filter(a=>a!==axis);
        const parts=groupIncoming(data,rows,axis,field);
        for(const part of parts){
          const {key,rows:subset}=part;
          const name=axis==="recipient"?who(+key):axis==="attacker"||axis==="healer"?view.source(subset[0]):
            axis==="ability"?(+key?view.spell(+key):"Unknown ability"):key;
          const path=trail+"  ›  "+name;
          const row=action("",()=>{
            const choices=remaining.filter(k=>subset.length>1&&groupIncoming(data,subset,k,field).length>1);
            if(choices.length)split(subset,field,path,range,choices);
            else browse(subset,path,range);
          },"evRank");
          const level=field==="count"?subset.length/rows.length:total>0?part.total/total:0;
          row.style.setProperty("--share",Math.min(1,Math.max(0,level))*100+"%");
          if(axis==="ability"&&ability(subset[0]))row.append(view.icon(+key));
          row.append(node("b","",name),node("span","push"));
          if(field!=="count")row.append(node("small","",num(subset.length)+" ×"));
          row.append(node("strong","",num(part.total)),node("span","","›"));
          row.title=name+" · "+num(subset.length)+" records";
          list.append(row);
        }
      }
      foot.append(node("span","",num(rows.length)+" records"),node("span","",period(range)));
      body.append(tools,chart,list,foot);paint();
    });
  }
  push("Defenses",()=>{
    const tools=node("div","evTools"),list=node("div","evScroll defenseRows"),foot=node("div","evFoot");
    const actors=choice("Damage recipient",[["","Raid"],...roster.map((p):[string,string]=>[String(p),who(p)])],
      player?String(player):"",v=>{player=Number(v)||undefined;paint();});
    const reset=action("Full pull",()=>{span=full;paint();});
    tools.append(actors,reset);
    body.append(tools,list,foot);
    function paint(){
      list.replaceChildren();list.scrollTop=0;
      const r=incoming(data,span,player);
      const range=span;
      reset.hidden=range[0]===0&&range[1]===data.duration;
      const axes:IncomingAxis[]=player?[]:["recipient"];
      const damage:IncomingAxis[]=[...axes,"attacker","ability","outcome","school"];
      const healing:IncomingAxis[]=[...axes,"healer","ability","origin"];
      const record=(name:string,rows:RecordEvent[],field:IncomingField|"count",options:IncomingAxis[],tip?:string)=>{
        const {entries,total}=field==="count"?{entries:rows,total:rows.length}:measured(rows,field);
        const row=action("",()=>split(entries,field,title()+"  ›  "+name,range,options),"evRank");
        row.style.setProperty("--share","0%");
        row.disabled=!entries.length;
        row.title=[tip,entries.length+" records"].filter(Boolean).join(" · ");
        const partial=entries.length!==rows.length&&field==="amount";
        row.append(node("b","",name),node("span","push"));
        if(field!=="count"&&entries.length)row.append(node("small","",num(entries.length)+(partial?"/"+num(rows.length):"")+" ×"));
        row.append(node("strong","",entries.length?num(total):"—"),node("span","",entries.length?"›":""));
        list.append(row);
      };
      const section=(text:string)=>list.append(node("b","querySection",text));
      const note=(text:string)=>list.append(node("p","queryHelp",text));
      const rate=node("div","evLine defenseRate");
      const measuredRate=r.rate==null?"—":r.rate.toLocaleString("en-US",{maximumFractionDigits:1});
      rate.append(node("b","","Est. external healing required / s"),node("span","push"),node("strong","",measuredRate));
      list.append(rate);
      const info=node("details","defenseInfo");
      info.append(node("summary","","Damage taken − self-heals over "+r.seconds.toFixed(3)+" s"),
        node("p","queryHelp","Uses the entire interval, including time dead. Self includes effective heals by owned pets. Absorbs are already excluded from damage. Negative means self-heals exceeded damage. This estimate does not measure healing received."));
      list.append(info);
      record("Damage taken",r.attacks,"amount",damage);
      record("Self-healing",r.self,"amount",healing);
      record("External healing",r.external,"amount",healing);
      if(r.other.length)record("Other / unknown healing",r.other,"amount",healing);
      section("Incoming attacks");
      record("All outcomes",r.attacks,"count",["outcome","ability","attacker","school",...axes]);
      record("By school",r.attacks,"amount",["school","ability","attacker","outcome",...axes]);
      record("Unmitigated",r.attacks,"unmitigatedAmount",damage);
      record("Mitigated",r.attacks,"mitigated",damage);
      record("Blocked",r.attacks,"blocked",damage);
      record("Resisted",r.attacks,"resisted",damage);
      record("Absorbed on hit",r.attacks,"absorbed",damage);
      record("Overkill",r.attacks,"overkill",damage);
      note("Recorded fields can overlap. Do not add them together. A dash means no values were recorded. All outcomes includes zero damage.");
      section("Healing received");
      record("Effective heals",r.heals,"amount",healing);
      record("Overhealing",r.heals,"overheal",healing);
      record("Shield credit",r.shields,"amount",healing);
      const difference=measured(r.attacks,"absorbed").total-measured(r.shields,"amount").total;
      note("Shield credit comes from separate absorb records."+(difference?" The two totals differ by "+num(Math.abs(difference))+" in this period.":""));
      foot.replaceChildren(node("span","",num(r.attacks.length)+" attacks"),node("span","",period(range)));
    }
    view.watch(()=>{span=view.range()??full;paint();});paint();
  });
}
