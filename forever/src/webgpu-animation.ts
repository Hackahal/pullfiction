import type {VisualClip} from "./skin.ts";
import {GPUBufferUsage as B} from "./webgpu-assets.ts";

// One workgroup per rig. Sample all independent channels in parallel, then
// compose the hierarchy in authored parent order without reading poses back.
const shader=`
struct Job {base:u32, dst:u32, count:u32, clock:u32, local:f32, fraction:f32, force:u32, pad:u32, camera:vec4f}
@group(0) @binding(0) var<storage,read> keys:array<f32>;
@group(0) @binding(1) var<storage,read> jobs:array<Job>;
@group(0) @binding(2) var<storage,read_write> poses:array<mat4x4f>;
@group(0) @binding(3) var<storage,read> activity:array<u32>;
var<workgroup> enabled:u32;
fn key(p:u32)->vec3f{return vec3f(keys[p],keys[p+1],keys[p+2]);}
fn sampleAt(job:Job,offset:f32,value:vec4f)->vec4f{
  if(offset<0.){return value;}
  let p=job.base+u32(offset);let last=u32(keys[p]);
  let step=u32(keys[p+3]);let period=keys[p+2];
  var time=job.local;
  if(period>=0.){time=select(0.,f32(job.clock%max(1u,u32(period)))+job.fraction,period>0.);}
  var a=0u;var b=last+1;
  while(a+1<b){
    let mid=(a+b)/2;
    if(keys[p+4+mid*step]<=time){a=mid;}else{b=mid;}
  }
  let x=p+4+a*step;let y=x+step;
  var first=vec4f(key(x+1),0.);
  if(step==5u){first.w=keys[x+4];}
  if(a==last||keys[p+1]==0.||time<=keys[x]){return first;}
  let f=(time-keys[x])/(keys[y]-keys[x]);
  if(step==4u){return vec4f(mix(first.xyz,key(y+1),f),0.);}
  var second=vec4f(key(y+1),keys[y+4]);let dotQ=dot(first,second);
  if(dotQ<0.){second=-second;}
  if(abs(dotQ)>=.9995){return normalize(mix(first,second,f));}
  let angle=acos(abs(dotQ));
  return (first*sin((1.-f)*angle)+second*sin(f*angle))/sin(angle);
}
fn rotation(q:vec4f)->mat3x3f{
  let a=q.xyz*2.;let x=a*q.x;let y=a*q.y;let z=a*q.z;let w=a*q.w;
  return mat3x3f(vec3f(1.-y.y-z.z,x.y+w.z,x.z-w.y),
    vec3f(x.y-w.z,1.-x.x-z.z,y.z+w.x),vec3f(x.z+w.y,y.z-w.x,1.-x.x-y.y));
}
fn affine(r:mat3x3f,s:vec3f,p:vec3f)->mat4x4f{
  return mat4x4f(vec4f(r[0]*s.x,0.),vec4f(r[1]*s.y,0.),vec4f(r[2]*s.z,0.),vec4f(p,1.));
}
fn linear(m:mat4x4f)->mat3x3f{return mat3x3f(m[0].xyz,m[1].xyz,m[2].xyz);}
fn locked(kind:u32,eye:mat3x3f,r:mat3x3f,parent:mat3x3f)->mat3x3f{
  if((kind&8u)!=0u){return eye*rotation(vec4f(-.5,-.5,-.5,.5))*r;}
  let axis=select(select(2u,1u,(kind&32u)!=0u),0u,(kind&16u)!=0u);
  let fixed=parent*r[axis];
  if(dot(fixed,fixed)==0.){return r;}
  let kept=normalize(fixed);var across=cross(-eye[2],kept);
  if(dot(across,across)<1e-12){
    across=select(eye[0],eye[1],axis==0u);
    across-=kept*dot(across,kept);
  }
  var result:mat3x3f;
  result[axis]=kept;result[(axis+2)%3]=normalize(across);
  result[(axis+1)%3]=cross(normalize(across),kept);
  return result;
}
@compute @workgroup_size(32)
fn evaluate(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  let j=jobs[group.x];
  if(lane==0u){enabled=j.force|activity[16u+group.x];}
  if(workgroupUniformLoad(&enabled)==0u){return;}
  for(var index=lane;index<j.count;index+=32u){
    let p=j.base+8*index;
    let offset=j.dst+u32(keys[p]);let pivot=key(j.base+u32(keys[p+6]));
    let translation=sampleAt(j,keys[p+3],vec4f(0.)).xyz+pivot;
    let q=sampleAt(j,keys[p+4],vec4f(0.,0.,0.,1.));
    let scale=sampleAt(j,keys[p+5],vec4f(1.)).xyz;
    if(keys[p+2]==0.){
      let basis=rotation(q);
      poses[offset]=affine(basis,scale,translation-basis*(scale*pivot));
    }else{
      poses[offset]=mat4x4f(q,vec4f(scale,0.),vec4f(translation,0.),vec4f(pivot,1.));
    }
  }
  storageBarrier();
  if(lane==0u){
    for(var i=0u;i<j.count;i++){
      let p=j.base+8*i;let offset=j.dst+u32(keys[p]);
      let up=keys[p+1];let kind=u32(keys[p+2]);
      if(kind==0u){
        if(up>=0.){poses[offset]=poses[j.dst+u32(up)]*poses[offset];}
      }else{
        let local=poses[offset];var s=local[1].xyz;var t=local[2].xyz;
        var parent=rotation(vec4f(0.,0.,0.,1.));
        if(up>=0.){
          let m=poses[j.dst+u32(up)];parent=linear(m);
          t=(m*vec4f(t,1.)).xyz;
          s*=vec3f(length(parent[0]),length(parent[1]),length(parent[2]));
        }
        let r=locked(kind,rotation(j.camera),rotation(local[0]),parent);
        poses[offset]=affine(r,s,t-r*(s*local[3].xyz));
      }
    }
  }
}`;

export function animationPass(device:GPUDevice){
  const module=device.createShaderModule({code:shader});
  const pipe=device.createComputePipeline({layout:"auto",compute:{module}});
  let offsets=new WeakMap<Float32Array,number>();
  let keys=new Float32Array(4096),end=0,uploaded=0;
  let jobs=new Float32Array(4096),ids=new Uint32Array(jobs.buffer),n=0;
  let bank:GPUBuffer,input:GPUBuffer;
  function add(clip:VisualClip,dst:number){
    let start=offsets.get(clip.keys);
    if(start===undefined){
      start=end;end+=clip.keys.length;
      if(end>keys.length){
        const next=new Float32Array(2**Math.ceil(Math.log2(end)));
        next.set(keys);keys=next;
      }
      keys.set(clip.keys,start);offsets.set(clip.keys,start);
    }
    const p=n++*12;
    if(p+12>jobs.length){
      const next=new Float32Array(jobs.length*2);next.set(jobs);jobs=next;ids=new Uint32Array(next.buffer);
    }
    ids[p]=start;ids[p+1]=dst;ids[p+2]=clip.count;ids[p+3]=Math.floor(clip.now);
    jobs[p+4]=clip.ms;jobs[p+5]=clip.now-Math.floor(clip.now);
    clip.eye.toArray(jobs,p+8);
    ids[p+6]=0;
    return n;
  }
  function dispatch(encoder:GPUCommandEncoder,poses:GPUBuffer,firstBone:number,flags:GPUBuffer,timestampWrites?:GPUComputePassTimestampWrites){
    if(!n)return;
    if(!bank||bank.size<keys.byteLength){
      bank?.destroy();uploaded=0;
      bank=device.createBuffer({size:keys.byteLength,usage:B.COPY_DST|B.STORAGE});
    }
    if(!input||input.size<jobs.byteLength){
      input?.destroy();input=device.createBuffer({size:jobs.byteLength,usage:B.COPY_DST|B.STORAGE});
    }
    if(end>uploaded)device.queue.writeBuffer(bank,uploaded*4,keys,uploaded,end-uploaded);
    uploaded=end;
    for(let i=0;i<n;i++)ids[i*12+1]+=firstBone;
    device.queue.writeBuffer(input,0,jobs,0,n*12);
    const pass=encoder.beginComputePass({timestampWrites});
    pass.setPipeline(pipe);
    pass.setBindGroup(0,device.createBindGroup({layout:pipe.getBindGroupLayout(0),
      entries:[bank,input,poses,flags].map((buffer,binding)=>({binding,resource:{buffer}}))}));
    pass.dispatchWorkgroups(n);pass.end();n=0;
    return true;
  }
  return {add,dispatch,force(id:number){if(id)ids[(id-1)*12+6]=1;},reset(){offsets=new WeakMap();uploaded=end=0;}};
}
