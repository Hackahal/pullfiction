import * as T from "three";
import {froxelPass} from "./webgpu-froxels.ts";
import {lightDepth} from "./webgpu-light-shadows.ts";
import {shadowFrames} from "./light-shadows.ts";
import {atmosphere} from "./atmosphere.ts";
import {rangeOf} from "./draw-distance.ts";
import {geometryLayout,resources,GPUBufferUsage as B,GPUTextureUsage as U} from "./webgpu-assets.ts";
import {program} from "./webgpu-shaders.ts";
import {transformPass,inputWords} from "./webgpu-transforms.ts";
import {visibilityPass} from "./webgpu-visibility.ts";
import {sceneryPass} from "./webgpu-scenery.ts";
import {placementBounds} from "./doodads.ts";
import {animationPass} from "./webgpu-animation.ts";
import {visualClips} from "./skin.ts";
import {gpuTimer} from "./webgpu-timer.ts";
import {particlePass} from "./webgpu-particles.ts";
import {worldPass} from "./webgpu-world.ts";
import {residentIndices,worldRange} from "./visibility.ts";
import {shadowInputs} from "./shadows.ts";
import {shadowPass} from "./webgpu-shadows.ts";
import {screenPass} from "./webgpu-screen.ts";

import type {Recorder} from "./frame-profile.ts";

type Command={
  pipeline:GPURenderPipeline;bind:GPUBindGroup;vertex:GPUBuffer;
  idx:{buffer:GPUBuffer;format:GPUIndexFormat}|null;
  start:number;count:number;n:number;indirect:number;batch:boolean;shadow:boolean;model:boolean;world:number;
};
type Row={mesh:T.Mesh;m:T.ShaderMaterial;start:number;count:number;order:number;z:number};
const byOrder=(a:Row,b:Row)=>a.order-b.order||a.mesh.renderOrder-b.mesh.renderOrder;
const opaque=(a:Row,b:Row)=>byOrder(a,b)||a.m.id-b.m.id||a.z-b.z||a.mesh.id-b.mesh.id;
const transparent=(a:Row,b:Row)=>byOrder(a,b)||b.z-a.z||a.mesh.id-b.mesh.id;

function blend(m:T.Material):GPUBlendState|undefined{
  if(m.blending===T.NoBlending||m.blending===T.NormalBlending&&!m.transparent)return;
  const factor=(x:number):GPUBlendFactor=>{
    switch(x){
      case T.SrcAlphaFactor:return "src-alpha";
      case T.OneMinusSrcAlphaFactor:return "one-minus-src-alpha";
      case T.OneFactor:return "one";
      case T.ZeroFactor:return "zero";
      case T.SrcColorFactor:return "src";
      case T.DstColorFactor:return "dst";
      default:throw Error("Unsupported WebGPU blend "+x);
    }
  };
  if(m.blending===T.NormalBlending)return {color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
    alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}};
  const color:GPUBlendComponent=m.blending===T.AdditiveBlending?{srcFactor:"src-alpha",dstFactor:"one"}:
    {srcFactor:factor(m.blendSrc),dstFactor:factor(m.blendDst)};
  return {color,alpha:color};
}

// Grow only when a new high-water mark is reached. The stream and bone
// buffers are shared by all draw calls. Static placement tables stay resident.
function upload(device:GPUDevice,usage:number,label:string){
  let data=new Float32Array(4096),buffer:GPUBuffer|undefined,used=0;
  function reserve(length:number){
    const base=used;used+=length;
    if(used>data.length){
      const next=new Float32Array(2**Math.ceil(Math.log2(used)));
      next.set(data);data=next;
    }
    return base;
  }
  // Compute output follows the CPU prefix in the same GPU allocation.
  // Never send stale host bytes just to reserve space for shader writes.
  let scratch=0;
  function output(length:number){
    const base=scratch;scratch+=length;return base;
  }
  function flush(){
    const bytes=Math.max(data.byteLength,4*(used+scratch));
    if(!buffer||bytes>buffer.size){
      buffer?.destroy();
      buffer=device.createBuffer({label,size:2**Math.ceil(Math.log2(bytes)),usage:usage|B.COPY_DST});
    }
    if(used)device.queue.writeBuffer(buffer,0,data,0,used);
    return buffer;
  }
  return {reserve,output,flush,reset(){used=scratch=0;},get used(){return used;},get data(){return data;},get buffer(){return buffer;}};
}

export async function raidAdapter(){
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:"high-performance"});
  if(adapter?.features.has("texture-compression-bc")&&adapter.features.has("indirect-first-instance"))return adapter;
}

export async function createRaidGPU(canvas:OffscreenCanvas,fail:(reason:unknown)=>void,adapter:GPUAdapter){
  if(!adapter||!adapter.features.has("texture-compression-bc"))throw Error("WebGPU with BC texture support is required");
  if(!adapter.features.has("indirect-first-instance"))throw Error("WebGPU requires indirect-first-instance");
  const requiredFeatures:GPUFeatureName[]=["texture-compression-bc","indirect-first-instance"];
  if(adapter.features.has("timestamp-query"))requiredFeatures.push("timestamp-query");
  const device=await adapter.requestDevice({requiredFeatures});
  let failed=false;
  const fatal=(e:unknown)=>{if(!failed){failed=true;fail(e);}};
  device.addEventListener("uncapturederror",e=>fatal(Error(e.error.message)));
  void device.lost.then(e=>fatal(Error(e.message)));
  const context=canvas.getContext("webgpu") as GPUCanvasContext|null;
  if(!context)throw Error("WebGPU canvas unavailable");
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:"opaque",usage:U.RENDER_ATTACHMENT|U.COPY_SRC});
  const assets=resources(device);
  const lights=lightDepth(device,assets);
  const compareDepth=device.createSampler({compare:"less-equal",magFilter:"linear",minFilter:"linear"});
  const clock=gpuTimer(device,fatal);
  const visibility=visibilityPass(device,fatal);
  const world=worldPass(device,visibility);
  const scenery=sceneryPass(device,visibility);
  const animation=animationPass(device),early=animationPass(device);
  const transform=transformPass(device);
  const particles=particlePass(device,visibility);
  const shadows=shadowPass(device);
  const screen=screenPass(device,format);
  let miniScreen:ReturnType<typeof screenPass>|undefined;
  const records=upload(device,B.UNIFORM|B.STORAGE,"Draws"),poses=upload(device,B.STORAGE,"Bones");
  const stream=upload(device,B.STORAGE,"Sprites and placements"),tables=upload(device,B.STORAGE,"Static placements");
  const volume=device.createBuffer({size:atmosphere.value.byteLength,usage:B.UNIFORM|B.COPY_DST});
  const fog=froxelPass(device,volume,lights,compareDepth);
  const globals=device.createBindGroupLayout({entries:[
    {binding:8,visibility:2,texture:{viewDimension:"3d"}},
    {binding:9,visibility:2,sampler:{}},
    {binding:4,visibility:2,buffer:{type:"uniform"}},
    {binding:7,visibility:2,texture:{sampleType:"depth"}},
    {binding:5,visibility:2,texture:{sampleType:"depth"}},
    {binding:6,visibility:2,sampler:{type:"comparison"}},
    {binding:0,visibility:3,buffer:{type:"read-only-storage"}},
    ...[1,2,3].map(binding=>({binding,visibility:1,buffer:{type:"read-only-storage" as const}}))
  ]});
  let buffers:GPUBuffer[]=[],uniformGroup:GPUBindGroup;
  const computedPoses:number[]=[],computedLists:number[]=[];
  function commit(){
    const firstBone=poses.used/16,firstList=stream.used;
    for(const i of computedPoses)records.data[i]+=firstBone;
    for(const i of computedLists)records.data[i]+=firstList;
    computedPoses.length=computedLists.length=0;
    const next=[transform.prepare(records.flush()),poses.flush(),stream.flush(),tableDirty||!tables.buffer?tables.flush():tables.buffer,volume];
    tableDirty=false;
    if(!next.every((b,i)=>buffers[i]===b)){
      buffers=next;
      uniformGroup=device.createBindGroup({layout:globals,entries:[
        ...buffers.map((buffer,binding)=>({binding,resource:{buffer}})),
        {binding:8,resource:fog.integrated},{binding:9,resource:fog.sampler},
        {binding:5,resource:lights.depth},{binding:6,resource:compareDepth},{binding:7,resource:lights.movingDepth}
      ]});
    }
  }
  const pipelines=new Map<string,GPURenderPipeline>();
  type Batch={jobs:Map<string,Promise<GPURenderPipeline>>;bindings:Promise<void>[]};
  const layouts=new Map<string,GPUBindGroupLayout>();
  const singles=new WeakMap<T.Texture,{layout:GPUBindGroupLayout;version:number;group:GPUBindGroup}>();
  const materials=new WeakMap<T.ShaderMaterial,NonNullable<ReturnType<typeof prepare>>>();
  function prepare(m:T.ShaderMaterial,batch?:Batch){
    const {fields,images,arrays,code}=program(m);
    const signature=arrays.map(a=>a?"a":"t").join("");
    let layout=layouts.get(signature);
    if(!layout){
      const entries:GPUBindGroupLayoutEntry[]=[];
      for(let j=0;j<images.length;j++){
        entries.push({binding:j*2,visibility:3,texture:{viewDimension:arrays[j]?"2d-array":"2d"}},
          {binding:j*2+1,visibility:3,sampler:{}});
      }
      layouts.set(signature,layout=device.createBindGroupLayout({entries}));
    }
    const state={blend:blend(m),side:m.side,coverage:m.alphaToCoverage,depth:m.depthTest,
      write:m.depthWrite,bias:m.polygonOffset?m.polygonOffsetUnits:0,slope:m.polygonOffset?m.polygonOffsetFactor:0};
    const key=JSON.stringify(state)+code;
    let pipeline=pipelines.get(key);
    if(!pipeline&&!batch?.jobs.has(key)){
      const module=device.createShaderModule({code});
      const descriptor:GPURenderPipelineDescriptor={
        layout:device.createPipelineLayout({bindGroupLayouts:[globals,layout]}),
        vertex:{module,buffers:[geometryLayout(fields)]},
        fragment:{module,targets:[{format:"rgba16float",blend:state.blend}]},
        primitive:{cullMode:m.side===T.DoubleSide?"none":m.side===T.BackSide?"front":"back"},
        multisample:{count:4,alphaToCoverageEnabled:state.coverage},
        depthStencil:{format:"depth24plus",depthWriteEnabled:m.depthWrite&&m.depthTest,
          depthCompare:m.depthTest?"less-equal":"always",depthBias:state.bias,depthBiasSlopeScale:state.slope}
      };
      if(batch){
        batch.jobs.set(key,device.createRenderPipelineAsync(descriptor).then(p=>{
          pipelines.set(key,p);
          return p;
        }));
      }else{
        pipeline=device.createRenderPipeline(descriptor);
        pipelines.set(key,pipeline);
      }
    }
    const refs=images.map(name=>{
      const [k,idx]=name.split(":");
      const u=m.uniforms[k];
      return ()=> (idx===undefined?u.value:u.value[+idx]) as T.Texture;
    });
    let group:GPUBindGroup;
    const bound:T.Texture[]=[],versions:number[]=[];
    const textures=()=>{
      let rebuild=!group;
      for(let i=0;i<refs.length;i++){
        const tex=refs[i]();
        if(!tex)throw Error("Missing texture "+images[i]);
        if(bound[i]!==tex||versions[i]!==tex.version){
          bound[i]=tex;versions[i]=tex.version;rebuild=true;
        }
      }
      if(rebuild&&bound.length===1){
        const prior=singles.get(bound[0]);
        if(prior&&prior.layout===layout&&prior.version===versions[0])return group=prior.group;
      }
      if(rebuild)group=device.createBindGroup({layout:layout!,entries:bound.flatMap((tex,i)=>{
        const {view,sampler}=assets.texture(tex);
        return [{binding:i*2,resource:view},{binding:i*2+1,resource:sampler}];
      })});
      if(rebuild&&bound.length===1)singles.set(bound[0],{layout:layout!,version:versions[0],group});
      return group;
    };
    const stateKey=fields.map(x=>x.name).join(),version=m.version,transparent=m.transparent;
    const bind=(pipeline:GPURenderPipeline)=>({pipeline,fields,textures,key:stateKey,version,transparent});
    if(pipeline)return bind(pipeline);
    // Keep incomplete materials out of the draw cache until compilation succeeds.
    batch!.bindings.push(batch!.jobs.get(key)!.then(p=>{materials.set(m,bind(p));}));
  }
  // Prepare unseen angles and spell permutations behind the loading screen.
  // Leave dynamic geometry and pose-dependent bindings to the first draw.
  async function warm(root:T.Object3D){
    // Submit each pipeline once, allowing compilation to overlap texture uploads.
    const batch:Batch={jobs:new Map(),bindings:[]};
    const unique=new Set<T.ShaderMaterial>();
    root.traverse(node=>{
      if(!(node instanceof T.Mesh))return;
      for(const m of Array.isArray(node.material)?node.material:[node.material]){
        if(!(m instanceof T.ShaderMaterial)||unique.has(m))continue;
        unique.add(m);
        if(!materials.has(m)){
          const ready=prepare(m,batch);
          if(ready)materials.set(m,ready);
        }
        for(const {value} of Object.values(m.uniforms)){
          for(const image of Array.isArray(value)?value:[value]){
            if(image instanceof T.Texture&&image.image&&!(image instanceof T.DataTexture))
              assets.texture(image);
          }
        }
      }
    });
    await Promise.all([device.queue.onSubmittedWorkDone(),...batch.bindings]);
  }
  const palette=new Map<T.Skeleton,number>(),ranges=new Map<T.BufferGeometry,number>();
  const placement=new WeakMap<T.Texture,{base:number;version:number}>();
  let tableDirty=false;
  function instances(g:T.BufferGeometry,count:number){
    const known=ranges.get(g);
    if(known!==undefined)return known;
    const a=g.attributes;
    const src=a.center??a.placement??a.placementID;
    if(!src)throw Error("Unknown WebGPU instance format");
    const length=count*(src instanceof T.InterleavedBufferAttribute?src.data.stride:src.itemSize);
    const offset=stream.reserve(length);
    if(a.placementID){
      new Uint32Array(stream.data.buffer,offset*4,length).set(src.array.subarray(0,length));
    }else stream.data.set(src.array.subarray(0,length),offset);
    ranges.set(g,offset);
    return offset;
  }
  const vp=new T.Matrix4(),frustum=new T.Frustum(),center=new T.Vector4();
  const solid:Row[]=[],alpha:Row[]=[],pool:Row[]=[];
  let used=0,mode=2,excluded=0;
  const rigs=new Map<T.Skeleton,number>(),ball=new T.Sphere(),eyePosition=new T.Vector3();
  let radius=Infinity;
  function envelope(mesh:T.Mesh){
    const r=mesh.userData.visualRadius;
    if(!Number.isFinite(r)||mesh.geometry instanceof T.InstancedBufferGeometry)return false;
    const a=mesh.matrixWorld;
    ball.center.setFromMatrixPosition(a);
    ball.radius=r*a.getMaxScaleOnAxis()+.35;
    return Number.isFinite(ball.radius);
  }
  function project(obj:T.Object3D,order:number){
    if(!obj.visible)return;
    if(obj instanceof T.Group)order=obj.renderOrder;
    if(obj instanceof T.Mesh&&(!obj.frustumCulled||frustum.intersectsObject(obj))){
      const g=obj.geometry as T.BufferGeometry;
      if(g.boundingSphere===null)g.computeBoundingSphere();
      const p=(obj instanceof T.SkinnedMesh?obj.boundingSphere:null)?.center??g.boundingSphere!.center;
      center.set(p.x,p.y,p.z,1).applyMatrix4(obj.matrixWorld).applyMatrix4(vp);
      const z=center.z;
      const lo=g.drawRange.start,hi=Math.min(lo+g.drawRange.count,g.index?.count??g.attributes.position.count);
      const add=(m:T.ShaderMaterial,start:number,end:number)=>{
        if(!m?.visible||end<=start)return;
        const row=pool[used++]??={mesh:obj,m,start,count:end-start,order,z};
        row.mesh=obj;row.m=m;row.start=start;row.count=end-start;row.order=order;row.z=z;
        (m.transparent?alpha:solid).push(row);
      };
      // Never prune a subtree by its parent's bounds. A missile, trail
      // or world-space emitter may extend well beyond an offscreen host.
      if(mode&&envelope(obj)&&
        (ball.center.distanceToSquared(eyePosition)>(radius+ball.radius)**2||!frustum.intersectsSphere(ball))&&
        Array.isArray(obj.material)&&
        obj.material.every(m=>!m.defines?.GROUND_CONFORM&&!m.defines?.SKY_UV)){
        excluded++;
      }else if(Array.isArray(obj.material))for(const group of g.groups)
        add(obj.material[group.materialIndex??0],Math.max(lo,group.start),Math.min(hi,group.start+group.count));
      else add(obj.material,lo,hi);
    }
    for(const child of obj.children)project(child,order);
  }
  const commands:Command[]=[],emitters=new Map<T.BufferGeometry,number>();
  let frame=0,calls=0,triangles=0;
  let mistOffset=-1;
  function encode(camera:T.Camera,root:T.Object3D,profile?:Recorder,main=false,height=canvas.height){
    const first=calls;
    // Large foreground meshes, especially nearby raiders, rarely fail the
    // depth test. Draw them directly to avoid extra indirect work.
    const pixels=Math.abs(camera.projectionMatrix.elements[5])*height;
    solid.length=alpha.length=0;
    project(root,0);
    profile?.mark("project");
    solid.sort(opaque);alpha.sort(transparent);
    profile?.mark("sort");profile?.items(solid.length,alpha.length);
    let boundary=-1;
    function draw({mesh,m,start,count}:Row){
      const g=mesh.geometry as T.BufferGeometry;
      const n=g instanceof T.InstancedBufferGeometry?g.instanceCount:1;
      if(!n)return;
      const started=profile?performance.now():0;
      let item=materials.get(m);
      if(!item||item.transparent!==m.transparent||item.version!==m.version)materials.set(m,item=prepare(m)!);
      const {pipeline,fields,textures,key}=item;

      const input=records.reserve(inputWords),dst=records.data;
      const slot=input/inputWords;
      if(slot>=16384||n>262144)throw Error("WebGPU draw address exceeds 14:18 partition");
      const matrixWorld=mesh.matrixWorld.elements,eye=camera.matrixWorld.elements;
      dst.set(matrixWorld,input);
      // Subtract before truncation to retain sub-yard detail far from zero.
      for(let j=12;j<15;j++)dst[input+j]=matrixWorld[j]-eye[j];
      function matrix(mat:T.Matrix3,i:number){
        const e=mat.elements;
        for(let col=0;col<3;col++)for(let row=0;row<3;row++)dst[input+i+col*4+row]=e[col*3+row];
      }

      const u=m.uniforms;
      if(u.cutDepth)dst[input+16]=u.cutDepth.value;
      if(u.tint)u.tint.value.toArray(dst,input+16);
      if(u.opacity)dst[input+19]=u.opacity.value;
      dst[input+20]=u.effectAlpha?.value??1;dst[input+21]=u.objectOpacity?.value??1;
      // Mod_AddAlpha has no glow weight. Its tint fade uses the same slot.
      dst[input+22]=u.glowWeight?.value??u.tintAlpha?.value??1;dst[input+23]=u.groundDiameter?.value??0;
      if(u.skyUV)matrix(u.skyUV.value,24);
      if(u.firstUV){matrix(u.firstUV.value,24);matrix(u.otherUV.value,36);}
      if(u.stops){
        dst[input+16]=+u.boxed.value;
        u.cloudAmbient.value.toArray(dst,input+17);
        u.cloud.value.toArray(dst,input+20);
        dst[input+27]=u.drift.value;
        for(let i=0;i<6;i++)u.stops.value[i].toArray(dst,input+24+i*4);
      }
      if(u.mistInfo){
        const info=u.mistInfo.value;
        dst.set(info,input+24);
        if(info[0]>0){
          if(mistOffset<0){
            mistOffset=stream.reserve(info[0]*4);
            stream.data.set(u.mistPlayers.value.subarray(0,info[0]*4),mistOffset);
          }
          dst[input+27]=mistOffset;
        }
      }
      if(u.grid){dst.set(u.grid.value,input+24);dst.set(u.zoom.value,input+26);}
      if(u.shallow){
        u.shallow.value.toArray(dst,input+24);u.deep.value.toArray(dst,input+28);
        // Keep ripples fixed across batches even though model is camera-relative.
        dst[input+32]=matrixWorld[12];dst[input+33]=matrixWorld[13];
        dst[input+34]=u.drift?.value??0;
        dst[input+35]=matrixWorld[14];
        u.region?.value.toArray(dst,input+36);
      }
      const isSky=!!m.defines.SKY_UV;
      if(boundary<0&&(m.transparent||u.grid||mesh instanceof T.SkinnedMesh&&!isSky))boundary=slot;
      let rig=0;
      if(mesh instanceof T.SkinnedMesh){
        const s=mesh.skeleton;
        let base=palette.get(s);
        const clip=visualClips.get(s);
        if(clip)computedPoses.push(input+52);
        if(base===undefined){
          base=(clip?poses.output:poses.reserve)(s.bones.length*16)/16;
          palette.set(s,base);
          if(clip){
            if(isSky)early.force(early.add(clip,base));
            else rigs.set(s,animation.add(clip,base));
          }
          else{
            s.update();
            poses.data.set(s.boneMatrices!.subarray(0,s.bones.length*16),base*16);
          }
        }
        dst[input+52]=base;
        rig=rigs.get(s)??0;
      }
      let indirect=-1,model=false;
      const batch=placementBounds.get(g);
      if(batch&&(mode||batch.compute&&!batch.patches)){
        const length=mode?batch.count:batch.bounds.length/4;
        const out=stream.output(length),hidden=stream.reserve((mode?length:0)+(batch.hidden?.size??0))+(mode?length:0);
        if(mode)new Uint32Array(stream.data.buffer,(hidden-length)*4,length).set(batch.visible.subarray(0,length));
        computedLists.push(input+53);
        if(batch.hidden?.size){
          const skip=new Uint32Array(stream.data.buffer,hidden*4,batch.hidden.size);
          let at=0;
          for(const id of batch.hidden.keys())skip[at++]=id;
        }
        dst[input+53]=out;
        indirect=scenery.add(batch,length,out,hidden,count,start,slot,rig);
      }else if(main&&mode===2&&g.index&&m.depthTest&&!isSky&&!m.defines.GROUND_CONFORM&&envelope(mesh)&&
          ball.radius*pixels<128*ball.center.distanceTo(camera.position)){
        model=true;
        const {x,y,z}=ball.center;
        indirect=visibility.add(x,y,z,ball.radius,count,start,slot,rig);
      }else{
        if(rig)animation.force(rig);
        if(g instanceof T.InstancedBufferGeometry)dst[input+53]=instances(g,n);
      }
      if(u.grid){
        const stride=(g.attributes.center as T.InterleavedBufferAttribute).data.stride;
        if(stride!==25&&stride!==39)throw Error("Invalid WebGPU sprite layout");
        dst[input+48]=particles.curves(mesh.userData.curves);
        dst[input+54]=stride;
        // A selected actor can draw the same attached emitter again in
        // the outline pass. Simulate its in-place stream exactly once.
        const existing=emitters.get(g);
        if(existing!==undefined)indirect=existing;
        else{
          dst[input+49]=stream.output(n);
          computedLists.push(input+49);
          indirect=particles.add(slot,n,stride,!!(m.defines.FLAT||m.defines.SCALE_SIZE));
          emitters.set(g,indirect);
        }
      }
      if(m.defines.PLACEMENT_TABLE){
        const tex=u.placementTable.value as T.DataTexture;
        let t=placement.get(tex);
        const data=tex.image.data as Float32Array;
        if(!t)placement.set(tex,t={base:tables.reserve(data.length),version:-1});
        if(t.version!==tex.version){
          tables.data.set(data,t.base);t.version=tex.version;tableDirty=true;
        }
        dst[input+54]=t.base/16;
      }
      dst[input+55]=height;
      const shadow=shadowInputs.get(mesh);
      const bind=textures(),vertex=shadow?shadows.prepare(shadow,slot):u.grid?assets.quad:assets.vertex(g,fields,key,frame);
      const fixed=residentIndices.get(g);
      if(fixed){start=0;count=fixed.count;}
      const group=mode&&main?worldRange(g,start,count):undefined;
      const phase=group&&mode===2?(boundary<0?world.phase(group,camera.position):2):1;
      const isWorld=group&&group.count===count&&(indirect=world.add(group,slot,phase))>=0?phase:0;
      const idx=isWorld?null:u.grid?assets.quadIndex:g.index&&assets.index(fixed??g.index);
      const cmd=commands[slot]??={pipeline,bind,vertex,idx,start,count,n,indirect,model,world:isWorld,batch:!!batch,shadow:!!shadow};
      cmd.pipeline=pipeline;cmd.bind=bind;cmd.vertex=vertex;cmd.idx=idx;
      cmd.start=start;cmd.count=count;cmd.n=n;cmd.indirect=indirect;cmd.model=model;cmd.world=isWorld;cmd.batch=!!batch;cmd.shadow=!!shadow;
      const candidates=shadow?.candidates??count*n/3;
      profile?.prepared(m,mesh,candidates,started);
      calls++;triangles+=candidates;
    }
    solid.forEach(draw);alpha.forEach(draw);
    const end=calls;
    function render(pass:GPURenderPassEncoder,phase=0){
      let previousBind:GPUBindGroup|undefined;
      let active:GPURenderPipeline|undefined,previousVertex:GPUBuffer|undefined,previousIndex:GPUBuffer|undefined;
      pass.setBindGroup(0,uniformGroup);
      for(let slot=first;slot<end;slot++){
        const part=commands[slot].world||(slot<boundary?1:2);
        if(phase&&!(part&phase))continue;
        const {pipeline,bind,vertex,idx,start,count,n,indirect,batch,shadow,model,world:isWorld}=commands[slot];
        if(active!==pipeline){pass.setPipeline(pipeline);active=pipeline;}
        if(previousBind!==bind){pass.setBindGroup(1,bind);previousBind=bind;}
        if(previousVertex!==vertex){pass.setVertexBuffer(0,vertex);previousVertex=vertex;}
        if(isWorld){
          if(previousIndex!==world.indices){pass.setIndexBuffer(world.indices,"uint32");previousIndex=world.indices;}
          if(isWorld!==3||phase!==2)pass.drawIndexedIndirect(world.commands,indirect);
          if(isWorld===3&&phase!==1)pass.drawIndexedIndirect(world.commands,indirect+20);
        }else if(shadow)pass.drawIndirect(shadows.command,0);
        else if(idx){
          if(previousIndex!==idx.buffer){pass.setIndexBuffer(idx.buffer,idx.format);previousIndex=idx.buffer;}
          if(indirect>=0)pass.drawIndexedIndirect(batch?scenery.commands:model?visibility.commands:particles.commands,indirect);
          else pass.drawIndexed(count,n,start,0,slot*262144);
        }else pass.draw(count,n,start,slot*262144);
      }
      pass.end();
    }
    return Object.assign(render,{boundary});
  }

  function draw(scene:T.Object3D,camera:T.Camera,w:number,h:number,ao:boolean,fade?:T.Group,target?:T.Mesh,color?:string,ratio=1,record?:(ms:number)=>void,profile?:Recorder,level=2,stats=false,notify?:(values:number[])=>void,mini?:GPUCanvasContext){
    if(failed)return;
    if(!mini&&(canvas.width!==w||canvas.height!==h)){canvas.width=w;canvas.height=h;}
    mode=camera instanceof T.PerspectiveCamera?level:0;
    eyePosition.setFromMatrixPosition(camera.matrixWorld);
    radius=rangeOf(camera)||Infinity;
    frame++;calls=triangles=used=excluded=0;rigs.clear();
    ranges.clear();emitters.clear();palette.clear();poses.reset();records.reset();stream.reset();mistOffset=-1;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    const maps=camera instanceof T.PerspectiveCamera&&atmosphere.enabled?shadowFrames.get(scene):undefined;
    // Queue shadow casters before visibility, even if they are behind the
    // eye. The colour pass finds the same palette and skips a second job.
    if(maps){
      const moving=maps.moving;
      for(let i=0;i<moving.count;i++)for(const mesh of moving.views[i].casters){
        const s=moving.sources.get(mesh)!;
        if(palette.has(s))continue;
        const clip=visualClips.get(s);
        const base=(clip?poses.output:poses.reserve)(s.bones.length*16)/16;
        palette.set(s,base);
        if(clip)early.force(early.add(clip,base));
        else{
          s.update();
          poses.data.set(s.boneMatrices!.subarray(0,s.bones.length*16),base*16);
        }
      }
    }
    const main=encode(camera,scene,profile,true,h);
    const transitions=fade?.children.length?encode(camera,fade):undefined;
    const selected=target&&color?encode(camera,target):undefined;
    pool.length=used;commands.length=calls;
    // Minimap draws share the global layout but must never disturb history.
    if((!mini||!buffers.length)&&fog.select(canvas.width,canvas.height))buffers=[];
    device.queue.writeBuffer(volume,0,atmosphere.value);
    commit();
    profile?.mark("pack");
    const encoder=device.createCommandEncoder();
    // Start the GPU clock before any atmospheric work.
    const timing=maps&&(record||frame%8===0)?clock?.(ms=>{
      fog.budget.sample(ms);record?.(ms);
    }):record&&clock?.(record);
    transform.dispatch(encoder,camera,calls,timing?.start);
    encoder.clearBuffer(visibility.flags);
    early.dispatch(encoder,buffers[1],poses.used/16,visibility.flags);
    if(maps){
      lights.render(encoder,frame,maps,buffers[1],palette,poses.used/16);
      fog.render(encoder);
    }
    const split=mode===2&&main.boundary>0;
    visibility.prepare(camera,w,h,split?2:Math.min(1,mode),stats||!!notify);
    const lateWorld=world.dispatch(encoder,frustum,camera.position);
    shadows.dispatch(encoder);
    const evaluate=(depth?:GPUTextureView)=>{
      visibility.begin(encoder,depth);
      lateWorld?.();
      scenery.dispatch(encoder,buffers[2],frustum,stream.used);
      animation.dispatch(encoder,buffers[1],poses.used/16,visibility.flags);
      particles.dispatch(encoder,buffers[0],buffers[2]);
    };
    const output=(mini??context!).getCurrentTexture();
    if(!split)evaluate();
    const pass=mini?(miniScreen??=screenPass(device,format)):screen;
    pass.render(encoder,output,split?pass=>main(pass,2):main,camera,ao,transitions,selected,color,ratio,undefined,timing?.end,
      split?{first:pass=>main(pass,1),after:evaluate}:undefined);
    const capture=stats||notify?visibility.capture(encoder,notify):undefined;
    timing?.resolve(encoder);
    device.queue.submit([encoder.finish()]);
    timing?.read();capture?.();
    const origin=camera.position.toArray();
    function inspect(view:T.PerspectiveCamera){
      const next=device.createCommandEncoder();
      transform.dispatch(next,view,calls,undefined,origin);
      screen.render(next,context!.getCurrentTexture(),main,view,ao,transitions,selected,color,ratio);
      device.queue.submit([next.finish()]);
    }
    return {calls,triangles,output,inspect,excluded,prefix:main.boundary,stats:visibility.stats};
  }
  function mapTarget(surface:OffscreenCanvas){
    const mini=surface.getContext("webgpu") as GPUCanvasContext|null;
    if(!mini)throw Error("Minimap WebGPU surface unavailable");
    mini.configure({device,format,alphaMode:"opaque"});
    const render=(scene:T.Scene,map:T.OrthographicCamera,size:number)=>{
      draw(scene,map,size,size,false,undefined,undefined,undefined,1,undefined,undefined,0,false,undefined,mini);
    };
    return {draw:render,dispose:()=>mini.unconfigure()};
  }
  return {draw,mapTarget,warm,device,reset(){shadows.reset();animation.reset();early.reset();particles.reset();},name:"WebGPU "+adapter.info.vendor+" "+adapter.info.architecture};
}
