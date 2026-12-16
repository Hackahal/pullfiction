import {rangeOf} from "./draw-distance.ts";
import type {Camera} from "three";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";

// Reduce the actual opaque depth from this camera. Each 8×8 tile stores
// its farthest sample, including the uncovered samples on MSAA edges.
// Clear sky keeps its clear depth. Ignore nonexistent samples beyond
// the last row/column so offscreen padding cannot defeat edge occlusion.
const reduce=`
@group(0) @binding(0) var source:texture_depth_multisampled_2d;
@group(0) @binding(1) var<storage,read_write> tiles:array<f32>;
var<workgroup> farthest:array<f32,64>;
@compute @workgroup_size(8,8)
fn depth(@builtin(global_invocation_id) id:vec3u,@builtin(local_invocation_index) lane:u32,
         @builtin(workgroup_id) g:vec3u,@builtin(num_workgroups) size:vec3u){
  let p=vec2i(id.xy);
  var z=0.;
  if(all(id.xy<textureDimensions(source))){
    z=max(max(textureLoad(source,p,0),textureLoad(source,p,1)),max(textureLoad(source,p,2),textureLoad(source,p,3)));
  }
  farthest[lane]=z;
  for(var k=32u;k>0u;k>>=1u){
    workgroupBarrier();
    if(lane<k){farthest[lane]=max(farthest[lane],farthest[lane+k]);}
  }
  if(lane==0u){tiles[g.y*size.x+g.x]=farthest[0];}
}`;

// A second level covers large trees, cliffs and building sections with
// a bounded number of samples. Each entry covers up to 64 × 64 pixels.
const coarse=`
@group(0) @binding(0) var<storage,read_write> tiles:array<f32>;
@group(0) @binding(1) var<uniform> size:vec2u;
@compute @workgroup_size(8,8)
fn reduce(@builtin(global_invocation_id) id:vec3u){
  let base=id.xy*8u;
  if(any(base>=size)){return;}
  let stop=min(base+8u,size);
  var z=0.;
  for(var y=base.y;y<stop.y;y++){
    for(var x=base.x;x<stop.x;x++){z=max(z,tiles[y*size.x+x]);}
  }
  tiles[size.x*size.y+id.y*((size.x+7u)/8u)+id.x]=z;
}`;

// Shared by the model, scenery and particle kernels. No GPU readback
// drives visibility. Work crossing the near plane stays eligible.
export const coverage=`
struct View {view:mat4x4f,proj:mat4x4f,size:vec2f,cols:u32,mode:u32,stats:u32,radius:f32}
@group(1) @binding(0) var<uniform> camera:View;
@group(1) @binding(1) var<storage,read> depths:array<f32>;
@group(1) @binding(2) var<storage,read_write> activity:array<atomic<u32>>;
fn track(at:u32,n:u32){
  if(camera.stats!=0u && n!=0u){atomicAdd(&activity[at],n);}
}
fn wake(rig:u32){
  if(rig!=0u){atomicStore(&activity[15u+rig],1u);}
}
fn covered(lo:vec2f,hi:vec2f,nearest:f32)->bool{
  if(any(hi<vec2f(-1.))||any(lo>camera.size+1.)){return true;}
  if(camera.mode<2u || nearest<=0.){return false;}
  var a=vec2u(clamp(lo-1.,vec2f(0.),camera.size-1.))/8u;
  var b=vec2u(clamp(hi+1.,vec2f(0.),camera.size-1.))/8u;
  let first=a;let last=b;let extent=b-a+1u;
  var pitch=camera.cols;var offset=0u;
  if(extent.x*extent.y>256u){
    offset=pitch*((u32(camera.size.y)+7u)/8u);
    pitch=(pitch+7u)/8u;
    a/=8u;b/=8u;
  }
  for(var y=a.y;y<=b.y;y++){
    for(var x=a.x;x<=b.x;x++){
      if(depths[offset+y*pitch+x]+.000002<nearest){continue;}
      if(offset==0u){return false;}
      // A single gap beyond the projected rectangle must not keep an
      // entire mountain. Refine only coarse tiles straddling its edge.
      let origin=vec2u(x,y)*8u;
      let start=max(first,origin);let end=min(last,origin+7u);
      if(all(start==origin)&&all(end==origin+7u)){return false;}
      for(var row=start.y;row<=end.y;row++){
        for(var col=start.x;col<=end.x;col++){
          if(depths[row*camera.cols+col]+.000002>=nearest){return false;}
        }
      }
    }
  }
  return true;
}
fn blocked(p:vec3f,r:f32)->bool{
  if(camera.mode==0u){return false;}
  let proj=camera.proj;let z=-p.z;
  if(z+r<=0.||dot(p,p)>(camera.radius+r)*(camera.radius+r)){return true;}
  if(z<=r){return false;}
  let f=vec2f(proj[0].x,-proj[1].y);
  let center=p.xy*f/z;
  // Bound both the change in xy and the perspective divide over the sphere.
  let halfSize=(abs(f)+abs(center))*r/(z-r);
  let scale=camera.size*.5;
  let nearest=.5*(1.-proj[2].z+proj[3].z/(z-r));
  return covered((1.+center-halfSize)*scale,(1.+center+halfSize)*scale,nearest);
}
fn hiddenBox(lo:vec3f,hi:vec3f)->bool{
  let mid=(camera.view*vec4f((lo+hi)*.5,1.)).xyz;
  let halfSize=(hi-lo)*.5;
  let h=abs(camera.view[0].xyz)*halfSize.x+abs(camera.view[1].xyz)*halfSize.y+abs(camera.view[2].xyz)*halfSize.z;
  let delta=max(abs(mid)-h,vec3f(0.));
  if(dot(delta,delta)>camera.radius*camera.radius){return true;}
  let z=-mid.z;
  if(z<=h.z){return false;}
  let f=vec2f(camera.proj[0].x,-camera.proj[1].y);
  // Project all eight corners. Treating maximum width and minimum
  // depth as if they occurred together was especially loose on slopes.
  let x=camera.view[0].xyz*halfSize.x;
  let y=camera.view[1].xyz*halfSize.y;
  let w=camera.view[2].xyz*halfSize.z;
  var lower=vec2f(1e20);var upper=vec2f(-1e20);
  for(var k=0u;k<8u;k++){
    let p=mid+select(-x,x,(k&1u)!=0u)+select(-y,y,(k&2u)!=0u)+select(-w,w,(k&4u)!=0u);
    let uv=p.xy*f/(-p.z);
    lower=min(lower,uv);upper=max(upper,uv);
  }
  let scale=camera.size*.5;
  let nearest=.5*(1.-camera.proj[2].z+camera.proj[3].z/(z-h.z));
  return covered((1.+lower)*scale,(1.+upper)*scale,nearest);
}
fn hiddenWorld(b:vec4f)->bool{
  return blocked((camera.view*vec4f(b.xyz,1.)).xyz,b.w);
}`;

const bodies=coverage+`
struct Job {sphere:vec4f, indices:u32, first:u32, slot:u32, rig:u32}
struct Command {indices:u32,instances:u32,first:u32,base:i32,instance:u32}
@group(0) @binding(0) var<storage,read> jobs:array<Job>;
@group(0) @binding(1) var<storage,read_write> commands:array<Command>;
@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&jobs)){return;}
  let j=jobs[i];
  let shown=!hiddenWorld(j.sphere);
  if(shown){wake(j.rig);}
  track(0u,1u);track(1u,u32(!shown));
  commands[i]=Command(j.indices,u32(shown),j.first,0,j.slot<<18u);
}`;

export function visibilityPass(device:GPUDevice,fail:(reason:unknown)=>void){
  const pipe=(code:string)=>device.createComputePipeline({layout:"auto",compute:{module:device.createShaderModule({code})}});
  const reducer=pipe(reduce),coarser=pipe(coarse),models=pipe(bodies);
  const dimensions=device.createBuffer({size:16,usage:B.UNIFORM|B.COPY_DST});
  const tiles=new Uint32Array(2);
  const control=device.createBuffer({size:160,usage:B.UNIFORM|B.COPY_DST});
  const flags=device.createBuffer({size:(16384+16)*4,usage:B.STORAGE|B.COPY_DST|B.COPY_SRC});
  const frame=new Float32Array(40),ints=new Uint32Array(frame.buffer);
  let depths:GPUBuffer,indirect:GPUBuffer,input:GPUBuffer,readback:GPUBuffer|undefined;
  let jobs=new Float32Array(4096),words=new Uint32Array(jobs.buffer),n=0;
  let resources:GPUBindGroupEntry[]=[];
  let stats:number[]|undefined;
  function add(x:number,y:number,z:number,r:number,count:number,start:number,slot:number,rig:number){
    const p=n*8;
    if(p===jobs.length){
      const next=new Float32Array(p*2);next.set(jobs);jobs=next;words=new Uint32Array(jobs.buffer);
    }
    jobs[p]=x;jobs[p+1]=y;jobs[p+2]=z;jobs[p+3]=r;
    words[p+4]=count;words[p+5]=start;words[p+6]=slot;words[p+7]=rig;
    return n++*20;
  }
  function bind(pass:GPUComputePassEncoder,pipeline:GPUComputePipeline){
    pass.setBindGroup(1,device.createBindGroup({layout:pipeline.getBindGroupLayout(1),entries:resources}));
  }
  function prepare(camera:Camera,width:number,height:number,mode:number,sample:boolean){
    const cols=Math.ceil(width/8),rows=Math.ceil(height/8);
    const bytes=4*(cols*rows+Math.ceil(cols/8)*Math.ceil(rows/8));
    if(tiles[0]!==cols||tiles[1]!==rows){
      tiles[0]=cols;tiles[1]=rows;
      device.queue.writeBuffer(dimensions,0,tiles);
    }
    if(!depths||depths.size<bytes){
      depths?.destroy();
      depths=device.createBuffer({size:bytes,usage:B.STORAGE});
      resources=[control,depths,flags].map((buffer,binding)=>({binding,resource:{buffer}}));
    }
    frame.set(camera.matrixWorldInverse.elements);frame.set(camera.projectionMatrix.elements,16);
    frame[32]=width;frame[33]=height;ints[34]=cols;ints[35]=mode;ints[36]=+sample;frame[37]=rangeOf(camera)||1e10;
    device.queue.writeBuffer(control,0,frame);
  }
  function begin(encoder:GPUCommandEncoder,depth?:GPUTextureView){
    if(depth){
      const cols=ints[34],rows=Math.ceil(frame[33]/8);
      const pass=encoder.beginComputePass();
      pass.setPipeline(reducer);
      pass.setBindGroup(0,device.createBindGroup({layout:reducer.getBindGroupLayout(0),entries:[
        {binding:0,resource:depth},{binding:1,resource:{buffer:depths}}]}));
      pass.dispatchWorkgroups(cols,rows);
      pass.setPipeline(coarser);
      pass.setBindGroup(0,device.createBindGroup({layout:coarser.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:depths}},{binding:1,resource:{buffer:dimensions}}]}));
      pass.dispatchWorkgroups(Math.ceil(cols/64),Math.ceil(rows/64));pass.end();
    }
    if(!n)return;
    if(!input||input.size<jobs.byteLength){
      input?.destroy();indirect?.destroy();
      input=device.createBuffer({size:jobs.byteLength,usage:B.COPY_DST|B.STORAGE});
      indirect=device.createBuffer({size:jobs.length/8*20,usage:B.INDIRECT|B.STORAGE});
    }
    device.queue.writeBuffer(input,0,jobs,0,n*8);
    const pass=encoder.beginComputePass();
    pass.setPipeline(models);bind(pass,models);
    pass.setBindGroup(0,device.createBindGroup({layout:models.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:input,size:n*32}},{binding:1,resource:{buffer:indirect}}]}));
    pass.dispatchWorkgroups(Math.ceil(n/64));pass.end();n=0;
  }
  function capture(encoder:GPUCommandEncoder,notify?:(values:number[])=>void){
    if(readback&&!notify)return;
    const dest=readback=device.createBuffer({size:64,usage:B.MAP_READ|B.COPY_DST});
    encoder.copyBufferToBuffer(flags,0,dest,0,64);
    return ()=>void dest.mapAsync(1).then(()=>{
      stats=Array.from(new Uint32Array(dest.getMappedRange()));
      dest.unmap();notify?.(stats);
    }).catch(fail).finally(()=>{dest.destroy();if(readback===dest)readback=undefined;});
  }
  return {add,bind,prepare,begin,flags,capture,get stats(){return stats;},get commands(){return indirect;}};
}
export type VisibilityPass=ReturnType<typeof visibilityPass>;
