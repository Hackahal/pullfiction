import type { Display } from "../src/appearance.ts";
import { readModel } from "../src/model.ts";
import { modelDraws, modelKey } from "../src/model-assets.ts";
import { readTimeline } from "../src/animation.ts";
import { readRgba } from "../src/rgba.ts";

// Rasterize a small, static bust during report preparation. The browser never
// needs to load another encounter's skeletons or textures to display a chapter.
export function portrait(display:Display,read:(key:string)=>Uint8Array,framing?:{size:number;zoom:number;rise:number;angle:number}){
  const bytes=read(modelKey(display)),mesh=readModel(bytes);
  const {positions:p,normals:n,indices}=mesh;
  const {u,h,f,table}=readTimeline(bytes);
  const sockets=table(0x10c,2),points=table(0x104,48);
  function socket(k:number){
    if(k>=u(0x10c))return;
    const i=h(sockets+k*2);
    if(i>=u(0x104))return;
    const base=points+48*i;
    return [f(base+8),f(base+12),f(base+16)];
  }
  let high=-Infinity,low=Infinity;
  for(let i=2;i<p.length;i+=3){high=Math.max(high,p[i]);low=Math.min(low,p[i]);}
  const head=socket(11),top=socket(20),span=(high-low)*(head ? .38 : .68);
  const cx=head?.[0]??top?.[0]??0,cz=(head?.[2]??top?.[2]??high)-span*(head ? .06 : .23);
  const size=framing?.size??80,scale=size/span*(framing?.zoom??1);
  const cos=framing?Math.cos(framing.angle):.95,sin=framing?Math.sin(framing.angle):.31;
  const depth=new Float32Array(size*size).fill(-Infinity),pixels=Buffer.alloc(size*size*4);
  const v=Array.from({length:p.length/3},(_,i)=>{
    const x=p[i*3]-cx,y=p[i*3+1];
    return {x:size/2+scale*(y*cos+x*sin),y:size/2-(p[i*3+2]-cz+span*(framing?.rise??0))*scale,z:x*cos-y*sin,
      light:Math.max(.7,1+.32*n[i*3]-.23*n[i*3+1]+.3*n[i*3+2])};
  });
  const maps=new Map<string,ReturnType<typeof readRgba>>();
  for(const {batch,keys} of modelDraws(mesh,display)){
    if(batch.blend>2 || !keys.length)continue;
    const tex=maps.get(keys[0])??readRgba(read(keys[0]));
    maps.set(keys[0],tex);
    const uv=mesh.uvs[batch.layers[0].uv===1?1:0];
    for(let i=batch.start;i<batch.start+batch.count;i+=3){
      const ia=indices[i],ib=indices[i+1],ic=indices[i+2];
      const a=v[ia],b=v[ib],c=v[ic];
      const det=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if(Math.abs(det)<.00001)continue;
      const endX=Math.min(size-1,Math.max(a.x,b.x,c.x)),endY=Math.min(size-1,Math.max(a.y,b.y,c.y));
      for(let y=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)));y<=endY;y++)
        for(let x=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));x<=endX;x++){
          const l=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/det;
          const m=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/det,r=1-l-m;
          if(l<0 || m<0 || r<0)continue;
          const j=y*size+x,z=l*a.z+m*b.z+r*c.z;
          if(depth[j]>=z)continue;
          const tx=Math.floor((l*uv[2*ia]+m*uv[2*ib]+r*uv[2*ic])*tex.width)&(tex.width-1);
          const ty=Math.floor((l*uv[2*ia+1]+m*uv[2*ib+1]+r*uv[2*ic+1])*tex.height)&(tex.height-1);
          const s=(ty*tex.width+tx)*4;
          if(batch.blend && tex.data[s+3]<120)continue;
          depth[j]=z;
          const light=l*a.light+m*b.light+r*c.light;
          for(let k=0;k<3;k++)pixels[j*4+k]=Math.min(255,tex.data[s+k]*light);
          pixels[j*4+3]=255;
        }
    }
  }
  return pixels.toString("base64");
}
