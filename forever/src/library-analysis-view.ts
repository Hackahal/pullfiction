import {aligned,scoped,comparison,interval,matching,pivot,uptime,spellFacts,phaseWindows,type Scope,type Query} from "./library-analysis.ts";
import {metrics,ability,participant,type Evidence,type Metric,type RecordEvent} from "./evidence.ts";
import {dispelHistory} from "./dispel-history.ts";
import {schoolName,outcome} from "./incoming.ts";
import {resourceName,powerRecords} from "./inspection.ts";
import type {HudData} from "./hud-data.ts";

export const views={events:"Events",timeline:"Timeline",auras:"Auras",resources:"Resources",mechanics:"Mechanics",compare:"Compare"};
export type View=keyof typeof views;
export type Replay=(ms:number,actor?:number,view?:"map"|"plan"|"review",spell?:number)=>void;
export type Partner={phases?:()=>Promise<unknown>;label:string;data:Evidence;hud:HudData;play:Replay};
export type CompareSource={phases?:()=>Promise<unknown>;options:[string,string][];load:(url:string)=>Promise<Partner>};
const num=(n:number)=>n.toLocaleString("en",{maximumFractionDigits:1});
const stamp=(t:number)=>Math.floor(t/60000)+":"+String(Math.floor(t/1000)%60).padStart(2,"0")+"."+String(Math.floor(t)%1000).padStart(3,"0");
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text="",cls=""){
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
function btn(label:string,fn:()=>void,title=label){
  const n=el("button",label);n.type="button";n.onclick=fn;n.title=title;return n;
}
function choice(title:string,values:[string|number,string][],value:string|number|undefined,change:(v:string)=>void){
  const n=el("select");n.title=title;n.setAttribute("aria-label",title);
  for(const [id,name] of values)n.add(new Option(name,String(id)));
  if(value!=null)n.value=String(value);
  n.onchange=()=>change(n.value);return n;
}
function field(name:string,value:string){
  const n=el("input");n.type="search";n.value=value;n.placeholder=name;n.setAttribute("aria-label",name);return n;
}
function options(hud:HudData):[number,string][]{
  return hud.actors.map((a):[number,string]=>[a.id,a.name]).sort((a,b)=>a[1].localeCompare(b[1]));
}
export function scopeBar(data:Evidence,hud:HudData,q:Scope,apply:(s:Scope)=>void,phases?:CompareSource["phases"]){
  const bar=el("form","","lmFilters"),[a,b]=interval(data,q);
  const duration=(label:string,t:number)=>{
    const x=field(label,String(t/1000));x.type="number";x.min="0";x.max=String(data.duration/1000);x.step=".001";x.required=true;x.title=label;return x;
  };
  const start=duration("Start in seconds",a),end=duration("End in seconds",b);
  const deaths=data.events.filter(e=>e.type==="death"&&data.players[e.targetID??0]);
  const ranges:[number,string][]=[[data.duration,"Full pull"]];
  for(const n of [1,2,3,5,10])if(deaths[n-1])ranges.push([deaths[n-1].timestamp-data.start,"Through death "+n]);
  if(a||!ranges.some(r=>r[0]===b))ranges.push([-1,"Custom range"]);
  const targets=new Set(data.events.map(e=>e.targetID).filter((x):x is number=>!!x&&x>0));
  const names=[...targets].map((id):[number,string]=>[id,hud.combat.names[id]||"#"+id]).sort((a,b)=>a[1].localeCompare(b[1]));
  const frequencies=new Map<string,number>();
  for(const [,name] of names)frequencies.set(name,(frequencies.get(name)??0)+1);
  for(const row of names)if(frequencies.get(row[1])!>1)row[1]+=" · ID "+row[0];
  const submit=el("button","Apply");submit.type="submit";
  bar.append(choice("Range",ranges,a?-1:b,v=>{if(+v>0)apply({from:0,to:+v});}),start,"–",end,"s",submit,
    choice("Target",[[0,"All targets"],...names],q.target,v=>apply({target:+v||undefined})),
    choice("Pet credit",[[0,"With pets"],[1,"No pet sources"]],Number(!!q.noPets),v=>apply({noPets:!!+v})));
  if(phases){
    const show=btn("Phases",async()=>{
      show.disabled=true;
      try{
        const windows=phaseWindows(data,await phases());
        if(!windows.length){show.textContent="No recorded phases";return;}
        show.replaceWith(choice("Phase",[["","Choose phase"],...windows.map((w,i):[number,string]=>[i,w.label+" · "+stamp(w.from)])],"",v=>{
          if(v){const {from,to}=windows[+v];apply({from,to});}
        }));
      }catch{show.textContent="Retry phases";show.disabled=false;}
    });bar.append(show);
  }
  if(a||b!==data.duration||q.target||q.noPets)bar.append(btn("Reset",()=>apply({from:0,to:undefined,target:undefined,noPets:false})));
  bar.onsubmit=e=>{e.preventDefault();if(start.valueAsNumber>=end.valueAsNumber){end.setCustomValidity("End must follow start");end.reportValidity();end.setCustomValidity("");return;}
    apply({from:Math.round(start.valueAsNumber*1000),to:Math.round(end.valueAsNumber*1000)});};
  return bar;
}
type Args={body:HTMLElement;data:Evidence;full:Evidence;hud:HudData;id:number;view:View;q:Scope&Query;
  paint:(v:View,id:number,q:Query&Scope)=>void;spell:(n:number)=>HTMLElement;play?:Replay;source?:CompareSource};
export function analysis({body,data,full,hud,id,view,q,paint,spell,play,source}:Args){
  const [a,b]=interval(full,q),{names,spells,units}=hud.combat;
  const who=(id:number,i=1)=>(names[id]||hud.actors.find(x=>x.id===id)?.name||(id?"#"+id:"Unknown"))+(i>1?" #"+i:"");
  const controls=el("div","","lmFilters"),content=el("div","","lmAnalysis");
  body.append(controls,content);
  const set=(change:Query)=>paint(view,id,{...q,...change});
  const hostileIndex=new Map(hud.enemies?.map(u=>[u.actor+"/"+u.instance,u.id]));
  let focus=id||(view==="resources"?hud.actors[0]?.id:0);
  const actorSelect=choice("Player",view==="resources"?options(hud):[[0,"Raid"],...options(hud)],focus,v=>paint(view,+v,q));
  controls.append(actorSelect);
  const note=(s:string)=>content.append(el("p",s,"lmNote"));
  const events=(change:Query,actor=id)=>paint("events",actor,change);
  function jumps(t:number,actor:number,skill:number){
    const row=el("span","","lmJumps");
    if(play)for(const [mode,label] of [["review","▶"],["map","2D"]] as const)
      row.append(btn(label,()=>play(Math.max(0,t-1500),actor,mode,skill),mode+" · "+stamp(t)+" · "+who(actor)));
    return row;
  }
  function line(...values:(string|HTMLElement)[]){
    const row=el("div","","laRow");for(const v of values)row.append(typeof v==="string"?el("span",v):v);
    content.append(row);return row;
  }
  function band(segments:{start:number;end:number;text:string;spell:number;actor:number}[]){
    const strip=el("div","","laBand");
    for(const s of segments){
      const x=btn("",()=>play?.(Math.max(0,s.start-1500),s.actor,"review",s.spell),s.text);
      x.setAttribute("aria-label",s.text);x.style.left=100*(Math.max(a,s.start)-a)/(b-a)+"%";
      x.style.width=100*Math.max(0,Math.min(b,s.end)-Math.max(a,s.start))/(b-a)+"%";strip.append(x);
    }
    return strip;
  }
  function page<T>(rows:T[],draw:(item:T)=>void){
    let idx=0;
    const next=btn("More",()=>render());
    function render(){
      next.remove();const end=Math.min(idx+75,rows.length);
      while(idx<end)draw(rows[idx++]);
      if(idx<rows.length){next.textContent="Show more · "+num(rows.length-idx)+" remaining";content.append(next);}
    }
    if(!rows.length)note("No matching records in this range.");
    render();
  }
  if(view==="compare"){
    const other=el("div","","lmFilters");body.insertBefore(other,content);
    let partner:Partner={data,hud,play:play??(()=>{}),label:"Same pull"},token=0,anchor=0,nth=1;
    let second=q.compare??hud.actors.find(p=>p.id!==focus)?.id??0;
    const pick=field("Report link with fight", "");
    actorSelect.onchange=()=>{focus=+actorSelect.value;draw();};
    let phase="",sharedPhases:{label:string;left:Evidence;right:Evidence}[]|undefined;
    const reset=()=>{phase="";sharedPhases=undefined;};
    let scopeError="";
    async function phases(){
      const ticket=++token;
      try{
        const [l,r]=await Promise.all([source!.phases!(),partner.phases!()]);
        if(ticket!==token)return;
        const right=phaseWindows(partner.data,r);
        sharedPhases=phaseWindows(full,l).flatMap(w=>{
          const other=right.find(t=>t.label===w.label);
          if(!other||w.from<a||w.to>b)return [];
          const left=scoped(full,{...q,from:w.from,to:w.to});
          return [{label:w.label,left,right:scoped(partner.data,{noPets:q.noPets,...other})}];
        });
        draw();
      }catch{if(ticket===token)note("Phase data unavailable.");}
    }
    async function read(v:string){
      const ticket=++token;content.replaceChildren();other.replaceChildren();note("Reading comparison…");
      try{
        const r=v?await source!.load(v):{data,hud,play:play??(()=>{}),label:"Same pull"};
        if(ticket!==token)return;
        reset();scopeError="";
        partner=r;
        const candidates=r.hud.actors.filter(p=>p.name===who(focus));
        second=v?(candidates.length===1?candidates[0].id:0):hud.actors.find(p=>p.id!==focus)?.id??0;
        if(v&&q.target)scopeError="Clear the target filter to compare across reports. Actor IDs belong to one report.";
        if(v&&a>=partner.data.duration)scopeError="The range starts after the second pull ends.";
        anchor=0;nth=1;draw();
      }catch(e){if(ticket===token){content.replaceChildren();note(e instanceof Error?e.message:"Comparison unavailable.");}}
    }
    if(source){
      controls.append(choice("Comparison pull",[["","Same pull"],...source.options],"",v=>void read(v)),pick,btn("Load",()=>{if(pick.value.trim())void read(pick.value.trim());}));
    }
    function draw(){
      other.replaceChildren();content.replaceChildren();
      const casts=(d:Evidence)=>new Set(d.events.filter(e=>e.type==="cast"&&ability(e)).map(ability));
      const available=casts(partner.data),shared=[...casts(data)].filter(i=>available.has(i));
      other.append(el("b",partner.label),choice("Compare against",[[0,"Raid"],...options(partner.hud)],second,v=>{second=+v;draw();}),
        choice("Align from",[[0,"Range start"],...shared.map((n):[number,string]=>[n,spells[n]?.name??"Spell "+n])],anchor,v=>{anchor=+v;nth=1;draw();}));
      if(anchor)other.append(choice("Cast occurrence",Array.from({length:data.events.filter(e=>e.type==="cast"&&ability(e)===anchor).length},(_,i)=>[i+1,"Cast "+(i+1)]),nth,v=>{nth=+v;draw();}));
      if(scopeError){note(scopeError);return;}
      if(source?.phases&&partner.phases){
        if(!sharedPhases)other.append(btn("Match phase",phases));
        else if(sharedPhases.length)other.append(choice("Match phase",[["","No phase"],...sharedPhases.map((p):[string,string]=>[p.label,p.label])],phase,v=>{phase=v;anchor=0;draw();}));
        else note("No common phases within the selected range.");
      }
      const window=sharedPhases?.find(p=>p.label===phase);
      const rightScope=partner.data===data?data:scoped(partner.data,{from:a,to:q.to,noPets:q.noPets});
      const pair=aligned(window?.left??data,window?.right??rightScope,anchor,nth);
      if(!pair){note("No matching cast with time remaining in both pulls.");return;}
      const l=comparison(pair.left,focus),r=comparison(pair.right,second);
      note("Matched "+stamp(pair.duration)+" · After "+(anchor?spells[anchor]?.name??anchor:phase||"range start")+" · Difference is left minus right");
      const left=pair.left.start-full.start,right=pair.right.start-(partner.data===data?full:partner.data).start;
      line("Measure",btn(focus?who(focus):"Raid",()=>play?.(left,focus),"Replay left"),
        btn(partner.hud.actors.find(x=>x.id===second)?.name??"Raid",()=>partner.play(right,second),"Replay right"),"Difference").classList.add("laHead");
      const measure=(text:string|HTMLElement,x:number,y:number)=>line(text,num(x),num(y),(x>y?"+":"")+num(x-y));
      for(const k of Object.keys(l.totals) as (keyof typeof l.totals)[])measure(k==="deaths"?"Deaths":metrics[k],l.totals[k],r.totals[k]);
      for(let i=0;i<Math.max(l.deaths.length,r.deaths.length);i++)line("Death "+(i+1),
        l.deaths[i]!=null?btn(stamp(l.deaths[i]),()=>play?.(Math.max(0,left+l.deaths[i]-5000),focus)):"—",
        r.deaths[i]!=null?btn(stamp(r.deaths[i]),()=>partner.play(Math.max(0,right+r.deaths[i]-5000),second)):"—","").classList.add("laDeath");
      note("Recorded casts");
      for(const s of new Set([...l.spells.keys(),...r.spells.keys()]))measure(spells[s]?spell(s):partner.hud.combat.spells[s]?.name??"#"+s,l.spells.get(s)??0,r.spells.get(s)??0);
    }
    draw();return;
  }
  if(view==="auras"){
    const harmful=q.type==="debuff";
    controls.append(choice("Auras",[["buff","Buffs"],["debuff","Debuffs"]],harmful?"debuff":"buff",type=>set({type})));
    const windows=Object.entries(units).flatMap(([target,u])=>{
      if((id&&+target!==id)||(q.target&&+target!==q.target))return [];
      const list=u.auras.filter(x=>x.harmful===harmful&&x.start<b&&x.end>a&&(!q.noPets||!full.owners[x.source]));
      const groups=new Map<number,typeof list>();
      for(const x of list){if(!groups.has(x.spell))groups.set(x.spell,[]);groups.get(x.spell)!.push(x);}
      return [...groups].map(([skill,items])=>({target:+target,skill,items,time:uptime(items,a,b)}));
    }).sort((x,y)=>y.time-x.time);
    note("Uptime · Open intervals extend to the end of the pull. Hover for stacks and removal evidence.");
    page(windows,({target,skill,items,time})=>{
      const label=btn("",()=>events({spell:skill,other:target},0),"See aura events");label.append(spell(skill));
      line(label,who(target),band(items.map(x=>({start:x.start,end:x.end,spell:skill,actor:target,
        text:who(x.source)+" · "+stamp(x.start)+" – "+(x.last==="unknown"?"open":stamp(x.end))+" · "+(x.dispelled?"dispel":x.last)+" · "+x.refresh.length+" refreshes · peak "+Math.max(1,...x.changes.map(c=>c[1]))+" stacks"}))),
        num(time*100/(b-a))+"%").classList.add("laTimeline");
    });return;
  }
  if(view==="resources"){
    const samples=(hud.power?.[focus]??[]).filter(s=>s[0]>=a&&s[0]<=b);
    const {ledger,conflicts}=powerRecords(full.events,full.start,new Set([focus]),focus);
    const rows=ledger.filter(x=>x.time>=a&&x.time<=b);
    note("Recorded samples and resource changes · "+who(focus)+" · "+conflicts.filter(x=>x.time>=a&&x.time<=b).length+" conflicting records");
    for(const kind of new Set([...samples.map(x=>x[1]),...rows.map(x=>x.type)])){
      const series=samples.filter(x=>x[1]===kind&&x[3]>0);
      const chart=el("div","","laPower");
      for(const [t,,value,max] of series){
        const x=btn("",()=>play?.(Math.max(0,t-1000),focus),stamp(t)+" · "+value+" / "+max+" raw");x.style.left=100*(t-a)/(b-a)+"%";x.style.height=Math.min(100,Math.max(1,value*100/max))+"%";chart.append(x);
      }
      const changes=rows.filter(x=>x.type===kind);
      const sum=(fn:(x:typeof changes[number])=>number)=>num(changes.reduce((n,r)=>n+fn(r),0));
      note(resourceName(kind)+" · "+series.length+" samples · Gained "+sum(x=>Math.max(0,x.change??0))+" · Costs "+sum(x=>x.cost??0)+" · Waste "+sum(x=>x.waste??0)+" (raw)");
      if(series.length)content.append(chart);
    }
    page(rows,r=>line(stamp(r.time),spell(ability(r.event)),resourceName(r.type)+" "+(r.cost!=null?"cost "+r.cost:r.change??"—"),jumps(r.time,focus,ability(r.event))));
    return;
  }
  if(view==="mechanics"){
    const enemies=new Set(hud.enemies?.map(u=>u.actor));
    const rows=matching(data,{side:"hostile"},id,names,spells).filter(({e})=>(!enemies.size||enemies.has(participant(e,"source")[0]))&&["cast","damage","applydebuff","begincast","summon","death"].includes(e.type));
    const groups=pivot(data,rows,"spell").filter(g=>+g.key).map(g=>{
      const victims=new Set<number>();let damage=0,casts=0,applied=0;
      for(const {e} of g.hits){
        if(e.type==="cast")casts++;
        if(!data.players[e.targetID??0])continue;
        if(e.type==="applydebuff")applied++;
        if(e.type==="damage")damage+=e.amount??0;
        if(e.type==="applydebuff"||e.type==="damage")victims.add(e.targetID!);
      }
      return {...g,damage,casts,applied,victims};
    }).sort((l,r)=>r.damage-l.damage);
    note((enemies.size?"Enemies":"Non-raid sources")+" · Casts, debuff applications and player damage. Counts do not establish avoidability.");
    line("Ability","Casts / debuffs","Players hit","Damage","Replay").classList.add("laHead","laMechanic");
    page(groups,g=>{
      const s=+g.key,x=btn("",()=>events({side:"hostile",spell:s}),"Inspect recorded events");x.append(spell(s));
      const first=g.hits[0].e,victims=el("span",String(g.victims.size));victims.title=[...g.victims].map(n=>who(n)).join(", ");
      line(x,g.casts+" / "+g.applied,victims,num(g.damage),jumps(first.timestamp-full.start,id||first.targetID||0,s)).classList.add("laMechanic");
    });return;
  }
  const timeline=view==="timeline";
  const type=timeline?q.type??"cast":q.type;
  const types=[...new Set(data.events.map(e=>e.type))].sort();
  const search=field("Spell, player, school…",q.search??"");
  search.onkeydown=e=>{if(e.key==="Enter")set({search:search.value});};
  search.addEventListener("search",()=>set({search:search.value}));
  controls.append(choice("Events",[["","All events"],...types.map((s):[string,string]=>[s,s])],type,v=>set({type:v,amount:undefined})),
    choice("Source side",[["","Both sides"],["friendly","Raid sources"],["hostile","Other sources"]],q.side,side=>set({side})),
    search,btn("Search",()=>set({search:search.value})));
  if(q.amount)controls.append(btn(metrics[q.amount]+" ×",()=>set({amount:undefined})));
  if(q.spell!=null){const x=btn("",()=>set({spell:undefined}),"Remove spell filter");x.append(spell(q.spell)," ×");controls.append(x,btn("Exclude",()=>set({spell:undefined,exclude:q.spell,amount:undefined}),"Show other abilities"));}
  if(q.exclude!=null)controls.append(btn("Except "+(spells[q.exclude]?.name??q.exclude)+" ×",()=>set({exclude:undefined})));
  for(const k of ["unit","other"] as const)if(q[k])controls.append(btn((k==="unit"?"From ":"To ")+who(q[k]!)+" ×",()=>set({[k]:undefined})));
  const hits=matching(data,{...q,type},id,names,spells);
  const dispels=new Map(dispelHistory(full.events).dispels.map(r=>[r.event,r]));
  const sum=hits.reduce((n,h)=>n+h.value,0);
  note(num(hits.length)+" records"+(q.amount?" · "+num(sum)+" "+metrics[q.amount].toLowerCase():"")+" · "+stamp(a)+" – "+stamp(b));
  if(q.spell!=null&&q.amount&&["damage","healing"].includes(q.amount)&&hits.length){
    const facts=spellFacts(data,hits,id,q.spell),s=q.spell;
    const items=[facts.casts&&num(facts.casts)+" casts",facts.average!=null&&num(facts.average)+" per cast",
      facts.outcomes&&num(facts.crit)+" crits / "+num(facts.outcomes)+" known outcomes",
      facts.periodic&&num(facts.periodic)+" periodic ticks",facts.missed&&num(facts.missed)+" missed or avoided"].filter(Boolean);
    if(items.length)note(items.join(" · "));
    controls.append(btn("All spell events",()=>set({type:undefined,amount:undefined,spell:s})));
  }
  const axis=timeline?(id?"spell":"source"):q.axis;
  if(!timeline)controls.append(choice("Break down by",[["","Event list"],["spell","Ability"],["target","Target"],["source","Source"],["school","School"],["result","Outcome"],["type","Event type"]],axis,axis=>set({axis})));
  function records(rows:typeof hits){
    page(rows,({e,value})=>{
      const s=ability(e),t=e.timestamp-full.start,src=participant(e,"source"),dst=participant(e,"target");
      const actor=id||data.owners[src[0]]||(data.players[src[0]]?src[0]:dst[0]);
      const name=btn("",()=>set({spell:s}),"Filter to ability");name.append(s?spell(s):e.type);
      const detail=el("details","","laHit"),title=el("summary",stamp(t)+" · "+e.type);
      detail.append(title);
      detail.ontoggle=()=>{if(detail.open&&!detail.querySelector("pre"))detail.append(el("pre",JSON.stringify(e,null,2)));};
      const pair=el("span","","laParticipants");
      if(src[0])pair.append(btn(who(...src),()=>set({unit:src[0]}),"Filter source"));
      if(dst[0])pair.append(" → ",btn(who(...dst),()=>set({other:dst[0]}),"Filter target"));
      const dispel=dispels.get(e);
      if(dispel)detail.append(el("small","Removal · "+dispel.match+(dispel.removal?" at "+stamp(dispel.removal.timestamp-full.start):"")));
      if(e.type==="interrupt"){
        const unit=units[hostileIndex.get(dst.join("/"))??dst[0]];
        const cast=unit?.casts.find(c=>c.spell===e.extraAbilityGameID&&c.outcome==="interrupt"&&c.end===t);
        if(cast)detail.append(btn("Cast began "+stamp(cast.start),()=>play?.(Math.max(0,cast.start-500),actor,"review",cast.spell)));
      }
      detail.append(btn("Pin ±5s",()=>paint(view,id,{...q,from:Math.max(0,t-5000),to:Math.min(full.duration,t+5000)}),"Restrict analysis to this moment"));
      const n=el("span",q.amount?num(value):e.amount!=null?num(e.amount):e.stack!=null?"×"+e.stack:"");
      if(e.hitType!=null)n.append(el("small",outcome(e)));
      if(e.extraAbilityGameID)n.append(spell(e.extraAbilityGameID));
      if(e.tick===true)n.append(el("small","Periodic"));
      n.title=[schoolName(data,e),...["overkill","overheal","absorbed","resisted","blocked","mitigated"].filter(k=>e[k]).map(k=>k+" "+e[k])].join(" · ");
      line(detail,pair,name,n,jumps(t,actor,s)).classList.add("laEvent");
    });
  }
  if(!axis){records(hits);return;}
  const groups=pivot(data,hits,axis);
  page(groups,({key,value,hits})=>{
    const first=hits[0].e,target=axis==="target"||axis==="source",parts=key.split("/").map(Number);
    const name=target?who(parts[0],parts[1]):key;
    const label=btn("",()=>{if(timeline){events({type,side:q.side,search:q.search,...(id?{spell:+key}:{unit:parts[0]})});return;}
      content.replaceChildren();content.append(btn("‹ All groups",()=>set({axis})));note(num(value)+" · "+hits.length+" records");records(hits);},"See contributing events");
    label.append(axis==="spell"?spell(+key):name);
    if(timeline){
      const windows=hits.map(({e})=>{const t=e.timestamp-full.start;return {start:t,end:t,text:stamp(t)+" · "+(spells[ability(e)]?.name??e.type),actor:id||e.sourceID||0,spell:ability(e)};});
      line(label,String(hits.length),band(windows),stamp(first.timestamp-full.start)).classList.add("laTimeline");
    }else line(label,num(hits.length)+" events",num(value)+(q.amount?" · "+num(value*100/(sum||1))+"%":""),jumps(first.timestamp-full.start,id||first.sourceID||0,ability(first)));
  });
}
