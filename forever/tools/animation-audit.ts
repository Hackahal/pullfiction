import { readAnimation } from "../src/animation.ts";
import { creatureGaits } from "../src/creature-clip.ts";
import { animationWindow, type Cue } from "../src/cues.ts";
import { compilePlayer } from "../src/driver.ts";
import { modelKey } from "../src/model-assets.ts";
import type { Scene, Reader } from "../src/scene.ts";
import { upperBody } from "../src/stride.ts";
import { compileTrack } from "../src/track.ts";

type Failure={actor:string; reason:string; at:number; spell?:number};
const actorKey=(a:{id:number;instance:number})=>a.id+":"+a.instance;
const gaits={stand:[0],walk:[4],run:[5],backpedal:[13,4],sprint:[143,5]};

function inspect(bytes:Uint8Array) {
  const animation=readAnimation(bytes);
  const clips=animation.sequences.filter(c=>!c.variation);
  const find=(ids:readonly number[])=>{
    for (const id of ids) {
      const clip=clips.find(c=>c.id===id && (c.duration>0 || !id));
      if (clip) return clip;
    }
  };
  // A moving caster can have the requested clip but no usable SpineLow
  // joint. Exercise the same attachment mask on two separate pose buffers.
  const base=clips.find(c=>c.duration>0);
  const pose=base && animation.pose(base.id,0);
  const masked=!!pose && upperBody(bytes)(pose.map(m=>m.clone()),pose);
  return {clips,find,masked};
}

/** Audit requested actions at their event times and movement at track knots
 * and interval midpoints. No dependence on renderer cadence or pose caches. */
export function animationAudit(scene:Scene,read:Reader):Failure[] {
  const failures:Failure[]=[];
  const rigs=new Map<string,ReturnType<typeof inspect>|null>();
  const appearances=new Map(scene.appearances.map(a=>[actorKey(a),a]));
  const actions=new Map<string,Cue[]>();
  for (const cue of scene.cues) {
    const key=actorKey(cue), group=actions.get(key) ?? [];
    group.push(cue);
    actions.set(key,group);
  }
  for (const unit of scene.units) {
    const actor=actorKey(unit), appearance=appearances.get(actor);
    const cues=actions.get(actor) ?? [], seen=new Set<string>();
    const player=unit.type==="Player";
    const position=player ? compilePlayer(unit.track,scene.motion?.[unit.id]) :
      compileTrack(unit.track,unit.type==="NPC");
    const gait=player ? undefined : creatureGaits(unit,cues,appearance);
    function report(reason:string,at:number,cue?:Cue) {
      if (!cue && seen.has(reason)) return;
      if (!cue) seen.add(reason);
      failures.push({actor,reason,at,...(cue?.spell && {spell:cue.spell})});
    }
    function at(t:number,cue?:Cue,through=scene.duration,loop=false) {
      const form=appearance?.forms.find(f=>f.start<=t && t<f.end);
      const display=form ? form.display : appearance?.base;
      if (!display || !display.alpha) {
        if (cue) report("no visible animation rig",t,cue);
        return;
      }
      const key=modelKey(display);
      if (!rigs.has(key)) {
        try { rigs.set(key,inspect(read(key))); }
        catch { rigs.set(key,null); }
      }
      const rig=rigs.get(key);
      if (!rig) { report("unreadable animation rig "+key,t,cue); return; }
      if (!cue && unit.deaths?.some(d=>d.start===t)) {
        if (!rig.find([1])) report("missing Death animation on "+key,t);
        return;
      }
      const p=position(t);
      const motion=p.kind!=="unknown" && p.motion;
      if (cue) {
        const request=(ids:number[],phase:string)=>{
          const clip=rig.find(ids);
          if (!clip || !clip.id) report("missing "+phase+" animation "+ids.join("/")+" on "+key,t,cue);
          else if (motion && motion.phase.gait!=="stand" && !rig.masked)
            report("missing upper-body animation mask on "+key,t,cue);
          return clip;
        };
        const initial=!loop && cue.initial?.length ? request(cue.initial,"initial") : undefined;
        if (!cue.animations.length) return;
        if (!initial) request(cue.animations,cue.kind);
        // A form can change while the initial animation is still active.
        // Resolve the hold against its own time and skip interrupted holds.
        else if (t+initial.duration<through) at(t+initial.duration,cue,through,true);
        return;
      }
      if (p.kind==="unknown") return;
      const window=animationWindow(cues,t,rig.clips);
      if (window && t<window.end && (!motion || motion.phase.gait==="stand")) return;
      const ids=motion ? gaits[motion.phase.gait] : [gait?.(t)?.id ?? 0];
      if (!rig.find(ids)) report("missing gait animation "+ids.join("/")+" on "+key,t);
    }
    let through=scene.duration;
    for (let i=cues.length-1;i>=0;i--) {
      const cue=cues[i];
      if (cue.kind==="cast" && !cue.animations.length && !cue.initial?.length) continue;
      const end=Math.min(through,cue.end ?? Infinity);
      if (cue.kind!=="interrupt" && cue.kind!=="stop" && cue.t<end &&
        (cue.animations.length || cue.initial?.length)) at(cue.t,cue,end);
      through=Math.min(through,cue.t);
    }
    const {samples}=unit.track;
    for (const d of unit.deaths ?? []) at(d.start);
    for (let i=0;i<samples.length;i++) {
      at(samples[i].t);
      if (i+1<samples.length) at((samples[i].t+samples[i+1].t)/2);
    }
  }
  return failures.sort((a,b)=>a.at-b.at);
}
