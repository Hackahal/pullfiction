import {node,action,choice,eventList} from "./hud-evidence-list.ts";
import {powerRecords,resourceName,type PowerSample,type ResourceRow} from "./inspection.ts";
import {ability,type Evidence,type RecordEvent} from "./evidence.ts";
import type {HudData} from "./hud-data.ts";
import {gameIcon} from "./hud-unit.ts";
import {timecode,stamp} from "./hud-track.ts";
import type {Interval} from "./hud-raid.ts";

const num=(n:number)=>n.toLocaleString("en-US");
const signed=(n:number)=>(n>0?"+":"")+num(n);
export const powerColors:Record<number,string>={0:"#75bcff",1:"#ff787a",2:"#ffa55d",3:"#ffdc73",4:"#ffc078"};
export function powerLabel([t,type,n,max]:PowerSample){
  const scale=type===1&&max===1000?10:1;
  return resourceName(type)+"  "+num(n/scale)+" / "+num(max/scale)+"  ·  "+Math.round(n*100/max)+"%  ·  "+timecode(t);
}

export function powerChart(body:HTMLElement,data:Evidence,stats:HudData,id:number,span:Interval,
  seek:(t:number)=>void,detail:(e:RecordEvent)=>void,preferred?:number){
  const [a,b]=span,series=stats.power?.[id]??[];
  const {ledger,conflicts}=powerRecords(data.events,data.start,new Set([id]),id);
  const types=[...new Set([...series.map(r=>r[1]),...ledger.map(r=>r.type),...conflicts.map(r=>r.type)])].sort((a,b)=>a-b);
  if(!types.length){
    body.append(node("div","evEmpty","No recorded resource values or changes"));
    return;
  }
  let kind=preferred!==undefined&&types.includes(preferred)?preferred:types.find(t=>t>=0)??types[0];
  const hpCost=ledger.some(r=>r.type===-2)&&ledger.filter(r=>r.type===-2).every(r=>
    r.event.classResources?.some(v=>v.type===-2&&v.amount===r.event.hitPoints&&v.max===r.event.maxHitPoints));
  const head=node("div","evLine"),chart=node("div","powerChart"),canvas=node("canvas"),cursor=node("i"),tip=node("span");
  const hint=node("div","evFoot"),totals=node("div","evLine powerTotals");
  const selector=choice("Resource",types.map(k=>[String(k),k===-2&&hpCost?"HP cost*":resourceName(k)]),String(kind),val=>{kind=Number(val);render();});
  const conflict=action("Conflict",()=>{});conflict.style.color="#ffa28b";
  head.append(selector,tip,node("span","push"),conflict,action("Now",()=>position(true)));
  chart.append(canvas,cursor);
  hint.append(node("span","",stamp(a)),node("span","","Samples only · gaps unobserved"),node("span","",stamp(b)));
  body.append(head,chart,hint,totals);
  let rows:ResourceRow[]=[],points:PowerSample[]=[],now=0,hover=false;
  const list=eventList<ResourceRow>(r=>{
    const row=node("div","evRow"),spell=ability(r.event),c=stats.combat;
    const hit=action("",()=>{seek(r.time);detail(r.event);},"evHit");
    const text=node("div","evCopy"),name=c.spells[spell]?.name??(spell?"Spell "+spell:"Unattributed change");
    const src=c.names[r.event.sourceID??0]||"Unknown";
    text.append(node("b","",name),node("small","",r.cost!==undefined?"Cast cost":src));
    const numbers=node("div","evNumbers");
    const amount=node("strong","",r.cost!==undefined?"−"+num(r.cost):signed(r.change!));
    amount.style.color=r.cost!==undefined||r.change!<0?"#ffa39c":"#97dfb8";
    numbers.append(amount);
    if(r.waste)numbers.append(node("small","",num(r.waste)+" waste"));
    if(spell)hit.append(gameIcon(c,spell));
    hit.append(text,numbers);hit.title=name+" · "+src+" · Inspect record and nearby casts";
    row.append(action(timecode(r.time),()=>seek(r.time),"evTime"),hit);return row;
  });
  body.append(list.box);
  const x=(t:number)=>(t-a)/Math.max(1,b-a);
  function paint(){
    const w=chart.clientWidth,h=chart.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(2,devicePixelRatio);
    canvas.width=w*ratio;canvas.height=h*ratio;
    const ctx=canvas.getContext("2d")!;ctx.scale(ratio,ratio);
    ctx.fillStyle="#ffffff14";ctx.fillRect(0,h/2,w,1);
    ctx.fillStyle=powerColors[kind]??"#b6bedd";
    for(const [t,,n,max] of points)ctx.fillRect(Math.min(w-2,x(t)*w),2+(1-n/max)*(h-5),2,3);
  }
  function position(center=false){
    if(center)list.set(rows,Math.max(0,rows.findLastIndex(r=>r.time<=now)));
    cursor.hidden=now<a||now>b;
    cursor.style.left=100*x(now)+"%";
    if(!hover){
      const p=points.findLast(p=>p[0]<=now);
      tip.textContent=p?powerLabel(p).slice(resourceName(kind).length+2):"No earlier sample";
      tip.title=p?powerLabel(p):"";
    }
  }
  function render(){
    points=series.filter(p=>p[0]>=a&&p[0]<=b&&p[1]===kind);
    rows=ledger.filter(r=>r.type===kind&&r.time>=a&&r.time<=b);
    const bad=conflicts.find(r=>r.type===kind&&r.time>=a&&r.time<=b);
    conflict.hidden=!bad;
    if(bad){
      conflict.title="Inconsistent resource sample at "+timecode(bad.time)+" · Inspect recorded fields";
      conflict.onclick=()=>{seek(bad.time);detail(bad.event);};
    }
    totals.replaceChildren();
    const total=(key:string,values:(number|undefined)[])=>{
      const seen=values.filter(v=>v!==undefined);
      const n=seen.length?num(seen.reduce((s,n)=>s+n,0)):"—";
      const field=node("div");field.append(node("small","",key),node("b","",n));totals.append(field);
    };
    total("Reported +",rows.map(r=>r.change!==undefined&&r.change>=0?r.change:undefined));
    total("Drained",rows.map(r=>r.change!==undefined&&r.change<0?-r.change:undefined));
    total("Cast costs",rows.map(r=>r.cost));
    total("Waste",rows.map(r=>r.waste));
    totals.title="Raw log units. Change, cost and waste are independent fields. Missing values are shown as dashes.";
    chart.hidden=!points.length;
    hint.children[1].textContent=kind===-2&&hpCost?"* Type −2 matches recorded HP":points.length?"Samples only · gaps unobserved":"No resource samples in this interval";
    paint();position(true);
  }
  function nearest(e:MouseEvent){
    const t=a+Math.max(0,Math.min(1,(e.clientX-chart.getBoundingClientRect().left)/chart.clientWidth))*(b-a);
    const sample=points.reduce((p,v)=>Math.abs(v[0]-t)<Math.abs(p[0]-t)?v:p);
    return Math.abs(x(sample[0])-x(t))*chart.clientWidth<=6?sample:undefined;
  }
  chart.onpointermove=e=>{if(points.length){hover=true;const p=nearest(e);tip.textContent=chart.title=p?powerLabel(p):"No nearby sample";}};
  chart.onpointerleave=()=>{hover=false;position();};
  chart.onclick=e=>{if(points.length){const p=nearest(e);if(p)seek(p[0]);}};
  const observer=new ResizeObserver(paint);observer.observe(chart);
  render();
  return {dispose(){observer.disconnect();list.dispose();},type:()=>kind,update(t:number,init=false){now=t;position(init);}};
}
