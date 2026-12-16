import type {Layer,Mark,Point,Shape} from "./plan-document.ts";
import {verticesOf} from "./plan-ink.ts";
import type {PositionAt} from "./plan-review.ts";
import type {Evidence} from "./plan-timing.ts";

type Spot={name:string;slot:string;point:Point;observed:boolean;role:string};
export function capturePositions(e:Evidence,at:PositionAt,time:number){
  const next=new Map<string,number>(),spots:Spot[]=[];
  let dead=0,missing=0;
  const units=new Map(e.scene.units.filter(u=>u.type==="Player").map(u=>[u.id,u]));
  for(const p of e.stats.actors.slice().sort((a,b)=>a.name.localeCompare(b.name))){
    const role=p.role||"Player",index=1+(next.get(role)??0);
    next.set(role,index);
    const unit=units.get(p.id);
    if(unit?.deaths?.some(d=>time>=d.start&&time<d.end)){dead++;continue;}
    const pos=unit&&at(unit,time);
    if(!pos||pos.kind==="unknown"){missing++;continue;}
    spots.push({name:p.name,role,slot:role+" "+index,point:[pos.x,pos.y,pos.z],observed:pos.kind==="observed"});
  }
  return {spots,missing,dead};
}
export function formationMarks(spots:Spot[],names:boolean):Mark[]{
  return spots.map(({name,slot,point,role,observed})=>({
    point:[...point],note:"",token:role,estimated:!observed,start:0,end:0,
    assignment:{who:names?{kind:"player",name}:{kind:"slot",name:slot}}
  }));
}
type Floor=(x:number,y:number)=>number|undefined;
export type Layout="Line"|"Fan"|"Circle";
// Distances are measured between neighbours in the horizontal plane, including
// the closing pair of a circle. Arc length would overstate usable separation.
export function spacingFactor(layout:Layout,count:number){
  if(layout==="Line")return 2/(count-1);
  return 2*Math.sin(layout==="Circle"?Math.PI/count:Math.PI/(2*(count-1)));
}
export function arrange(layout:Layout,count:number,spacing:number,center:Point,angle:number,floor:Floor){
  if(!Number.isInteger(count)||count<2||count>40||!Number.isFinite(spacing)||spacing<=0||!Number.isFinite(angle))return;
  const radius=spacing/spacingFactor(layout,count),points:Point[]=[];
  for(let i=0;i<count;i++){
    const fraction=i/(count-1)-.5;
    const distance=layout==="Line"?fraction*2*radius:radius;
    const heading=angle-(layout==="Line"?0:layout==="Fan"?Math.PI*fraction:2*Math.PI*i/count);
    const x=center[0]+distance*Math.cos(heading),y=center[1]+distance*Math.sin(heading);
    const z=floor(x,y);
    if(z===undefined)return;
    points.push([x,y,z]);
  }
  return points;
}
export function freeSlots(count:number,layers:Layer[]){
  const used=new Set<string>();
  for(const layer of layers)for(const m of layer.marks){
    const who=m.assignment?.who;
    if(who?.kind==="slot")used.add(who.name);
  }
  let next=1;
  return Array.from({length:count},()=>{
    while(used.has("Slot "+next))next++;
    return next++;
  });
}
export function slotMarks(points:Point[],layers:Layer[]):Mark[]{
  const slots=freeSlots(points.length,layers);
  return points.map((point,i)=>({start:0,end:0,note:"",point,token:"Slot",assignment:{who:{kind:"slot",name:"Slot "+slots[i]}}}));
}
// A simultaneous set of formation slots gets one clip. Ordinary drawings and
// slots with distinct intervals keep independent handles.
export function formationClips(layer:Layer){
  const grouped=new Map<string,Mark[]>(),clips=new Map<Mark,Mark[]>();
  for(const mark of layer.marks){
    if(!mark.token||mark.to||layer.rule.trigger.kind!=="clips")continue;
    const key=mark.start+"/"+mark.end;
    let group=grouped.get(key);
    if(!group)grouped.set(key,group=[]);
    group.push(mark);clips.set(mark,group);
  }
  return clips;
}
export function formationSummary(layer:Layer){
  return layer.rule.trigger.kind==="clips"?undefined:spacingSummary(layer.marks);
}
export function spacingSummary(marks:Mark[]){
  if(marks.length<2||!marks.every(m=>m.token&&!m.to))return;
  let gap=Infinity;
  for(let i=1;i<marks.length;i++)for(let j=0;j<i;j++){
    const [x,y]=marks[i].point,[u,v]=marks[j].point;
    gap=Math.min(gap,(x-u)**2+(y-v)**2);
  }
  return marks.length+" positions · "+Math.sqrt(gap).toFixed(1)+" yd minimum";
}
// Transform from the original points on every pointer event. Reject the
// entire step when any destination is unsupported, including arrow tips.
export function beginMove(marks:Mark[],floor:Floor){
  const original=marks.map(({point,to,shape})=>({point,to,shape}));
  const vertices=original.flatMap(verticesOf);
  const cx=vertices.reduce((sum,p)=>sum+p[0],0)/vertices.length;
  const cy=vertices.reduce((sum,p)=>sum+p[1],0)/vertices.length;
  return {
    cx,cy,
    restore(){marks.forEach((m,i)=>Object.assign(m,original[i]));},
    move(dx:number,dy:number,angle=0,scale=1){
      if(![dx,dy,angle,scale].every(Number.isFinite)||scale<=0)return false;
      const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
      function shifted([x,y]:Point):Point|undefined{
        const u=angle||scale!==1?cx+(x-cx)*c-(y-cy)*s+dx:x+dx;
        const v=angle||scale!==1?cy+(x-cx)*s+(y-cy)*c+dy:y+dy;
        const z=floor(u,v);
        if(z!==undefined)return [u,v,z];
      }
      const result:{point:Point;to?:Point;shape?:Shape}[]=[];
      for(const row of original){
        const point=shifted(row.point),to=row.to&&shifted(row.to);
        if(!point||row.to&&!to)return false;
        let shape:Shape|undefined;
        if(row.shape){
          const points:Point[]=[];
          for(const vertex of row.shape.points){
            const p=shifted(vertex);
            if(!p)return false;
            points.push(p);
          }
          shape={...row.shape,points};
        }
        result.push({point,to,shape});
      }
      marks.forEach((m,i)=>Object.assign(m,result[i]));
      return true;
    }
  };
}
