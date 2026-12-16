import type {Cooldown} from "./inspection.ts";
import type {Combat,Release} from "./hud-combat.ts";

export type Use={at:number;spell:number;index:number;base?:Cooldown;fight?:number};
type Window={at:number;uses:Use[];duration:number;ambiguous:boolean};
export type CooldownTrack={spell:number;base?:Cooldown;uses:Use[];shared?:Window[]};

// One book per player per pull. Derive category timers from the spell
// actually released. Category duration can differ between member spells.
export function cooldownBook(releases:Release[],spells:Combat["spells"]){
  const tracks=new Map<number,CooldownTrack>(),groups=new Map<number,Window[]>();
  for(const [index,[at,spell]] of releases.entries()){
    const base=spells[spell]?.cooldown;
    const use={at,spell,index,base};
    let track=tracks.get(spell);
    if(!track){
      track={spell,base,uses:[]};
      tracks.set(spell,track);
      if(base?.category&&base.categoryMs>0){
        let windows=groups.get(base.category);
        if(!windows)groups.set(base.category,windows=[]);
        track.shared=windows;
      }
    }
    track.uses.push(use);
    if(!track.shared||!base)continue;
    const last=track.shared.at(-1);
    if(last?.at===at){
      last.uses.push(use);
      if(last.uses[0].spell!==spell)last.ambiguous=true;
      last.duration=Math.max(last.duration,base.categoryMs);
    }else track.shared.push({at,uses:[use],duration:base.categoryMs,ambiguous:false});
  }
  return tracks;
}

function previous<T extends {at:number}>(events:T[],t:number):T|undefined{
  let l=0,r=events.length;
  while(l<r){
    const mid=(l+r)>>>1;
    if(events[mid].at<=t)l=mid+1;else r=mid;
  }
  return events[l-1];
}

export function recoveryAt(track:CooldownTrack,t:number){
  const own=previous(track.uses,t),base=track.base;
  const group=track.shared&&previous(track.shared,t);
  const ownMs=base?Math.max(base.recoveryMs,track.shared?0:base.categoryMs):0;
  const individual=own&&ownMs>0?own.at+ownMs:-Infinity;
  const category=group?group.at+group.duration:-Infinity;
  const end=Math.max(individual,category);
  const shared=group&&category>individual?group:undefined;
  const ambiguous=!!shared?.ambiguous&&end>t;
  const source=ambiguous?undefined:shared?.uses[0]??own;
  const uncertain=ambiguous||!!base?.chargeCategory||!!base?.auraSpellID;
  const remaining=end===-Infinity||uncertain?undefined:Math.max(0,end-t);
  return {own,source,remaining,ambiguous,uncertain};
}

// Retain each same-millisecond release. Compare against the state immediately
// before its timestamp, never a sibling event in the same time group.
export function recoveryHistory(book:Map<number,CooldownTrack>,track:CooldownTrack){
  const uses=track.shared?.flatMap(w=>w.uses)??track.uses;
  return uses.map((use,i)=>{
    const prior=recoveryAt(book.get(use.spell)!,use.at-1);
    const gap=i?use.at-uses[i-1].at:undefined;
    return {use,gap,earlier:prior.remaining&&prior.remaining>1?prior.remaining-1:0,prior:prior.source};
  });
}

export type RecoverySpan={t:number;end:number;estimate:number;source:Use;cut:boolean};
export function countdown(ms:number){
  if(ms<100)return "<0.1s";
  if(ms<60000)return (Math.ceil(ms/100)/10).toFixed(1)+"s";
  const seconds=Math.ceil(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}
// Each use can change the controlling recovery, including a different spell
// in the same category. Keep projections separate from recorded cast times.
export function recoverySpans(track:CooldownTrack,duration:number){
  const spans:RecoverySpan[]=[];
  const changes=[0];
  for(const {at} of track.shared??track.uses){
    if(at>=duration)break;
    if(at>changes[changes.length-1])changes.push(at);
  }
  for(const [i,t] of changes.entries()){
    const {remaining,source}=recoveryAt(track,t);
    if(!source||!remaining)continue;
    const last=spans.at(-1),estimate=t+remaining;
    const end=Math.min(changes[i+1]??duration,estimate);
    const cut=end<estimate&&end<duration;
    if(last?.end===t&&last.source===source&&last.estimate===estimate){
      last.end=end;last.cut=cut;
    }else spans.push({t,end,estimate,source,cut});
  }
  return spans;
}
