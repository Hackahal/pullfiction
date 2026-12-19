import type * as T from "three";
import {actorHeight,actorSize,type ActorShadows} from "./actor-shadows.ts";
import {visualClips} from "./skin.ts";
import {atmosphere,fixedLimit} from "./atmosphere.ts";
import {geometryLayout,GPUBufferUsage as B,GPUTextureUsage as U,type resources} from "./webgpu-assets.ts";
import {sunSize,type LightShadows} from "./light-shadows.ts";

export function lightDepth(device:GPUDevice,assets:ReturnType<typeof resources>){
  const depth=device.createTexture({size:[sunSize*2,sunSize],format:"depth24plus",
    usage:U.RENDER_ATTACHMENT|U.TEXTURE_BINDING}).createView();
  // Keep the depth texture origin consistent with WebGL.
  const module=device.createShaderModule({code:`
    @vertex fn vs(@location(0) p:vec3f,@builtin(instance_index) tile:u32)->@builtin(position) vec4f {
      return vec4f(vec2f(p.x,-p.y)*(1.+3.*f32(tile)),p.z*.5+.5,1.);
    }`});
  const pipe=device.createRenderPipeline({layout:"auto",vertex:{module,buffers:[
    {arrayStride:12,attributes:[{shaderLocation:0,offset:0,format:"float32x3"}]}]},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const fields=[{name:"position",size:3}];
  const cutout=device.createShaderModule({code:`
    @group(0) @binding(0) var mask:texture_2d<f32>;
    @group(0) @binding(1) var maskFilter:sampler;
    struct Vertex {@builtin(position) pos:vec4f,@location(0) uv:vec2f}
    @vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,@builtin(instance_index) tile:u32)->Vertex {
      return Vertex(vec4f(vec2f(p.x,-p.y)*(1.+3.*f32(tile)),p.z*.5+.5,1.),uv);
    }
    @fragment fn fs(i:Vertex){
      if(textureSample(mask,maskFilter,i.uv).a<.50196){discard;}
    }`});
  const masked=device.createRenderPipeline({layout:"auto",vertex:{module:cutout,buffers:[
    geometryLayout(fields),{arrayStride:8,attributes:[{shaderLocation:1,offset:0,format:"float32x2"}]}]},
    fragment:{module:cutout,targets:[]},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const moving=dynamicDepth(device,assets,fields);
  let rendered:LightShadows["geometry"];
  function render(encoder:GPUCommandEncoder,frame:number,lights:LightShadows,bones:GPUBuffer,palette:Map<T.Skeleton,number>,firstBone:number){
    moving.draw(encoder,frame,lights.moving,bones,palette,firstBone);
    const g=lights.geometry;
    if(!g||rendered===g)return;
    const pass=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
      view:depth,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}});
    if(g.index!.count)for(let tile=0;tile<2;tile++){
      pass.setViewport(tile*sunSize,0,sunSize,sunSize,0,1);
      const index=assets.index(g.index!);
      pass.setPipeline(pipe);
      pass.setVertexBuffer(0,assets.vertex(g,fields,"depth",frame));
      pass.setIndexBuffer(index.buffer,index.format);
      const masks:T.Texture[]|undefined=g.userData.cutouts;
      pass.drawIndexed(masks?g.groups[0].count:g.index!.count,1,0,0,tile);
      if(masks){
        pass.setPipeline(masked);
        pass.setVertexBuffer(1,assets.vertex(g,[{name:"uv",size:2}],"depthUV",frame));
        for(const [i,map] of masks.entries()){
          const {view,sampler}=assets.texture(map);
          pass.setBindGroup(0,device.createBindGroup({layout:masked.getBindGroupLayout(0),entries:[
            {binding:0,resource:view},{binding:1,resource:sampler}]}));
          const group=g.groups[i+1];
          pass.drawIndexed(group.count,1,group.start,0,tile);
        }
      }
    }
    pass.end();
    rendered=g;
  }
  return {depth,render,movingDepth:moving.depth};
}

function dynamicDepth(device:GPUDevice,assets:ReturnType<typeof resources>,fields:{name:string;size:number}[]){
  const extent=[actorSize,actorHeight];
  const atlas=device.createTexture({size:extent,format:"depth24plus",
    usage:U.RENDER_ATTACHMENT|U.TEXTURE_BINDING|U.COPY_DST});
  const depth=atlas.createView();
  const tiles=1+6*fixedLimit,matrices=new Float32Array(tiles*16);
  const views=device.createBuffer({size:matrices.byteLength,usage:B.UNIFORM|B.COPY_DST});
  const layout=device.createBindGroupLayout({entries:[
    {binding:0,visibility:1,buffer:{type:"uniform"}},
    {binding:1,visibility:1,buffer:{type:"read-only-storage"}},
    {binding:2,visibility:1,buffer:{type:"read-only-storage"}}]});
  const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
  const skin=[...fields,{name:"skinIndex",size:4},{name:"skinWeight",size:4}];
  // Five low instance bits select the atlas tile. The remaining bits
  // select a transform. Its unused bottom-right element stores the
  // offset into the same bone buffer used by the colour pass.
  const module=device.createShaderModule({code:`
    @group(0) @binding(0) var<uniform> vp:array<mat4x4f,${tiles}>;
    @group(0) @binding(1) var<storage,read> transforms:array<mat4x4f>;
    @group(0) @binding(2) var<storage,read> palette:array<mat4x4f>;
    fn project(p:vec4f,index:u32)->vec4f{
      let clip=vp[index&31u]*p;
      return vec4f(clip.x,-clip.y,(clip.z+clip.w)*.5,clip.w);
    }
    @vertex fn world(@location(0) p:vec3f,@builtin(instance_index) index:u32)->@builtin(position) vec4f{
      return project(transforms[0]*vec4f(p,1.),index);
    }
    @vertex fn actor(@location(0) p:vec3f,@location(1) joints:vec4f,@location(2) w:vec4f,
        @builtin(instance_index) index:u32)->@builtin(position) vec4f{
      let base=index>>5u;
      let model=transforms[base];
      let j=vec4u(joints)+vec4u(u32(model[3].w));
      let skin=palette[j.x]*w.x+palette[j.y]*w.y+palette[j.z]*w.z+palette[j.w]*w.w;
      let position=model*vec4f((skin*vec4f(p,1.)).xyz,1.);
      return project(vec4f(position.xyz,1.),index);
    }`});
  const pipeline=(entryPoint:string,attrs:typeof fields)=>device.createRenderPipeline({
    layout:pipelineLayout,vertex:{module,entryPoint,buffers:[geometryLayout(attrs)]},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const actor=pipeline("actor",skin),world=pipeline("world",fields);
  let data=new Float32Array(0),transforms:GPUBuffer,bind:GPUBindGroup,boundBones:GPUBuffer|undefined;
  let cached:GPUTexture|undefined,cachedGeometry:T.BufferGeometry|undefined;
  const lampKeys:number[]=[];
  // The world depth depends on the lamp, not on the camera or actors.
  // Cache only when the exact slot order, radii and positions still match.
  function changed(g:T.BufferGeometry){
    let dirty=cachedGeometry!==g||lampKeys.length!==atmosphere.fixed.length*4;
    cachedGeometry=g;
    let k=0;
    for(const l of atmosphere.fixed){
      const p=l.position;
      if(p.x!==lampKeys[k]||p.y!==lampKeys[k+1]||p.z!==lampKeys[k+2]||l.radius!==lampKeys[k+3])dirty=true;
      lampKeys[k++]=p.x;lampKeys[k++]=p.y;lampKeys[k++]=p.z;lampKeys[k++]=l.radius;
    }
    lampKeys.length=k;
    return dirty;
  }
  const batches=Array.from({length:tiles},()=>({
    geometry:[] as T.BufferGeometry[],first:0,bundle:undefined as GPURenderBundle|undefined
  }));
  function draw(encoder:GPUCommandEncoder,frame:number,moving:ActorShadows,bones:GPUBuffer,palette:Map<T.Skeleton,number>,firstBone:number){
    let size=1;
    for(let i=0;i<moving.count;i++){
      const view=moving.views[i];
      view.vp.toArray(matrices,i*16);
      size+=view.casters.length;
    }
    if(size*16>data.length){
      transforms?.destroy();
      data=new Float32Array(size*32);
      transforms=device.createBuffer({size:data.byteLength,usage:B.STORAGE|B.COPY_DST});
      boundBones=undefined;
    }
    if(boundBones!==bones){
      boundBones=bones;
      bind=device.createBindGroup({layout,entries:[views,transforms,bones].map((buffer,binding)=>({binding,resource:{buffer}}))});
      for(const b of batches)b.bundle=undefined;
    }
    moving.world.matrixWorld.toArray(data,0);
    let at=16;
    for(let i=0;i<moving.count;i++)for(const mesh of moving.views[i].casters){
      const source=moving.sources.get(mesh)!;
      mesh.matrixWorld.toArray(data,at);
      data[at+15]=palette.get(source)!+(visualClips.has(source)?firstBone:0);
      at+=16;
    }
    device.queue.writeBuffer(views,0,matrices,0,moving.count*16);
    device.queue.writeBuffer(transforms,0,data,0,at);
    const g=moving.world.geometry;
    const lamps=moving.count>1&&g.index!.count>0;
    if(lamps){
      if(changed(g)){
        cached??=device.createTexture({size:extent,format:"depth24plus",usage:U.RENDER_ATTACHMENT|U.COPY_SRC});
        const pass=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
          view:cached.createView(),depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}});
        const index=assets.index(g.index!);
        pass.setPipeline(world);pass.setBindGroup(0,bind);
        pass.setVertexBuffer(0,assets.vertex(g,fields,"depth",frame));
        pass.setIndexBuffer(index.buffer,index.format);
        for(let i=1;i<moving.count;i++){
          const v=moving.views[i];
          pass.setViewport(v.x,v.y,v.size,v.size,0,1);
          pass.drawIndexed(g.index!.count,1,0,0,i);
        }
        pass.end();
      }
      encoder.copyTextureToTexture({texture:cached!},{texture:atlas},extent);
    }
    const pass=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{
      view:depth,depthClearValue:1,depthLoadOp:lamps?"load":"clear",depthStoreOp:"store"}});
    // Bundle only immutable caster geometry. Matrices and bone addresses
    // are refreshed in the buffers above even when the bundle is reused.
    let first=1;
    for(let i=0;i<moving.count;i++){
      const {x,y,size,casters}=moving.views[i];
      if(!casters.length)continue;
      const b=batches[i];
      if(!b.bundle||b.first!==first||casters.length!==b.geometry.length||
        casters.some((m,k)=>m.geometry!==b.geometry[k])){
        b.first=first;b.geometry.length=casters.length;
        const batch=device.createRenderBundleEncoder({colorFormats:[],depthStencilFormat:"depth24plus"});
        batch.setPipeline(actor);batch.setBindGroup(0,bind);
        for(let j=0;j<casters.length;j++){
          const geometry=b.geometry[j]=casters[j].geometry;
          const index=assets.index(geometry.index!);
          batch.setVertexBuffer(0,assets.vertex(geometry,skin,"skinDepth",frame));
          batch.setIndexBuffer(index.buffer,index.format);
          batch.drawIndexed(geometry.index!.count,1,0,0,i+(first+j)*32);
        }
        b.bundle=batch.finish();
      }
      pass.setViewport(x,y,size,size,0,1);
      pass.executeBundles([b.bundle]);
      first+=casters.length;
    }
    pass.end();
  }
  return {depth,draw};
}
