import {GPUBufferUsage as B} from "./webgpu-assets.ts";
import {coverage,type VisibilityPass} from "./webgpu-visibility.ts";
import {globals} from "./webgpu-shaders.ts";

// Each workgroup owns an emitter. Preserve authored ordering and test
// conservative bounds for the whole quad, including both ends of a streak.
// Empty groups produce zero instances without a GPU-to-CPU round trip.
export const motion=coverage+`
struct Job {draw:u32, count:u32, stride:u32, flags:u32}
struct Command {indices:u32, count:u32, first:u32, base:i32, instance:u32}
@group(0) @binding(0) var<storage,read> draws:array<Draw>;
@group(0) @binding(1) var<storage,read_write> sprites:array<f32>;
@group(0) @binding(2) var<storage,read> jobs:array<Job>;
@group(0) @binding(3) var<storage,read_write> commands:array<Command>;
@group(0) @binding(4) var<storage,read> curves:array<f32>;
fn lookup(base:u32,channel:u32,width:u32,u:f32)->vec3f{
  let offset=base+u32(curves[base+channel]);let last=offset+1+u32(curves[offset]);
  var p=offset+1;
  while(p<last&&curves[p+width]<=u){p+=width;}
  var a=vec3f(0.);
  for(var k=1u;k<width;k++){a[k-1]=curves[p+k];}
  if(p==last||u<=curves[p]){return a;}
  let q=p+width;let f=(u-curves[p])/(curves[q]-curves[p]);
  for(var k=1u;k<width;k++){a[k-1]=mix(a[k-1],curves[q+k],f);}
  return a;
}
var<workgroup> mask:array<atomic<u32>,2>;
fn xyz(i:u32)->vec3f{return vec3f(sprites[i],sprites[i+1],sprites[i+2]);}
fn store3(i:u32,v:vec3f){sprites[i]=v.x;sprites[i+1]=v.y;sprites[i+2]=v.z;}
fn evaluate(k:u32,j:Job,d:Draw)->bool{
    let m=d.mv;
    let age=sprites[k+22];
    let h=k+select(6u,31u,j.stride==39u);
    let uv=sprites[h+4];let base=u32(d.pad.x)+u32(sprites[h+5]);let tail=sprites[h+6]>0.;
    let size=vec2f(sprites[h],sprites[h+1]);
    if(age>=0.){
      let q=k+select(0u,25u,j.stride==39u);
      let drag=sprites[k+23];let x=drag*age;let speed=exp(-x);
      var travel=age;var g=age*age*.5;
      if(x>.025){
        travel=(1.-speed)/drag;g=(age-travel)/drag;
      }else if(x>0.){
        // Avoid catastrophic cancellation for young particles.
        travel*=1.-x*(.5-x*(1./6.-x/24.));
        g*=1.-x*(1./3.-x*(1./12.-x/60.));
      }
      let v=xyz(q+3);let gravity=xyz(k+19);
      store3(k,xyz(q)+v*travel+gravity*g);
      store3(k+3,(v*speed+gravity*travel)*sprites[k+24]);
    }
    let p=m*vec4f(xyz(k),1.);
    let dims=lookup(base,0,3,uv).xy*size;
    let extent=select(dims,vec2f(dims.x),tail);
    if(camera.mode!=0u){
      let trail=(m*vec4f(xyz(k+3),0.)).xyz;
      let scale=select(1.,sqrt(dot(m[0].xyz,m[0].xyz)+dot(m[1].xyz,m[1].xyz)+dot(m[2].xyz,m[2].xyz)),j.flags!=0u);
      let r=length(extent)*max(1.,scale)+length(trail)*.5;
      if(r==0. || blocked(p.xyz+trail*.5,r+.005)){return false;}
    }
    // Avoid every remaining curve and the vertex/fragment work for rejected sprites.
    let angle=sprites[h+2]+sprites[h+3]*sprites[h+7];
    sprites[k+6]=extent.x;sprites[k+7]=extent.y;
    sprites[k+8]=select(angle,0.,tail);sprites[k+9]=lookup(base,3,2,uv).x;
    store3(k+10,lookup(base,1,4,uv)*curves[base+6]);
    sprites[k+13]=lookup(base,2,2,uv).x*curves[base+7];
    // A missing curve offset reserves the per-particle cell already in the stream.
    let channel=select(4u,5u,tail);
    if(curves[base+channel]!=0.){sprites[k+18]=floor(lookup(base,channel,2,uv).x);}
    return true;
}
@compute @workgroup_size(64)
fn simulate(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  let j=jobs[group.x];let d=draws[j.draw];var total=0u;
  let word=lane>>5u;let bit=1u<<(lane&31u);
  for(var i=0u;i<j.count;i+=64u){
    if(lane<2u){atomicStore(&mask[lane],0u);}
    workgroupBarrier();
    let index=i+lane;
    var keep=false;
    if(index<j.count){keep=evaluate(u32(d.args.y)+index*j.stride,j,d);}
    if(keep){atomicOr(&mask[word],bit);}
    workgroupBarrier();
    let low=atomicLoad(&mask[0]);let high=atomicLoad(&mask[1]);
    if(keep){
      let prior=select(0u,countOneBits(low),word!=0u)+countOneBits(select(low,high,word!=0u)&(bit-1u));
      sprites[u32(d.pad.y)+total+prior]=f32(index);
    }
    total+=countOneBits(low)+countOneBits(high);
    workgroupBarrier();
  }
  if(lane==0u){
    track(4u,j.count);track(5u,j.count-total);track(6u,1u);track(7u,u32(total==0u));
    commands[group.x]=Command(6u,total,0u,0,j.draw<<18u);
  }
}`;

export function particlePass(device:GPUDevice,visibility:VisibilityPass){
  const module=device.createShaderModule({code:globals.slice(0,globals.indexOf("@group"))+motion});
  const pipeline=device.createComputePipeline({layout:"auto",compute:{module}});
  let jobs=new Uint32Array(4096),count=0;
  let input:GPUBuffer,indirect:GPUBuffer;
  let tables=new WeakMap<Float32Array,number>();
  let keys=new Float32Array(4096),end=0,uploaded=0,bank:GPUBuffer;
  function curves(table:Float32Array){
    let base=tables.get(table);
    if(base!==undefined)return base;
    base=end;end+=table.length;
    if(end>keys.length){
      const next=new Float32Array(2**Math.ceil(Math.log2(end)));next.set(keys);keys=next;
    }
    tables.set(table,base);keys.set(table,base);return base;
  }
  function add(draw:number,n:number,stride:number,scale:boolean){
    if(count*4===jobs.length){
      const next=new Uint32Array(jobs.length*2);next.set(jobs);jobs=next;
    }
    const at=count*4;
    jobs[at]=draw;jobs[at+1]=n;jobs[at+2]=stride;jobs[at+3]=+scale;
    return count++*20;
  }
  function dispatch(encoder:GPUCommandEncoder,draws:GPUBuffer,stream:GPUBuffer,timestampWrites?:GPUComputePassTimestampWrites){
    if(!count)return;
    if(!input||input.size<jobs.byteLength){
      input?.destroy();indirect?.destroy();
      input=device.createBuffer({size:jobs.byteLength,usage:B.COPY_DST|B.STORAGE});
      indirect=device.createBuffer({size:jobs.length*5,usage:B.INDIRECT|B.STORAGE});
    }
    if(!bank||bank.size<keys.byteLength){
      bank?.destroy();uploaded=0;
      bank=device.createBuffer({size:keys.byteLength,usage:B.COPY_DST|B.STORAGE});
    }
    if(end>uploaded)device.queue.writeBuffer(bank,uploaded*4,keys,uploaded,end-uploaded);
    uploaded=end;
    device.queue.writeBuffer(input,0,jobs,0,count*4);
    const pass=encoder.beginComputePass({timestampWrites});
    pass.setPipeline(pipeline);visibility.bind(pass,pipeline);
    pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[draws,stream,input,indirect,bank].map((buffer,binding)=>({binding,resource:{buffer}}))}));
    pass.dispatchWorkgroups(count);
    pass.end();count=0;return true;
  }
  return {add,dispatch,curves,reset(){tables=new WeakMap();uploaded=end=0;},get commands(){return indirect;}};
}
