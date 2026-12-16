import type {Mark,Point,Shape} from "./plan-document.ts";

export type Drawing=Shape["kind"]|"arrow"|"ring";
export type Floor=(x:number,y:number)=>number|undefined;
export const inks={mint:"#8fffea",coral:"#ff937f",gold:"#ffda77",violet:"#c6a5ff"};
export const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const verticesOf=(m:Pick<Mark,"point"|"to"|"shape">)=>[m.point,...(m.shape?.points??(m.to?[m.to]:[]))];
// Edge i starts at vertex i. On a closed area the last edge leads back
// to the label anchor, which should stay put when the edge is split.
export function insertPoint(mark:Mark,edge:number,p:Point):Mark|undefined{
  // Bent arrows use the existing route format, including its arrowhead.
  const s=mark.to&&!mark.radius?{kind:"route" as const,points:[mark.to]}:mark.shape;
  if(!s||s.primitive||(s.kind!=="area"&&s.kind!=="route")||s.points.length>=255)return;
  const last=s.points.length;
  if(!Number.isInteger(edge)||edge<0||edge>last||edge===last&&s.kind!=="area")return;
  const a=edge?s.points[edge-1]:mark.point,b=s.points[edge]??mark.point;
  if(distance(a,p)<=.05||distance(b,p)<=.05)return;
  const points=s.points.slice();
  points.splice(edge,0,p);
  if(s.kind==="area"&&!simpleArea([mark.point,...points]))return;
  return {...mark,to:undefined,shape:{...s,points}};
}

export function snapDirection(a:Point,b:Point,floor:Floor){
  const step=Math.PI/12;
  return polar(a,Math.round(heading(a,b)/step)*step,distance(a,b),floor);
}

export function boxCorners(a:Point,b:Point,floor:Floor,square=false,center=false):Point[]|undefined{
  let dx=b[0]-a[0],dy=b[1]-a[1];
  if(square){
    const side=Math.max(Math.abs(dx),Math.abs(dy));
    dx=(dx<0?-1:1)*side;dy=(dy<0?-1:1)*side;
  }
  if(Math.abs(dx)<.05||Math.abs(dy)<.05)return;
  const x=a[0]-(center?dx:0),y=a[1]-(center?dy:0),u=a[0]+dx,v=a[1]+dy;
  const points:Point[]=[];
  for(const [px,py] of [[x,y],[u,y],[u,v],[x,v]]){
    const z=floor(px,py);
    if(z===undefined)return;
    points.push([px,py,z]);
  }
  return points;
}

export function boxOutline(m:Mark){
  if(m.shape?.kind!=="area"||m.shape.points.length!==3)return false;
  const [a,b,c,d]=verticesOf(m);
  return a[1]===b[1]&&b[0]===c[0]&&c[1]===d[1]&&d[0]===a[0];
}

export function resizeStroke(m:Mark,bounds:Point[],index:number,p:Point,floor:Floor,uniform:boolean,center:boolean){
  if(!m.shape||bounds.length!==4)return;
  const corner=bounds[index],opposite=bounds[(index+2)%4];
  const x=center?(opposite[0]+corner[0])/2:opposite[0],y=center?(opposite[1]+corner[1])/2:opposite[1];
  let sx=(p[0]-x)/(corner[0]-x),sy=(p[1]-y)/(corner[1]-y);
  if(uniform){
    const factor=Math.max(Math.abs(sx),Math.abs(sy));
    sx=(sx<0?-1:1)*factor;sy=(sy<0?-1:1)*factor;
  }
  if(!Number.isFinite(sx+sy)||Math.min(Math.abs(sx),Math.abs(sy))<.001)return;
  const points:Point[]=[];
  for(const v of verticesOf(m)){
    const u=x+(v[0]-x)*sx,w=y+(v[1]-y)*sy,z=floor(u,w);
    if(z===undefined)return;
    points.push([u,w,z]);
  }
  return {...m,point:points[0],shape:{...m.shape,points:points.slice(1)}};
}
export const toolOf=(m:Mark):Drawing|undefined=>m.shape?.kind??(m.to?"arrow":m.radius?"ring":undefined);
export function drawingName(m:Mark){
  const tool=toolOf(m);
  return m.note||(m.shape?.primitive==="ellipse"?"Ellipse":m.shape?.primitive==="diamond"?"Diamond":boxOutline(m)?"Rectangle":
    tool==="route"?(m.head===false?"Line":"Arrow"):tool?tool[0].toUpperCase()+tool.slice(1):"Position");
}
export const colorOf=(m:Mark)=>m.ink??(m.shape?.kind==="area"||m.shape?.kind==="cone"?"coral":"mint");
export const paintColor=(m:Mark)=>m.color??inks[colorOf(m)];
export const hasFill=(m:Mark)=>!!m.radius||m.shape?.kind==="cone"||m.shape?.kind==="area";
// Unit indicators need a precise edge. Recorded routes and crossing lanes
// stay on the ground, even when their coordinates come from the log.
const unitModes=new Set<NonNullable<Mark["replay"]>>([
  "caster","facing","groups","adds","toAdd","addAura","recipient","kick","toRemoval",
]);
export const tracksUnit=(m:Mark)=>!!m.anchor||!!m.replay&&unitModes.has(m.replay);
export const roughnessOf=(m:Mark)=>tracksUnit(m)?0:m.roughness??0;
export const fillOf=(m:Mark)=>tracksUnit(m)&&m.fill!=="clear"?"solid":m.fill??(m.shape?"hatch":"solid");
export const heading=(a:Point,b:Point)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
export function polar(p:Point,angle:number,length:number,floor:Floor):Point|undefined{
  const x=p[0]+length*Math.cos(angle),y=p[1]+length*Math.sin(angle),z=floor(x,y);
  if(z!==undefined)return [x,y,z];
}
export function reach(mark:Mark){
  const tip=mark.to??mark.shape?.points[0];
  return tip?distance(mark.point,tip):mark.radius??0;
}
export function perimeter(points:Point[],close=false){
  let total=close&&points.length?distance(points[0],points.at(-1)!):0;
  for(let i=1;i<points.length;i++)total+=distance(points[i-1],points[i]);
  return total;
}
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
export function area(points:Point[]){
  let sum=0;
  for(let i=2;i<points.length;i++)sum+=cross(points[0],points[i-1],points[i]);
  return Math.abs(sum)*.5;
}
// A polygon is a single closed boundary. A bow tie or a retraced edge has
// no unambiguous inside. Keep concave outlines intact.
export function simpleArea(p:Point[]){
  const n=p.length;
  if(n<3||area(p)<.001)return false;
  const separate=(a:number,b:number,c:number,d:number)=>Math.max(a,b)<Math.min(c,d)||Math.max(c,d)<Math.min(a,b);
  for(let i=0;i<n;i++){
    const a=p[i],b=p[(i+1)%n],prev=p[(i+n-1)%n];
    if(distance(a,b)<.001)return false;
    if(Math.abs(cross(prev,a,b))<1e-8&&(prev[0]-a[0])*(b[0]-a[0])+(prev[1]-a[1])*(b[1]-a[1])>0)return false;
    for(let j=i+2;j<n;j++){
      if(!i&&j===n-1)continue;
      const c=p[j],d=p[(j+1)%n];
      if(separate(a[0],b[0],c[0],d[0])||separate(a[1],b[1],c[1],d[1]))continue;
      if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return false;
    }
  }
  return true;
}
export function makeDrawing(kind:Drawing,points:Point[],angle=90):Mark|undefined{
  if(points.length<2||points.length>256||!perimeter(points))return;
  const [point,...rest]=points;
  const mark:Mark={point,start:0,end:0,note:({arrow:"",ring:"Stack here",cone:"Face away",route:"",area:"Keep out",freehand:""})[kind]};
  if(kind==="area"&&!simpleArea(points))return;
  if(kind==="arrow"&&rest.length===1)mark.to=rest[0];
  else if(kind==="arrow")mark.shape={kind:"route",points:rest};
  else if(kind==="ring"){
    mark.radius=distance(point,rest[0]);
    if(mark.radius<.1||mark.radius>1000)return;
  }
  else if(kind==="cone"){
    if(!Number.isFinite(angle)||angle<5||angle>355)return;
    mark.shape={kind,angle,points:[rest[0]]};
  }else mark.shape={kind,points:rest};
  return mark;
}
// An inner radius turns a cone into an editable area. Start at the outer
// midpoint so the label stays centered on the band.
export function arcArea(center:Point,tip:Point,angle:number,inner:number,floor:Floor){
  const outer=distance(center,tip),direction=heading(center,tip);
  if(!(inner>0&&inner<outer&&angle>=5&&angle<=355))return;
  const vertices:Point[]=[];
  const half=Math.ceil(angle/16);
  const step=Math.PI*angle/(360*half);
  // Walk the outside from the midpoint to one edge, back along the
  // inside to the opposite edge, then finish the outside.
  function add(radius:number,i:number){
    const p=polar(center,direction+i*step,radius,floor);
    if(p)vertices.push(p);
    return !!p;
  }
  for(let i=0;i<=half;i++)if(!add(outer,i))return;
  for(let i=half;i>=-half;i--)if(!add(inner,i))return;
  for(let i=-half;i<0;i++)if(!add(outer,i))return;
  return makeDrawing("area",vertices);
}
// Interpolate in arena coordinates, before sampling the floor. The cursor,
// the path animation and the outline must all use the same bend.
export function bendPoint(points:Point[],edge:number,t:number,closed:boolean):Point{
  const n=points.length,a=points[edge],b=points[(edge+1)%n];
  if(n===2&&!closed){
    // A two-handle round arrow bows gently, with both ends pinned.
    const d=distance(a,b),offset=4*t*(1-t)*Math.min(.095,2.5/(d||1));
    return [a[0]+t*(b[0]-a[0])-offset*(b[1]-a[1]),
            a[1]+t*(b[1]-a[1])+offset*(b[0]-a[0]),a[2]+t*(b[2]-a[2])];
  }
  const prev=edge?points[edge-1]:closed?points[n-1]:a;
  const next=points[edge+2]??(closed?points[(edge+2)%n]:b);
  const u=1-t,d=distance(a,b);
  const first=u*u*t*Math.min(.5,d/(distance(prev,b)||1));
  const last=u*t*t*Math.min(.5,d/(distance(a,next)||1));
  const at=(i:number)=>a[i]*u*u*(1+2*t)+b[i]*t*t*(1+2*u)+first*(b[i]-prev[i])-last*(next[i]-a[i]);
  return [at(0),at(1),at(2)];
}
export function geometryOf(m:Mark):Point[]{
  const v=verticesOf(m);
  if(m.shape?.primitive){
    const [a,b,,d]=v;
    const at=(s:number,t:number):Point=>{
      const axis=(i:number)=>a[i]+s*(b[i]-a[i])+t*(d[i]-a[i]);
      return [axis(0),axis(1),axis(2)];
    };
    if(m.shape.primitive==="ellipse"){
      return Array.from({length:64},(_,i)=>at(.5+.5*Math.cos(i*Math.PI/32),.5+.5*Math.sin(i*Math.PI/32)));
    }
    const tips=[at(.5,0),at(1,.5),at(.5,1),at(0,.5)];
    if(!m.curved)return tips;
    const rounded:Point[]=[];
    for(let i=0;i<4;i++){
      const left=tips[(i+3)%4],tip=tips[i],right=tips[(i+1)%4];
      for(let j=0;j<=5;j++){
        const s=(1-j/5)**2*.14,t=(j/5)**2*.14;
        const axis=(k:number)=>tip[k]+s*(left[k]-tip[k])+t*(right[k]-tip[k]);
        rounded.push([axis(0),axis(1),axis(2)]);
      }
    }
    return rounded;
  }
  if(!m.curved||v.length<2)return v;
  // A pair of recorded samples gives no evidence of a left or right turn.
  if(v.length===2&&(!m.to||m.replay==="facing"))return v;
  const out:Point[]=[],closed=m.shape?.kind==="area";
  if(boxOutline(m)){
    // Round the corners without pushing a rectangle outside its bounds.
    const inset=Math.min(distance(v[0],v[1]),distance(v[1],v[2]))*.22;
    for(let i=0;i<4;i++){
      const a=v[(i+3)%4],b=v[i],c=v[(i+1)%4];
      for(let j=0;j<=6;j++){
        const t=j/6,u=1-t,s=u*u*inset/distance(a,b),q=t*t*inset/distance(b,c);
        const at=(k:number)=>b[k]+(a[k]-b[k])*s+(c[k]-b[k])*q;
        out.push([at(0),at(1),at(2)]);
      }
    }
    return out;
  }
  out.push(v[0]);
  for(let i=0;i<v.length-(closed?0:1);i++){
    const b=v[(i+1)%v.length],steps=Math.min(24,Math.max(3,Math.ceil(distance(v[i],b)*2)));
    for(let j=1;j<steps;j++)out.push(bendPoint(v,i,j/steps,closed));
    if(i+1<v.length)out.push(b);
  }
  return out;
}

export function drawingMeasure(m:Mark){
  const kind=toolOf(m);
  if(kind==="area")return area(geometryOf(m)).toFixed(1)+" yd²";
  if(kind==="route"||kind==="freehand")return perimeter(geometryOf(m)).toFixed(1)+" yd";
  return reach(m).toFixed(1)+" yd"+(kind==="cone"?" · "+m.shape!.angle+"°":"");
}

type Sample=Point|undefined;
export type Outline={points:Sample[];closed:boolean;head:boolean;gap:boolean};
export function outline(m:Mark,floor:Floor):Outline{
  const kind=toolOf(m),closed=kind==="area"||kind==="cone"||kind==="ring";
  const points:Sample[]=[],center=m.point;
  // Bound work for malformed or very long imported segments. Do not join
  // distant samples across an unknown stretch of terrain.
  function line(a:Point,b:Point){
    const steps=Math.ceil(distance(a,b)/.75);
    if(steps>1024||points.length+steps>8192)points.push(undefined);
    else for(let j=1;j<steps;j++){
      const u=j/steps,x=a[0]+u*(b[0]-a[0]),y=a[1]+u*(b[1]-a[1]),z=floor(x,y);
      points.push(z===undefined?undefined:[x,y,z]);
    }
    points.push(b);
  }
  if(kind==="ring"||kind==="cone"){
    const radius=reach(m);
    const cone=kind==="cone",arc=cone?m.shape!.angle!*Math.PI/180:2*Math.PI;
    const start=cone?heading(center,m.shape!.points[0])-arc/2:0;
    const count=Math.max(16,Math.min(1024,Math.ceil(Math.max(arc*10,arc*radius/.75))));
    if(cone)points.push(center);
    for(let i=0;i<=count;i++){
      const p=polar(center,start+arc*i/count,radius,floor);
      if(!i&&cone&&p)line(center,p);
      else points.push(p);
    }
    const last=points.at(-1);
    if(cone&&last)line(last,center);
    // A unit range is a horizontal distance, even at the edge of the
    // terrain mesh. Use the unit's plane for the entire rim in that case.
    if(!cone&&tracksUnit(m)&&points.includes(undefined)){
      for(let i=0;i<=count;i++){
        const angle=arc*i/count;
        points[i]=[center[0]+radius*Math.cos(angle),center[1]+radius*Math.sin(angle),center[2]];
      }
      return {points,closed,head:false,gap:false};
    }
    // A footprint belongs to one combat surface. Adjacent samples are
    // normally less than a yard apart, but a vertical ray can jump onto
    // a canopy or through a platform. Keep the entire footprint in its
    // anchor plane in that case, preserving gaps and true sloping floors.
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(!a||!b||Math.abs(a[2]-b[2])<=Math.max(3,2*distance(a,b)))continue;
      for(let j=0;j<points.length;j++){
        const p=points[j];
        if(p)points[j]=[p[0],p[1],center[2]];
      }
      break;
    }
  }else{
    const vertices=geometryOf(m);
    const onFloor=(p:Point):Sample=>{
      if(!m.curved&&!m.shape?.primitive||vertices.length<3)return p;
      const z=floor(p[0],p[1]);
      return z===undefined?undefined:[p[0],p[1],z];
    };
    points.push(onFloor(vertices[0]));
    for(let i=1;i<vertices.length+(closed?1:0);i++){
      const b=vertices[i%vertices.length];
      line(vertices[i-1],b);
      points[points.length-1]=onFloor(b);
    }
  }
  return {points,closed,head:m.head!==false&&(kind==="arrow"||kind==="route"),gap:points.includes(undefined)};
}
export function outlineCache(floor:Floor){
  // Editing replaces point arrays and shape records. Camera and playback
  // changes only reproject these samples, never resample the floor.
  const cache=new WeakMap<Mark,Pick<Mark,"point"|"to"|"shape"|"radius"|"head"|"curved">&{unit:boolean;value:Outline}>();
  return (m:Mark)=>{
    const row=cache.get(m),unit=tracksUnit(m);
    if(row&&row.unit===unit&&row.point===m.point&&row.to===m.to&&row.shape===m.shape&&row.radius===m.radius&&row.head===m.head&&row.curved===m.curved)return row.value;
    const value=outline(m,floor);
    cache.set(m,{unit,point:m.point,to:m.to,shape:m.shape,radius:m.radius,head:m.head,curved:m.curved,value});
    return value;
  };
}
