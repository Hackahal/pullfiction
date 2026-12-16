import {ability,type Evidence,type RecordEvent} from "./evidence.ts";
import type {Interval} from "./hud-raid.ts";

export type ItemUses=Record<number,[item:number,category:number,subclass:number][]>;
export const categories={flask:"Flask",food:"Food & drink",elixir:"Elixir",potion:"Potion",other:"Other"};
export type Category=keyof typeof categories;
export type Link={category:Category;items:number[];indirect?:boolean};
export type Catalog=Record<number,Link>;

// A triggered food aura is evidence of preparation, never a second item use.
export function itemCatalog(uses:ItemUses,targets:Record<number,{trigger?:number}[]>={}):Catalog{
  const catalog:Catalog={};
  for(const [key,items] of Object.entries(uses)){
    const id=Number(key);
    const types=new Set(items.filter(r=>r[1]===0).map(r=>r[2]));
    const category=types.has(3)?"flask":types.has(5)?"food":types.has(2)?"elixir":types.has(1)?"potion":"other";
    catalog[id]={category,items:items.map(r=>r[0])};
  }
  for(const [key,items] of Object.entries(uses)){
    const food=items.filter(r=>r[1]===0&&r[2]===5);
    if(!food.length)continue;
    for(const {trigger} of targets[Number(key)]??[]){
      if(!trigger||catalog[trigger]&&!catalog[trigger].indirect)continue;
      const link=catalog[trigger]??={category:"food",items:[],indirect:true};
      for(const [id] of food)if(!link.items.includes(id))link.items.push(id);
    }
  }
  return catalog;
}

export type SnapshotBuff={spell:number;stacks?:number;source?:number};
export function snapshotBuffs(e:RecordEvent){
  if(e.type!=="combatantinfo"||!Array.isArray(e.auras))return;
  const buffs:SnapshotBuff[]=[];
  for(const a of e.auras){
    if(!Number.isSafeInteger(a?.ability)||a.ability<=0)continue;
    buffs.push({spell:a.ability,stacks:Number.isSafeInteger(a.stacks)?a.stacks:undefined,
      source:Number.isSafeInteger(a.source)?a.source:undefined});
  }
  return buffs;
}
type EvidenceRow={event:RecordEvent;at:number};
export type Use=EvidenceRow&{spell:number};
export type Prep=EvidenceRow&{buffs:SnapshotBuff[]};
export type Supplies={id:number;snapshots:Prep[];casts:Use[]};

export function pullSupplies(data:Evidence,players:number[],catalog:Catalog){
  const byPlayer=new Map<number,Supplies>();
  for(const id of players)byPlayer.set(id,{id,snapshots:[],casts:[]});
  for(const event of data.events){
    const row=byPlayer.get(event.sourceID??0);
    if(!row)continue;
    const at=event.timestamp-data.start;
    if(event.type==="cast"){
      const spell=ability(event),link=catalog[spell];
      if(link&&!link.indirect)row.casts.push({event,at,spell});
    }else if(event.type==="combatantinfo"){
      const buffs=snapshotBuffs(event);
      if(buffs)row.snapshots.push({event,at,buffs});
    }
  }
  return Array.from(byPlayer.values());
}

// This view shows the whole pull (or explicit time selection), independent
// of the playback head. Keep snapshot times separate from that interval.
export function supplyView(rows:Supplies[],catalog:Catalog,span:Interval,category?:Category,spell?:number){
  const matches=(id:number)=>catalog[id]&&(!category||catalog[id].category===category)&&(!spell||spell===id);
  return rows.map(({id,snapshots,casts})=>{
    const snapshot=snapshots[0];
    const buffs=snapshot?.buffs.filter(b=>matches(b.spell));
    const uses=casts.filter(c=>c.at>=span[0]&&c.at<=span[1]&&matches(c.spell));
    return {id,snapshots,buffs,uses};
  });
}
