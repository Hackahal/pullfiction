import {coverage,type VisibilityPass} from "./webgpu-visibility.ts";
import type {Frustum} from "three";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";
import type {placementBounds} from "./doodads.ts";

type Batch=NonNullable<ReturnType<typeof placementBounds.get>>;
// One group per instanced material. Two bit masks compact 64 placements
// at a time in input order. Hidden camera blockers are excluded before the
// indirect draw, so neither their solid nor their fading copy is duplicated.
const shader=coverage+`
struct Job {sphere:u32, count:u32, outBase:u32, indices:u32, first:u32, hidden:u32, size:u32, slot:u32}
struct Command {indices:u32, count:u32, first:u32, base:i32, instance:u32}
@group(0) @binding(0) var<storage,read> bounds:array<vec4f>;
@group(0) @binding(1) var<storage,read> jobs:array<Job>;
@group(0) @binding(2) var<storage,read_write> stream:array<u32>;
@group(0) @binding(3) var<storage,read_write> commands:array<Command>;
@group(0) @binding(4) var<storage,read> planes:array<vec4f>;
var<workgroup> words:array<atomic<u32>,2>;
@compute @workgroup_size(64)
fn cull(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  let j=jobs[g.x];var total=0u;
  let bit=1u<<(lane&31u);let word=lane>>5u;
  for(var start=0u;start<j.count;start+=64u){
    if(lane<2u){atomicStore(&words[lane],0u);}
    workgroupBarrier();
    var id=start+lane;
    var activeCopy=id<j.count;
    if(activeCopy){
      if(camera.mode!=0u){id=stream[j.hidden-j.count+id];}
      let base=j.sphere&0x7fffffffu;
      let b=bounds[base+select(id,id*3u,base!=j.sphere)];
      if(camera.mode!=0u&&base!=j.sphere){
        let first=base+id*3u+1u;
        let lo=bounds[first].xyz;let hi=bounds[first+1u].xyz;
        for(var i=0u;i<6u;i++){
          let p=planes[i];
          if(dot(p.xyz,select(lo,hi,p.xyz>=vec3f(0.)))+p.w<-.05){activeCopy=false;break;}
        }
        if(activeCopy){activeCopy=!hiddenBox(lo,hi);}
      }else{
        let pad=select(12.1,.35,camera.mode!=0u);
        for(var i=0u;i<6u;i++){
          if(dot(planes[i],vec4f(b.xyz,1.)) < -b.w-pad){activeCopy=false;break;}
        }
        if(activeCopy && camera.mode!=0u){activeCopy=!hiddenWorld(vec4f(b.xyz,b.w+.35));}
      }
      for(var i=0u;i<j.size&&activeCopy;i++){
        if(id==stream[j.hidden+i]){activeCopy=false;}
      }
      if(activeCopy){atomicOr(&words[word],bit);}
    }
    workgroupBarrier();
    let a=atomicLoad(&words[0]);let b=atomicLoad(&words[1]);
    if(activeCopy){
      let prior=select(0u,countOneBits(a),word!=0u);
      stream[j.outBase+total+prior+countOneBits(select(a,b,word!=0u)&(bit-1u))]=id;
    }
    total+=countOneBits(a)+countOneBits(b);
    workgroupBarrier();
  }
  if(lane==0u){
    track(2u,j.count);track(3u,j.count-total);
    if(total>0u){wake(j.slot>>14u);}
    commands[g.x]=Command(j.indices,total,j.first,0,j.slot<<18u);
  }
}`;
export function sceneryPass(device:GPUDevice,visibility:VisibilityPass){
  const module=device.createShaderModule({code:shader});
  const pipe=device.createComputePipeline({layout:"auto",compute:{module}});
  const planes=device.createBuffer({size:96,usage:B.COPY_DST|B.STORAGE});
  const view=new Float32Array(24);
  let jobs=new Uint32Array(2048),n=0;
  let bounds=new Float32Array(4096),end=0,uploaded=0;
  const offsets=new WeakMap<Batch,number>();
  let sphere:GPUBuffer,input:GPUBuffer,indirect:GPUBuffer;
  function add(batch:Batch,count:number,out:number,hidden:number,indices:number,first:number,slot:number,rig:number){
    let base=offsets.get(batch);
    if(base===undefined){
      base=end;end+=batch.bounds.length+(batch.boxes?.length??0);
      if(end>bounds.length){
        const next=new Float32Array(2**Math.ceil(Math.log2(end)));next.set(bounds);bounds=next;
      }
      if(batch.boxes){
        for(let i=0;i<batch.bounds.length/4;i++){
          bounds.set(batch.bounds.subarray(i*4,i*4+4),base+12*i);
          bounds.set(batch.boxes.subarray(i*8,i*8+8),base+12*i+4);
        }
      }else bounds.set(batch.bounds,base);
      offsets.set(batch,base);
    }
    if(n*8===jobs.length){
      const next=new Uint32Array(jobs.length*2);next.set(jobs);jobs=next;
    }
    const p=n*8;
    jobs[p]=base/4|(batch.boxes?0x80000000:0);jobs[p+1]=count;jobs[p+2]=out;
    jobs[p+3]=indices;jobs[p+4]=first;jobs[p+5]=hidden;jobs[p+6]=batch.hidden?.size??0;jobs[p+7]=slot|(rig<<14);
    return n++*20;
  }
  function dispatch(encoder:GPUCommandEncoder,stream:GPUBuffer,frustum:Frustum,firstList:number,timestampWrites?:GPUComputePassTimestampWrites){
    if(!n)return;
    for(const [i,p] of frustum.planes.entries()){
      p.normal.toArray(view,i*4);view[i*4+3]=p.constant;
    }
    device.queue.writeBuffer(planes,0,view);
    if(!sphere||sphere.size<bounds.byteLength){
      sphere?.destroy();uploaded=0;
      sphere=device.createBuffer({size:bounds.byteLength,usage:B.COPY_DST|B.STORAGE});
    }
    if(!input||input.size<jobs.byteLength){
      input?.destroy();indirect?.destroy();
      input=device.createBuffer({size:jobs.byteLength,usage:B.COPY_DST|B.STORAGE});
      indirect=device.createBuffer({size:jobs.length/8*20,usage:B.INDIRECT|B.STORAGE});
    }
    if(end>uploaded)device.queue.writeBuffer(sphere,uploaded*4,bounds,uploaded,end-uploaded);
    uploaded=end;
    for(let i=0;i<n;i++)jobs[i*8+2]+=firstList;
    device.queue.writeBuffer(input,0,jobs,0,n*8);
    const pass=encoder.beginComputePass({timestampWrites});
    pass.setPipeline(pipe);visibility.bind(pass,pipe);
    pass.setBindGroup(0,device.createBindGroup({layout:pipe.getBindGroupLayout(0),
      entries:[sphere,input,stream,indirect,planes].map((buffer,binding)=>({binding,resource:{buffer}}))}));
    pass.dispatchWorkgroups(n);pass.end();n=0;
    return true;
  }
  return {add,dispatch,get commands(){return indirect;}};
}
