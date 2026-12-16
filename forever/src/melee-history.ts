import {ability,participant,type Evidence,type RecordEvent} from "./evidence.ts";
import type {Hostile} from "./hud-hostiles.ts";
import type {Channel} from "./hud-channels.ts";
import type {Interval} from "./hud-raid.ts";

type Enemy=Pick<Hostile,"actor"|"instance"|"name">;
export type TargetSample={
  t:number;index:number;event:RecordEvent;key:string;ambiguous:boolean;
};
export type Change={from:TargetSample;to:TargetSample};
export type MeleeHistory=ReturnType<typeof meleeHistory>;

// IDs for the targeted and area effects observed in the Forever export.
// Track what was recorded against this instance, never fan out a raid cast.
const tauntSpells=new Set([355,6795,20560,1161,5209]);
export function tauntRecord(e:RecordEvent){
  return tauntSpells.has(ability(e))&&["cast","applydebuff","refreshdebuff","removedebuff","damage"].includes(e.type);
}
function same(e:RecordEvent,side:"source"|"target",u:Enemy){
  const [id,n]=participant(e,side);
  return id===u.actor&&n===u.instance;
}
// enemyNPCs can omit combatants. Retain the report identity even for actors
// without a model, and don't merge two actors that share a creature template.
export function meleeSources(data:Evidence,enemies:Hostile[],names:Record<number,string>){
  const listed=new Map(enemies.map(m=>[m.actor+"/"+m.instance,m]));
  const sources=new Map<string,Enemy>();
  for(const event of data.events){
    const melee=event.type==="damage"&&ability(event)===1;
    if(!melee&&!tauntRecord(event))continue;
    const [actor,instance]=participant(event,melee?"source":"target");
    const key=actor+"/"+instance;
    if(actor<=0||sources.has(key))continue;
    const listedUnit=listed.get(key);
    const name=listedUnit?.name??((names[actor]||"Unit")+" #"+instance+" · ID "+actor);
    sources.set(key,{actor,instance,name});
  }
  const rank=(k:string)=>listed.get(k)?.boss?0:listed.has(k)?1:2;
  return new Map([...sources].sort(([a,x],[b,y])=>rank(a)-rank(b)||x.name.localeCompare(y.name,"en",{numeric:true})));
}
export function meleeHistory(data:Evidence,enemy:Enemy){
  const swings:TargetSample[]=[],changes:Change[]=[],taunts:RecordEvent[]=[];
  let previous:TargetSample|undefined,group:TargetSample[]=[];
  // A single millisecond may contain multiple targets. Keep each result
  // inspectable, but don't infer their order or connect through that batch.
  function flush(){
    if(!group.length)return;
    const first=group[0];
    if(!first.key||group.some(s=>s.key!==first.key)){
      for(const s of group)s.ambiguous=true;
      previous=undefined;
    }else{
      if(previous&&previous.key!==first.key)changes.push({from:previous,to:first});
      previous=group.at(-1);
    }
    group=[];
  }
  for(const [index,event] of data.events.entries()){
    if((event.type==="death"||event.type==="instakill")&&!event.isFeign){
      if(same(event,"target",enemy)){flush();previous=undefined;}
    }
    if(event.type==="summon"&&same(event,"target",enemy)){flush();previous=undefined;}
    if(tauntRecord(event)&&same(event,"target",enemy))taunts.push(event);
    // A melee cast may also have a damage record. Only outcomes carry
    // this question's evidence, including zero and absorbed amounts.
    if(event.type!=="damage"||ability(event)!==1||!same(event,"source",enemy))continue;
    const t=event.timestamp-data.start;
    if(group.length&&group[0].t!==t)flush();
    const [target,n]=participant(event,"target");
    const s={t,event,index,key:target>0?target+"/"+n:"",ambiguous:false};
    group.push(s);swings.push(s);
  }
  flush();
  return {enemy,swings,changes,taunts,events:data.events};
}

export function through<T>(items:readonly T[],ms:number,time:(item:T)=>number){
  let lo=0,hi=items.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(time(items[mid])<=ms)lo=mid+1;else hi=mid;
  }
  return lo-1;
}
export function lastSwing(history:MeleeHistory,ms:number):TargetSample|undefined{
  return history.swings[through(history.swings,ms,s=>s.t)];
}
export function betweenSwings(history:MeleeHistory,change:Change){
  const {from,to}=change;
  // Use record order, even when a death and an application share a timestamp.
  return history.events.slice(from.index+1,to.index).filter(e=>
    tauntRecord(e)&&same(e,"target",history.enemy)||
    (e.type==="death"||e.type==="instakill")&&!e.isFeign&&participant(e,"target").join("/")===from.key);
}
export function targetChannel(data:Evidence,history:MeleeHistory,span:Interval,name:(e:RecordEvent)=>string):Channel{
  const {enemy}=history;
  const items=history.changes.filter(({to})=>to.t>=span[0]&&to.t<=span[1]).map(({from,to})=>({
    t:to.t,end:to.t,name:name(to.event),record:to.index,
    note:"Melee · previously "+name(from.event)+" · "+((to.t-from.t)/1000).toFixed(3)+"s between results"
  }));
  const key=["melee",data.fight,enemy.actor,enemy.instance,...span].join("/");
  const clock=(t:number)=>Math.floor(t/60000)+":"+String(Math.floor(t/1000)%60).padStart(2,"0");
  const period=span[0]===0&&span[1]===data.duration?"":span.map(clock).join("–");
  const exact=span.map(t=>clock(t)+"."+String(Math.floor(t)%1000).padStart(3,"0")).join("–");
  return {mode:"event",pull:data.fight,spell:1,marks:{key,title:period?"Targets · "+period:"Target changes",subtitle:enemy.name,
    description:"Melee target changes · "+enemy.name+" · "+(period?exact:"Full pull")+" · "+items.length+" observed",items}};
}
