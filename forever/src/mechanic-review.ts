import {credit,participant,type Metric,type RecordEvent} from "./evidence.ts";
import {activeWindow,bossEntry,resolveTiming,type Evidence as Timing,type Rule,type Window} from "./plan-timing.ts";
import type {Interval} from "./hud-raid.ts";
import {effectKey,type AuraLedger} from "./aura-ledger.ts";
import type {CastReview} from "./cast-review.ts";

export type Topic={name:string;category:string;rule:Rule;track?:import("./hud-channels.ts").Channel};
export function topics(e:Timing,phases:readonly import("./hud-channels.ts").Channel[]){
  const result:Topic[]=[];
  for(const track of phases)if(track.marks?.phase)
    result.push({name:track.marks.title,category:track.marks.subtitle,rule:track.marks.phase,track});
  const unique=new Set<string>();
  const add=(category:string,rule:Rule)=>{
    const key=JSON.stringify(rule.trigger);
    if(!unique.has(key)){unique.add(key);result.push({category,name:rule.title,rule});}
  };
  const {stats,scene}=e;
  const spell=(id:number)=>stats.combat.spells[id]?.name??"Spell "+id;
  for(const b of stats.bosses){
    const entry=bossEntry(e,b.id),u=stats.combat.units[b.id];
    if(!entry||!u)continue;
    const subject={kind:"boss" as const,entry};
    for(const c of u.casts)add(b.name+" · Cast",{trigger:{kind:"cast",spell:c.spell,subject},title:spell(c.spell)});
    for(const c of u.channels??[])add(b.name+" · Channel",{trigger:{kind:"channel",spell:c.spell,subject},title:spell(c.spell)});
  }
  for(const a of stats.actors){
    for(const effect of stats.combat.units[a.id]?.auras??[])if(effect.harmful)
      add("Raid debuff",{trigger:{kind:"debuff",subject:{kind:"raid"},spell:effect.spell},title:spell(effect.spell)});
  }
  for(const m of e.raid.engagements??[]){
    if(m.fight!==scene.fight||m.boss)continue;
    const entry=scene.units.find(u=>u.type==="NPC"&&u.id===m.id&&u.instance===m.instance)?.entry;
    if(entry)add("Add lifetime",{trigger:{kind:"add",entry},title:m.name});
  }
  return result;
}

export type Scope="all"|"target"|"source";
export type Measure=Metric|"events";
export type Slice={index:number;window:Window;range:Interval;inclusive:boolean;first?:number;last?:number;members?:number};
type Slices={slices:Slice[];open:number;skipped?:number;reason?:string;recorded?:boolean;unpaired?:number};
export function mechanicSlices(timing:Timing,rule:Rule,range:Interval):Slices{
  const evidence=resolveTiming(rule,timing);
  const slices:Slice[]=[];
  for(const [index,window] of evidence.windows.entries()){
    const start=Math.max(window.start,range[0]),end=Math.min(window.end,range[1]);
    const inclusive=activeWindow([window],end,timing.scene.duration);
    if(start>end||start===end&&!inclusive)continue;
    slices.push({index,window,range:[start,end],inclusive});
  }
  return {slices,open:slices.filter(r=>r.window.open).length,skipped:evidence.skipped,
    reason:evidence.reason??(!slices.length?"No occurrences in this selection":undefined)};
}

// Named phases follow plan visibility. When reviewing the underlying
// mechanic directly, retain log order even at an identical millisecond.
export function recordedSlices(ledger:AuraLedger,topic:Topic,timing:Timing,range:Interval,casts:()=>CastReview,estimate=false):Slices{
  const {trigger:t}=topic.rule;
  if(topic.track||t.kind!=="debuff"&&t.kind!=="cast"&&t.kind!=="channel")return mechanicSlices(timing,topic.rule,range);
  const {data,order}=ledger;
  const slices:Slice[]=[];
  let open=0,skipped=0,unpaired=0,index=0;
  function add(window:Window,first:number,last:number,confirmed?:number){
    const n=index++;
    const start=Math.max(window.start,range[0]);
    let end=Math.min(window.end,range[1]);
    if(start>end)return;
    if(window.open){
      const observed=confirmed===undefined?undefined:data.events[confirmed].timestamp-data.start;
      if(observed===undefined||observed<=end)open++;
      if(!estimate){
        if(confirmed===undefined||observed===undefined)return;
        end=Math.min(end,observed);last=confirmed;
        if(start>end||last<first)return;
      }
    }
    slices.push({window,index:n,range:[start,end],inclusive:true,first,last});
  }
  if(t.kind==="debuff"){
    const effect=ledger.effects.get(effectKey(t.spell,true));
    unpaired=effect?.unpaired.filter(item=>ledger.players.has(item.target)&&
      data.events[item.index].timestamp>=data.start+range[0]&&data.events[item.index].timestamp<=data.start+range[1]).length??0;
    for(const run of effect?.runs??[]){
      if(!ledger.players.has(run.target))continue;
      const a=run.aura;
      const [id,n]=run.source.split("/").map(Number);
      const caster=id?(timing.stats.combat.names[id]??"Actor "+id)+" #"+n:"Unknown caster";
      add({start:a.start,end:Math.min(data.duration,a.end),actor:run.target,open:a.last==="unknown",
        note:caster+" · "+(a.first==="apply"?"Applied":"First observed")+" · "+a.last},run.first+1,run.last,run.changes.at(-1));
    }
  }else if(t.subject.kind==="boss"){
    const entry=t.subject.entry;
    for(const attempt of casts().attempts){
      if(attempt.spell!==t.spell)continue;
      const channel=t.kind==="channel";
      const start=channel?attempt.release:attempt.start;
      const stage=channel?attempt.channel:attempt.windup;
      if(!stage||!start)continue;
      const actor=ledger.resolve(start.sourceID??0,start.sourceInstance);
      if(!actor||bossEntry(timing,actor)!==entry)continue;
      const final=channel?attempt.interrupt??attempt.boundary:attempt.release??attempt.interrupt??attempt.boundary;
      if(!final||stage.outcome==="unknown"){
        if(stage.end>=range[0]&&stage.start<=range[1])skipped++;
        continue;
      }
      const who=stage.by&&timing.stats.combat.names[stage.by];
      const note=stage.outcome==="interrupt"?"Interrupted"+(who?" by "+who:""):stage.outcome==="cast"?"Released":stage.outcome==="death"?"Death":"Aura removed";
      add({start:stage.start,end:stage.end,actor,note},order.get(start)!,order.get(final)!);
    }
  }
  slices.sort((a,b)=>a.first!-b.first!);
  return {slices,open,skipped,unpaired,recorded:true,
    reason:!slices.length&&!open?"No confirmed intervals in this period":undefined};
}

// The plan clock uses [start,end), except at a visible final frame.
// Manual selections include both endpoints. Keep the two rules separate.
export function activeTime(slices:Slice[]){
  let end=-Infinity,duration=0;
  for(const {range:[a,b]} of slices){
    duration+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);
  }
  return duration;
}
// A raid total belongs to the entire interval, not to whichever player
// happened to be first in the log. Keep touching intervals distinct,
// unless the combat records themselves overlap within that millisecond.
export function sharedIntervals(slices:Slice[]){
  const bands:Slice[]=[];
  for(const s of slices){
    const prev=bands.at(-1);
    const overlap=prev&&(s.range[0]<prev.range[1]||s.range[0]===prev.range[1]&&
      (prev.inclusive&&s.first===undefined||s.first!==undefined&&prev.last!==undefined&&s.first<=prev.last));
    if(!overlap){
      bands.push({...s,index:bands.length,window:{...s.window},members:1});
      continue;
    }
    prev.members!++;
    prev.window.actor=undefined;
    prev.window.note=undefined;
    prev.window.open||=s.window.open;
    prev.window.clippedEnd||=s.window.clippedEnd;
    prev.window.end=Math.max(prev.window.end,s.window.end);
    if(s.range[1]>prev.range[1]){
      prev.range=[prev.range[0],s.range[1]];prev.inclusive=s.inclusive;
    }else if(s.range[1]===prev.range[1])prev.inclusive||=s.inclusive;
    if(prev.last!==undefined&&s.last!==undefined)prev.last=Math.max(prev.last,s.last);
  }
  return bands;
}
type Entry={e:RecordEvent;value:number;index:number;ordinal:number};
type Series={items:Entry[];prefix:number[]};
function bounds(series:Series,t:number,after:boolean,record=false){
  let lo=0,hi=series.items.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1,at=record?series.items[mid].ordinal:series.items[mid].e.timestamp;
    if(at<t||after&&at===t)lo=mid+1;else hi=mid;
  }
  return lo;
}

// Input is the ordered subset the player was already inspecting. Each
// event is indexed once. Overlap changes occurrence counts but never
// duplicates a raid contribution or drops simultaneous records.
export function occurrences(ledger:Pick<AuraLedger,"data"|"order">,source:readonly RecordEvent[],slices:Slice[],scope:Scope,measure:Measure){
  const {data,order}=ledger;
  const series=new Map<number,Series>(),empty:Series={items:[],prefix:[0]};
  const entries:Entry[]=[];
  for(const e of source){
    let value=measure==="events"?1:0;
    if(measure!=="events")credit(data,e,(metric,_,n)=>{if(metric===measure)value=n;});
    if(!value)continue;
    const id=scope==="all"?0:participant(e,scope)[0];
    let row=series.get(id);
    if(!row)series.set(id,row={items:[],prefix:[0]});
    const ordinal=order.get(e);
    if(ordinal===undefined||ordinal<=(entries.at(-1)?.ordinal??-1))throw Error("Mechanic events must belong to this pull in order");
    const item={e,value,index:entries.length,ordinal};
    row.items.push(item);entries.push(item);
    row.prefix.push(row.prefix.at(-1)!+value);
  }
  const picked=new Uint8Array(entries.length),through=new Map<number,number>();
  const rows=slices.map(slice=>{
    const id=scope==="all"?0:slice.window.actor;
    const row=id===undefined?empty:series.get(id)??empty;
    const a=Math.max(bounds(row,data.start+slice.range[0],false),slice.first===undefined?0:bounds(row,slice.first,false,true));
    const b=Math.max(a,Math.min(bounds(row,data.start+slice.range[1],slice.inclusive),slice.last===undefined?Infinity:bounds(row,slice.last,true,true)));
    const prev=id===undefined?0:through.get(id)??0;
    for(let i=Math.max(prev,a);i<b;i++)picked[row.items[i].index]=1;
    if(id!==undefined)through.set(id,Math.max(prev,b));
    return {...slice,count:b-a,total:row.prefix[b]-row.prefix[a],events:()=>row.items.slice(a,b).map(it=>it.e)};
  });
  const events:RecordEvent[]=[];
  let total=0;
  for(const item of entries)if(picked[item.index]){
    total+=item.value;events.push(item.e);
  }
  return {events,rows,total,duration:activeTime(slices)};
}
