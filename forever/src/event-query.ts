import {effectKey,type AuraLedger,type AuraRun} from "./aura-ledger.ts";
import {schoolName,outcome} from "./incoming.ts";
import {credit,participant,type Contribution,type Evidence,type Metric,type RecordEvent} from "./evidence.ts";

export type AuraCondition={kind:"aura";spell:number;harmful:boolean;side:"source"|"target";
  status:"active"|"absent"|"unknown";minimum:number;caster:string};
export const rules={
  external:"Other players or their pets",self:"Self or own pet",player:"Player target",
  source:"Player source",pet:"Pet source",amount:"Amount at least",excess:"Overhealing",
  lethal:"Overkill",absorbed:"Damage partly or fully absorbed",blocked:"Damage blocked",resisted:"Amount resisted",
  school:"Damage school",outcome:"Damage outcome"
};
export type RuleCondition={kind:"rule";test:keyof typeof rules;minimum:number;match?:string};
export type Condition=AuraCondition|RuleCondition;
export type Query={join:"all"|"any";conditions:Condition[]};

// Include a whole timestamp batch when following the playback clock. A
// filtered result may start long after the playhead, or contain no hits.
export function lastEventIndex(events:readonly RecordEvent[],timestamp:number){
  let lo=0,hi=events.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(events[mid].timestamp<=timestamp)lo=mid+1;else hi=mid;
  }
  return lo-1;
}

function matchesRule(data:Evidence,c:RuleCondition,e:RecordEvent){
  const [src]=participant(e,"source"),[dst]=participant(e,"target");
  const owner=data.owners[src]??src;
  switch(c.test){
    case "external":return !!data.players[owner]&&!!data.players[dst]&&owner!==dst;
    case "self":return !!data.players[dst]&&dst===owner;
    case "player":return !!data.players[dst];
    case "source":return !!data.players[src];
    case "pet":return !!data.owners[src];
    case "amount":return typeof e.amount==="number"&&e.amount>=c.minimum;
    case "excess":return e.type==="heal"&&(e.overheal??0)>0;
    case "lethal":return e.type==="damage"&&(e.overkill??0)>0;
    case "absorbed":return e.type==="damage"&&(e.absorbed??0)>0;
    case "blocked":return e.type==="damage"&&(e.blocked??0)>0;
    case "resisted":return e.type==="damage"&&(e.resisted??0)>0;
    case "school":return e.type==="damage"&&schoolName(data,e)===c.match;
    case "outcome":return e.type==="damage"&&outcome(e)===c.match;
  }
}

// Coverage immediately BEFORE an event. A real application becomes visible
// on the next record, even if both are stamped at the same millisecond.
// Do not look ahead for a stack, count a second caster as a second hit or
// turn a missing start/end into positive evidence of inactivity.
function auraTest(ledger:AuraLedger,c:AuraCondition){
  const effect=ledger.effects.get(effectKey(c.spell,c.harmful));
  if(!effect)throw Error("Aura is not recorded on this pull");
  const byUnit=new Map<number,AuraRun[]>();
  const partial=new Map<number,{start:number;end:number}[]>();
  const edges=new Map<number,Map<string,number>>();
  const boundaries:{index:number;target:number;source?:string;missing?:boolean}[]=[];
  for(const run of effect.runs){
    if(c.caster&&c.caster!==run.source)continue;
    const {target,source}=run;
    let list=byUnit.get(target);
    if(!list)byUnit.set(target,list=[]);
    list.push(run);
    if(run.aura.first!=="apply")boundaries.push({index:run.first,target,source,missing:true});
    boundaries.push({index:run.last,target,source});
  }
  for(const {target,source,index} of effect.unpaired)if(!c.caster||c.caster===source)
    boundaries.push({index,target,source,missing:true});
  if(boundaries.some(b=>b.missing)){
    ledger.data.events.forEach((e,index)=>{
      if(!e.isFeign&&(e.type==="death"||e.type==="instakill"||e.type==="resurrect"))
        boundaries.push({index,target:ledger.resolveAura(e.targetID??0,e.targetInstance)});
    });
    for(const {index,target,source,missing} of boundaries.sort((a,b)=>a.index-b.index)){
      let units=edges.get(target);
      if(!units)edges.set(target,units=new Map());
      if(missing){
        const start=Math.max(units.get("")??-1,units.get(source!)??-1)+1;
        let gaps=partial.get(target);
        if(!gaps)partial.set(target,gaps=[]);
        gaps.push({start,end:index});
      }
      units.set(source??"",index);
    }
  }
  return (e:RecordEvent,index:number)=>{
    const [actor,n]=participant(e,c.side);
    if(actor<=0)return false;
    const id=ledger.resolveAura(actor,n);
    let known=false,uncertain=false;
    for(const run of byUnit.get(id)??[]){
      if(run.first>=index)break;
      if(index>run.last)continue;
      if(run.aura.last==="unknown"&&run.changes.at(-1)!<index){uncertain=true;continue;}
      const step=run.changes.findLastIndex(i=>i<index);
      if(run.aura.changes[step][1]>=c.minimum){known=true;break;}
    }
    if(known)return c.status==="active";
    if(!uncertain)uncertain=!!partial.get(id)?.some(r=>r.start<=index&&r.end>=index);
    return uncertain?c.status==="unknown":c.status==="absent";
  };
}

// A match mask is scoped to the pull and independent of the visible time
// range. Search edits, timeline drags and back navigation only read it.
export function compileQuery(ledger:AuraLedger,query:Query){
  const tests=query.conditions.map(c=>c.kind==="aura"?auraTest(ledger,c):(e:RecordEvent)=>matchesRule(ledger.data,c,e));
  const mask=new Uint8Array(ledger.data.events.length);
  const any=query.join==="any";
  ledger.data.events.forEach((e,i)=>{
    for(const test of tests)if(test(e,i)===any){mask[i]=Number(any);return;}
    mask[i]=Number(!any||!tests.length);
  });
  return (e:RecordEvent)=>{
    const i=ledger.order.get(e);
    if(i===undefined)throw Error("Result does not belong to this pull");
    return !!mask[i];
  };
}

// Preserve the exact records instead of repeating the broader meter query.
// A shield can contribute to two different metrics, never twice to one.
export function resultTotals(data:Evidence,events:RecordEvent[]){
  const groups=new Map<Metric,{rows:Contribution[];total:number}>();
  for(const event of events)credit(data,event,(metric,actor,value)=>{
    let group=groups.get(metric);
    if(!group)groups.set(metric,group={rows:[],total:0});
    group.rows.push({event,actor,value});group.total+=value;
  });
  return groups;
}
