import * as T from "three";
import { readTimeline } from "./animation.ts";

// Per instance. The two scrolling layers can be on different global clocks,
// independent of the current birth, hold or decay clip.
export function modelUV(bytes:Uint8Array) {
  const {u,h,signed,table,track,select,sample,sequences}=readTimeline(bytes);
  const base=table(0x74,84), lookup=table(0xac,2), draws=table(table(0x4c,44)+32,24);
  const tracks=Array.from({length:u(0x74)},(_,i)=>{
    const p=base+84*i;
    return {move:track(p,12),rot:track(p+28,16),size:track(p+56,12),uv:new T.Matrix3()};
  });
  function binding(batch:number,layer=0) {
    const slot=h(draws+24*batch+22)+layer;
    const index=slot<u(0xac) ? signed(lookup+2*slot) : -1;
    if(index>=tracks.length) throw Error("Invalid model UV transform");
    return tracks[index]?.uv ?? new T.Matrix3();
  }
  const move=new T.Vector3(),rot=new T.Quaternion(),size=new T.Vector3(),matrix=new T.Matrix4();
  function animate(id:number,elapsed:number,now:number) {
    if(!select(id,elapsed,now,0)) return false;
    for(const a of tracks) {
      move.set(0,0,0); rot.identity(); size.set(1,1,1);
      if(a.move) sample(a.move,move);
      if(a.rot) sample(a.rot,rot);
      if(a.size) sample(a.size,size);
      // The client transforms UV about (1/2,1/2) after translation.
      const e=matrix.compose(move,rot,size).elements, x=move.x-.5, y=move.y-.5;
      a.uv.set(e[0],e[4],.5+e[0]*x+e[4]*y, e[1],e[5],.5+e[1]*x+e[5]*y, 0,0,1);
    }
    return true;
  }
  return {binding,animate,sequences};
}
