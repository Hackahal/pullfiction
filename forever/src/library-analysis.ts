import {ability,credit,metrics,participant,type Metric,type Evidence,type RecordEvent} from "./evidence.ts";
import {outcome,schoolName} from "./incoming.ts";

export type Scope={from?:number;to?:number;noPets?:boolean;target?:number};
export type Query={exclude?:number;amount?:Metric;spell?:number;type?:string;search?:string;side?:string;unit?:number;other?:number;axis?:string;compare?:number};
export function interval(data:Evidence,q:Scope){
  const from=Math.max(0,Math.floor(q.from||0)),to=Math.min(data.duration,Math.floor(q.to??data.duration));
  if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)return [0,data.duration] as const;
  return [from,to] as const;
}
export function scoped(data:Evidence,q:Scope):Evidence{
  const [from,to]=interval(data,q);
  if(!from&&to===data.duration&&!q.noPets&&!q.target)return data;
  return {...data,start:data.start+from,duration:to-from,events:data.events.filter(e=>
    e.timestamp>=data.start+from&&e.timestamp<=data.start+to&&(!q.noPets||!data.owners[e.sourceID??0])&&
    (!q.target||e.targetID===q.target))};
}
export function queryString(q:Scope&Query){
  const params=new URLSearchParams();
  for(const key of ["from","to","noPets","target","exclude","amount","spell","type","search","side","unit","other","axis","compare"] as const){
    const value=q[key];if(value!=null&&value!==""&&value!==false)params.set(key,String(value));
  }
  return params.toString();
}
export function readScope(p:URLSearchParams):Scope&Query{
  const n=(k:string)=>p.has(k)&&Number.isSafeInteger(Number(p.get(k)))?Number(p.get(k)):undefined;
  const s=(k:string)=>p.get(k)?.slice(0,128)||undefined;
  const m=s("amount");
  return {from:n("from"),to:n("to"),noPets:p.get("noPets")==="true",target:n("target"),spell:n("spell"),exclude:n("exclude"),
    amount:m&&Object.hasOwn(metrics,m)?m as Metric:undefined,type:s("type"),search:s("search"),side:s("side"),
    unit:n("unit"),other:n("other"),axis:s("axis"),compare:n("compare")};
}
export type Hit={e:RecordEvent;value:number};
export function matching(data:Evidence,q:Query,actor:number,names:Record<number,string>,spells:Record<number,{name:string}>){
  const terms=q.search?.toLowerCase().trim().split(/\s+/),rows:Hit[]=[];
  for(const e of data.events){
    const id=ability(e);
    if(q.exclude===id||q.spell!=null&&q.spell!==id||q.type&&e.type!==q.type)continue;
    const source=participant(e,"source")[0],owner=data.owners[source]??source;
    if(q.unit&&source!==q.unit||q.other&&e.targetID!==q.other)continue;
    if(q.side==="friendly"&&!data.players[owner]||q.side==="hostile"&&(!source||data.players[owner]))continue;
    let value:number|undefined;
    if(q.amount){
      credit(data,e,(metric,unit,n)=>{if(q.amount===metric&&(!actor||actor===unit))value=n;});
      if(value==null)continue;
    }else{
      if(actor&&actor!==owner&&actor!==e.targetID)continue;
      value=1;
    }
    if(terms?.length){
      const what=[e.type,names[source],names[e.targetID??0],id,spells[id]?.name,spells[e.extraAbilityGameID??0]?.name,
        e.hitType!=null?outcome(e):"",schoolName(data,e)].join(" ").toLowerCase();
      if(!terms.every(t=>what.includes(t)))continue;
    }
    rows.push({e,value});
  }
  return rows;
}
export function pivot(data:Evidence,hits:Hit[],axis:string){
  const groups=new Map<string,{key:string;value:number;hits:Hit[]}>();
  for(const h of hits){
    const e=h.e,key=axis==="source"||axis==="target"?participant(e,axis).join("/"):
      axis==="school"?schoolName(data,e):axis==="result"?outcome(e):axis==="type"?e.type:String(ability(e));
    const g=groups.get(key)??{key,hits:[],value:0};g.value+=h.value;g.hits.push(h);groups.set(key,g);
  }
  return [...groups.values()].sort((a,b)=>b.value-a.value);
}
export function spellFacts(d:Evidence,hits:Hit[],actor:number,spell:number){
  const events=d.events.filter(e=>ability(e)===spell&&(!actor||(d.owners[e.sourceID??0]??e.sourceID)===actor));
  const casts=events.filter(e=>e.type==="cast").length;
  const periodic=hits.filter(h=>h.e.tick===true).length;
  const crit=hits.filter(h=>outcome(h.e).startsWith("Critical")).length;
  const outcomes=hits.filter(h=>h.e.hitType!=null).length;
  const missed=events.filter(e=>e.type==="damage"&&["Miss","Dodge","Parry","Immune","Full resist"].includes(outcome(e))).length;
  const total=hits.reduce((n,h)=>n+h.value,0);
  return {casts,periodic,crit,outcomes,missed,average:casts?total/casts:undefined};
}
export function phaseWindows(data:Evidence,transitions:unknown){
  if(!Array.isArray(transitions))return [];
  const valid=transitions.filter(t=>Number.isSafeInteger(t?.id)&&t.id>0&&Number.isFinite(t.startTime)
    &&t.startTime>=data.start&&t.startTime<data.start+data.duration).sort((a,b)=>a.startTime-b.startTime);
  const seen=new Map<number,number>();
  return valid.flatMap((t,i)=>{
    const from=Math.round(t.startTime-data.start),to=Math.round((valid[i+1]?.startTime??data.start+data.duration)-data.start);
    if(to<=from)return [];
    const n=(seen.get(t.id)??0)+1;seen.set(t.id,n);
    return [{label:"Phase "+t.id+(n>1?" · "+n:""),from,to:to===data.duration?to:to-1}];
  });
}
export function comparison(data:Evidence,id:number){
  const totals={damage:0,healing:0,taken:0,casts:0,deaths:0,interrupts:0,dispels:0,shields:0,overheal:0};
  const spells=new Map<number,number>(),deaths:number[]=[];
  for(const e of data.events){
    credit(data,e,(metric,who,n)=>{
      if(id&&who!==id)return;
      totals[metric]+=n;
      if(metric==="casts")spells.set(ability(e),(spells.get(ability(e))??0)+1);
    });
    if(e.type==="death"&&data.players[e.targetID??0]&&(!id||id===e.targetID)){totals.deaths++;deaths.push(e.timestamp-data.start);}
  }
  return {totals,spells,deaths};
}
export function aligned(a:Evidence,b:Evidence,spell?:number,occurrence=1){
  const start=(data:Evidence)=>spell?data.events.filter(e=>e.type==="cast"&&ability(e)===spell)[occurrence-1]?.timestamp:data.start;
  const left=start(a),right=start(b);
  if(left==null||right==null)return;
  const duration=Math.min(a.duration+a.start-left,b.duration+b.start-right);
  if(duration<=0)return;
  const clip=(data:Evidence,t:number)=>scoped(data,{from:t-data.start,to:t-data.start+duration});
  return {left:clip(a,left),right:clip(b,right),duration};
}
export function uptime(windows:{start:number;end:number}[],from:number,to:number){
  let covered=0,last=from;
  for(const w of windows.slice().sort((a,b)=>a.start-b.start)){
    const end=Math.min(w.end,to);
    covered+=Math.max(0,end-Math.max(w.start,last));last=Math.max(end,last);
  }
  return covered;
}
