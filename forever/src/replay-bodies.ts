import type {Scene} from "./scene.ts";
import {modelKey} from "./model-assets.ts";

// Stand, death, movement, combat idle, sprint and airborne poses. All other
// actor actions (including outgoing blends) come from the chapter's cues.
export const actorPoses=[0,1,4,5,6,13,25,143,229,234];
export type ReplayBodies={keys:string[];clips:number[];version:string};

export function selectBodies(scene:Scene,pack:ReplayBodies){
  const available=new Set(pack.keys),clips=new Set(pack.clips);
  if(!actorPoses.every(id=>clips.has(id)))return;
  // A shared body must cover every wearer and every transformation, even
  // if only one of them uses a rare cast. Effects can use arbitrary clips.
  const full=new Set([...scene.particleModels,...scene.ribbonModels,...scene.effectMeshes]
    .map(fileDataID=>modelKey({fileDataID})));
  const unsupported=new Set<number>();
  for(const cue of scene.cues){
    if(cue.animations.some(id=>!clips.has(id))||cue.initial?.some(id=>!clips.has(id)))unsupported.add(cue.id);
  }
  const bodies=new Set<string>();
  for(const actor of scene.appearances){
    for(const display of [actor.base,...actor.forms.map(f=>f.display)]){
      if(!display)continue;
      const key=modelKey(display);
      if(unsupported.has(actor.id))full.add(key);
      if(available.has(key))bodies.add(key);
    }
  }
  // Distinct cache keys prevent a buffered chapter from reusing a partial
  // rig in another chapter that needs the complete model.
  for(const [i,key] of scene.resources.entries()){
    if(!bodies.has(key)||full.has(key))continue;
    const variant="actor:"+pack.version+":"+key;
    (scene.bodyKeys??={})[key]=variant;
    scene.resources[i]=variant;
  }
}

// A legacy service worker may have supplied the full MD20 file instead.
export function expandBody(bytes:Uint8Array){
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(data.getUint32(0)!==0x50465331)return bytes;
  const model=new Uint8Array(data.getUint32(4,true));
  for(let p=8;p<bytes.length;){
    const offset=data.getUint32(p,true),length=data.getUint32(p+4,true);
    p+=8;
    if(p+length>bytes.length)throw Error("Truncated replay body");
    model.set(bytes.subarray(p,p+length),offset);
    p+=length;
  }
  return model;
}
