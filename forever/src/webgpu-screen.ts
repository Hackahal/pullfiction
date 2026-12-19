import {contactShadow,finishLight,glowPass,grade,lutCount} from "./radiance.ts";
import {atmosphere,gridBase} from "./atmosphere.ts";
import {graphics} from "./graphics.ts";
import * as T from "three";
import {GPUBufferUsage as B,GPUTextureUsage as U} from "./webgpu-assets.ts";

// Preserve the WebGL sample lattice, including the bottom-left origin at odd heights.
const common=`
struct Params{clip:vec4f, tint:vec4f, flags:vec4f, finish:vec4f, contact:vec4f, grade:array<vec4f,${lutCount}>}
@group(0) @binding(0) var<uniform> u:Params;
@group(0) @binding(1) var depth:texture_depth_multisampled_2d;
@vertex fn vs(@builtin(vertex_index) ix:u32)->@builtin(position) vec4f{
  return vec4f(vec2f(f32(ix&1u),f32(ix>>1u))*4.-1.,0.,1.);
}
fn flip(p:vec2i,h:i32)->vec2i{return vec2i(p.x,h-1-p.y);}
fn distanceAt(p:vec2i)->f32{
  let z=textureLoad(depth,flip(p,i32(textureDimensions(depth).y)),0);
  if(z>=1.){return 65536.;}
  return u.clip.x*u.clip.y/mix(u.clip.y,u.clip.x,z);
}`;
const ambient=common+`
fn point(p:vec2i,size:vec2i)->vec3f{
  let q=clamp(p,vec2i(0),size-1);
  let ray=((vec2f(q)+.5)*(2./vec2f(size))-1.)*u.clip.zw;
  return vec3f(ray,-1.)*distanceAt(q);
}
fn tangent(p:vec3f,q:vec2i,delta:vec2i,size:vec2i)->vec3f{
  let a=p-point(q-delta,size);let b=point(q+delta,size)-p;
  return select(b,a,abs(a.z)<abs(b.z));
}
@fragment fn fs(@builtin(position) pixel:vec4f)->@location(0) vec4f{
  let size=vec2i(textureDimensions(depth));
  let center=vec2i(pixel.xy)*2;
  let p=point(center,size);
  if(-p.z>340.||any(center<vec2i(1))||any(center>=size-1)){return vec4f(0.);}
  let dx=tangent(p,center,vec2i(1,0),size);
  let dy=tangent(p,center,vec2i(0,1),size);
  let footprint=-2.*p.z*u.clip.w/f32(size.y);
  let slope=max(abs(dx.z),abs(dy.z))/footprint;
  let n=normalize(cross(dx,dy));
  let radius=1.55;let span=min(radius/footprint,100.);
  let bias=max(.015,footprint*.15);
  var dir=vec2f(1.,0.);var sum=0.;
  for(var j=0;j<12;j++){
    let r=(f32(j)+1.)/12.;
    let q=center+vec2i(round(dir*(.4*r+.6*r*r)*span));
    dir=mat2x2f(-.737369,.67549,-.67549,-.737369)*dir;
    let delta=point(q,size)-p;
    let d2=max(dot(delta,delta),.0001);
    sum+=max(0.,(dot(n,delta)-bias)*inverseSqrt(d2)-.1)*max(0.,1.-d2/(radius*radius));
  }
  var shade=min(.23,sum*(1.3/12.))*(1.-smoothstep(180.,340.,-p.z))*(1.-smoothstep(3.,7.,slope));
  ${contactShadow(true)}
  let encoded=floor(-p.z*128.+.5);
  return vec4f(shade,floor(encoded/256.)/255.,(encoded%256.)/255.,1.);
}`;
const composite=common+`
@group(0) @binding(2) var scene:texture_2d<f32>;
@group(0) @binding(3) var ao:texture_2d<f32>;
@group(0) @binding(4) var surface:texture_2d<f32>;
@group(0) @binding(5) var fadeDepth:texture_depth_multisampled_2d;
@group(0) @binding(7) var glow:texture_2d<f32>;
@group(0) @binding(8) var linearFilter:sampler;
@group(0) @binding(6) var mask:texture_depth_multisampled_2d;
@fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f{
  let p=vec2i(pos.xy);let pixel=flip(p,i32(textureDimensions(depth).y));
  let z=distanceAt(pixel);var total=0.;var weight=0.;
  if(u.flags.x>0.&&z<340.){
    let size=vec2i(textureDimensions(ao));
    let tolerance=max(.045,z*.0025);
    for(var j=0;j<4;j++){
      let q=clamp(pixel/2+vec2i(j%2,j/2),vec2i(0),size-1);
      let v=textureLoad(ao,q,0).rgb;
      let other=dot(v.gb,vec2f(256.,1.))*(255./128.);
      let delta=vec2f(q*2-pixel);
      let w=max(0.,1.-abs(z-other)/tolerance)/(1.+dot(delta,delta));
      total+=v.r*w;weight+=w;
    }
  }
  let aoFactor=1.-total/max(weight,.2);
  var rgb=textureLoad(scene,p,0).rgb*mix(aoFactor,aoFactor*aoFactor,u.finish.x);
  let d=textureLoad(depth,p,0);
  if(u.flags.y>0.){
    let f=textureLoad(fadeDepth,p,0);
    if(f<1.&&f<=d){let c=textureLoad(surface,p,0);rgb=mix(rgb,c.rgb,c.a);}
  }
  ${finishLight(true)}
  if(u.flags.z>0.&&textureLoad(mask,p,0)>=1.){
    var nearest=1.;var hits=0.;
    for(var j=0;j<12;j++){
      let a=f32(j)*.523598776;
      let offset=vec2i(round(vec2f(cos(a),sin(a))*u.tint.w));
      let q=clamp(p+offset,vec2i(0),vec2i(textureDimensions(mask))-1);
      let sampleZ=textureLoad(mask,q,0);
      nearest=min(nearest,sampleZ);if(sampleZ<1.){hits+=1.;}
    }
    if(nearest<1.&&nearest<=d+.000001){rgb=mix(rgb,u.tint.rgb,smoothstep(0.,4.,hits)*.98);}
  }
  return vec4f(rgb,1.);
}`;

type Stage=(pass:GPURenderPassEncoder)=>void;
export function screenPass(device:GPUDevice,format:GPUTextureFormat){
  const filter=device.createSampler({magFilter:"linear",minFilter:"linear"});
  const data=new Float32Array(20+4*lutCount);
  const param=device.createBuffer({size:data.byteLength,usage:B.COPY_DST|B.UNIFORM});
  function pipeline(code:string,target:GPUTextureFormat="rgba16float"){
    const module=device.createShaderModule({code});
    return device.createRenderPipeline({layout:"auto",vertex:{module},fragment:{module,targets:[{format:target}]}});
  }
  const shade=pipeline(ambient),combine=pipeline(composite,format);
  const bloom=[false,true].map(b=>pipeline(common+`
    @group(0) @binding(2) var inputTex:texture_2d<f32>;
    @fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f{
      ${glowPass(true,b)}
    }`));
  let width=0,height=0;
  // Only the swapchain view changes every frame. All sampled inputs live
  // until resize, with four possible fade/selection combinations.
  const pool=new Map<string,{texture:GPUTexture;view:GPUTextureView}>();
  const groups:GPUBindGroup[]=[];
  function render(encoder:GPUCommandEncoder,output:GPUTexture,main:Stage,camera:T.Camera,ao:boolean,fade?:Stage,selected?:Stage,color?:string,ratio=1,start?:GPURenderPassTimestampWrites,end?:GPURenderPassTimestampWrites,split?:{first:Stage;after:(depth:GPUTextureView)=>void}){
    if(width!==output.width||height!==output.height){
      for(const {texture} of pool.values())texture.destroy();
      groups.length=0;
      pool.clear();width=output.width;height=output.height;
    }
    const p=camera.projectionMatrix.elements;
    if(camera instanceof T.PerspectiveCamera)data.set([camera.near,camera.far,1/p[0],1/p[5]]);
    if(color)new T.Color(color).convertLinearToSRGB().toArray(data,4);
    data.set([Math.max(1.7,ratio*1.85),+ao,+!!fade,+!!selected,0],7);
    data.set([+(ao&&atmosphere.enabled),graphics.bloom/100,atmosphere.grading],12);
    const a=atmosphere.value;
    data.set([a[4],a[5],-a[6],a[gridBase*4+10]*Math.min(graphics.shadows,graphics.actors)/100],16);
    if(atmosphere.grading)data.set(grade,20);
    device.queue.writeBuffer(param,0,data);
    function get(key:string,depth=false,samples=1,scale=1){
      let t=pool.get(key);
      if(!t){
        const texture=device.createTexture({label:key,size:[Math.ceil(width/scale),Math.ceil(height/scale)],
          sampleCount:samples,format:depth?"depth24plus":"rgba16float",usage:U.RENDER_ATTACHMENT|U.TEXTURE_BINDING});
        t={texture,view:texture.createView()};
        pool.set(key,t);
      }
      return t.view;
    }
    const depth=get("depth",true,4),scene=get("scene"),half=get("ao",false,1,2);
    if(split){
      split.first(encoder.beginRenderPass({
        colorAttachments:[{view:get("msaa",false,4),loadOp:"clear",storeOp:"store",clearValue:[.008568,.011612,.0185,1]}],
        depthStencilAttachment:{view:depth,depthLoadOp:"clear",depthClearValue:1,depthStoreOp:"store"}}));
      split.after(depth);
    }
    function layer(draw:Stage,z:GPUTextureView,target:GPUTextureView,base=false){
      draw(encoder.beginRenderPass({
        timestampWrites:base?start:undefined,
        colorAttachments:[{view:get("msaa",false,4),resolveTarget:target,loadOp:base&&split?"load":"clear",storeOp:"discard",
          clearValue:base?[.008568,.011612,.0185,1]:[0,0,0,0]}],
        depthStencilAttachment:{view:z,depthLoadOp:base&&split?"load":"clear",depthClearValue:1,depthStoreOp:"store"}}));
    }
    layer(main,depth,scene,true);
    const f=fade?get("fade",true,4):depth,s=fade?get("surface"):scene,mask=selected?get("mask",true,4):depth;
    if(fade)layer(fade,f,s);
    if(selected)layer(selected,mask,get("outline"));
    function paint(program:GPURenderPipeline,target:GPUTextureView,inputs:GPUTextureView[]){
      const pass=encoder.beginRenderPass({timestampWrites:program===combine?end:undefined,colorAttachments:[{view:target,loadOp:"clear",storeOp:"store"}]});
      pass.setPipeline(program);
      const slot=program===shade?2:3+Number(!!fade)+2*Number(!!selected);
      pass.setBindGroup(0,groups[slot]??=device.createBindGroup({layout:program.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:param}},...inputs.map((resource,i)=>({binding:i+1,resource})),...(program===combine?[{binding:8,resource:filter}]:[])]}));
      pass.draw(3);pass.end();
    }
    if(ao)paint(shade,half,[depth]);
    const bright=get("bright",false,1,4),blur=get("blur",false,1,4);
    if(data[12]&&graphics.bloom){
      for(let i=0;i<2;i++){
        const pass=encoder.beginRenderPass({colorAttachments:[{view:i?blur:bright,loadOp:"clear",storeOp:"store"}]});
        pass.setPipeline(bloom[i]);
        pass.setBindGroup(0,groups[i]??=device.createBindGroup({layout:bloom[i].getBindGroupLayout(0),entries:[
          {binding:2,resource:i?bright:scene}]}));
        pass.draw(3);pass.end();
      }
    }
    paint(combine,output.createView(),[depth,scene,half,s,f,mask,blur]);
  }
  return {render};
}
