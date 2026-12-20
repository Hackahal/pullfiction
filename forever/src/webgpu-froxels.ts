import {atmosphere,gridBase,fogReach,volumeRows} from "./atmosphere.ts";
import {gridWidth,gridHeight,injection,slices} from "./froxels.ts";
import {shadowShader} from "./shadow-shader.ts";
import {GPUTextureUsage as U} from "./webgpu-assets.ts";
import type {lightDepth} from "./webgpu-light-shadows.ts";

export const injectCode=`
  @group(0) @binding(0) var history:texture_3d<f32>;
  @group(0) @binding(1) var linearFilter:sampler;
  @group(0) @binding(2) var outputGrid:texture_storage_3d<rgba16float,write>;
  @group(0) @binding(4) var<uniform> volume:array<vec4f,${volumeRows}>;
  ${shadowShader(true,true)}
  ${injection(true)}
  @compute @workgroup_size(4,4,4)
  fn fill(@builtin(global_invocation_id) id:vec3u){
    let size=textureDimensions(outputGrid);
    if(any(id>=size)){return;}
    let uv=(vec2f(id.xy)+vec2f(.5))/vec2f(size.xy);
    textureStore(outputGrid,id,inject(uv,f32(id.z)));
  }`;

export const integrateCode=`
  @group(0) @binding(0) var cells:texture_3d<f32>;
  @group(0) @binding(1) var outputGrid:texture_storage_3d<rgba16float,write>;
  @group(0) @binding(2) var linearFilter:sampler;
  @compute @workgroup_size(8,8)
  fn integrate(@builtin(global_invocation_id) id:vec3u){
    let size=textureDimensions(outputGrid);
    if(any(id.xy>=size.xy)){return;}
    var radiance=vec3f(0.);
    var trans=1.;
    var last=0.;
    let d=.5/vec2f(size.xy);
    for(var z=0u;z<size.z;z++){
      let xyz=vec3u(id.xy,z);
      // Four bilinear taps form a 3x3 tent within a single depth slice.
      let uv=(vec3f(xyz)+vec3f(.5))/vec3f(size);
      let cell=.25*(textureSampleLevel(cells,linearFilter,uv+vec3f(d,0.),0.)
        +textureSampleLevel(cells,linearFilter,uv-vec3f(d,0.),0.)
        +textureSampleLevel(cells,linearFilter,uv+vec3f(d.x,-d.y,0.),0.)
        +textureSampleLevel(cells,linearFilter,uv+vec3f(-d.x,d.y,0.),0.));
      let depth=${fogReach}.*pow(f32(z)/${slices-1}.,2.5);
      let opacity=1.-exp(-cell.w*(depth-last));
      radiance+=trans*cell.xyz*(opacity/max(cell.w,1e-8));
      trans*=1.-opacity;
      textureStore(outputGrid,xyz,vec4f(radiance,1.-trans));
      last=depth;
    }
  }`;

// Use a smaller XY lattice for small canvases or sustained GPU pressure.
// Hysteresis keeps isolated compilation stalls from changing the grid.
export class FogBudget {
  private pressure=0;
  private reduced=false;
  sample(ms:number){
    if(!Number.isFinite(ms)||ms<=0)return;
    const slow=ms>14,fast=ms<10;
    this.pressure=this.reduced?(fast?this.pressure+1:0):(slow?this.pressure+1:0);
    if(this.pressure>=(this.reduced?24:6)){
      this.reduced=!this.reduced;
      this.pressure=0;
    }
  }
  compact(width:number,height:number){
    return this.reduced||(width<=1536&&height<=864);
  }
}

export function froxelPass(device:GPUDevice,volume:GPUBuffer,lights:ReturnType<typeof lightDepth>,compare:GPUSampler){
  const sampler=device.createSampler({minFilter:"linear",magFilter:"linear"});
  const pipeline=(code:string)=>device.createComputePipeline({layout:"auto",compute:{module:device.createShaderModule({code})}});
  const fill=pipeline(injectCode),integrate=pipeline(integrateCode);
  const budget=new FogBudget();
  function allocate(width:number,height:number){
    const texture=()=>device.createTexture({dimension:"3d",size:[width,height,slices],
      format:"rgba16float",usage:U.TEXTURE_BINDING|U.STORAGE_BINDING}).createView();
    const history=[texture(),texture()],integrated=texture();
    const frames=history.map((view,i)=>({
      fill:device.createBindGroup({layout:fill.getBindGroupLayout(0),entries:[
        {binding:0,resource:history[1-i]},{binding:1,resource:sampler},{binding:2,resource:view},
        {binding:4,resource:{buffer:volume}},{binding:5,resource:lights.depth},
        {binding:6,resource:compare},{binding:7,resource:lights.movingDepth}]}),
      integrate:device.createBindGroup({layout:integrate.getBindGroupLayout(0),entries:[
        {binding:0,resource:view},{binding:1,resource:integrated},{binding:2,resource:sampler}]})
    }));
    return {width,height,integrated,frames};
  }
  let full:ReturnType<typeof allocate>|undefined,small:typeof full;
  let active:ReturnType<typeof allocate>,index=0;
  function select(w:number,h:number){
    const next=budget.compact(w,h)?(small??=allocate(128,72)):(full??=allocate(gridWidth,gridHeight));
    if(active===next)return false;
    active=next;
    index=0;
    atmosphere.value[gridBase*4+2]=0;
    return true;
  }
  function render(encoder:GPUCommandEncoder){
    const {width,height,frames}=active;
    const frame=frames[index];
    index=1-index;
    const pass=encoder.beginComputePass();
    pass.setPipeline(fill);
    pass.setBindGroup(0,frame.fill);
    pass.dispatchWorkgroups(Math.ceil(width/4),Math.ceil(height/4),slices/4);
    pass.setPipeline(integrate);
    pass.setBindGroup(0,frame.integrate);
    pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8));
    pass.end();
  }
  return {get integrated(){return active.integrated;},budget,sampler,select,render};
}
