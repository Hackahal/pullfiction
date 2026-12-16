import type {Frustum,Vector3} from "three";
import {coverage,type VisibilityPass} from "./webgpu-visibility.ts";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";
import type {WorldRange} from "./visibility.ts";

// Each workgroup emits one material's ordered index list. A prefix sum
// preserves holes and blending order, with no atomics between sections.
// Phase 1 draws nearby solid sections into the real color and depth
// targets. Phase 2 uses that depth for the remaining world, including water.
const shader=coverage+`
override early:bool;
struct Region {lo:vec3f, first:u32, hi:vec3f, count:u32}
struct Command {indices:u32, instances:u32, first:u32, base:i32, instance:u32}
struct WorldView {planes:array<vec4f,6>, eye:vec4f}
@group(0) @binding(0) var<uniform> view:WorldView;
@group(0) @binding(1) var<storage,read> jobs:array<vec4u>;
@group(0) @binding(2) var<storage,read> regions:array<Region>;
@group(0) @binding(3) var<storage,read> source:array<u32>;
@group(0) @binding(4) var<storage,read_write> output:array<u32>;
@group(0) @binding(5) var<storage,read_write> commands:array<Command>;
var<workgroup> offsets:array<u32,256>;
@compute @workgroup_size(64)
fn compact(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  let j=jobs[g.x];
  if(early!=((j.w&0x40000000u)!=0u)){return;}
  for(var i=lane;i<j.y;i+=64u){
    let r=regions[j.x+i];
    let d=view.eye.xyz-clamp(view.eye.xyz,r.lo,r.hi);
    if((j.w&0x20000000u)!=0u){
      let radius2=select(view.eye.w*4.,view.eye.w,(j.w&0x80000000u)!=0u);
      if(early!=(dot(d,d)<=radius2)){offsets[i]=0xfffffffeu;continue;}
    }
    if(dot(d,d)>camera.radius*camera.radius){offsets[i]=0u;continue;}
    var n=r.count;
    for(var k=0u;k<6u;k++){
      let p=view.planes[k];
      let corner=select(r.lo,r.hi,p.xyz>=vec3f(0.));
      if(dot(corner,p.xyz)+p.w < -.25){n=0u;break;}
    }
    if(!early&&n>0u&&hiddenBox(r.lo-.05,r.hi+.05)){n=0u;}
    offsets[i]=n;
  }
  workgroupBarrier();
  if(lane==0u){
    var total=0u;var missed=0u;var skipped=0u;var candidates=j.y;
    for(var i=0u;i<j.y;i++){
      let n=offsets[i];
      if(n==0xfffffffeu){offsets[i]=0xffffffffu;candidates--;continue;}
      offsets[i]=select(0xffffffffu,total,n>0u);
      total+=n;
      if(n==0u&&camera.stats!=0u){missed++;skipped+=regions[j.x+i].count;}
    }
    commands[g.x]=Command(total,1u,j.z,0,j.w<<18u);
    if(camera.stats!=0u){
      let at=select(12u,8u,(j.w&0x80000000u)!=0u);
      track(at,candidates);track(at+1u,missed);
      track(at+2u,total+skipped);track(at+3u,skipped);
    }
  }
  workgroupBarrier();
  for(var i=0u;i<j.y;i++){
    let dst=offsets[i];
    if(dst==0xffffffffu){continue;}
    let r=regions[j.x+i];
    for(var k=lane;k<r.count;k+=64u){
      if((j.w&0x10000000u)!=0u){
        let at=r.first+k;
        output[j.z+dst+k]=(source[at>>1u]>>((at&1u)*16u))&65535u;
      }else{output[j.z+dst+k]=source[r.first+k];}
    }
  }
}`;

export function worldPass(device:GPUDevice,visibility:VisibilityPass){
  const module=device.createShaderModule({code:shader});
  const pipelines=[0,1].map(early=>device.createComputePipeline({layout:"auto",compute:{module,constants:{early}}}));
  const near=90;
  const capacity=Math.min(device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize)/4;
  function resident(){
    let words=new Uint32Array(4096),end=0,sent=0,buffer:GPUBuffer;
    function reserve(n:number){
      const base=end;end+=n;
      if(end>words.length){
        const next=new Uint32Array(Math.min(capacity,2**Math.ceil(Math.log2(end))));
        next.set(words);words=next;
      }
      return base;
    }
    function flush(){
      if(!buffer||buffer.size<words.byteLength){
        buffer?.destroy();sent=0;
        buffer=device.createBuffer({size:words.byteLength,usage:B.STORAGE|B.COPY_DST});
      }
      if(sent<end)device.queue.writeBuffer(buffer,sent*4,words,sent,end-sent);
      sent=end;return buffer;
    }
    return {get data(){return words;},get used(){return end;},reserve,flush};
  }
  const sources=resident(),regions=resident();
  const cached=new WeakMap<WorldRange,number>(),bases=new WeakMap<WorldRange,number>();
  const view=new Float32Array(28),control=device.createBuffer({size:112,usage:B.UNIFORM|B.COPY_DST});
  const jobs=new Uint32Array(32768*4),input=device.createBuffer({size:jobs.byteLength,usage:B.STORAGE|B.COPY_DST});
  const commands=device.createBuffer({size:32768*20,usage:B.STORAGE|B.INDIRECT});
  let output:GPUBuffer,count=0,indices=0;
  function phase(range:WorldRange,eye:Vector3){
    const {box,parts}=range;
    // Large interior floors must participate before the outdoor pass.
    // The farther ring protects the screen edges on wide monitors.
    const radius=range.terrain?near:near*2;
    if(box.distanceToPoint(eye)>radius)return 2;
    if(parts.length===1)return 1;
    const {min:a,max:b}=box;
    const x=Math.max(eye.x-a.x,b.x-eye.x),y=Math.max(eye.y-a.y,b.y-eye.y),z=Math.max(eye.z-a.z,b.z-eye.z);
    return x*x+y*y+z*z<=radius*radius?1:3;
  }
  function add(range:WorldRange,slot:number,phase:number){
    const {index,start,count:size,parts,terrain}=range;
    // Unusually large maps can exceed a device's single storage binding.
    // Keep the original direct draw in that case, never truncate geometry.
    if(parts.length>256||indices+size*(phase===3?2:1)>capacity)return -1;
    const packed=index.array instanceof Uint16Array;
    let offset=cached.get(range);
    if(offset===undefined){
      const root=range.parent??range;
      if(regions.used+parts.length*8>capacity)return -1;
      let first=bases.get(root);
      if(first===undefined){
        const words=packed?Math.ceil(root.count/2):root.count;
        if(sources.used+words>capacity)return -1;
        first=sources.reserve(words)*(packed?2:1);
        const data=packed?new Uint16Array(sources.data.buffer):sources.data;
        data.set(index.array.subarray(root.start,root.start+root.count),first);
        bases.set(root,first);
      }
      const base=first+start-root.start;
      offset=regions.reserve(parts.length*8)/8;
      const pos=new Float32Array(regions.data.buffer);
      for(let i=0;i<parts.length;i++){
        const part=parts[i],p=(offset+i)*8;
        part.box.min.toArray(pos,p);part.box.max.toArray(pos,p+4);
        regions.data[p+3]=base+part.start-start;regions.data[p+7]=part.count;
      }
      cached.set(range,offset);
    }
    const arg=count*20;
    for(let i=1;i<=2;i++)if(phase&i){
      const p=count++*4;
      jobs[p]=offset;jobs[p+1]=parts.length;jobs[p+2]=indices;
      jobs[p+3]=slot|(packed?0x10000000:0)|(terrain?0x80000000:0)|(i===1?0x40000000:0)|(phase===3?0x20000000:0);
      indices+=size;
    }
    return arg;
  }
  function dispatch(encoder:GPUCommandEncoder,frustum:Frustum,eye:Vector3){
    if(!count)return;
    for(const [i,p] of frustum.planes.entries()){
      p.normal.toArray(view,i*4);view[i*4+3]=p.constant;
    }
    eye.toArray(view,24);view[27]=near*near;
    device.queue.writeBuffer(control,0,view);
    device.queue.writeBuffer(input,0,jobs,0,count*4);
    if(!output||output.size<indices*4){
      output?.destroy();
      output=device.createBuffer({size:4*Math.min(capacity,2**Math.ceil(Math.log2(indices))),usage:B.STORAGE|B.INDEX});
    }
    const entries=[control,input,regions.flush(),sources.flush(),output,commands].map((buffer,binding)=>({binding,resource:{buffer}}));
    const groups=count;
    indices=count=0;
    function run(pipe:GPUComputePipeline){
      const pass=encoder.beginComputePass();
      pass.setPipeline(pipe);visibility.bind(pass,pipe);
      pass.setBindGroup(0,device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries}));
      pass.dispatchWorkgroups(groups);pass.end();
    }
    run(pipelines[1]);
    return ()=>run(pipelines[0]);
  }
  return {add,phase,dispatch,commands,get indices(){return output;}};
}
