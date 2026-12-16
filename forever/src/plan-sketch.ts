import rough from "roughjs";
import type {DrawingStyle,Mark,Point} from "./plan-document.ts";
import {distance,fillOf,roughnessOf,type Floor,type Outline} from "./plan-ink.ts";

type XY=[number,number];
// NodeNext treats the bundled CommonJS entry as a namespace.
const generator=(rough as unknown as typeof import("roughjs").default).generator();
const knots=new WeakMap<Outline,number[]>();

// Keep changes in terrain height and direction, but don't start a new ink
// stroke at every floor sample. Simplify in world space so the same strokes
// remain visible as the camera moves. A gap must never become a line.
export function sketchKnots(outline:Outline){
  const cached=knots.get(outline);
  if(cached)return cached;
  const v=outline.points,last=v.length-1;
  if(last<1||outline.gap)return [];
  const indices=[0],pending=[[0,last]];
  while(pending.length){
    const [i,j]=pending.pop()!,a=v[i]!,b=v[j]!;
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],len=x*x+y*y+z*z;
    let best=.06**2,at=-1;
    for(let k=i+1;k<j;k++){
      const p=v[k]!,u=p[0]-a[0],w=p[1]-a[1],h=p[2]-a[2];
      const t=len?Math.max(0,Math.min(1,(x*u+y*w+z*h)/len)):0;
      const error=(u-t*x)**2+(w-t*y)**2+(h-t*z)**2;
      if(error>best){best=error;at=k;}
    }
    if(at<0)indices.push(j);
    else pending.push([at,j],[i,at]);
  }
  knots.set(outline,indices);
  return indices;
}

export function strokes(points:XY[],roughness:number,dash:DrawingStyle["dash"],seed=1729,smooth=false){
  const options={seed,roughness,bowing:1.55,preserveVertices:false,disableMultiStroke:!!dash&&dash!=="solid"};
  return (smooth&&points.length>2?generator.curve(points,options):generator.linearPath(points,options)).sets[0].ops;
}

// Rough.js works in pixels. Give it a fixed local sheet at raid scale,
// independent of the camera, zoom, viewport and device pixel ratio.
export const unitsPerYard=12;
export type PenPath=(Point|undefined)[];

// When the camera enters a zone, clip the fill polygon to the visible
// depth range. Never join floor gaps or stroke an artificial cut edge.
export function clipDepth(shape:Outline,mat:readonly number[]):Point[]{
  if(!shape.closed||shape.gap)return [];
  let input=shape.points as Point[];
  for(const sign of [1,-1]){
    if(!input.length)break;
    const a=mat[3]+sign*mat[2],b=mat[7]+sign*mat[6],c=mat[11]+sign*mat[10],d=mat[15]+sign*mat[14];
    const depth=([x,y,z]:Point)=>a*x+b*y+c*z+d;
    const points:Point[]=[];
    let prev=input.at(-1)!,start=depth(prev);
    for(const p of input){
      const end=depth(p);
      if((start<0)!==(end<0)){
        const t=start/(start-end);
        points.push([prev[0]+t*(p[0]-prev[0]),prev[1]+t*(p[1]-prev[1]),prev[2]+t*(p[2]-prev[2])]);
      }
      if(end>=0)points.push(p);
      prev=p;start=end;
    }
    input=points;
  }
  return input;
}
type Ink={stroke?:PenPath;hatch?:PenPath;tip?:PenPath};
type Ops=ReturnType<typeof strokes>;

function onTerrain(ops:Ops,origin:Point,floor:Floor):PenPath{
  const path:PenPath=[];
  let x=0,y=0;
  function vertex(u:number,v:number){
    const a=origin[0]+u/unitsPerYard,b=origin[1]+v/unitsPerYard,z=floor(a,b);
    path.push(z===undefined?undefined:[a,b,z]);
  }
  for(const {op,data:d} of ops){
    if(op==="move"){
      if(path.length)path.push(undefined);
      x=d[0];y=d[1];vertex(x,y);continue;
    }
    const a=d[d.length-2],b=d[d.length-1];
    const count=Math.max(2,Math.ceil(Math.hypot(a-x,b-y)/unitsPerYard));
    if(count>2048||path.length+count>32768)return [];
    for(let i=1;i<=count;i++){
      const t=i/count,u=1-t;
      if(op==="lineTo")vertex(x*u+a*t,y*u+b*t);
      else vertex(u*u*u*x+3*u*u*t*d[0]+3*u*t*t*d[2]+t*t*t*a,
                  u*u*u*y+3*u*u*t*d[1]+3*u*t*t*d[3]+t*t*t*b);
    }
    x=a;y=b;
  }
  return path;
}

// Keep the dash phase continuous across the separate move commands that
// Rough.js emits at each segment. Zooming never slides dots along a line.
function dashPath(points:PenPath,period:number,paint:number,floor:Floor){
  const result:PenPath[]=[];
  let phase=0,previous:Point|undefined,run:PenPath|undefined;
  for(const p of points){
    if(!p){run=undefined;previous=undefined;continue;}
    if(previous){
      const a=previous,len=distance(a,p);
      if(len>1024)return points;
      const at=(d:number):Point|undefined=>{
        const x=a[0]+(p[0]-a[0])*d/len,y=a[1]+(p[1]-a[1])*d/len,z=floor(x,y);
        return z===undefined?undefined:[x,y,z];
      };
      for(let d=0;d<len;){
        if(!run&&phase<paint){run=[at(d)];result.push(run);}
        const remaining=(phase<paint?paint:period)-phase;
        const step=Math.min(remaining,len-d);
        d+=step;
        if(run)run.push(at(d));
        if(step===remaining){
          phase=phase<paint?paint:0;run=undefined;
        }else phase+=step;
        if(result.length>8192)return points;
      }
    }
    previous=p;
  }
  return result.flatMap(seg=>[undefined,...seg]);
}

function bake(shape:Outline,m:Mark,floor:Floor,rough:number,fill:ReturnType<typeof fillOf>):Ink{
  const dash=m.dash??"solid";
  const hatched=shape.closed&&(fill==="hatch"||fill==="cross");
  const ink:Ink={};
  if(shape.gap||(!hatched&&!rough&&dash==="solid"))return ink;
  const knots=sketchKnots(shape);
  if(knots.length<2)return ink;
  const origin=shape.points[0]!,points:XY[]=knots.map(i=>{
    const p=shape.points[i]!;
    return [(p[0]-origin[0])*unitsPerYard,(p[1]-origin[1])*unitsPerYard];
  });
  const weight=m.stroke??3;
  if(rough){
    const smooth=!!m.curved||!!m.radius;
    // Both passes should read as pen strokes even at the overview zoom.
    // Use fewer, longer sweeps on curves so the second pass never buzzes
    // around every individual terrain sample.
    const strength=rough===2?2.45:1.7;
    const pen=smooth?points.filter(([x,y],i)=>{
      if(!i||i===points.length-1)return true;
      const [a,b]=points[i-1],[u,v]=points[i+1];
      return i%2===0||Math.hypot(u-a,v-b)>70||Math.abs((u-a)*(y-b)-(v-b)*(x-a))>4*Math.hypot(u-a,v-b);
    }):points;
    const ops=strokes(pen,strength,dash,1729,smooth);
    const path=onTerrain(ops,origin,floor);
    if(path.length)ink.stroke=path;
    if(shape.head){
      const tip=points.at(-1)!;
      let j=points.length-2;
      while(j>0&&Math.hypot(tip[0]-points[j][0],tip[1]-points[j][1])<10)j--;
      const dx=tip[0]-points[j][0],dy=tip[1]-points[j][1],angle=Math.atan2(dy,dx);
      const size=Math.min(25,Math.hypot(dx,dy)*.85);
      const wing=(d:number):XY=>[tip[0]-size*Math.cos(angle+d),tip[1]-size*Math.sin(angle+d)];
      ink.tip=onTerrain(strokes([wing(-.43),tip,wing(.43)],strength*.68,"solid",739),origin,floor);
    }
  }
  if(dash!=="solid"){
    const dotted=dash==="dotted";
    ink.stroke=dashPath(ink.stroke??shape.points,(dotted?weight*2.7:15)/unitsPerYard,(dotted?.12:9)/unitsPerYard,floor);
  }
  if(hatched&&points.length>=3){
    const extent=points.reduce((d,p)=>Math.max(d,Math.abs(p[0]),Math.abs(p[1])),0);
    if(extent>24000)return ink;
    // Above roughness 1 the library may randomly skip scanlines before
    // seeding the fill. Keep the wash quieter than the perimeter.
    const hatch=generator.polygon(points,{seed:517,stroke:"none",fill:"#fff",roughness:rough===2?1:rough*.72,bowing:rough?2:1,maxRandomnessOffset:rough?3:2,
      fillStyle:fill==="cross"?"cross-hatch":"hachure",hachureAngle:-41,
      hachureGap:Math.max(7,weight*4,extent/180),disableMultiStrokeFill:true});
    const lines=hatch.sets.find(s=>s.type==="fillSketch");
    if(lines)ink.hatch=onTerrain(lines.ops,origin,floor);
  }
  return ink;
}

export function sketchCache(floor:Floor){
  const cache=new WeakMap<Outline,{style:DrawingStyle;ink:Ink}>();
  return (shape:Outline,m:Mark)=>{
    const row=cache.get(shape),s=row?.style;
    const roughness=roughnessOf(m),fill=fillOf(m),{stroke,dash}=m;
    if(row&&s&&s.roughness===roughness&&s.stroke===stroke&&s.dash===dash&&s.fill===fill)return row.ink;
    const ink=bake(shape,m,floor,roughness,fill);
    cache.set(shape,{style:{roughness,stroke,dash,fill},ink});
    return ink;
  };
}
