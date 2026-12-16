import type {Camera} from "three";
import {rangeOf} from "./draw-distance.ts";
import {lighting} from "./lighting.ts";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";
import {drawWords,globals} from "./webgpu-shaders.ts";

// Only the model matrix and material parameters change independently per
// draw. The GPU supplies the camera, lighting and inverse-transpose matrix.
export const inputWords=56;
const code=globals.slice(0,globals.indexOf("@group"))+`
struct Frame {
  projection:mat4x4f,view:mat4x4f,light:vec4f,ambient:vec4f,diffuse:vec4f,
  count:u32,fogBlue:f32,radius:f32
}
struct Input {
  model:mat4x4f,a:vec4f,b:vec4f,c:vec4f,d:vec4f,e:vec4f,f:vec4f,g:vec4f,h:vec4f,pad:vec4f,args:vec4f
}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage,read> inputs:array<Input>;
@group(0) @binding(2) var<storage,read_write> draws:array<Draw>;
@compute @workgroup_size(64)
fn transform(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=frame.count){return;}
  let x=inputs[id.x];let mv=frame.view*x.model;
  let a=mv[0].xyz;let b=mv[1].xyz;let c=mv[2].xyz;
  let n=cross(b,c);let det=dot(a,n);
  let normal=mat3x3f(n,cross(c,a),cross(a,b))*select(0.,1./det,det!=0.);
  draws[id.x]=Draw(frame.projection,mv,x.model,frame.view,normal,
    frame.light,frame.ambient,frame.diffuse,x.a,x.b,x.c,x.d,x.e,x.f,x.g,x.h,vec4f(x.pad.xy,frame.fogBlue,frame.radius),x.args);
}`;

export function transformPass(device:GPUDevice){
  const module=device.createShaderModule({code});
  const pipe=device.createComputePipeline({layout:"auto",compute:{module}});
  const values=new Float32Array(48);
  const frame=device.createBuffer({size:values.byteLength,usage:B.UNIFORM|B.COPY_DST});
  let output:GPUBuffer,source:GPUBuffer,bind:GPUBindGroup;
  function prepare(input:GPUBuffer){
    if(source===input)return output;
    output?.destroy();source=input;
    output=device.createBuffer({size:Math.ceil(input.size/(inputWords*4))*drawWords*4,usage:B.STORAGE|B.UNIFORM});
    bind=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:
      [frame,input,output].map((buffer,binding)=>({binding,resource:{buffer}}))});
    return output;
  }
  function dispatch(encoder:GPUCommandEncoder,camera:Camera,count:number,timestampWrites?:GPUComputePassTimestampWrites,origin?:readonly number[]){
    values.set(camera.projectionMatrix.elements);values.set(camera.matrixWorldInverse.elements,16);
    values.fill(0,28,31);
    if(origin){
      // A detached camera reuses the captured camera-relative records.
      const m=camera.matrixWorldInverse.elements;
      for(let i=0;i<3;i++)values[28+i]=m[i]*origin[0]+m[4+i]*origin[1]+m[8+i]*origin[2]+m[12+i];
    }
    lighting.sunDirection.value.toArray(values,32);values[35]=+lighting.fullbright.value;
    lighting.ambient.value.toArray(values,36);lighting.diffuse.value.toArray(values,40);
    // Pack the fog into spare light and particle lanes to keep the 512-byte draw stride.
    const fog=lighting.fog.value;
    values[39]=fog.x;values[43]=fog.y;values[45]=fog.z;values[46]=rangeOf(camera);
    new Uint32Array(values.buffer)[44]=count;
    device.queue.writeBuffer(frame,0,values);
    const pass=encoder.beginComputePass({timestampWrites});
    pass.setPipeline(pipe);pass.setBindGroup(0,bind);
    pass.dispatchWorkgroups(Math.max(1,Math.ceil(count/64)));pass.end();
  }
  return {prepare,dispatch};
}
