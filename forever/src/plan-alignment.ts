import type {Mark,Point} from "./plan-document.ts";
import {beginMove} from "./plan-formation.ts";
import type {Floor} from "./plan-ink.ts";

export type Line="row"|"column";
type Axis=0|1;
const bounds=(marks:Mark[],axis:Axis)=>{
  let min=Infinity,max=-Infinity;
  for(const m of marks){min=Math.min(min,m.point[axis]);max=Math.max(max,m.point[axis]);}
  return {middle:(min+max)/2,length:max-min};
};

// On the north-up map X points north and Y points west. Rank west to
// east (or north to south), using the perpendicular axis to settle ties.
export function lineLayout(marks:Mark[],line:Line,spacing:number|"even"|"keep",floor:Floor){
  if(marks.length<2)return;
  const fixed=line==="row"?0:1,along=line==="row"?1:0;
  const cross=bounds(marks,fixed),axis=bounds(marks,along);
  // Turning a straight column into a row (or vice versa) would otherwise
  // collapse all positions onto its center. Take offsets from the old axis.
  const turning=axis.length<.05&&cross.length>=.05;
  const source=turning?cross:axis;
  const gap=spacing==="even"?(source.length<.05?5:source.length/(marks.length-1)):spacing;
  if(gap!=="keep"&&(!Number.isFinite(gap)||gap<=0))return;
  const order=marks.map((m,i)=>({point:m.point,i})).sort((a,b)=>turning?
    b.point[fixed]-a.point[fixed]:b.point[along]-a.point[along]||b.point[fixed]-a.point[fixed]);
  const copies=marks.map(m=>({...m}));
  let minimum=Infinity,last:number|undefined;
  const linePoints:Point[]=[];
  for(const [rank,{point,i}] of order.entries()){
    const dest=point.slice();
    dest[fixed]=cross.middle;
    if(gap!=="keep")dest[along]=axis.middle+((marks.length-1)/2-rank)*gap;
    else if(turning)dest[along]=axis.middle+(point[fixed]-cross.middle);
    if(last!==undefined)minimum=Math.min(minimum,Math.abs(last-dest[along]));
    last=dest[along];
    const copy=copies[i];
    if(!beginMove([copy],floor).move(dest[0]-point[0],dest[1]-point[1]))return;
    linePoints.push(copy.point);
  }
  return {copies,linePoints,minimum,gap,turning,stacked:source.length<.05};
}

type Match={axis:Axis;target:Point;snapped:boolean};
export type Guide={from:Point;to:Point;kind:"snap"|"near"|"lock"|"delta"};
// The radius is in CSS pixels but capped in yards. In a distant view,
// small mouse movements should never cause large jumps across the arena.
export function alignmentDrag(start:Point,targets:Point[]){
  const latched=new Map<Axis,Point>();
  return (raw:Point,scale:readonly [number,number],lock:boolean,bypass:boolean)=>{
    const dest:Point=[...raw],matches:Match[]=[];
    const constrained=lock?(Math.abs(raw[0]-start[0])<Math.abs(raw[1]-start[1])?0:1):undefined;
    for(const axis of [0,1] as const){
      const previous=latched.get(axis);
      latched.delete(axis);
      if(axis===constrained){dest[axis]=start[axis];continue;}
      if(bypass||!(scale[axis]>0))continue;
      const distance=(p:Point)=>Math.abs(p[axis]-raw[axis]);
      let best:Point|undefined,near=Math.min(2,12/scale[axis]);
      if(previous&&distance(previous)<=Math.min(1.5,9/scale[axis]))best=previous;
      else for(const target of targets){
        const d=distance(target);
        if(d>near)continue;
        if(best&&d===near&&Math.abs(best[1-axis]-raw[1-axis])<=Math.abs(target[1-axis]-raw[1-axis]))continue;
        best=target;near=d;
      }
      if(!best)continue;
      const snapped=distance(best)<=Math.min(best===previous?1.5:1,(best===previous?9:5)/scale[axis]);
      if(snapped){dest[axis]=best[axis];latched.set(axis,best);}
      matches.push({axis,target:best,snapped});
    }
    const guides:Guide[]=[{from:start,to:dest,kind:lock?"lock":"delta"}];
    for(const {axis,target,snapped} of matches){
      const to:Point=[...dest];to[axis]=target[axis];
      guides.push({from:target,to,kind:snapped?"snap":"near"});
    }
    return {dest,guides,snapped:matches.some(m=>m.snapped)};
  };
}
