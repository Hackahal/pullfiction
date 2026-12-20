import {Vector3} from "three";
import {readRgba} from "./rgba.ts";
import type {Reader} from "./scene.ts";

// Integrate premultiplied texels once per asset. Give saturated pixels more
// weight than white-hot cores so a bolt retains its coloured fringe.
export function lightTextures(read:Reader){
  const cache=new Map<string,Vector3>();
  return (key:string)=>{
    const prior=cache.get(key);
    if(prior)return prior;
    const tint=new Vector3();
    const {data}=readRgba(read(key));
    for(let i=0;i<data.length;i+=4){
      const r=data[i],g=data[i+1],b=data[i+2];
      const weight=data[i+3]*(32+Math.max(r,g,b)-Math.min(r,g,b));
      tint.x+=r*weight;tint.y+=g*weight;tint.z+=b*weight;
    }
    tint.divideScalar(Math.max(1,tint.x,tint.y,tint.z));
    cache.set(key,tint);
    return tint;
  };
}
