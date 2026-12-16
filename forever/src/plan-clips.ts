import type {Interval} from "./hud-raid.ts";
import type {Mark,Layer} from "./plan-document.ts";

export type SnapPoint={t:number;label:string};
type Edge="start"|"end"|"move";
// Simultaneous formation slots already have one shared handle. Pass only
// the first mark of each handle here, so the count refers to editable clips.
export function clipClusters<T extends Pick<Mark,"start"|"end">>(handles:T[]){
  const groups:{start:number;end:number;members:T[]}[]=[];
  for(const mark of [...handles].sort((a,b)=>a.start-b.start||a.end-b.end)){
    const last=groups.at(-1);
    if(last&&mark.start<last.end){
      last.end=Math.max(last.end,mark.end);last.members.push(mark);
    }else groups.push({start:mark.start,end:mark.end,members:[mark]});
  }
  return groups;
}

export function adjustClip(span:Interval,delta:number,edge:Edge,duration:number):Interval{
  const [a,b]=span,min=Math.min(250,b-a);
  if(edge==="start")return [Math.max(0,Math.min(b-min,a+delta)),b];
  if(edge==="end")return [a,Math.min(duration,Math.max(a+min,b+delta))];
  const move=Math.max(-a,Math.min(duration-b,delta));
  return [a+move,b+move];
}

// Build once at pointer down. At equal times prefer the playhead and range,
// followed by the combat reference, then by other drawings.
export function clipTargets(time:number,span:Interval|undefined,combat:SnapPoint[],layers:Layer[],
  resolved:Map<Layer,readonly {start:number;end:number;open?:boolean}[]>,moving:Mark[],duration:number){
  const anchors=new Map<number,SnapPoint>(),skip=new Set(moving);
  function add(t:number,label:string){
    if(t>=0&&t<=duration&&!anchors.has(t))anchors.set(t,{t,label});
  }
  add(time,"Playhead");
  if(span){add(span[0],"Range start");add(span[1],"Range end");}
  for(const p of combat)add(p.t,p.label);
  for(const layer of layers){
    if(!layer.visible)continue;
    if(layer.rule.trigger.kind==="clips"){
      for(const m of layer.marks)if(!skip.has(m)){
        add(m.start,(m.note||layer.name)+" · Start");add(m.end,(m.note||layer.name)+" · End");
      }
    }else if(layer.rule.trigger.kind!=="always"){
      for(const w of resolved.get(layer)??[]){
        add(w.start,layer.name+" · Start");if(!w.open)add(w.end,layer.name+" · End");
      }
    }
  }
  return [...anchors.values()].sort((a,b)=>a.t-b.t);
}

export function snapClip(span:Interval,delta:number,edge:Edge,duration:number,
  points:SnapPoint[],msPerPixel:number):{span:Interval;anchor?:SnapPoint}{
  const raw=adjustClip(span,delta,edge,duration);
  const limit=Math.min(1000,6*msPerPixel);
  let best=Infinity,anchor:SnapPoint|undefined,result=raw;
  for(const side of [0,1] as const){
    if(side===0&&edge==="end"||side===1&&edge==="start")continue;
    let lo=0,hi=points.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(points[mid].t<raw[side])lo=mid+1;else hi=mid;
    }
    for(const point of [points[lo-1],points[lo]]){
      if(!point)continue;
      const gap=Math.abs(point.t-raw[side]);
      if(gap>limit||gap>=best)continue;
      const next=adjustClip(span,point.t-span[side],edge,duration);
      if(next[side]!==point.t)continue;
      best=gap;anchor=point;result=next;
    }
  }
  return {span:result,anchor};
}
