import type {Listing} from "./library-wcl.mjs";

export type Visit={
  code:string;title:string;zone?:string;startTime?:number;
  fight?:number;boss?:string;
};
type Checkpoint={code:string;fight:number;boss:string;ms:number};
export function validCheckpoint(row:Partial<Checkpoint>|null):row is Checkpoint{
  return !!row&&typeof row.code==="string"&&/^[a-zA-Z0-9]{16}$/.test(row.code)
    &&Number.isSafeInteger(row.fight)&&row.fight!>0&&typeof row.boss==="string"&&row.boss.length>0&&row.boss.length<300
    &&Number.isSafeInteger(row.ms)&&row.ms!>=0;
}

// Keep only display metadata. Never store report bodies, combat events or
// navigation URLs. Rebuild links using the same report routes as search.
export function runHistory(account:number,storage?:Pick<Storage,"getItem"|"setItem"|"removeItem">){
  const key="forever.library.visits.v1."+account;
  let rows:Visit[]=[],last:Checkpoint|undefined;
  try{
    const saved=JSON.parse((storage??sessionStorage).getItem(key+".cursor")??"null");
    if(validCheckpoint(saved))last=saved;
  }catch{ /* Optional per-tab resume position. */ }
  try{
    const list:unknown=JSON.parse((storage??sessionStorage).getItem(key)??"[]");
    if(Array.isArray(list))rows=list.filter(r=>r&&typeof r.code==="string"&&/^[a-zA-Z0-9]{16}$/.test(r.code)
      &&typeof r.title==="string"&&(!r.fight||Number.isSafeInteger(r.fight)&&r.fight>0)
      &&(!r.boss||typeof r.boss==="string")&&(!r.zone||typeof r.zone==="string")
      &&(!r.startTime||Number.isFinite(r.startTime))).slice(0,12);
  }catch{ /* History is optional when storage is disabled. */ }
  return {
    entries:()=>rows,
    resume:()=>last,
    checkpoint(row:Checkpoint){
      if(!validCheckpoint(row))return;
      last=row;
      try{(storage??sessionStorage).setItem(key+".cursor",JSON.stringify(row));}catch{ /* Memory only. */ }
    },
    visit(row:Visit){
      const previous=rows.find(item=>item.code===row.code);
      rows=[{...row,zone:row.zone||previous?.zone,startTime:row.startTime??previous?.startTime},
        ...rows.filter(item=>item.code!==row.code)].slice(0,12);
      try{(storage??sessionStorage).setItem(key,JSON.stringify(rows));}catch{ /* Still available in this tab. */ }
    },
    clear(){
      rows=[];last=undefined;
      try{(storage??sessionStorage).removeItem(key+".cursor");}catch{ /* Memory only. */ }
      try{(storage??sessionStorage).removeItem(key);}catch{ /* No persistent storage. */ }
    }
  };
}

export function latestRuns(logs:Listing[]){
  const seen=new Set<string>();
  return [...logs].sort((a,b)=>b.startTime-a.startTime)
    .filter(r=>!seen.has(r.code)&&seen.add(r.code)).slice(0,3);
}
