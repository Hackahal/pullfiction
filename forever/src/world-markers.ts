import type {Evidence} from "./evidence.ts";
import type {Point,Mark} from "./plan-document.ts";

export const markerNames=["Star","Circle","Diamond","Triangle","Moon","Square","Cross","Skull"];
export const markerColors=["#ffdf41","#ff9937","#df78ff","#4af482","#cfebff","#589aff","#ff5347","#fafafa"];
export const markerName=(icon:number)=>markerNames[icon-1]??"Marker "+icon;

export type MarkerEvent={record:number;t:number;icon:number;placed:boolean;x?:number;y?:number;map?:number};
export type MarkerSpan=MarkerEvent&{end:number;closed?:number;point?:Point;gap?:string};

// Keep the original row index for exact record inspection, including simultaneous clears.
export function markerEvents({start,events}:Evidence){
  const rows:MarkerEvent[]=[];
  events.forEach((e,record)=>{
    if(e.type!=="worldmarkerplaced"&&e.type!=="worldmarkerremoved")return;
    if(typeof e.icon!=="number"||!Number.isInteger(e.icon))throw Error("Missing world marker ID on record "+record);
    rows.push({record,t:e.timestamp-start,icon:e.icon,placed:e.type==="worldmarkerplaced",
      x:e.x,y:e.y,map:typeof e.mapID==="number"?e.mapID:undefined});
  });
  return rows;
}

// Each placement supersedes only its own symbol. Never infer a position from a removal.
export function markerIntervals(rows:MarkerEvent[],duration:number){
  const active=new Map<number,MarkerSpan>();
  return rows.map(row=>{
    const {icon,t,placed}=row;
    const prior=active.get(icon);
    if(prior){prior.end=t;prior.closed=row.record;active.delete(icon);}
    const span:MarkerSpan={...row,end:placed?duration:t};
    if(!placed){
      if(!prior)span.gap="No placement recorded in this pull";
    }else active.set(icon,span);
    return span;
  });
}
export function markerSpans(rows:MarkerEvent[],duration:number,map:number,ground:(x:number,y:number)=>number|undefined){
  const spans=markerIntervals(rows,duration);
  for(const span of spans){
    if(!span.placed)continue;
    const {x,y}=span;
    if(span.map!==map)span.gap=span.map===undefined?"Map missing":"Different map";
    else if(x===undefined||y===undefined||!Number.isFinite(x)||!Number.isFinite(y)||(!x&&!y))span.gap="Position missing";
    else{
      const wx=y/100,wy=-x/100,z=ground(wx,wy);
      if(z===undefined||!Number.isFinite(z))span.gap="Outside loaded floor";
      else span.point=[wx,wy,z];
    }
  }
  return spans;
}
export function markerVisible(span:MarkerSpan,t:number){
  return !!span.point&&span.t<=t&&(t<span.end||span.closed===undefined&&t===span.end);
}
export function copyBeacons(spans:MarkerSpan[],t:number):Mark[]{
  return spans.filter(s=>markerVisible(s,t)&&markerNames[s.icon-1]).map(s=>({
    marker:s.icon,point:[...s.point!],note:markerName(s.icon),start:0,end:0
  }));
}
