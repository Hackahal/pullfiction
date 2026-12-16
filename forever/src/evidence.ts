import type {Chapter} from "./raid.ts";

export const metrics={
  damage:"Damage done",taken:"Damage taken",healing:"Healing done",shields:"Absorbs",
  overheal:"Overhealing",casts:"Casts",interrupts:"Interrupts",dispels:"Dispels",
};
export type Metric=keyof typeof metrics;
type Sample={classResources?:{amount:number;max:number;type:number;cost?:number}[];hitPoints?:number;maxHitPoints?:number;x?:number;y?:number};
export type RecordEvent=Record<string,unknown>&Sample&{
  timestamp:number;type:string;sourceID?:number;sourceInstance?:number;targetID?:number;targetInstance?:number;
  abilityGameID?:number;extraAbilityGameID?:number;ability?:{guid?:number};
  killerID?:number;killerInstance?:number;killingAbilityGameID?:number;
  amount?:number;overkill?:number;overheal?:number;absorbed?:number;stack?:number;
  hitType?:number;unmitigatedAmount?:number;mitigated?:number;resisted?:number;blocked?:number;
  sourceResources?:Sample;targetResources?:Sample;resourceActor?:number;
};
export type Evidence={fight:number;start:number;duration:number;events:RecordEvent[];schools?:Record<number,number>;inspection?:import("./inspection.ts").Inspection;
  owners:Record<number,number>;players:Record<number,true>};
type Pull=Pick<Chapter,"id"|"start"|"duration">;
const row=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const integer=(n:unknown):n is number=>Number.isSafeInteger(n);

export function pullEvidence(raw:unknown,{id,start,duration}:Pull):Evidence{
  if(!row(raw)||!Array.isArray(raw.events)||!Array.isArray(raw.actors))throw Error("Missing combat records");
  const events:RecordEvent[]=[],owners:Evidence["owners"]={},players:Evidence["players"]={};
  for(const a of raw.actors){
    if(!row(a)||!integer(a.id)||a.id<1)continue;
    if(a.type==="Player")players[a.id]=true;
    if(a.type==="Pet"&&integer(a.petOwner))owners[a.id]=a.petOwner;
  }
  let ordered=true;
  for(const e of raw.events){
    if(!row(e)||e.fake||e.isFake||(e.fight!=null&&e.fight!==id)||typeof e.type!=="string"||
      !integer(e.timestamp)||e.timestamp<start||e.timestamp>start+duration)continue;
    if(events.length&&events[events.length-1].timestamp>e.timestamp)ordered=false;
    events.push((e.feign===true?{...e,isFeign:true}:e) as RecordEvent);
  }
  if(!ordered)events.sort((a,b)=>a.timestamp-b.timestamp);
  const result:Evidence={fight:id,start,duration,events,owners,players};
  if(Array.isArray(raw.abilities)){
    const masks=new Map<number,number>();
    for(const a of raw.abilities){
      if(!row(a)||!integer(a.gameID)||a.gameID<=0)continue;
      const mask=typeof a.type==="string"&&/^\d+$/.test(a.type)?Number(a.type):a.type;
      if(!integer(mask)||mask<1||mask>127)continue;
      // Conflicting classifications are not evidence of a multi-school attack.
      masks.set(a.gameID,(masks.get(a.gameID)??mask)===mask?mask:0);
    }
    const schools:Record<number,number>={};
    for(const e of events)if(e.type==="damage"){
      const spell=ability(e),mask=masks.get(spell);
      if(mask)schools[spell]=mask;
    }
    if(Object.keys(schools).length)result.schools=schools;
  }
  return result;
}

export const ability=(e:RecordEvent)=>e.abilityGameID||e.ability?.guid||e.killingAbilityGameID||0;
export function participant(e:RecordEvent,side:"source"|"target"):[number,number]{
  if(side==="target")return [e.targetID??0,e.targetInstance||1];
  if(e.type==="death"&&e.killerID)return [e.killerID,e.killerInstance||1];
  return [e.sourceID??0,e.sourceInstance||1];
}

// Meter indices and their drilldowns must credit exactly the same event, even
// when the source belongs to a player or one hit has a separate shield record.
export function credit(data:Evidence,e:RecordEvent,add:(metric:Metric,actor:number,value:number)=>void,
  options?:{includeZero?:boolean;petRecipients?:boolean}){
  const src=integer(e.sourceID)?e.sourceID:0,dst=integer(e.targetID)?e.targetID:0;
  const owner=data.owners[src]??src;
  const n=integer(e.amount)&&e.amount>0?e.amount:0;
  const amount=n>0||options?.includeZero&&e.amount===0;
  const recipient=options?.petRecipients?data.owners[dst]??dst:dst;
  if(e.type==="damage"&&data.players[recipient]&&amount)add("taken",recipient,n);
  if(!data.players[owner])return;
  switch(e.type){
    case "damage":if(amount&&dst>0&&!data.players[dst]&&src!==dst)add("damage",owner,n);break;
    case "absorbed":if(n){add("shields",owner,n);add("healing",owner,n);}break;
    case "heal":
      if(amount)add("healing",owner,n);
      if(integer(e.overheal)&&e.overheal>0)add("overheal",owner,e.overheal);
      break;
    case "cast":add("casts",owner,1);break;
    case "dispel":add("dispels",owner,1);break;
    case "interrupt":add("interrupts",owner,1);break;
  }
}

export type Contribution={event:RecordEvent;actor:number;value:number};
export function contributions(data:Evidence,metric:Metric,[start,end]:readonly [number,number],id?:number){
  const rows:Contribution[]=[];
  for(const event of data.events){
    if(event.timestamp<data.start+start)continue;
    if(event.timestamp>data.start+end)break;
    credit(data,event,(key,actor,value)=>{
      if(metric===key&&(!id||actor===id))rows.push({event,actor,value});
    });
  }
  return rows;
}
export function breakdown(rows:Contribution[],key:(r:Contribution)=>string){
  const groups=new Map<string,{rows:Contribution[];value:number}>();
  for(const r of rows){
    const k=key(r);
    let g=groups.get(k);
    if(!g)groups.set(k,g={rows:[],value:0});
    g.rows.push(r);g.value+=r.value;
  }
  return [...groups.values()].sort((a,b)=>b.value-a.value);
}
export function leadUp(data:Evidence,id:number,death:number,seconds:number,lifeStart:number,all=false){
  const start=Math.max(0,lifeStart,death-seconds*1000);
  const rows:RecordEvent[]=[];
  for(const e of data.events){
    const t=e.timestamp-data.start;
    if(t<start)continue;
    if(t>death)break;
    if(e.isFeign)continue;
    if(all&&(e.sourceID===id||e.targetID===id)||e.targetID===id&&(
      ["damage","heal","absorbed","interrupt","dispel","death","instakill","resurrect"].includes(e.type)||
      e.type.includes("debuff")&&!(t===death&&e.type.startsWith("remove"))))rows.push(e);
  }
  return {start,rows,lethal:rows.find(e=>e.type==="death"&&e.targetID===id&&e.timestamp===death+data.start)
    ??rows.find(e=>e.type==="instakill"&&e.targetID===id&&e.timestamp===death+data.start)};
}
