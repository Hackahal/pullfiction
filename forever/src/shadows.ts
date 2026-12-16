import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type { Display } from "./appearance.ts";
import type { Positioned } from "./frame.ts";
import { modelKey } from "./model-assets.ts";
import type { Scene, Reader } from "./scene.ts";
import type { Textures } from "./texture.ts";

export const shadowTexture="read:id:186183"; // Textures/ShadowBlob.blp
export type ShadowInput={
  floor:Float32Array<ArrayBuffer>;refs:Uint32Array<ArrayBuffer>;
  jobs:Float32Array<ArrayBuffer>;count:number;candidates:number;
};
export const shadowInputs=new WeakMap<T.Mesh,ShadowInput>();
type Bounds={x:number;y:number;rx:number;ry:number;h:number};

// Model frame comes from the fixed Stand sequence, independent of strides,
// attack animation and equipment. See Benilla blob_shadow::update_shadows.
export function standBounds(bytes:Uint8Array):Bounds|undefined {
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const count=d.getUint32(0x1c,true), base=d.getUint32(0x20,true);
  for(let i=0;i<count;i++) {
    const p=base+68*i;
    if(d.getUint32(p,true)!==0) continue;
    const clamp=(at:number)=>Math.max(-5,Math.min(5,d.getFloat32(p+36+at*4,true)));
    const x0=clamp(0), y0=clamp(1), z0=clamp(2), x1=clamp(3), y1=clamp(4), z1=clamp(5);
    if(!(x1>x0 && y1>y0 && z1>z0)) return;
    return {x:(x0+x1)/2,y:(y0+y1)/2,rx:(x1-x0)/2,ry:(y1-y0)/2,h:(z1-z0)/2};
  }
}

// Reuse the actual selected floor triangles. Fragments clip the projected
// rectangle, including its vertical reach, so shadows follow slopes, holes
// and multiple levels. The opaque depth buffer hides occluded fragments.
export function unitShadows(scene:T.Scene,data:Pick<Scene,"floor"|"origin">,read:Reader,load:Textures,backend:"cpu"|"compute"|"compare"="cpu") {
  const {indices,vertices}=data.floor;
  const [ox,oy,oz]=data.origin;
  const cell=(x:number)=>Math.floor(x/4);
  const bins=new Map<number,number[]>(), visited=new Uint32Array(indices.length/3);
  const key=(x:number,y:number)=>x*65536+y;
  for(let i=0;i<indices.length;i+=3) {
    const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
    const left=cell(Math.min(a[0],b[0],c[0])),right=cell(Math.max(a[0],b[0],c[0]));
    const bottom=cell(Math.min(a[1],b[1],c[1])),top=cell(Math.max(a[1],b[1],c[1]));
    if((right-left+1)*(top-bottom+1)>262144) throw Error("Oversized shadow receiver");
    for(let x=left;x<=right;x++) for(let y=bottom;y<=top;y++) {
      const k=key(x,y),bin=bins.get(k) ?? [];
      bin.push(i);
      bins.set(k,bin);
    }
  }
  // Index the same 4-yard bins for compute. A triangle shared by several
  // bins belongs to the lower-left bin of its overlap with this shadow.
  const offsets=new Map<number,number>();
  function buildInput():ShadowInput{
    let size=0;
    for(const [id,list] of bins){offsets.set(id,size);size+=list.length;}
    const refs=new Uint32Array(size),floor=new Float32Array(indices.length*4);
    let at=0;
    for(const list of bins.values())for(const i of list)refs[at++]=i/3;
    for(let i=0;i<indices.length;i+=3){
      let x=Infinity,y=Infinity;
      for(let j=i;j<i+3;j++){
        const [a,b,c]=vertices[indices[j]];
        floor[j*4]=a-ox;floor[j*4+1]=b-oy;floor[j*4+2]=c-oz;
        x=Math.min(x,a);y=Math.min(y,b);
      }
      floor[i*4+3]=cell(x);floor[i*4+7]=cell(y);
    }
    return {refs,floor,jobs:new Float32Array(4096),count:0,candidates:0};
  }
  const input=backend==="cpu"?undefined:buildInput();
  const material=new WorldMaterial({
    uniforms:{disc:{value:load(shadowTexture,0)}},
    vertexShader:`
      attribute vec4 projection;
      varying vec4 projected;
      void main() {
        projected=projection;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D disc;
      varying vec4 projected;
      void main() {
        if(any(lessThan(projected.xyz,vec3(0.))) || any(greaterThan(projected.xyz,vec3(1.)))) discard;
        vec4 mask=texture2D(disc,projected.xy);
        float ramp=min(1.,6.*min(projected.z,1.-projected.z));
        gl_FragColor=vec4(mix(vec3(1.),mask.rgb,mask.a*projected.w*ramp),1.);
      }`,
    transparent:true,blending:T.CustomBlending,blendSrc:T.DstColorFactor,blendDst:T.ZeroFactor,
    side:T.DoubleSide,forceSinglePass:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  });
  const mesh=new T.Mesh(new T.BufferGeometry(),material);
  mesh.renderOrder=-10;
  mesh.frustumCulled=mesh.visible=false;
  scene.add(mesh);
  const bounds=new Map<string,Bounds|undefined>();
  let cursor=0, stamp=0, buffer:T.InterleavedBuffer;
  function allocate(size:number) {
    const array=new Float32Array(size);
    if(buffer) array.set(buffer.array);
    buffer=new T.InterleavedBuffer(array,7).setUsage(T.DynamicDrawUsage);
    mesh.geometry.dispose();
    mesh.geometry=new T.BufferGeometry();
    mesh.geometry.setAttribute("position",new T.InterleavedBufferAttribute(buffer,3,0));
    mesh.geometry.setAttribute("projection",new T.InterleavedBufferAttribute(buffer,4,3));
  }
  allocate(backend==="compute"?21:21*1024);
  if(input)shadowInputs.set(mesh,input);
  if(backend==="compute")mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(),0);
  let jobs=0,candidates=0;
  function cast(display:Display,p:Positioned) {
    const file=modelKey(display);
    if(!bounds.has(file)) bounds.set(file,standBounds(read(file)));
    const box=bounds.get(file);
    if(!box || !display.alpha || !(display.scale>0)) return;
    const yaw=p.facing ?? Math.atan2(p.vy,p.vx),s=Math.sin(yaw)*display.scale,c=Math.cos(yaw)*display.scale;
    const cx=p.x+box.x*c-box.y*s, cy=p.y+box.y*c+box.x*s;
    const rx=box.rx*Math.abs(c)+box.ry*Math.abs(s), ry=box.ry*Math.abs(c)+box.rx*Math.abs(s);
    const h=display.scale*box.h, z0=p.z-h*5/3, z1=p.z+h;
    stamp++;
    const left=cx-rx,right=cx+rx,bottom=cy-ry,top=cy+ry;
    for(let x=cell(left);x<=cell(right);x++) for(let y=cell(bottom);y<=cell(top);y++) {
      const bin=bins.get(key(x,y));
      if(!bin) continue;
      if(input){
        const at=jobs++*16;
        if(at===input.jobs.length){
          const next=new Float32Array(at*2);next.set(input.jobs);input.jobs=next;
        }
        const out=input.jobs;
        out[at]=left-ox;out[at+1]=bottom-oy;out[at+2]=z0-oz;out[at+3]=display.alpha/255*(p.opacity??1);
        out[at+4]=right-ox;out[at+5]=top-oy;out[at+6]=z1-oz;
        out[at+8]=x;out[at+9]=y;out[at+10]=cell(left);out[at+11]=cell(bottom);
        out[at+12]=offsets.get(key(x,y))!;out[at+13]=bin.length;
        candidates+=bin.length;
        if(backend==="compute")continue;
      }
      for(const i of bin) {
        if(visited[i/3]===stamp) continue;
        visited[i/3]=stamp;
        const a=vertices[indices[i]],b=vertices[indices[i+1]],d=vertices[indices[i+2]];
        if(Math.min(a[0],b[0],d[0])>right || Math.max(a[0],b[0],d[0])<left ||
           Math.min(a[1],b[1],d[1])>top || Math.max(a[1],b[1],d[1])<bottom ||
           Math.min(a[2],b[2],d[2])>z1 || Math.max(a[2],b[2],d[2])<z0) continue;
        if(cursor+21>buffer.array.length) allocate(buffer.array.length*2);
        const out=buffer.array;
        for(let j=i;j<i+3;j++) {
          const v=vertices[indices[j]];
          out[cursor++]=v[0]-ox;out[cursor++]=v[1]-oy;out[cursor++]=v[2]-oz;
          out[cursor++]=(v[0]-left)/(2*rx);out[cursor++]=(v[1]-bottom)/(2*ry);
          out[cursor++]=(v[2]-z0)/(z1-z0);out[cursor++]=display.alpha/255*(p.opacity??1);
        }
      }
    }
  }
  function finish() {
    if(input){
      input.count=jobs;input.candidates=candidates;
      jobs=candidates=0;
      if(backend==="compute"){
        mesh.visible=input.count>0;
        mesh.geometry.setDrawRange(0,mesh.visible?3:0);
        return;
      }
    }
    mesh.visible=cursor>0;
    mesh.geometry.setDrawRange(0,cursor/7);
    if(!cursor) return;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0,cursor);
    buffer.needsUpdate=true;
    cursor=0;
  }
  return {cast,finish,mesh};
}
