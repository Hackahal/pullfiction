import {Matrix4,type Camera} from "three";
import type {Layer} from "./plan-document.ts";

// Between timing edges static plans can reuse their previous projection.
// A seek in either direction uses the same upper bound as normal playback.
export function planProjection(){
  const view=new Matrix4(),projection=new Matrix4();
  let edges:number[]=[],last=-1,w=0,h=0,ratio=0,moving=false,previousTime=-1;
  function interval(time:number){
    let lo=0,hi=edges.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(edges[mid]<=time)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  return {
    interval,
    rebuild(resolved:Map<Layer,readonly {start:number;end:number}[]>){
      const cuts=new Set<number>();
      moving=false;
      for(const [layer,windows] of resolved){
        if(!layer.visible||!layer.marks.length)continue;
        if(layer.marks.some(m=>m.anchor||m.replay==="groups"||m.replay==="adds"))moving=true;
        for(const span of layer.rule.trigger.kind==="clips"?layer.marks:windows){
          cuts.add(span.start);cuts.add(span.end);
        }
      }
      edges=[...cuts].sort((a,b)=>a-b);
      last=-1;
    },
    invalidate(){last=-1;},
    unchanged(cam:Camera,time:number,width:number,height:number,dpr:number){
      const lo=interval(time);
      if((!moving||previousTime===time)&&last===lo&&w===width&&h===height&&ratio===dpr&&view.equals(cam.matrixWorldInverse)&&projection.equals(cam.projectionMatrix))return true;
      previousTime=time;
      last=lo;w=width;h=height;ratio=dpr;
      view.copy(cam.matrixWorldInverse);projection.copy(cam.projectionMatrix);
      return false;
    }
  };
}
