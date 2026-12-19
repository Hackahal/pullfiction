import * as T from "three";
import { actors } from "../src/actors.ts";
import { prepareFrame } from "../src/frame.ts";
import type { Scene, Reader } from "../src/scene.ts";
import type { ObserveEffect } from "../src/effects.ts";

type Effect = Parameters<ObserveEffect>[0];
export type Probe = {
  start:number; end:number; effect?:Effect; actor?:string;
  need:Set<string>; seen:Set<string>; failure?:string;
};

// Observe the actual particle centers in the animated host's local frame.
// A populated effect kit alone cannot detect an inverted socket rotation.
export function breathDirections(data:Scene,read:Reader,playback:Parameters<typeof prepareFrame>[1]){
  const breaths=data.visuals.filter(v=>v.kit===279241&&v.spell===1315237);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),texture=new T.Texture();
  const at=prepareFrame(data,playback);
  let host:T.Object3D|undefined;
  const cast=actors(scene,data,read,()=>texture,at.displayMotionAt,at.displayAt,()=>{},d=>{host=d.mesh;});
  return breaths.map(v=>{
    const unit=data.units.find(u=>u.entry===250078&&u.id===v.id&&u.instance===v.instance);
    // Sample the established jet before the one-shot ends. The earliest
    // particles can still be above the mouth as the head swings down.
    const t=Math.floor(v.start+.9*(v.end-v.start)),pose=unit&&at.displayAt(unit,t);
    host=undefined;
    cast.begin();
    if(unit&&pose&&pose.kind!=="unknown")cast.show(unit,pose,camera);
    cast.finish(t,camera);
    return measureJet(host,v.start);
  });
}

function measureJet(host:T.Object3D|undefined,start:number){
  const jet=host?.children.find(o=>o.visible&&o.userData.kit===279241);
  const sum=new T.Vector3(),point=new T.Vector3();
  let count=0;
  jet?.traverseVisible(o=>{
    if(!(o instanceof T.Mesh)||!(o.geometry instanceof T.InstancedBufferGeometry))return;
    const centers=o.geometry.getAttribute("center");
    if(!centers)return;
    for(let i=0;i<o.geometry.instanceCount;i++){
      sum.add(point.fromBufferAttribute(centers,i));
      count++;
    }
  });
  // The pooled particle meshes share their parent effect's transform.
  if(jet&&count)sum.divideScalar(count).applyMatrix4(jet.matrix)
    .sub(point.setFromMatrixPosition(jet.matrix));
  return {start,count,forward:sum.x,side:sum.y};
}

// Each interval gets a sample inside its middle half. Intersect overlapping
// windows to share a single frame, without stepping through empty raid time.
// Retry only missing parts early and late. An unobserved part stays unverified.
export function probeTimes(probes:Probe[], low:number, high:number) {
  const ranges=probes.filter(p=>p.end>p.start && p.seen.size<p.need.size).map(p=>{
    const d=p.end-p.start;
    return {p,left:p.start+d*low,right:p.start+d*high};
  }).sort((a,b)=>a.right-b.right);
  const frames:{t:number;actors:Set<string>}[]=[];
  for (const {p,left,right} of ranges) {
    let frame=frames.at(-1);
    if (!frame || frame.t<left) frames.push(frame={t:right,actors:new Set()});
    const v=p.effect;
    if (p.actor) frame.actors.add(p.actor);
    if (v && "id" in v && !v.missile && v.plantedAt===undefined)
      frame.actors.add(v.id+":"+v.instance);
  }
  return frames;
}

export function probeSpells(data:Scene,read:Reader,probes:Probe[],playback:Parameters<typeof prepareFrame>[1]={start:0}) {
  const ids=new Map<Effect,Probe>(), actorsByKey=new Map<string,Probe[]>();
  for (const p of probes) {
    if (p.effect) ids.set(p.effect,p);
    if (p.actor) {
      const current=actorsByKey.get(p.actor) ?? [];
      current.push(p);
      actorsByKey.set(p.actor,current);
    }
  }
  // Match the combat worker. A player can have no new position samples
  // during a hit effect even though their model stays visible throughout.
  const at=prepareFrame(data,playback), stage=new T.Scene(), camera=new T.PerspectiveCamera();
  camera.up.set(0,0,1);
  camera.position.set(-32,0,36);
  camera.lookAt(0,0,0);
  const texture=new T.Texture();
  let tint:number|undefined;
  const cast=actors(stage,data,read,key=>{
    if (!Object.hasOwn(data.atlases,key)) read(key);
    return texture;
  },at.displayMotionAt,at.displayAt,(v,kind,index)=>{
    const p=ids.get(v);
    if (!p) return;
    if (kind==="socket" || kind==="placement") p.failure=kind+" unavailable "+index;
    else {
      const label=kind+":"+index;
      if (p.need.has("draw:0")) p.seen.add("draw:0");
      if (p.need.has(label)) p.seen.add(label);
    }
  },draw=>{tint=draw.tint;});
  const units=new Map(data.units.map(u=>[u.id+":"+u.instance,u]));
  let samples=0;
  // A mid-lifetime draw cannot expose premature despawn. At the two
  // boundaries and at the release, check the same actor path as playback.
  for (const p of probes) {
    if (!p.actor || !p.need.has("lifetime:0")) continue;
    const unit=units.get(p.actor);
    const held=unit?.track.stationary;
    if (!unit || !held) continue;
    let valid=true;
    for (const t of new Set([p.start-1,p.start,held.cast-1,held.cast,p.end-1,p.end])) {
      if (t<0 || t>data.duration) continue;
      const pose=at.positionAt(unit,t);
      cast.begin();
      samples++;
      const drawn=!!pose && pose.kind!=="unknown" && !!cast.show(unit,pose,camera);
      const expected=t>=p.start && t<p.end;
      if (drawn!==expected) {
        p.failure=expected ? "absent inside summon lifetime" : "visible outside summon lifetime";
        valid=false;
        break;
      }
    }
    if (valid) p.seen.add("lifetime:0");
  }
  for (const [low,high] of [[.28,.63],[.78,.94],[.04,.17]]) {
    for (const {t,actors} of probeTimes(probes,low,high)) {
      samples++;
      cast.begin();
      for (const key of actors) {
        const unit=units.get(key);
        if (!unit) continue;
        const pose=at.displayAt(unit,t);
        if (!pose || pose.kind==="unknown" || !cast.show(unit,pose,camera)) continue;
        for (const p of actorsByKey.get(key) ?? []) if (p.start<=t && t<p.end) {
          if (p.need.has("actor:0")) p.seen.add("actor:0");
          if (tint!==undefined && p.need.has("tint:"+tint)) p.seen.add("tint:"+tint);
        }
      }
      cast.finish(t,camera);
    }
  }
  return samples;
}
