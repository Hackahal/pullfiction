import {readTimeline} from "../src/animation.ts";
import {actorPoses,type ReplayBodies} from "../src/replay-bodies.ts";
import type {Scene} from "../src/scene.ts";
import {modelKey} from "../src/model-assets.ts";
import {digest,type packWriter} from "./static-pack.ts";

// Preserve PFM1 offsets, complete sequence metadata, geometry, material
// tracks, global clocks and the original float bits of every retained key.
// Empty spans compress cheaply. Restore inclusive ranges from the original
// because different sequences can share keys.
export function replayBody(source:Buffer,clips:Set<number>){
  const {sequences,table,track,u}=readTimeline(source);
  const bytes=Buffer.from(source);
  const joints=table(0x34,108);
  for(let i=0;i<u(0x34);i++)for(const p of [12,40,68]){
    const at=joints+108*i+p;
    const channel=track(at,p===40?16:12);
    if(!channel||channel.period>=0)continue;
    const {ranges,times,values,stride}=channel;
    const count=u(at+12);
    bytes.fill(0,times,times+4*count);
    bytes.fill(0,values,values+stride*count);
    for(const [slot,sequence] of sequences.entries()){
      const range=ranges+8*slot;
      if(sequence.variation||!clips.has(sequence.id)){
        bytes.fill(0,range,range+8);
        continue;
      }
      const a=u(range),b=u(range+4)+1;
      source.copy(bytes,times+a*4,times+a*4,times+b*4);
      source.copy(bytes,values+a*stride,values+a*stride,values+b*stride);
    }
  }
  return bytes;
}

export function bodyInventory(){
  const clips=new Set(actorPoses),models=new Set<string>();
  function include(scene:Scene){
    const players=new Set(scene.units.filter(u=>u.type==="Player").map(u=>u.id));
    for(const cue of scene.cues)if(players.has(cue.id)){
      for(const id of cue.animations)clips.add(id);
      for(const id of cue.initial??[])clips.add(id);
    }
    for(const a of scene.appearances){
      for(const display of [a.base,...a.forms.map(f=>f.display)])if(display)models.add(modelKey(display));
    }
  }
  function write(writer:ReturnType<typeof packWriter>,read:(key:string)=>Uint8Array|undefined):ReplayBodies{
    // Never serve an older variant with a different supported clip set
    // while a service worker update is in flight.
    const version=digest(Buffer.from(JSON.stringify([...clips]))).slice(0,16);
    const keys:string[]=[];
    for(const key of models){
      if(!writer.has(key))continue;
      const bytes=read(key);
      if(!bytes||bytes.length<12*1024*1024)continue;
      writer.flush();
      writer.put("actor:"+version+":"+key,sparseBody(replayBody(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),clips)));
      keys.push(key);
    }
    writer.flush();
    return {keys,clips:[...clips],version};
  }
  return {include,write};
}

// Large rigs have long empty spans between the retained joint keys. Keep
// those gaps off the wire and out of the service worker and UI caches.
export function sparseBody(bytes:Buffer){
  const spans:Buffer[]=[];
  let start=0;
  function emit(end:number){
    if(end===start)return;
    const header=Buffer.alloc(8);
    header.writeUInt32LE(start);
    header.writeUInt32LE(end-start,4);
    spans.push(header,bytes.subarray(start,end));
  }
  for(let i=0;i<bytes.length;){
    if(bytes[i]){i++;continue;}
    const zero=i++;
    while(i<bytes.length&&!bytes[i])i++;
    if(i-zero<128)continue;
    emit(zero);
    start=i;
  }
  emit(bytes.length);
  const header=Buffer.alloc(8);
  header.write("PFS1");
  header.writeUInt32LE(bytes.length,4);
  return Buffer.concat([header,...spans]);
}
