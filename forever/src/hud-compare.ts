import {runURL} from "./run-url.ts";
import {ensureChapter} from "./run-stream.ts";
import {ability,metrics,participant,type Contribution,type Metric,type RecordEvent} from "./evidence.ts";
import {classes} from "./hud-data.ts";
import {action,choice,eventList,node} from "./hud-evidence-list.ts";
import {timecode,stamp} from "./hud-track.ts";
import {gameIcon} from "./hud-unit.ts";
import type {comparisonSource} from "./hud-comparison-file.ts";
import {reportLinks,mappedFilters,comparableUnit,compare,comparisonBins,pairedGroups,perSecond,sharedCasts,type Filters,type Group,type Pair,type Sample,type Series} from "./comparison.ts";
import type {Chapter} from "./raid.ts";
import type {Interval} from "./hud-raid.ts";

type Side="left"|"right";
type Options={body:HTMLElement;reference:ReturnType<typeof comparisonSource>;map:number;chapters:Chapter[];sample:Sample;metric:Metric;range:Interval;actor?:number;filters:Filters;trail:string;
  initialGroup:Group;open:(name:string,render:()=>()=>void)=>void;seek:(fight:number,t:number)=>void;
  localEvents:(events:RecordEvent[],name:string,range:Interval)=>void};
const num=(n:number)=>n.toLocaleString("en-US");
const signed=(n:number)=>(n>0?"+":"")+num(n);
const sides:Side[]=["left","right"];
const compact=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:2});
const who=(s:Sample,id:number)=>id?s.stats.combat.names[id]??"Actor "+id:"Raid total";
const spell=(s:Sample,id:number)=>s.stats.combat.spells[id]?.name??"Spell "+id;
function member(s:Sample,e:RecordEvent,group:"source"|"target"){
  const [id,n]=participant(e,group);
  if(!id)return "Unknown";
  return s.stats.enemies?.find(m=>m.actor===id&&m.instance===n)?.name??who(s,id)+(n>1?" #"+n:"");
}

function plot(pair:Pair,seek:(s:Series,at:number,from:number,to:number)=>void,narrow:(r:Interval)=>void){
  const area=node("div","pairPlot"),graph=node("div","pairBins"),readout=node("div","pairReadout");
  area.append(graph,readout);
  const {bins,step}=comparisonBins(pair,80);
  const max=Math.max(1,...bins.map(b=>Math.max(b.left,b.right)));
  const reset=()=>{
    readout.textContent=(step/1000)+"s bins · drag to inspect · "+(pair.left.sample===pair.right.sample?
      "click to seek":pair.right.sample.external?"A seeks · B shows records":"top seeks A, bottom opens B");
  };
  reset();
  graph.setAttribute("aria-label","Aligned contributions · shared scale · "+num(max)+" peak");
  const columns=bins.map(bin=>{
    const col=node("div");
    for(const side of sides){
      const bar=node("i",side);
      bar.style.height=bin[side]?Math.max(.7,bin[side]*48/max)+"%":"0";
      col.append(bar);
    }
    graph.append(col);return col;
  });
  const index=(e:PointerEvent)=>{
    const rect=graph.getBoundingClientRect();
    return Math.max(0,Math.min(bins.length-1,Math.floor((e.clientX-rect.left)*bins.length/rect.width)));
  };
  let anchor=-1;
  function show(e:PointerEvent){
    const i=index(e),lo=anchor<0?i:Math.min(i,anchor),hi=anchor<0?i:Math.max(i,anchor);
    columns.forEach((c,j)=>c.classList.toggle("highlight",j>=lo&&j<=hi));
    readout.replaceChildren();
    for(const side of sides){
      const value=bins.slice(lo,hi+1).reduce((n,b)=>n+b[side],0);
      const start=pair[side].range[0]+bins[lo].from;
      readout.append(node("span",side,(side==="left"?"A ":"B ")+timecode(start)+"  ·  "+num(value)));
    }
  }
  function clear(){anchor=-1;columns.forEach(c=>c.classList.remove("highlight"));reset();}
  graph.onpointermove=show;
  graph.onpointerdown=e=>{if(!e.button){graph.setPointerCapture(e.pointerId);anchor=index(e);show(e);}};
  graph.onpointerleave=()=>{if(anchor<0)clear();};
  graph.onpointercancel=clear;
  graph.onpointerup=e=>{
    if(anchor<0)return;
    const i=index(e),lo=bins[Math.min(anchor,i)],hi=bins[Math.max(anchor,i)];
    if(i===anchor){
      const r=graph.getBoundingClientRect();
      const s=e.clientY<r.top+r.height/2?pair.left:pair.right;
      const start=s.range[0]+lo.from,end=s.range[0]+lo.to;
      const hit=s.rows.find(r=>r.event.timestamp>=s.sample.data.start+start&&r.event.timestamp<=s.sample.data.start+end);
      seek(s,hit?hit.event.timestamp-s.sample.data.start:start,start,end);
    }else narrow([pair.left.range[0]+lo.from,pair.left.range[0]+hi.to]);
    clear();
  };
  if(pair.left.sample!==pair.right.sample){
    graph.title="Top · pull "+pair.left.sample.data.fight+"   /   Bottom · pull "+pair.right.sample.data.fight;
  }
  return area;
}

export function comparisonPage(opts:Options){
  const {body,metric,filters,chapters,sample:a,reference}=opts;
  const current=chapters.find(c=>c.id===a.data.fight)!;
  // A filter on an exact pet or add instance can't be translated into a
  // different pull. Keep its identity and only offer same-pull comparisons.
  const localOnly=[filters.source,filters.target].some(key=>key&&!comparableUnit(a,key));
  const attempts=chapters.filter(c=>c.id===current.id||!localOnly&&!!current.encounterID&&
    c.encounterID===current.encounterID&&!!c.duration&&!c.reason);
  const alternatives=attempts.filter(c=>c.id!==current.id);
  const suggested=alternatives.filter(c=>c.kind!==current.kind).at(-1)??alternatives.at(-1);
  let against=suggested?.id??current.id,other:Sample|undefined,anchorKey="",group=opts.initialGroup;
  let left=opts.actor??0,right=left,includePets=true;
  const allowFile=!localOnly&&!!current.encounterID;
  let external=allowFile&&!!reference.last;
  if(external){against=reference.last!;right=-1;}
  const initial:Interval=[Math.floor(opts.range[0]),Math.floor(opts.range[1])];
  let period=initial;
  let lastScroll=0;
  const name=metrics[metric]+(opts.trail?" · "+opts.trail:"")+"  ›  Compare";
  function alternative(actor:number){
    const player=a.stats.actors.find(p=>p.id===actor);
    const score=(r:typeof a.stats.actors[number])=>r[metric].at(-1)?.[1]??0;
    return a.stats.actors.filter(p=>p.id!==actor).sort((x,y)=>
      Number(y.role===player?.role)-Number(x.role===player?.role)||score(y)-score(x))[0]?.id??0;
  }
  if(!external&&against===current.id)right=alternative(left);
  function openRows(s:Series,rows:Contribution[],label:string){
    const sample=s.sample;
    if(sample===a){opts.localEvents(rows.map(r=>r.event),label,s.range);return;}
    const outside=sample.external;
    opts.open(label+"  ›  "+(outside?"B · ":"")+"Pull "+sample.data.fight,()=>{
      const note=node("div","evLine");
      note.append(node("b","",num(rows.length)+" records"),node("span","push"),node("small","",outside?outside.code+" · Read only":"Time opens this pull"));
      const list=eventList<Contribution>(({event,value})=>{
        const row=node("div","evRow"),t=event.timestamp-sample.data.start,id=ability(event);
        row.append(outside?node("span","evTime",timecode(t)):action(timecode(t),()=>opts.seek(sample.data.fight,t),"evTime"));
        const hit=action("",()=>opts.open(spell(sample,id)+"  ›  Recorded fields",()=>{
          const raw=node("pre","evScroll pairRaw",JSON.stringify(event,null,2));
          body.append(outside?node("div","evLine","B · "+outside.code+" · Pull "+sample.data.fight+" · "+timecode(t)):action("Open pull "+sample.data.fight+" at "+timecode(t),()=>opts.seek(sample.data.fight,t)),raw);
          return ()=>{};
        }),"evHit");
        if(id)hit.append(gameIcon(sample.stats.combat,id));
        const copy=node("div","evCopy");
        copy.append(node("b","",id?spell(sample,id):event.type),
          node("small","",member(sample,event,"source")+" → "+member(sample,event,"target")));
        hit.append(copy,node("strong","",num(value)));row.append(hit);
        return row;
      });
      body.append(note,list.box);list.set(rows);return list.dispose;
    });
  }
  opts.open(name,()=>{
    const page=node("div","pairPage"),controls=node("div","pairControls"),content=node("div","pairContent");
    page.append(controls,content);body.append(page);
    const fileInput=node("input");
    fileInput.type="file";fileInput.accept=".json";fileInput.hidden=true;
    fileInput.onchange=()=>{
      const file=fileInput.files?.[0];fileInput.value="";
      if(file&&page.isConnected)chooseFile(0,file);
    };
    const browse=action("File…",()=>fileInput.click(),"pairFile");
    browse.title="Compare another report · Open a Forever replay JSON or project with combat records";
    browse.setAttribute("aria-label","Compare another report file");
    if(allowFile)page.append(fileInput);
    let load:AbortController|undefined;
    function draw(b:Sample){
      const links=b.external?reportLinks(a.stats,b.stats):undefined;
      const anchors=b===a?[]:sharedCasts(a.stats,b.stats,links);
      const anchor=anchors.find(c=>c.key===anchorKey);
      const missingCast=!!anchorKey&&!anchor;
      const redo=()=>{lastScroll=0;draw(b);};
      const align=choice("Align attempts",[["","Pull start"],...anchors.map((c):[string,string]=>[c.key,
        spell(a,c.spell)+" · "+c.kind+" "+c.n+" · "+stamp(c.a)+" / "+stamp(c.b)+" · "+c.boss])],
        anchorKey,key=>{anchorKey=key;period=initial;redo();});
      if(missingCast){
        const missing=new Option("Unmatched cast",anchorKey,true,true);
        missing.disabled=true;align.add(missing);
      }
      align.title=anchor?anchor.boss+" · "+spell(a,anchor.spell)+" "+anchor.kind+" #"+anchor.n+" · "+timecode(anchor.a)+" / "+timecode(anchor.b):
        missingCast?"The selected cast has no match in B":"Align at the start of combat";
      align.hidden=b===a;
      const rightSet=b.stats.actors;
      if(right===-1&&links)right=left?links.get(left)??-1:0;
      const present=right===0||rightSet.some(p=>p.id===right);
      const actors=(s:Sample,side:Side,id:number)=>{
        const options:[string,string][]=[["0","Raid total"],...s.stats.actors.map(p=>[String(p.id),p.name] as [string,string]).sort((x,y)=>x[1].localeCompare(y[1]))];
        if(side==="right"&&!present)options.push([String(right),right===-1?"Choose player…":who(a,right)+" · absent"]);
        const select=choice("Player "+(side==="left"?"A":"B"),options,String(id),v=>{
          if(side==="left"){
            const linked=links&&(!left&&!right||left&&links.get(left)===right);
            left=Number(v);
            if(linked)right=left?links!.get(left)??-1:0;
          }else right=Number(v);
          redo();
        });
        select.title=(id<0?"No verified match":who(s,id))+" · pull "+s.data.fight;
        return select;
      };
      controls.replaceChildren(pullChoice(),align);
      if(anchor&&a.stats.combat.spells[anchor.spell]?.icon)controls.insertBefore(gameIcon(a.stats.combat,anchor.spell),align);
      if(b===a)controls.append(node("small","",localOnly?"Instance filter":"Select players below"));
      if(metric!=="taken"){
        const pets=action("Pets",()=>{includePets=!includePets;redo();});
        pets.setAttribute("aria-pressed",String(includePets));pets.title=includePets?"Pet actions credited to owners · click to exclude":"Pet actions excluded · click to include";
        controls.append(pets);
      }
      content.replaceChildren();
      if(b.external){
        const source=node("div","pairReport"),info=node("b","","B · "+b.external.code+" · "+b.external.title);
        const n=a.stats.actors.filter(p=>links!.has(p.id)).length;
        info.title=b.external.title+" · Player matches require a unique game ID, realm, name and class. Boss matches require a unique creature entry.";
        const remove=action("×",()=>{reference.clear();chooseLocal(current.id);});
        remove.setAttribute("aria-label","Remove comparison file");remove.title="Release this file";
        const missing=reference.ref?.incomplete??0;
        const match=node("small","",n+" matched"+(missing?" · "+missing+" incomplete":""));
        match.title=n+(n===1?" matching player":" matching players")+(missing?" · "+missing+(missing===1?" pull":" pulls")+" excluded due to missing combat records":"");
        source.append(info,match,remove);content.append(source);
      }
      const missingUnit=links?!mappedFilters(filters,links):b!==a&&[filters.source,filters.target].some(key=>key&&!comparableUnit(b,key));
      const pair=present&&!missingUnit&&!missingCast?compare(a,b,metric,period,[left,right],anchor?anchor.b-anchor.a:0,filters,includePets):undefined;
      const top=node("div","pairTop");
      for(const side of sides){
        const s=pair?.[side],sample=side==="left"?a:b;
        const line=node("div","pairSide "+side);
        const label=(side==="left"?"A":"B")+" · "+sample.data.fight;
        const identity=node("b","",label);
        identity.title="Pull "+sample.data.fight+" · "+timecode(sample.data.duration);
        const sum=action(!s||!s.rows.length?"—":num(s.total),()=>{if(s)openRows(s,s.rows,who(sample,s.actor));},"pairSum");
        sum.disabled=!s?.rows.length;
        const rate=s&&perSecond(s.total,pair!.duration);
        const per=node("small","pairRate",rate!==undefined&&s?.rows.length?compact.format(rate)+"/s":"");
        if(s){
          sum.title=num(s.rows.length)+" contributions · "+num(s.pet)+" from pets · Click for records";
          per.title="Per second over "+(pair!.duration/1000).toFixed(3)+" seconds";
        }
        line.append(identity,actors(sample,side,side==="left"?left:right),sum,per);
        if(s){
          const times=action(timecode(s.range[0])+" – "+timecode(s.range[1]),()=>sample.external?openRows(s,s.rows,who(sample,s.actor)):opts.seek(sample.data.fight,s.range[0]),"pairTime");
          times.title=(sample.external?"Show records starting at ":"Open at ")+timecode(s.range[0])+" · Pull length "+timecode(sample.data.duration);
          line.append(times);
        }
        top.append(line);
      }
      content.append(top);
      if(missingCast){
        content.append(node("p","evEmpty","No matching cast in B. Choose another anchor or attempt."));
      }else if(missingUnit){
        content.append(node("p","evEmpty","Cannot match the filtered unit on pull "+against+". Choose another attempt."));
      }else if(!pair){
        content.append(node("p","evEmpty",present?"No common time in this interval. Choose another anchor or the full pull.":right===-1?"No verified match for "+who(a,left)+". Choose player B.":"Player absent on pull "+against+". Choose another player to compare."));
      }
      const bar=node("div","pairOptions");
      const modes:Group[]=["actor","spell",metric==="taken"?"source":"target"];
      if(metric!=="taken")modes.push("source");
      const names={actor:"Player",spell:"Ability",target:"Target",source:metric==="taken"?"Attacker":"Source"};
      const available=modes.filter(k=>!filters[k]&&(k!=="actor"||!left&&!right));
      if(!available.includes(group))group=available[0]??"spell";
      if(available.length)bar.append(choice("Group comparison by",available.map(k=>[k,names[k]]),group,v=>{group=v as Group;redo();}));
      const full=period[0]===0&&period[1]===current.duration;
      const reset=()=>{period=initial;redo();};
      if(period!==initial)bar.append(action("Reset",reset));
      if(!full)bar.append(action("Full",()=>{period=[0,current.duration];redo();}));
      if(anchor){
        const around=action("±10s",()=>{period=[Math.max(0,anchor.a-10000),Math.min(current.duration,anchor.a+10000)];redo();});
        around.title="Ten seconds either side of "+spell(a,anchor.spell);bar.append(around);
      }
      const meta=node("span","pairMeta");
      if(pair){
        meta.textContent=(pair.duration/1000).toFixed(3)+"s"+(pair.clipped?" shared":"");
        meta.title="Matched duration · "+(pair.clipped?"Clipped to common combat time":"Same duration for both sides")+
          " · Both endpoints included · Δ is B minus A. A dash means no qualifying records.";
      }
      bar.append(meta);content.append(bar);
      if(!pair)return;
      const graph=plot(pair,(s,at,from,to)=>{
        if(!s.sample.external){opts.seek(s.sample.data.fight,at);return;}
        const records=s.rows.filter(r=>r.event.timestamp>=s.sample.data.start+from&&r.event.timestamp<=s.sample.data.start+to);
        openRows(s,records,timecode(from)+" – "+timecode(to));
      },r=>{period=r;redo();});
      content.insertBefore(graph,bar);
      const output=node("div","evScroll pairRows");
      const groups=pairedGroups(pair,group);
      const heading=node("div","pairRow pairLabels");
      heading.append(node("span","",names[group]),node("span","left","A"),node("span","right","B"),node("span","","Δ B − A"));
      content.append(heading,output);
      if(!groups.length)output.append(node("p","evEmpty","No qualifying records in either period"));
      const peak=Math.max(1,...groups.map(g=>Math.max(g.left.value,g.right.value)));
      for(const g of groups){
        const row=node("div","pairRow"),s=g.left.rows.length?pair.left:pair.right;
        const sample=s.sample,first=g.left.rows[0]??g.right.rows[0],id=ability(first.event);
        const text=group==="actor"?who(sample,first.actor):group==="spell"?spell(sample,id):
          member(sample,first.event,group)+(!external&&g.key.split("/").length>2?" · "+sample.data.fight:"");
        const label=node("div","pairName");label.title=text;
        if(group==="spell"&&id)label.append(gameIcon(sample.stats.combat,id));
        if(group==="actor")label.style.color=classes[sample.stats.actors.find(p=>p.id===first.actor)?.role??""]??"";
        label.append(node("b","",text+(external&&g.delta===undefined?(s===pair.left?" · A":" · B"):"")));row.append(label);
        for(const side of sides){
          const part=g[side];
          const amount=action(part.rows.length?num(part.value):"—",()=>openRows(pair[side],part.rows,text),side);
          amount.disabled=!part.rows.length;amount.style.setProperty("--amount",100*part.value/peak+"%");
          amount.title=(part.rows.length?num(part.rows.length)+" contributions · "+num(part.value)+" · View events":"No qualifying records")+" · "+text;
          row.append(amount);
        }
        const diff=node("span","diff",g.delta===undefined?"—":signed(g.delta));
        diff.title=(g.delta===undefined?"No matching unit on both sides":"B minus A")+" · "+text;
        row.append(diff);output.append(row);
      }
      output.scrollTop=lastScroll;output.onscroll=()=>{lastScroll=output.scrollTop;};
    }
    function chooseLocal(id:number){
      external=false;against=id;right=id===current.id?alternative(left):left;
      if(id===current.id)anchorKey="";
      lastScroll=0;void fetchSide();
    }
    function chooseFile(id:number,file:File){
      external=true;against=id;right=-1;
      lastScroll=0;void fetchSide(file);
    }
    function pullChoice(){
      const items:[string,string][]=attempts.map(c=>[String(c.id),c===current?"Same pull":c.kind+" "+c.id+" · "+stamp(c.duration)]);
      if(allowFile){
        for(const c of reference.ref?.chapters??[])items.push(["file/"+c.id,"File · "+c.kind+" "+c.id+" · "+stamp(c.duration)]);
      }
      const value=external?"file/"+against:String(against);
      const select=choice("Compare against",items,value,v=>{
        if(v.startsWith("file/"))chooseFile(Number(v.slice(5)),reference.file!);
        else chooseLocal(Number(v));
      });
      select.title="Compare attempts on "+current.title;
      const fragment=document.createDocumentFragment();
      if(allowFile)fragment.append(browse);
      fragment.append(select);
      return fragment;
    }
    async function fetchSide(file=reference.file){
      load?.abort();
      if(external&&file){
        load=new AbortController();
        const {signal}=load;
        controls.replaceChildren(pullChoice());
        content.replaceChildren(node("p","evEmpty","Reading "+file.name+"…"),action("Cancel",()=>{reference.clear();chooseLocal(current.id);}));
        try{
          const {sample}=await reference.read(file,{...current,map:opts.map},a.stats.combat.spells,ref=>
            against||ref.chapters.filter(c=>c.kind!==current.kind).at(-1)?.id||ref.chapters.at(-1)!.id,signal);
          if(signal.aborted)return;
          against=sample.data.fight;
          draw(sample);
        }catch(error){
          if(signal.aborted)return;
          reference.clear();
          controls.replaceChildren(pullChoice());
          content.replaceChildren(node("p","evEmpty",error instanceof Error?error.message:"Could not read file"),
            action("Return to current pull",()=>chooseLocal(current.id)));
        }
        return;
      }
      if(against===current.id){draw(a);return;}
      if(other?.data.fight===against){draw(other);return;}
      const chapter=attempts.find(c=>c.id===against)!;
      load=new AbortController();
      const {signal}=load;
      controls.replaceChildren(pullChoice());
      content.replaceChildren(node("p","evEmpty","Reading pull "+against+"…"));
      try{
        await ensureChapter(chapter.id);
        signal.throwIfAborted();
        const [hud,log]=await Promise.all(["hud","evidence"].map(async path=>{
          const response=await fetch(runURL("/"+path+"/"+chapter.id),{signal});
          if(!response.ok)throw Error("Could not read pull "+chapter.id+" · "+response.status);
          return response.json();
        }));
        if(signal.aborted)return;
        if(log.fight!==chapter.id||log.start!==chapter.start||log.duration!==chapter.duration||
          !Array.isArray(log.events)||!Array.isArray(hud.actors))throw Error("Comparison data does not match the recorded pull");
        other={data:log,stats:hud};draw(other);
      }catch(error){
        if(!signal.aborted)content.replaceChildren(node("p","evEmpty",String(error)),action("Retry",()=>void fetchSide()));
      }
    }
    void fetchSide();
    return ()=>{load?.abort();};
  });
}
