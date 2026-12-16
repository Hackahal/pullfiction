import { fit } from "./ground-fit.ts";
import type { readPull } from "./log.ts";
import { compileTrack } from "./track.ts";

type Pull=ReturnType<typeof readPull>;
type Event=Record<string,unknown>&{type:string;timestamp:number};
type Actor={id:number;instance:number};
export type Roll={summon:Actor;x:number;y:number;yaw:number;speed:number;estimated:true;dust?:boolean};
const key=(id:unknown,instance:unknown)=>id+":"+(instance||1);
const ability=(e:Event)=>e.abilityGameID??(e.ability as {guid?:number}|undefined)?.guid;
const source=(e:Event)=>key(e.sourceID,e.sourceInstance);
const target=(e:Event)=>key(e.targetID,e.targetInstance);

// 18 hit observations across six raids put the rolling front near 20 yd/s.
// The log contains neither the exact velocity nor the despawn on a miss.
// Bound extrapolation to the arena and stop at an earlier observed removal.
export function battalion(pull:Pull,events:Event[]){
  const rolls:{start:number;end:number;caster:Actor;roll:Roll}[]=[];
  const attacks=new Set<Record<string,unknown>>();
  const impacts:{at:number;caster:Actor;x:number;y:number}[]=[];
  if(!pull.units.some(u=>[250080,250081,261790].includes(u.entry)))return {rolls,attacks,impacts};
  const units=new Map(pull.units.map(u=>[key(u.id,u.instance),u]));
  const tracks=new Map<string,ReturnType<typeof compileTrack>>();
  function at(k:string,t:number){
    const u=units.get(k);
    if(!u)return;
    const track=tracks.get(k)??compileTrack(u.track,u.type==="NPC");
    tracks.set(k,track);
    const p=track(t-pull.startTime);
    if(p.kind!=="unknown")return p;
  }
  const batches=new Map<string,Event[][]>();
  const casts=new Map<string,Event[]>();
  const summons:Event[]=[];
  const removals=new Map<string,number[]>();
  for(const e of events){
    const spell=ability(e);
    if(e.type==="death"||e.type==="instakill"||e.type==="despawn"){
      const k=target(e),times=removals.get(k)??[];
      times.push(e.timestamp);
      removals.set(k,times);
    }
    if(spell===1291080){
      if(e.type==="cast"){
        const list=casts.get(source(e))??[];
        list.push(e);
        casts.set(source(e),list);
      }
      if(e.type==="summon")summons.push(e);
    }
    if(e.type!=="damage"||spell!==1294592&&spell!==1291152)continue;
    if(units.get(source(e))?.entry!==(spell===1294592?250081:261790))continue;
    const groups=batches.get(source(e))??[],last=groups.at(-1);
    if(last&&e.timestamp-last[0].timestamp<=50)last.push(e);
    else groups.push([e]);
    batches.set(source(e),groups);
  }
  for(const e of summons){
    const boss=units.get(source(e)),rock=units.get(target(e));
    if(boss?.entry!==250080||!rock||rock.track.samples.length)continue;
    const release=casts.get(source(e))?.findLast(c=>
      c.timestamp<=e.timestamp&&e.timestamp-c.timestamp<=100);
    const p=at(source(e),release?.timestamp??e.timestamp);
    if(!p||p.facing===null)continue;
    const start=e.timestamp-pull.startTime;
    const removal=removals.get(target(e))?.find(t=>t>=e.timestamp);
    const end=Math.min(start+4000,pull.duration,removal===undefined?Infinity:removal-pull.startTime);
    if(end<=start)continue;
    rolls.push({start,end,caster:{id:boss.id,instance:boss.instance},
      roll:{summon:{id:rock.id,instance:rock.instance},x:p.x,y:p.y,yaw:p.facing,speed:20,estimated:true}});
  }
  // One splash batch is one missile, even when several players take damage.
  // Choose the observed recipient that minimizes the worst distance to the
  // other hits. The primary target is not identified by the combat log.
  for(const groups of batches.values())for(const batch of groups){
    const hits=batch.flatMap(e=>{
      const p=at(target(e),e.timestamp);
      return p?[{e,p}]:[];
    });
    if(!hits.length)continue;
    const first=batch[0];
    if(ability(first)===1291152){
      const {id,instance}=units.get(source(first))!;
      // Aegis targets a location. The damage can arrive after the shield
      // breaks. Never track a player past the impact or invent dodged orbs.
      const {point}=fit(hits.map(h=>h.p));
      impacts.push({at:first.timestamp-pull.startTime,caster:{id,instance},...point});
      continue;
    }
    let best:Event|undefined,error=Infinity;
    for(const {e,p} of hits){
      const d=Math.max(...hits.map(h=>Math.hypot(p.x-h.p.x,p.y-h.p.y)));
      if(d<error){best=e;error=d;}
    }
    if(best)attacks.add(best);
  }
  return {rolls,attacks,impacts};
}
