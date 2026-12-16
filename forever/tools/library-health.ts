import type {Chapter} from "../src/raid.ts";
import {remainingHealth} from "../src/library-data.ts";
import type {RecordEvent} from "../src/evidence.ts";

type Fight={id:number;bossPercentage?:number|null;fightPercentage?:number|null;enemyNPCs?:{id:number;instanceCount?:number}[]};
// A recorded low is useful for older exports. Never infer a combined
// percentage from one member of a council or an unrelated add.
export function wipeHealth(chapter:Chapter,fight:Fight|undefined,bosses:Set<number>,events:RecordEvent[]){
  if(!fight||chapter.kind!=="Wipe")return {};
  const recorded=remainingHealth(fight);
  if(recorded.remaining!=null)return recorded;
  const targets=fight.enemyNPCs?.filter(a=>bosses.has(a.id));
  if(targets?.length!==1||(targets[0].instanceCount??1)>1)return {};
  const id=targets[0].id;
  let low=Infinity;
  for(const e of events){
    if(e.fake||e.isFake||e.timestamp<chapter.start||e.timestamp>chapter.start+chapter.duration)continue;
    const r=e.targetID===id?e.targetResources??(e.resourceActor===2?e:undefined):
      e.sourceID===id?e.sourceResources??(e.resourceActor===1?e:undefined):undefined;
    if(r?.hitPoints==null||!r.maxHitPoints||r.hitPoints<=0||r.hitPoints>r.maxHitPoints)continue;
    low=Math.min(low,100*r.hitPoints/r.maxHitPoints);
  }
  return Number.isFinite(low)?{remaining:low,observed:true}:{};
}
