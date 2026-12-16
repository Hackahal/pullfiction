import type {RecordEvent} from "./evidence.ts";
import type {Interval} from "./hud-raid.ts";

export function parseTime(text:string){
  const parts=text.trim().split(":");
  if(parts.length>3||!parts.every((s,i)=>i===parts.length-1?/^\d+(?:\.\d{1,3})?$/.test(s):/^\d+$/.test(s)))return;
  if(parts.slice(1).some(s=>Number(s)>=60))return;
  const ms=Math.round(1000*parts.reduce((n,s)=>n*60+Number(s),0));
  return Number.isSafeInteger(ms)?ms:undefined;
}

// [start, end). Keep overshoot at every speed, including callbacks that
// span multiple repeats. Never advance to the next chapter on a loop cut.
export function loopTime(time:number,[start,end]:Interval){
  if(end<=start)throw Error("Invalid loop interval");
  if(time<start)return start;
  return start+(time-start)%(end-start);
}

// Two records with the same timestamp are different steps. Seeking their
// shared moment changes the highlighted record, never the source order.
export function stepRecord(rows:RecordEvent[],at:number,dir:1|-1,cursor=-1){
  if(rows[cursor]?.timestamp===at)return cursor+dir;
  let lo=0,hi=rows.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(rows[mid].timestamp<at||dir===1&&rows[mid].timestamp===at)lo=mid+1;
    else hi=mid;
  }
  return dir===1?lo:lo-1;
}
