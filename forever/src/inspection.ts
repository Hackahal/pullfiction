import type {RecordEvent} from "./evidence.ts";
import type {RosterEntry} from "./roster.ts";
import type {Chapter} from "./raid.ts";

export type Equipment={id:number;quality?:number;itemLevel?:number;permanentEnchant?:number;temporaryEnchant?:number;bonusIDs?:number[]};
export type TalentPick={id:number;nodeID:number;rank:number};
export type Snapshot={timestamp:number;fight?:number;sourceID:number;gear?:Equipment[];talentTree?:TalentPick[]};
export type ItemSetInfo={name:string;items:number[];bonuses:[number,string][]};
export type EquipmentInfo={icon?:number;name?:string;set?:ItemSetInfo;effects?:string[]};
export type TalentInfo=EquipmentInfo&{spell:number;node:number;tree:string;max:number;description?:string};
export type TalentPosition={x:number;y:number;links:{to:number;type:number}[]};
export type TalentBranch={name:string;icon?:number;entries:(TalentInfo&TalentPosition&{id:number})[]};
export type Identity=Pick<RosterEntry,"raceSource"|"sexSource"|"sex"|"conflict">&{raceName?:string};
export type Inspection={
  branches?:Record<string,TalentBranch[]>;
  consumables?:import("./consumables.ts").Catalog;
  recoveryKey?:string;
  history:Record<number,Snapshot[]>;identity:Record<number,Identity>;
  gear:Record<number,EquipmentInfo>;enchants:Record<number,string>;talents:Record<number,TalentInfo>;
};
export type Cooldown={categoryMs:number;recoveryMs:number;category?:number;chargeCategory?:number;auraSpellID?:number;lockout?:number};
export type PowerSample=[time:number,type:number,amount:number,max:number];
export type ResourceRow={time:number;type:number;change?:number;waste?:number;cost?:number;event:RecordEvent};
export const resourceNames:Record<number,string>={0:"Mana",1:"Rage",2:"Focus",3:"Energy",4:"Combo points"};
export const resourceName=(type:number)=>resourceNames[type]??"Resource "+type;
export const equipmentSlots=["Head","Neck","Shoulders","Shirt","Chest","Waist","Legs","Feet","Wrists","Hands",
  "Finger 1","Finger 2","Trinket 1","Trinket 2","Back","Main hand","Off hand","Ranged","Tabard"];
export const slotOrder=[0,1,2,14,4,8,9,5,6,7,10,11,12,13,15,16,17,3,18];

const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==="object"&&!Array.isArray(o);
const number=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
export function snapshotIndex(events:unknown[]){
  const map=new Map<number,Snapshot[]>();
  for(const e of events){
    if(!object(e)||e.type!=="combatantinfo"||e.fake||e.isFake||!number(e.timestamp)||!number(e.sourceID))continue;
    const rows=map.get(e.sourceID)??[];
    rows.push({sourceID:e.sourceID,timestamp:e.timestamp,fight:number(e.fight)?e.fight:undefined,
      gear:Array.isArray(e.gear)?e.gear:undefined,talentTree:Array.isArray(e.talentTree)?e.talentTree:undefined});
    map.set(e.sourceID,rows);
  }
  for(const rows of map.values())rows.sort((a,b)=>a.timestamp-b.timestamp);
  return map;
}

// One prior observation per field. Never borrow another pull's future outfit.
export function snapshots(rows:Snapshot[],chapter:Pick<Chapter,"id"|"start"|"duration">){
  const before=rows.filter(s=>s.timestamp<chapter.start);
  const last=[before.findLast(s=>s.gear),before.findLast(s=>s.talentTree)];
  return rows.filter(s=>last.includes(s)||s.timestamp>=chapter.start&&s.timestamp<=chapter.start+chapter.duration&&
    (s.fight==null||s.fight===chapter.id));
}

export function powerRecords(events:RecordEvent[],start:number,players:Set<number>,ledgerFor?:number){
  const samples:Record<number,PowerSample[]>={},ledger:ResourceRow[]=[],conflicts:ResourceRow[]=[];
  for(const event of events){
    const t=event.timestamp-start;
    function observe(id:number|undefined,data:unknown){
      if(!id||!players.has(id)||!object(data)||!Array.isArray(data.classResources))return;
      for(const r of data.classResources){
        if(!object(r)||!number(r.type))continue;
        if(number(r.amount)&&number(r.max)&&r.max>0&&r.amount>=0&&r.amount<=r.max){
          (samples[id]??=[]).push([t,r.type,r.amount,r.max]);
        }else if(id===ledgerFor)conflicts.push({time:t,type:r.type,event});
        if(id===ledgerFor&&number(r.cost)&&r.cost!==0)
          ledger.push({time:t,type:r.type,cost:r.cost,event});
      }
    }
    // A nested sample supersedes a flattened copy describing the same side.
    observe(event.sourceID,event.sourceResources??(event.resourceActor===1?event:undefined));
    observe(event.targetID,event.targetResources??(event.resourceActor===2?event:undefined));
    if(ledgerFor&&event.type==="resourcechange"&&event.targetID===ledgerFor&&number(event.resourceChangeType)&&number(event.resourceChange))
      ledger.push({time:t,type:event.resourceChangeType,change:event.resourceChange,waste:number(event.waste)?event.waste:undefined,event});
  }
  return {samples,ledger,conflicts};
}

export function powerAt(series:PowerSample[],time:number){
  let lo=0,hi=series.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(series[mid][0]<=time)lo=mid+1;else hi=mid;}
  for(let i=lo-1;i>=0&&series[i][0]===series[lo-1][0];i--){
    if(series[i][1]>=0&&series[i][1]!==4)return series[i];
  }
}
