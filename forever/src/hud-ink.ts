import {Matrix4,Vector3,type Camera} from "three";
import type {Mark,Point} from "./plan-document.ts";
import {clipDepth,sketchCache,unitsPerYard,type PenPath} from "./plan-sketch.ts";
import {paintColor,fillOf,roughnessOf,outlineCache,type Floor,type Outline} from "./plan-ink.ts";

export function projection(){
  const v=new Vector3();
  return (p:Point,camera:Camera)=>{
    v.fromArray(p).project(camera);
    if(Math.abs(v.z)>1||!Number.isFinite(v.x+v.y))return;
    return {x:(1+v.x)*innerWidth/2,y:(1-v.y)*innerHeight/2};
  };
}

// Editing and playback share a single transparent surface. A projected path
// is reused for ink, outline, fill and picking. No per-frame SVG parsing.
export function inkRenderer(floor:Floor){
  const sample=outlineCache(floor),matrix=new Matrix4(),v=new Vector3();
  const surface=document.createElement("canvas"),ctx=surface.getContext("2d")!;
  surface.className="planArt";surface.setAttribute("aria-hidden","true");
  let dirty=false,ratio=1,width=0,height=0,scaleY=1;
  const sketch=sketchCache(floor);
  const badges=new Map<string,HTMLCanvasElement>();
  // Review has no draggable buttons. Reuse the same high-resolution badge
  // as the camera moves, compositing it above the ink in a single canvas.
  function slot(id:string,x:number,y:number){
    if(x < -16||y < -16||x>width+16||y>height+16)return;
    ready();
    let badge=badges.get(id);
    if(!badge){
      badge=document.createElement("canvas");badge.width=badge.height=64;
      const b=badge.getContext("2d")!;
      b.scale(2,2);
      b.shadowColor="#0007";b.shadowBlur=6;b.shadowOffsetY=3;
      b.beginPath();b.arc(16,16,12,0,Math.PI*2);b.fillStyle="#0f282c";b.fill();
      b.shadowColor="transparent";
      b.beginPath();b.arc(16,16,10.5,0,Math.PI*2);b.fillStyle="#87e8da";b.fill();
      b.font='700 11px "Segoe UI",sans-serif';b.textAlign="center";b.textBaseline="middle";
      b.fillStyle="#0a1a1c";b.fillText(id,16,16,19);badges.set(id,badge);
    }
    ctx.drawImage(badge,x-16,y-16,32,32);
  }
  function projectInk(points:PenPath,clipped=false){
    const path=new Path2D();
    let drawing=false;
    for(const p of points){
      if(!p||Math.abs(v.fromArray(p).applyMatrix4(matrix).z)>(clipped?1.00001:1)||!Number.isFinite(v.x+v.y)){
        drawing=false;continue;
      }
      const x=(1+v.x)*width/2,y=(1-v.y)*height/2;
      if(drawing)path.lineTo(x,y);else path.moveTo(x,y);
      drawing=true;
    }
    return path;
  }
  function begin(camera:Camera,w:number,h:number){
    width=w;height=h;scaleY=Math.abs(camera.projectionMatrix.elements[5])*h/(2*unitsPerYard);
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!dirty)return;
    ctx.clearRect(0,0,surface.width/ratio,surface.height/ratio);
    dirty=false;
  }
  function ready(){
    if(dirty)return;
    dirty=true;
    ratio=Math.min(2,devicePixelRatio);
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if(w!==surface.width||h!==surface.height){surface.width=w;surface.height=h;}
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.lineJoin=ctx.lineCap="round";
  }
  function stroke(path:Path2D,color:string,width:number){
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(path);
  }
  function link(x:number,y:number,u:number,v:number,estimate:boolean,inside:boolean){
    ready();
    const path=new Path2D();path.moveTo(x,y);path.lineTo(u,v);
    if(estimate)ctx.setLineDash([4,6]);
    const color=estimate?"#c6d9eb":inside?"#87e8da":"#ffad9a";
    stroke(path,"#09151f",4.5);stroke(path,color,2.5);
    if(estimate)ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(u,v,3,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle="#09151f";ctx.lineWidth=1.5;ctx.stroke();
  }
  function leader(x:number,y:number,u:number,v:number,color:string){
    ready();
    const line=new Path2D();line.moveTo(x,y);line.lineTo(u,v);
    stroke(line,"#06151ce0",4);stroke(line,color,2);
  }
  // Fixed screen-space registration mark, deliberately unlike an area ring.
  function planOrigin(x:number,y:number,alpha=1){
    if(x< -12||y< -12||x>width+12||y>height+12)return;
    ready();
    const p=new Path2D();
    p.moveTo(x,y-7);p.lineTo(x+7,y);p.lineTo(x,y+7);p.lineTo(x-7,y);p.closePath();
    ctx.globalAlpha=alpha;ctx.fillStyle="#0d2028";ctx.fill(p);
    stroke(p,"#071117",4);stroke(p,"#8fffea",2);ctx.globalAlpha=1;
  }
  function trace(m:Mark,shape:Outline,group=false,selected=false,density?:number){
    const line=new Path2D(),color=paintColor(m),thickness=m.stroke??3;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    let broken=false,pen=false,lastX=0,lastY=0,fromX=0,fromY=0,tail=false;
    const rough=density===undefined?roughnessOf(m):0;
    const baked=density===undefined?sketch(shape,m):undefined;
    for(let i=0;i<shape.points.length;i++){
      const p=shape.points[i];
      if(!p||Math.abs(v.fromArray(p).applyMatrix4(matrix).z)>1||!Number.isFinite(v.x+v.y)){
        broken=true;pen=tail=false;continue;
      }
      const x=(1+v.x)*width/2,y=(1-v.y)*height/2;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      if(pen&&Math.abs(lastX-x)+Math.abs(lastY-y)<.2)continue;
      if(pen)line.lineTo(x,y);else line.moveTo(x,y);
      if(!pen||Math.hypot(x-fromX,y-fromY)>12){
        fromX=pen?lastX:x;fromY=pen?lastY:y;
      }
      tail=pen;lastX=x;lastY=y;pen=true;
    }
    ready();
    const p=m.point,e=matrix.elements;
    const depth=e[3]*p[0]+e[7]*p[1]+e[11]*p[2]+e[15];
    // Preserve pen weight up close, with a legibility floor at raid zoom.
    const scale=Math.min(3,scaleY/Math.max(.001,depth));
    const fill=fillOf(m);
    let interior:Path2D|undefined;
    if(shape.closed&&!shape.gap&&fill!=="clear"&&density===undefined){
      interior=broken?projectInk(clipDepth(shape,e),true):line;
      interior.closePath();
      ctx.fillStyle=color+(group?"10":fill==="solid"?"36":"19");ctx.fill(interior);
      if(baked?.hatch?.length){
        ctx.save();ctx.clip(interior);
        stroke(projectInk(baked.hatch),color+(fill==="cross"?"68":"88"),Math.max(.55,thickness*.55*scale));
        ctx.restore();
      }
    }
    if(density!==undefined){
      // A thin rim and a foot marker keep overlapping circles legible.
      // Avoid stacking translucent fills over the raid and its spell effects.
      ctx.globalAlpha*=density;
      stroke(line,"#06101799",3);
      stroke(line,color,selected?2.5:1.55);
      v.fromArray(m.point).applyMatrix4(matrix);
      if(Math.abs(v.z)<=1&&Number.isFinite(v.x+v.y)){
        const dot=new Path2D();
        dot.arc((1+v.x)*width/2,(1-v.y)*height/2,3,0,Math.PI*2);
        stroke(dot,"#061017",2);ctx.fillStyle=color;ctx.fill(dot);
      }
      return {line,left,right,top,bottom,interior:undefined};
    }
    const planned=!!(m.spell||m.stamp||m.groundSpell);
    const dashed=planned&&!m.dash&&!baked?.stroke;
    const inkLine=baked?.stroke?projectInk(baked.stroke):line;
    const tip=baked?.tip&&projectInk(baked.tip);
    if(selected){
      stroke(line,"#06111388",thickness+6);
      stroke(line,"#eaffff99",thickness+3.5);
    }
    if(dashed)ctx.setLineDash([9,6]);
    const inkWidth=rough?thickness*Math.max(1,scale):thickness;
    const shadow=rough?"#06111999":"#05151bec",halo=inkWidth+(rough?1.8:3);
    stroke(inkLine,shadow,halo);
    if(tip)stroke(tip,shadow,halo);
    stroke(inkLine,color,inkWidth);
    if(tip)stroke(tip,color,inkWidth);
    if(dashed)ctx.setLineDash([]);
    if(shape.head&&tail&&!tip){
      const angle=Math.atan2(lastY-fromY,lastX-fromX);
      const arrow=new Path2D();arrow.moveTo(lastX,lastY);
      for(const [delta,len] of [[-.5,20],[0,13],[.5,20]]){
        arrow.lineTo(lastX-len*Math.cos(angle+delta),lastY-len*Math.sin(angle+delta));
      }
      arrow.closePath();ctx.fillStyle=color;ctx.fill(arrow);stroke(arrow,"#05151b",1.7);
    }
    return {line,left,right,top,bottom,interior};
  }
  function path(){
    let line:ReturnType<typeof trace>|undefined,ring:typeof line,ringMark:Mark|undefined;
    let bands:{key:Outline;parts:Outline[]}|undefined;
    function hide(){line=ring=undefined;}
    let lastRing:{center:Point;radius:number;outline:Outline}|undefined;
    function draw(m:Mark,group=false,alpha=1,selected=false,density?:number){
      ctx.globalAlpha=alpha;
      if(m.radius&&m.to){
        // Earlier plans could combine an arrow with a ring at its origin.
        if(!ringMark||ringMark.point!==m.point||ringMark.radius!==m.radius||paintColor(ringMark)!==paintColor(m)
          ||ringMark.anchor!==m.anchor||ringMark.replay!==m.replay||ringMark.roughness!==m.roughness||ringMark.dash!==m.dash
          ||ringMark.stroke!==m.stroke||ringMark.fill!==m.fill)ringMark={...m,to:undefined};
        ring=trace(ringMark,sample(ringMark),group,selected);
      }else ring=undefined;
      if(density!==undefined&&m.radius){
        // Reproject while paused without resampling terrain for a stationary raid.
        if(!lastRing||lastRing.radius!==m.radius||lastRing.center.some((p,i)=>p!==m.point[i]))
          lastRing={center:m.point,radius:m.radius,outline:sample(m)};
        line=trace(m,lastRing.outline,group,selected,density);
        ctx.globalAlpha=1;
        return;
      }
      const outline=sample(m);
      line=trace(m,outline,group,selected);
      if(m.bands?.length&&(m.radius||m.shape?.kind==="cone")){
        if(bands?.key!==outline){
          const parts=m.bands.map(f=>{
            if(!m.shape)return sample({...m,radius:m.radius!*f});
            const tip=m.shape.points[0],p=m.point;
            const x=p[0]+(tip[0]-p[0])*f,y=p[1]+(tip[1]-p[1])*f;
            return sample({...m,shape:{...m.shape,points:[[x,y,floor(x,y)??p[2]]]}});
          });
          bands={key:outline,parts};
        }
        for(const part of bands.parts)trace(m,part,group);
      }
      ctx.globalAlpha=1;
    }
    function hit(x:number,y:number,inside=false){
      if(!line)return false;
      function test(p:NonNullable<typeof line>){
        if(inside)return !!p.interior&&ctx.isPointInPath(p.interior,x*ratio,y*ratio);
        if(x<p.left-8||x>p.right+8||y<p.top-8||y>p.bottom+8)return false;
        ctx.lineWidth=16;
        return ctx.isPointInStroke(p.line,x*ratio,y*ratio);
      }
      return test(line)||!!ring&&test(ring);
    }
    return {draw,hide,hit};
  }
  return {surface,begin,path,sample,link,slot,leader,planOrigin};
}
