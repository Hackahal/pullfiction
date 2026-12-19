import {atmosphere} from "./atmosphere.ts";
import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type { Beam } from "./beam-events.ts";
import type { Textures } from "./texture.ts";
import { BEAM_ORIGIN } from "./effect-data.ts";

type Placement = (key:string,slot:number,t:number,out:T.Matrix4)=>boolean;
const limit=256, keep=.75;

function seed(beam:Beam) {
  let s=Math.imul(beam.spell,2654435761)^beam.start;
  for (const c of beam.from+">"+beam.to) s=Math.imul(s^c.charCodeAt(0),16777619);
  return s;
}

function jitter(seed:number,tick:number) {
  // Xorshift alone is linear over XOR. Mix in the tick nonlinearly to
  // avoid correlating different strands and axes of the same sample.
  let s=seed ^ Math.imul(tick,0x9e3779b9);
  s=Math.imul(s^(s>>>16),0x7feb352d);
  s^=s<<13; s^=s>>>17; s^=s<<5;
  return (s>>>8)/8388608-1;
}

// Benilla's .75 prior + .25 fresh, on a replay-anchored 60 Hz clock. After
// 32 samples the previous weight is <0.00011. Reconstruct that bounded history
// directly so scrubbing, pausing and rendering at another FPS are identical.
function noise(seed:number,at:number) {
  const frame=Math.floor(at), first=Math.max(0,frame-32);
  let value=jitter(seed,first);
  for(let i=first+1;i<=frame;i++) value=keep*value+(1-keep)*jitter(seed,i);
  return value+(at-frame)*(1-keep)*(jitter(seed,frame+1)-value);
}

function batch(scene:T.Scene,load:Textures,key:string,beams:Beam[],place:Placement,observe?:(b:Beam)=>void,strict=false,textureTint?:(key:string)=>T.Vector3) {
  const times=beams.flatMap(b=>[{t:b.start,n:b.strands},{t:b.end,n:-b.strands}]);
  let active=0, peak=0;
  for(const event of times.sort((a,b)=>a.t-b.t || a.n-b.n)) peak=Math.max(peak,active+=event.n);
  const buffer=new T.InterleavedBuffer(new Float32Array(20*limit*peak),5).setUsage(T.DynamicDrawUsage);
  const geometry=new T.BufferGeometry();
  geometry.name="channel-beams";
  geometry.setAttribute("position",new T.InterleavedBufferAttribute(buffer,3,0));
  geometry.setAttribute("uv",new T.InterleavedBufferAttribute(buffer,2,3));
  const indices=[];
  for(let i=0;i<4*limit*peak;i+=4) indices.push(i,i+1,i+2,i,i+2,i+3);
  geometry.setIndex(indices);
  const material=new WorldMaterial({
    uniforms:{image:{value:load(key,1)}}, // Repeat along the beam, clamp across it.
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D image;
      void main(){gl_FragColor=texture2D(image,coord);}
    `,
    transparent:true, side:T.DoubleSide, forceSinglePass:true, depthWrite:false,
    blending:T.CustomBlending, blendSrc:T.SrcAlphaFactor, blendDst:T.OneFactor,
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.visible=mesh.frustumCulled=false;
  scene.add(mesh);
  const samples=beams.map(b=>({b,seed:seed(b)}));
  const matrix=new T.Matrix4(), from=new T.Vector3(), to=new T.Vector3(), center=new T.Vector3();
  const next=new T.Vector3(), last=new T.Vector3(), perp=new T.Vector3(), offset=new T.Vector3();
  const top=new T.Vector3(), bottom=new T.Vector3(), prevTop=new T.Vector3(), prevBottom=new T.Vector3();
  let cursor=0;
  function vertex(p:T.Vector3,u:number,v:number) {
    const i=cursor++*5;
    buffer.array[i]=p.x;
    buffer.array[i+1]=p.y;
    buffer.array[i+2]=p.z;
    buffer.array[i+3]=u;
    buffer.array[i+4]=v;
  }
  return (t:number,forward:T.Vector3,visible?:(from:string)=>boolean)=>{
    cursor=0;
    for(let k=0;k<samples.length;k++) {
      const {b,seed}=samples[k];
      if (t<b.start || t>=b.end || visible&&!visible(b.from)) continue;
      if (!place(b.from,BEAM_ORIGIN,t,matrix)) {
        if (strict) throw Error("Missing beam origin for spell "+b.spell+" at "+t+"ms");
        continue;
      }
      from.setFromMatrixPosition(matrix);
      if (!place(b.to,b.attachment,t,matrix)) {
        if (strict) throw Error("Missing beam destination "+b.attachment+" for spell "+b.spell+" at "+t+"ms");
        if (b.attachment===34 || !place(b.to,34,t,matrix)) continue;
      }
      to.setFromMatrixPosition(matrix);
      const length=from.distanceTo(to);
      if(!Number.isFinite(length) || !length) continue;
      if(atmosphere.enabled&&textureTint)atmosphere.beam(from,to,textureTint(key),t-b.start,b.end-t);
      const before=cursor;
      const n=b.avgSegLen>0 ? Math.min(limit,Math.floor(length/b.avgSegLen)+2) : 2;
      const amplitude=length*b.noiseScale, age=(t-b.start)/1000;
      const scroll=b.scrollPeriod ? -(age%b.scrollPeriod)/b.scrollPeriod : 0;
      const repeats=b.repeatLength ? length/b.repeatLength : 1;
      for(let strand=0;strand<b.strands;strand++) {
        center.copy(from);
        prevTop.copy(from);
        prevBottom.copy(from);
        last.setScalar(0);
        for(let i=1;i<=n;i++) {
          next.lerpVectors(from,to,i/n);
          if(i<n && amplitude) {
            const s=seed^Math.imul(i+strand*limit,0x85ebca6b);
            next.x+=noise(s,age*60)*amplitude;
            next.y+=noise(s^0x7f4a7c15,age*60)*amplitude;
            next.z+=noise(s^0xca01f9dd,age*60)*amplitude;
          }
          perp.subVectors(next,center).cross(forward);
          if(perp.lengthSq()>1e-6) perp.normalize();
          if(i>1) {
            offset.addVectors(last,perp).multiplyScalar(.5*b.halfWidth);
            top.addVectors(center,offset);
            bottom.subVectors(center,offset);
            const u=(i-2)/n*repeats+scroll,v=(i-1)/n*repeats+scroll;
            vertex(prevBottom,u,i===2 ? .5 : 1);
            vertex(bottom,v,1);
            vertex(top,v,0);
            vertex(prevTop,u,i===2 ? .5 : 0);
            prevTop.copy(top);
            prevBottom.copy(bottom);
          }
          last.copy(perp);
          center.copy(next);
        }
        const u=(n-1)/n*repeats+scroll;
        vertex(prevBottom,u,1);
        vertex(to,repeats+scroll,.5);
        vertex(to,repeats+scroll,.5);
        vertex(prevTop,u,0);
      }
      if(cursor>before) observe?.(b);
    }
    mesh.visible=cursor>0;
    geometry.setDrawRange(0,cursor/4*6);
    if(cursor) buffer.needsUpdate=true;
  };
}

/** One stream per chain texture, sized once for concurrent strands. */
export function beams(scene:T.Scene,entries:Beam[],textures:Textures,placementAt:Placement,observe?:(b:Beam)=>void,strict=false,textureTint?:(key:string)=>T.Vector3) {
  const groups=new Map<string,Beam[]>();
  for(const b of entries) {
    if(![b.start,b.end,b.halfWidth,b.avgSegLen,b.noiseScale,b.scrollPeriod].every(Number.isFinite) ||
        b.end<=b.start || b.halfWidth<=0 || b.avgSegLen<0 || b.noiseScale<0 ||
        b.repeatLength!==undefined && (!Number.isFinite(b.repeatLength) || b.repeatLength<=0) ||
        !Number.isInteger(b.strands) || b.strands<1 || b.strands>3) continue;
    const list=groups.get(b.texture) ?? [];
    list.push(b);
    groups.set(b.texture,list);
  }
  const batches=Array.from(groups,([key,list])=>batch(scene,textures,key,list,placementAt,observe,strict,textureTint));
  const forward=new T.Vector3();
  return (t:number,camera:T.Camera,visible?:(from:string)=>boolean)=>{
    if(!batches.length) return;
    camera.getWorldDirection(forward);
    for(let i=0;i<batches.length;i++) batches[i](t,forward,visible);
  };
}
