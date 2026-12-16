import type {ShadowInput} from "./shadows.ts";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";

// One workgroup per occupied receiver bin. Only intersecting triangles are
// expanded, preserving the seven-float shadow vertex format. Multiplicative
// shadows share a single draw and never need a visible count on the CPU.
const shader=`
struct Job {lo:vec4f,hi:vec4f,cell:vec4f,span:vec4f}
struct Command {vertices:atomic<u32>,instances:u32,start:u32,slot:u32}
@group(0) @binding(0) var<storage,read> floorData:array<vec4f>;
@group(0) @binding(1) var<storage,read> refs:array<u32>;
@group(0) @binding(2) var<storage,read> jobs:array<Job>;
@group(0) @binding(3) var<storage,read_write> output:array<f32>;
@group(0) @binding(4) var<storage,read_write> cmd:Command;

@compute @workgroup_size(64)
fn project(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  let j=jobs[g.x];
  for(var i=lane;i<u32(j.span.y);i+=64u){
    let first=3u*refs[u32(j.span.x)+i];
    let a=floorData[first];let b=floorData[first+1];
    if(any(max(vec2f(a.w,b.w),j.cell.zw)!=j.cell.xy)){continue;}
    let c=floorData[first+2];
    if(any(min(min(a.xyz,b.xyz),c.xyz)>j.hi.xyz)||any(max(max(a.xyz,b.xyz),c.xyz)<j.lo.xyz)){continue;}
    let base=atomicAdd(&cmd.vertices,3u);
    for(var k=0u;k<3u;k++){
      let p=floorData[first+k].xyz;
      let uv=(p-j.lo.xyz)/(j.hi.xyz-j.lo.xyz);
      let offset=(base+k)*7;
      output[offset]=p.x;output[offset+1]=p.y;output[offset+2]=p.z;
      output[offset+3]=uv.x;output[offset+4]=uv.y;output[offset+5]=uv.z;output[offset+6]=j.lo.w;
    }
  }
}`;

export function shadowPass(device:GPUDevice){
  const pipe=device.createComputePipeline({layout:"auto",compute:{module:device.createShaderModule({code:shader})}});
  const command=device.createBuffer({size:16,usage:B.INDIRECT|B.STORAGE|B.COPY_DST});
  const args=new Uint32Array([0,1,0,0]);
  let active:ShadowInput|undefined,queued=false;
  let floor:GPUBuffer,refs:GPUBuffer,jobs:GPUBuffer,output:GPUBuffer;
  function upload(data:ShadowInput["floor"]|ShadowInput["refs"]){
    const buffer=device.createBuffer({size:data.byteLength,usage:B.STORAGE|B.COPY_DST});
    device.queue.writeBuffer(buffer,0,data);
    return buffer;
  }
  function prepare(input:ShadowInput,slot:number){
    if(queued)throw Error("Multiple shadow receivers in a frame");
    if(input.count>device.limits.maxComputeWorkgroupsPerDimension)throw Error("Too many shadow bins");
    if(input!==active){
      floor?.destroy();refs?.destroy();
      floor=upload(input.floor);refs=upload(input.refs);active=input;
    }
    const size=input.candidates*21*4;
    if(!output||output.size<size){
      output?.destroy();
      if(size>device.limits.maxStorageBufferBindingSize)throw Error("Shadow receivers exceed GPU storage");
      output=device.createBuffer({size:Math.min(device.limits.maxStorageBufferBindingSize,2**Math.ceil(Math.log2(size))),usage:B.STORAGE|B.VERTEX});
    }
    if(!jobs||jobs.size<input.jobs.byteLength){
      jobs?.destroy();jobs=device.createBuffer({size:input.jobs.byteLength,usage:B.STORAGE|B.COPY_DST});
    }
    args[3]=slot*262144;
    device.queue.writeBuffer(command,0,args);
    device.queue.writeBuffer(jobs,0,input.jobs,0,input.count*16);
    queued=true;
    return output;
  }
  function dispatch(encoder:GPUCommandEncoder){
    if(!queued)return;
    const pass=encoder.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0,device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:
      [floor,refs,jobs,output,command].map((buffer,binding)=>({binding,resource:{buffer}}))}));
    pass.dispatchWorkgroups(active!.count);
    pass.end();queued=false;
  }
  return {prepare,dispatch,command,reset(){active=undefined;floor?.destroy();refs?.destroy();}};
}
