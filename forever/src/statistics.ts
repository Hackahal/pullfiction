import {ability,credit,participant,type Contribution,type Evidence,type Metric,type RecordEvent} from "./evidence.ts";
import {outcome,schoolName} from "./incoming.ts";
import type {Interval} from "./hud-raid.ts";

export type Pivot="player"|"spell"|"source"|"target"|"outcome"|"school";
export type PetMode="included"|"excluded"|"only";
export type Slice={pivot:Pivot;key:string};
export type StatsSeed={metric:Metric;range?:Interval;filters?:Slice[];pets?:PetMode;pivot?:Pivot};
export type Statistic={key:string;rows:Contribution[];total:number;critical:number;zero:number;petTotal:number};
export function axes(metric:Metric):Pivot[]{
  const list:Pivot[]=metric==="taken"?["player","spell","source","target"]:["player","spell","target","source"];
  if(metric==="taken"||metric==="damage")list.push("outcome","school");
  if(metric==="healing"||metric==="overheal")list.push("outcome");
  return list;
}
export function dimension(data:Evidence,row:Contribution,pivot:Pivot){
  switch(pivot){
    case "player":return String(row.actor);
    case "spell":return String(ability(row.event));
    case "school":return schoolName(data,row.event);
    case "outcome":return row.event.type==="absorbed"?"Shield":outcome(row.event);
    default:return participant(row.event,pivot).join("/");
  }
}
export function statisticRate(metric:Metric,value:number,range:Interval){
  const length=range[1]-range[0];
  return length>0?value*(metric==="casts"?60000:1000)/length:undefined;
}
// Reuse the meter's exact ownership and credit rules. Only explicit zeros
// are eligible as attempts. A missing amount is not a recorded miss.
export function statistics(data:Evidence,metric:Metric,span:Interval,pivot:Pivot,pets:PetMode,filters:Slice[]){
  const groups=new Map<string,Statistic>(),all:Contribution[]=[];
  const opts={includeZero:true,petRecipients:metric==="taken"&&pets!=="excluded"};
  let total=0,petTotal=0;
  const from=data.start+span[0],to=data.start+span[1];
  for(const event of data.events){
    if(event.timestamp<from)continue;
    if(event.timestamp>to)break;
    const pet=data.owners[(metric==="taken"?event.targetID:event.sourceID)??0];
    if(pets==="only"&&!pet||pets==="excluded"&&pet)continue;
    credit(data,event,(kind,actor,value)=>{
      if(metric!==kind)return;
      const row={event,actor,value};
      for(const f of filters)if(dimension(data,row,f.pivot)!==f.key)return;
      const key=dimension(data,row,pivot);
      let g=groups.get(key);
      if(!g)groups.set(key,g={key,total:0,critical:0,zero:0,petTotal:0,rows:[]});
      g.rows.push(row);all.push(row);
      total+=value;g.total+=value;
      if(pet){petTotal+=value;g.petTotal+=value;}
      if(!value)g.zero++;
      if((event.type==="damage"||event.type==="heal")&&outcome(event).startsWith("Critical"))g.critical++;
    },opts);
  }
  return {total,petTotal,rows:all,groups:[...groups.values()]};
}

export type OwnedUnit={id:number;instance:number;owner:number;events:RecordEvent[];summons:RecordEvent[];
  damage:number;healing:number;casts:number};
// A summon can target the same report instance repeatedly. Retain the
// individual records and never infer uptime from first and last activity.
export function ownedUnits(data:Evidence,[start,end]:Interval){
  const units=new Map<string,OwnedUnit>();
  for(const event of data.events){
    if(event.timestamp<data.start+start)continue;
    if(event.timestamp>data.start+end)break;
    const unit=(side:"source"|"target")=>{
      const [id,instance]=participant(event,side),owner=data.owners[id];
      if(!owner)return;
      const key=id+"/"+instance;
      let u=units.get(key);
      if(!u)units.set(key,u={id,instance,owner,events:[],summons:[],damage:0,healing:0,casts:0});
      return u;
    };
    const source=unit("source"),target=unit("target");
    if(source){
      source.events.push(event);
      credit(data,event,(kind,actor,value)=>{
        if(source.owner===actor&&(kind==="damage"||kind==="healing"||kind==="casts"))source[kind]+=value;
      });
    }
    if(target&&target!==source)target.events.push(event);
    if(target&&event.type==="summon")target.summons.push(event);
  }
  return [...units.values()];
}
