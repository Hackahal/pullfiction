import type {Chapter} from "./raid.ts";
import type {Combat,Release,SpellInfo} from "./hud-combat.ts";
import type {RecordEvent} from "./evidence.ts";
import {cooldownBook,type CooldownTrack} from "./cooldowns.ts";

// Keep the exported clock, even across downtime and unplayable chapters.
// Zero indicates a cast with no unambiguous owning chapter.
export type ReportUse=[timestamp:number,spell:number,fight:number];
export type ReportCooldowns={players:Record<number,ReportUse[]>;spells:Combat["spells"]};

export function reportCooldowns(raw:{actors:{id:number;type:string}[];events:RecordEvent[]},
  chapters:Chapter[],lookup:(id:number)=>SpellInfo|undefined):ReportCooldowns{
  const players:ReportCooldowns["players"]={},spells:Combat["spells"]={};
  for(const a of raw.actors)if(a.type==="Player"&&a.id>0)players[a.id]=[];
  const byID=new Map(chapters.map(c=>[c.id,c]));
  const ignored=new Set<number>();
  for(const e of raw.events){
    if(e.fake||e.isFake||e.type!=="cast"||!e.sourceID||!players[e.sourceID]||!Number.isSafeInteger(e.timestamp))continue;
    const spell=e.abilityGameID||e.ability?.guid;
    if(!spell||ignored.has(spell))continue;
    if(!spells[spell]){
      const info=lookup(spell);
      if(!info?.cooldown){ignored.add(spell);continue;}
      spells[spell]=info;
    }
    const contains=(c:Chapter)=>c.start<=e.timestamp&&e.timestamp<=c.start+c.duration;
    const matches=e.fight==null?chapters.filter(contains):undefined;
    const owner=matches?matches.length===1?matches[0]:undefined:byID.get(Number(e.fight));
    players[e.sourceID].push([e.timestamp,spell,owner&&contains(owner)?owner.id:0]);
  }
  for(const uses of Object.values(players))uses.sort((a,b)=>a[0]-b[0]);
  return {players,spells};
}

export function playerTimers(local:Release[],spells:Combat["spells"],chapter:{start:number;duration:number},report:ReportUse[]=[]){
  // The local stream remains authoritative for this interval and its record
  // indices. Never change current-pull counts or feed other pulls to combat.
  const before:ReportUse[]=[],after:ReportUse[]=[];
  for(const row of report){
    if(row[0]<chapter.start)before.push(row);
    else if(row[0]>chapter.start+chapter.duration)after.push(row);
  }
  const clock=([ms,spell]:ReportUse):Release=>[ms-chapter.start,spell];
  const book=cooldownBook([...before.map(clock),...local,...after.map(clock)],spells);
  const localCounts=new Map<number,number>();
  for(const [,spell] of local)localCounts.set(spell,(localCounts.get(spell)??0)+1);
  const carried=new Set<number>();
  for(const track of book.values()){
    for(const use of track.uses){
      use.index-=before.length;
      const external=use.index<0?before[use.index+before.length]:after[use.index-local.length];
      if(external)use.fight=external[2];
    }
    // A long recovery can survive a shorter category use. Conversely, an
    // expired newer category use must suppress a superseded longer timer.
    const base=track.base,own=track.uses.findLast(u=>u.at<0);
    if(!base||!own||base.chargeCategory||base.auraSpellID)continue;
    const categoryApplies=!track.shared||track.shared.findLast(w=>w.at<0)?.at===own.at;
    if(own.at+base.recoveryMs>0||categoryApplies&&own.at+base.categoryMs>0)carried.add(track.spell);
  }
  return {book,localCounts,carried};
}

export function visibleTimerRows(timers:ReturnType<typeof playerTimers>,report=false){
  const local=Array.from(timers.localCounts.keys(),spell=>timers.book.get(spell)!);
  const prior:CooldownTrack[]=[],other:CooldownTrack[]=[];
  for(const track of timers.book.values()){
    if(timers.localCounts.has(track.spell))continue;
    if(timers.carried.has(track.spell))prior.push(track);
    else if(report)other.push(track);
  }
  return [...local,...prior,...other];
}
