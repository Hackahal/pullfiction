import type {PanelContext} from "./hud-panels.ts";
import type {Interval} from "./hud-raid.ts";
import {node,action,choice,eventList} from "./hud-evidence-list.ts";
import {ability,metrics,type Evidence,type Metric} from "./evidence.ts";
import {axes,ownedUnits,statistics,statisticRate,type Statistic,type StatsSeed,type Slice,type Pivot,type PetMode} from "./statistics.ts";
import {timecode} from "./hud-track.ts";
import {gameIcon} from "./hud-unit.ts";

const num=(n:number)=>n.toLocaleString("en-US");
const quantity=(n:number,unit:string)=>num(n)+" "+unit+(n===1?"":"s");
const decimal=new Intl.NumberFormat("en-US",{maximumFractionDigits:2});
const axisName:Record<Pivot,string>={player:"Player",spell:"Ability",target:"Target",source:"Source",school:"School",outcome:"Outcome"};
const period=(range:Interval)=>timecode(range[0])+" – "+timecode(range[1]);
const defaultPets=(metric:Metric)=>metric==="taken"?"excluded":"included";
type Order="name"|"total"|"count"|"critical"|"zero"|"average";
const value=(g:Statistic,by:Exclude<Order,"name">)=>by==="average"?g.total/g.rows.length:by==="count"?g.rows.length:g[by];

export function statisticsPanel(body:HTMLElement,data:Evidence,ctx:PanelContext,initial?:StatsSeed){
  const c=ctx.stats.combat,full:Interval=[0,data.duration];
  const player=(id:number)=>c.names[id]||(id>0?"Actor "+id:"Unknown");
  const unit=(id:number,instance:number)=>{
    const owner=data.owners[id];
    if(data.players[id]&&instance===1)return player(id);
    return player(id)+(id>0?" #"+instance:"")+(owner?" · "+player(owner):"");
  };
  function label({pivot,key}:Slice){
    const [id,n]=key.split("/").map(Number);
    switch(pivot){
      case "player":return player(id);
      case "source":case "target":return unit(id,n);
      case "spell":return c.spells[id]?.name??(id?"Spell "+id:"Unattributed");
      default:return key;
    }
  }

  let metric=initial?.metric??"damage",pivot=initial?.pivot??"player",pets:PetMode=initial?.pets??defaultPets(metric);
  let filters=initial?.filters?.slice()??[],fixed=initial?.range;
  let order:Order="total",ascending=false;
  const wrap=node("div","evBody tableView"),controls=node("div","statFilters"),chips=node("div","statChips");
  const info=node("div","statInfo"),head=node("div","statGrid statColumns"),foot=node("div","statInfo");
  const metricPick=choice("Statistics metric",Object.entries(metrics),metric,v=>{
    const sameSide=(metric==="taken")===(v==="taken");
    metric=v as Metric;
    if(!sameSide){pets=defaultPets(metric);petPick.value=pets;}
    const valid=axes(metric);
    filters=filters.filter(f=>valid.includes(f.pivot)&&(sameSide||f.pivot!=="player"));
    if(!valid.includes(pivot))pivot="player";
    order="total";ascending=false;refresh();
  });
  const groupPick=choice("Group statistics by",[],"",v=>{pivot=v as Pivot;refresh();});
  const petPick=choice("Pet attribution",[["included","With pets"],["excluded","No pets"],["only","Pets only"]],pets,v=>{
    pets=v as PetMode;refresh();
  });
  controls.append(metricPick,groupPick,petPick);
  const scope=action("",()=>{fixed=undefined;refresh();});
  const total=node("strong"),records=action("",()=>{});
  info.append(total,node("span","push"),scope,records);
  const note=node("span"),count=node("span"),search=node("input");
  search.type="search";search.placeholder="Find row…";search.setAttribute("aria-label","Find statistics row");
  search.title="Find a name or ID · Keeps totals and event filters unchanged";
  search.oninput=()=>sort();
  foot.append(note,node("span","push"),search,count);
  let range:Interval=full,result:ReturnType<typeof statistics>;
  const name=(key:string)=>label({key,pivot});
  const titles=(last?:string)=>[metrics[metric],...filters.map(label),last].filter(Boolean).join("  ›  ");
  const events=(g?:Statistic)=>ctx.review.related((g?.rows??result.rows).map(r=>r.event),titles(g?name(g.key):undefined),range);
  records.onclick=()=>events();
  const next=()=>axes(metric).find(p=>p!==pivot&&!filters.some(f=>f.pivot===p));
  const rate=(g:Statistic)=>{
    const n=statisticRate(metric,g.total,range);
    return n===undefined?"—":decimal.format(n);
  };
  function drill(g:Statistic){
    const axis=next();
    if(!axis){events(g);return;}
    filters=filters.filter(f=>f.pivot!==pivot);
    filters.push({pivot,key:g.key});pivot=axis;refresh();
  }
  const list=eventList<Statistic>(g=>{
    const row=node("div","statGrid statRow");
    const text=name(g.key),pick=action("",()=>drill(g),"statName");
    const [id]=g.key.split("/").map(Number);
    if(pivot==="spell"&&id)pick.append(gameIcon(c,id));
    const copy=node("div","evCopy"),title=node("b","",text);
    if(["player","source","target"].includes(pivot))title.style.color=ctx.colors.get(id)??ctx.colors.get(data.owners[id])??"";
    const share=result.total?100*g.total/result.total:0;
    const subtitle=[share.toFixed(1)+"%",g.petTotal&&pivot==="player"?num(g.petTotal)+" pet":
      (pivot==="source"||pivot==="target")&&data.owners[id]?player(data.owners[id]):""].filter(Boolean).join(" · ");
    copy.append(title,node("small","",subtitle));pick.append(copy);
    const axis=next();
    pick.title=text+" · "+g.key+" · "+(axis?"Group by "+axisName[axis].toLowerCase():"View records");
    pick.setAttribute("aria-label",(axis?"Break down ":"View records for ")+text);
    const amount=action(num(g.total)+" ›",()=>events(g),"statAmount");
    amount.title="Open "+quantity(g.rows.length,"record")+" · "+text+" · "+period(range);
    amount.setAttribute("aria-label",amount.title);
    row.style.setProperty("--share",share+"%");
    row.append(pick,node("span","statCount",num(g.rows.length)),node("span","statCrit",num(g.critical)),
      node("span","statZero",num(g.zero)),node("span","statAverage",decimal.format(g.total/g.rows.length)),
      node("span","statRate",rate(g)),amount);
    row.title=text+" · "+quantity(g.rows.length,"record")+" · "+rate(g)+(metric==="casts"?" /min":" /s")+
      (axes(metric).includes("outcome")?" · "+num(g.critical)+" critical · "+num(g.zero)+" zero":"");
    return row;
  });
  wrap.append(controls,chips,info,head,list.box,foot);body.append(wrap);
  function sort(){
    const word=search.value.toLowerCase().trim();
    const rows=word?result.groups.filter(g=>(name(g.key)+" "+g.key).toLowerCase().includes(word)):result.groups;
    count.textContent=word?num(rows.length)+" / "+num(result.groups.length):quantity(result.groups.length,"group");
    rows.sort((a,b)=>(ascending?1:-1)*(order==="name"?name(a.key).localeCompare(name(b.key)):value(a,order)-value(b,order))||a.key.localeCompare(b.key));
    function column(title:string,by:Order,cls:string,help:string){
      const button=action(title+(order===by?ascending?" ↑":" ↓":""),()=>{
        ascending=order===by?!ascending:by==="name";order=by;sort();
      },cls);
      button.title=help+" · Sort";head.append(button);
    }
    head.replaceChildren();
    column(axisName[pivot],"name","statName","Choose a name to break it down");
    column("Rows","count","statCount","Recorded events including explicit zeroes");
    column("Crit","critical","statCrit","Recorded critical outcomes");
    column("Zero","zero","statZero","Records with an explicit zero amount");
    column("Avg","average","statAverage","Amount per record including zeroes");
    const speed=node("span","statRate",metric==="casts"?"/min":"/s");
    speed.title="Rate over the whole selected interval";head.append(speed);
    column("Total","total","statAmount","Choose an amount to view records");
    list.set(rows,0,word?"No matching row":"No matching records in this period");
  }
  function refresh(keepSearch=false){
    if(!keepSearch)search.value="";
    range=fixed??ctx.range()??full;
    const incoming=metric==="taken";
    petPick.title=incoming?"Pets as recipients · Meters count player recipients only":"Pet sources credited to their owners · Group by Source to split";
    groupPick.replaceChildren(...axes(metric).map(p=>new Option(p==="player"&&incoming?"Recipient":axisName[p],p)));
    groupPick.value=pivot;
    chips.replaceChildren();chips.hidden=!filters.length;
    for(const f of filters){
      const chip=action("",()=>{filters=filters.filter(x=>x!==f);pivot=f.pivot;refresh();});
      if(f.pivot==="spell"&&Number(f.key))chip.append(gameIcon(c,Number(f.key)));
      chip.append(node("span","",label(f)),node("i","","×"));
      chip.title="Remove "+axisName[f.pivot]+" · "+label(f)+" · "+f.key;
      chip.setAttribute("aria-label",chip.title);chips.append(chip);
    }
    if(filters.length>1)chips.append(action("Clear",()=>{filters=[];pivot="player";refresh();}));
    wrap.classList.toggle("hasOutcomes",axes(metric).includes("outcome"));
    result=statistics(data,metric,range,pivot,pets,filters);
    total.textContent=num(result.total);total.title=metrics[metric]+" · "+period(range);
    scope.textContent=period(range)+(fixed?" ×":"");
    scope.disabled=!fixed;
    scope.title=fixed?"Fixed interval · Use timeline selection instead":ctx.range()?"Following timeline selection":"Full pull";
    records.textContent=quantity(result.rows.length,"record")+" ›";records.disabled=!result.rows.length;
    note.textContent=(incoming?"Taken · ":"")+(pets==="excluded"?"Players only":num(result.petTotal)+(incoming?" to pets":" from pets"));
    note.title=petPick.title;
    sort();
  }
  refresh();
  return {rangeChanged(){if(!fixed)refresh(true);},dispose:list.dispose};
}

export function petPanel(body:HTMLElement,data:Evidence,ctx:PanelContext,show:(seed:StatsSeed)=>void,initial?:number){
  const c=ctx.stats.combat,full:Interval=[0,data.duration];
  const name=(id:number)=>c.names[id]||"Actor "+id;
  const owners=[...new Set(Object.values(data.owners))].sort((a,b)=>name(a).localeCompare(name(b)));
  let owner=initial??0;
  if(owner&&!owners.includes(owner))owners.unshift(owner);
  const wrap=node("div","evBody tableView"),controls=node("div","statFilters");
  const who=choice("Pet owner",[["0","All owners"],...owners.map(id=>[String(id),name(id)] as [string,string])],String(owner),v=>{
    owner=Number(v);refresh();
  });
  let metric:Metric="damage";
  const amount=choice("Pet metric",[["damage","Damage"],["healing","Healing"],["casts","Casts"]],metric,v=>{
    metric=v as Metric;refresh();
  });
  const foot=node("div","statInfo"),summary=node("span"),span=node("span");
  const total=action("",()=>show({metric,pivot:"source",pets:"only",filters:owner?[{pivot:"player",key:String(owner)}]:[]}));
  type Unit=ReturnType<typeof ownedUnits>[number];
  const value=(u:Unit)=>metric==="casts"?u.casts:metric==="healing"?u.healing:u.damage;
  controls.append(who,amount,total);
  foot.append(summary,node("span","push"),span);
  const list=eventList<Unit>(u=>{
    const row=node("div","ownedRow");
    const title=name(u.id)+" #"+u.instance,ownerName=name(u.owner);
    const spell=u.summons.map(ability).find(Boolean);
    const details=action("",()=>ctx.review.related(u.events,ownerName+"  ›  "+title,range),"statName");
    const copy=node("div","evCopy"),sub=node("small","",ownerName+" · "+quantity(u.events.length,"record"));
    sub.style.color=ctx.colors.get(u.owner)??"";
    copy.append(node("b","",title),sub);
    if(spell)details.append(gameIcon(c,spell));
    details.append(copy);
    details.title=title+" · Actor "+u.id+" · "+ownerName+" · View all records involving this unit";
    const first=u.events[0].timestamp-data.start,last=u.events.at(-1)!.timestamp-data.start;
    const jump=action(timecode(first),()=>ctx.seek(first),"evTime");
    jump.title="First record · Last record "+timecode(last)+" · Uptime unknown";
    const summons=action(quantity(u.summons.length,"summon"),()=>ctx.review.related(u.summons,"Summon  ›  "+title,range),"petSummons");
    summons.disabled=!u.summons.length;
    const result=action(num(value(u))+" ›",()=>show({metric,pivot:"spell",pets:"only",
      filters:[{pivot:"source",key:u.id+"/"+u.instance}]}),"statAmount");
    result.title=title+" · "+metrics[metric]+" by ability";
    result.setAttribute("aria-label",result.title+" · "+num(value(u)));
    row.append(details,jump,summons,result);return row;
  });
  let range:Interval=full;
  function refresh(){
    range=ctx.range()??full;
    const rows=ownedUnits(data,range).filter(u=>!owner||u.owner===owner);
    rows.sort((a,b)=>value(b)-value(a)||a.events[0].timestamp-b.events[0].timestamp);
    who.style.color=ctx.colors.get(owner)??"";
    total.textContent=num(rows.reduce((n,u)=>n+value(u),0))+" ›";
    total.title="Compare pet contributions in Statistics";total.disabled=!rows.length;
    total.setAttribute("aria-label",total.title+" · "+total.textContent);
    summary.textContent=quantity(rows.length,"unit")+" · "+quantity(rows.reduce((n,u)=>n+u.summons.length,0),"summon");
    span.textContent=period(range);
    list.set(rows,0,"No owned units recorded in this period");
  }
  wrap.append(controls,list.box,foot);body.append(wrap);refresh();
  return {rangeChanged:refresh,dispose:list.dispose};
}
