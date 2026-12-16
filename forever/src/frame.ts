import { actorGround, stageGround } from "./stage.ts";
import type { Scene } from "./scene.ts";
import { compileTrack, type Pose } from "./track.ts";
import { compilePlayer } from "./driver.ts";
import type { Unit } from "./log.ts";
import {onyxiaFlight} from "./onyxia.ts";
import { lifeTrack } from "./life.ts";
import { hasMist, inSight } from "./gloom-mist.ts";
import { continuous } from "./continuity.ts";
import type { Engagement } from "./engagements.ts";

export type Positioned = Exclude<Pose, { kind: "unknown" }> & { z: number; altitude?:number; opacity?:number; continuity?:"held"|"inferred" };
export type Missing = Extract<Pose, { kind: "unknown" }> | { kind: "unknown"; reason: "floor"|"mist" };

// Neither the camera nor any graphics object participates in position decisions.
export function prepareFrame(scene: Pick<Scene, "units" | "floor" | "motion"> & Partial<Pick<Scene,"duration"|"fight"|"cues">>,
                             playback?:{start:number;engagements?:Engagement[]}) {
  const floorAt = stageGround(scene.floor);
  const engagements=playback?.engagements?.filter(e=>e.fight===scene.fight)??[];
  const tracks=scene.units.map(unit=>{
    const events=scene.motion?.[unit.id]??[];
    const at=lifeTrack(unit.type==="Player"?compilePlayer(unit.track,events):
      compileTrack(unit.track,unit.type==="NPC"),unit.deaths);
    const floor=unit.type==="NPC"?actorGround(scene.floor,unit.entry,floorAt):floorAt;
    const raw=(t:number)=>located(at(t),floor);
    const display=playback&&scene.duration!==undefined?continuous(unit,scene.duration,playback.start,
      engagements.filter(e=>e.id===unit.id&&e.instance===unit.instance),events,floor,raw):raw;
    const flight=unit.entry===10184&&scene.cues&&onyxiaFlight(unit,scene.cues);
    if(flight){
      const lift=(sample:typeof raw)=>(t:number)=>{
        const pose=sample(t),altitude=flight(t);
        return pose.kind==="unknown"||pose.deadSince!==undefined||!altitude?pose:{...pose,z:pose.z+altitude,altitude};
      };
      return {unit,at,raw:lift(raw),display:lift(display)};
    }
    return {unit,at,raw,display};
  });
  const queries = new Map(tracks.map(track=>[track.unit,track]));
  function motionAt(unit: Unit, time: number) {
    const sample = queries.get(unit)?.at(time);
    return sample && sample.kind !== "unknown" ? sample.motion : undefined;
  }
  function displayMotionAt(unit: Unit, time: number) {
    const sample = displayAt(unit,time);
    return sample && sample.kind !== "unknown" ? sample.motion : undefined;
  }
  function located(sample:Pose,floor:typeof floorAt):Positioned | Missing {
    if (sample.kind === "unknown") return sample;
    const z = floor(sample.x, sample.y);
    return z === undefined ? { kind: "unknown", reason: "floor" } : { ...sample, z };
  }
  if(playback&&hasMist(scene.units)){
    const players=tracks.filter(track=>track.unit.type==="Player");
    let last=NaN,viewers:(Positioned|Missing)[]=[];
    for(const track of tracks){
      if(track.unit.type!=="NPC")continue;
      const sample=track.display;
      track.display=time=>{
        const target=sample(time);
        if(target.kind==="unknown")return target;
        if(last!==time){last=time;viewers=players.map(p=>p.display(time));}
        return inSight(target,viewers)?target:{kind:"unknown",reason:"mist"};
      };
    }
  }
  // Camera frames reuse immutable positions when combat is paused.
  const resolve = (time:number)=>tracks.map(({unit,display})=>({unit,pose:display(time)}));
  let cached:ReturnType<typeof resolve>|undefined,lastTime=NaN;
  function frame(time:number){
    if(cached&&lastTime===time)return cached;
    cached=resolve(time);lastTime=time;
    return cached;
  }
  function positionAt(unit:Unit,time:number) {
    return queries.get(unit)?.raw(time);
  }
  function displayAt(unit:Unit,time:number) {
    return queries.get(unit)?.display(time);
  }
  return Object.assign(frame,{motionAt,positionAt,displayAt,displayMotionAt});
}
