// DOM types in TypeScript 6 omit the WebGPU flag namespaces.
export const GPUBufferUsage={MAP_READ:1,COPY_SRC:4,COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64,STORAGE:128,INDIRECT:256,QUERY_RESOLVE:512};
export const GPUTextureUsage={COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16};

import * as T from "three";
import type {program} from "./webgpu-shaders.ts";

type Fields=ReturnType<typeof program>["fields"];

export function geometryLayout(fields:Fields):GPUVertexBufferLayout {
  let stride=0;
  const attributes=fields.map(({size},shaderLocation)=>{
    const offset=stride;stride+=size*4;
    return {offset,shaderLocation,format:(size===1?"float32":"float32x"+size) as GPUVertexFormat};
  });
  return {arrayStride:stride,attributes};
}

// Static attributes are shared by all skins using the same model. Geometry
// groups, draw ranges and visible instance lists remain independent.
export function resources(device:GPUDevice){
  const vertices=new WeakMap<T.BufferGeometry,Map<string,Vertex>>();
  type Vertex={buffer:GPUBuffer;data:Float32Array<ArrayBuffer>;attrs:(T.BufferAttribute|T.InterleavedBufferAttribute)[];
    versions:number[];serial:number};
  const indices=new WeakMap<T.BufferAttribute,{buffer:GPUBuffer;format:GPUIndexFormat;version:number}>();
  const quad=device.createBuffer({size:48,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  const quadIndices=device.createBuffer({size:12,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(quad,0,new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]));
  device.queue.writeBuffer(quadIndices,0,new Uint16Array([0,1,2,0,2,3]));
  const quadIndex={buffer:quadIndices,format:"uint16" as GPUIndexFormat};
  function vertex(g:T.BufferGeometry,fields:Fields,key:string,frame:number){
    let table=vertices.get(g);
    if(!table){vertices.set(g,table=new Map());g.addEventListener("dispose",()=>{
      table!.forEach(v=>v.buffer.destroy());vertices.delete(g);
    });}
    let v=table.get(key);
    const count=g.attributes.position.count;
    if(!v){
      const size=fields.reduce((s,f)=>s+f.size,0)*count;
      const buffer=device.createBuffer({size:size*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
      const attrs=fields.map(f=>{
        const attr=g.attributes[f.name];
        if(!attr||attr.itemSize!==f.size)throw Error("Invalid WebGPU attribute "+f.name);
        return attr;
      });
      table.set(key,v={attrs,versions:[],serial:-1,data:new Float32Array(size),buffer});
    }
    if(v.serial===frame)return v.buffer;
    v.serial=frame;
    let dirty=false;
    for(let i=0;i<v.attrs.length;i++){
      const attr=v.attrs[i];
      const version=attr instanceof T.InterleavedBufferAttribute?attr.data.version:attr.version;
      if(v.versions[i]!==version){dirty=true;v.versions[i]=version;}
    }
    if(dirty){
      const a=v.attrs[0];
      if(a instanceof T.InterleavedBufferAttribute&&v.attrs.every(x=>x instanceof T.InterleavedBufferAttribute&&x.data===a.data)&&
        a.data.array instanceof Float32Array&&a.data.array.length===v.data.length){
        const range=a.data.updateRanges;
        const words=range.length===1&&range[0].start===0?range[0].count:a.data.array.length;
        device.queue.writeBuffer(v.buffer,0,a.data.array as Float32Array<ArrayBuffer>,0,words);
      }else{
        let at=0;
        for(let i=0;i<count;i++)for(const attr of v.attrs)
          for(let j=0;j<attr.itemSize;j++)v.data[at++]=attr.getComponent(i,j);
        device.queue.writeBuffer(v.buffer,0,v.data);
      }
    }
    return v.buffer;
  }
  function index(a:T.BufferAttribute){
    let v=indices.get(a);
    if(!v||v.version!==a.version){
      const src=a.array instanceof Uint32Array||a.array instanceof Uint16Array?a.array:new Uint16Array(a.array);
      if(v&&src.byteLength%4===0){
        const range=a.updateRanges;
        const n=range.length===1&&range[0].start===0?range[0].count:src.length;
        device.queue.writeBuffer(v.buffer,0,src.buffer as ArrayBuffer,src.byteOffset,(n*src.BYTES_PER_ELEMENT+3)&~3);
        v.version=a.version;
        return v;
      }
      const size=(src.byteLength+3)&~3;
      v?.buffer.destroy();
      const buffer=device.createBuffer({size,mappedAtCreation:true,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
      new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(src.buffer,src.byteOffset,src.byteLength));
      buffer.unmap();indices.set(a,v={version:a.version,buffer,format:src instanceof Uint32Array?"uint32":"uint16"});
    }
    return v;
  }
  const mipCode=device.createShaderModule({code:`
    @group(0) @binding(0) var src:texture_2d<f32>;
    @group(0) @binding(1) var dst:texture_storage_2d<rgba8unorm,write>;
    @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){
      if(any(id.xy>=textureDimensions(dst))){return;}
      let a=id.xy*2;let b=min(a+1,textureDimensions(src)-1);
      let c=textureLoad(src,a,0)+textureLoad(src,b,0)+textureLoad(src,vec2u(a.x,b.y),0)+textureLoad(src,vec2u(b.x,a.y),0);
      textureStore(dst,id.xy,c*.25);
    }`});
  const mip=device.createComputePipeline({layout:"auto",compute:{module:mipCode}});
  function downsample(t:GPUTexture){
    const encoder=device.createCommandEncoder();
    for(let i=1;i<t.mipLevelCount;i++){
      const pass=encoder.beginComputePass();
      pass.setPipeline(mip);
      pass.setBindGroup(0,device.createBindGroup({layout:mip.getBindGroupLayout(0),entries:[0,1].map(binding=>({
        binding,resource:t.createView({baseMipLevel:i-1+binding,mipLevelCount:1,
          usage:binding?GPUTextureUsage.STORAGE_BINDING:GPUTextureUsage.TEXTURE_BINDING})
      }))}));
      pass.dispatchWorkgroups(Math.ceil(Math.max(1,t.width>>i)/8),Math.ceil(Math.max(1,t.height>>i)/8));
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
  }
  type Image={texture:GPUTexture;view:GPUTextureView;sampler:GPUSampler;version:number};
  const images=new WeakMap<T.Texture,Image>();
  const samplers=new Map<string,GPUSampler>();
  function texture(t:T.Texture){
    let v=images.get(t);
    if(v&&v.version===t.version)return v;
    const image=t.image as {width:number;height:number;depth?:number;data:Uint8Array<ArrayBuffer>};
    const bc=t instanceof T.CompressedTexture;
    const shape=t instanceof T.DataArrayTexture;
    const canvas=t instanceof T.CanvasTexture;
    const levels=bc?t.mipmaps!.length:t.generateMipmaps?1+Math.floor(Math.log2(Math.max(image.width,image.height))):1;
    const format:GPUTextureFormat=bc?(t.format===T.RGBA_S3TC_DXT5_Format?"bc3-rgba-unorm":
      t.format===T.RGBA_S3TC_DXT3_Format?"bc2-rgba-unorm":"bc1-rgba-unorm"):
      t.format===T.RedFormat?(t.type===T.HalfFloatType?"r16float":"r8unorm"):"rgba8unorm";
    const w=bc?Math.max(4,image.width):image.width,h=bc?Math.max(4,image.height):image.height;
    const depth=shape?image.depth!:1;
    if(!v){
      const texture=device.createTexture({size:[w,h,depth],mipLevelCount:levels,format,
        usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|(canvas?GPUTextureUsage.RENDER_ATTACHMENT:0)|
          (!bc&&levels>1?GPUTextureUsage.STORAGE_BINDING:0)});
      const key=[t.wrapS,t.wrapT,t.anisotropy,t.minFilter,t.magFilter].join("/");
      let sampler=samplers.get(key);
      if(!sampler){
        const address=(mode:T.Wrapping)=>mode===T.RepeatWrapping?"repeat":"clamp-to-edge";
        const linear=t.magFilter!==T.NearestFilter;
        sampler=device.createSampler({addressModeU:address(t.wrapS),addressModeV:address(t.wrapT),
          minFilter:linear?"linear":"nearest",magFilter:linear?"linear":"nearest",
          mipmapFilter:linear?"linear":"nearest",maxAnisotropy:linear?t.anisotropy:1});
        samplers.set(key,sampler);
      }
      images.set(t,v={texture,sampler,view:texture.createView({dimension:shape?"2d-array":"2d",usage:GPUTextureUsage.TEXTURE_BINDING}),version:-1});
      t.addEventListener("dispose",()=>{texture.destroy();images.delete(t);});
    }
    if(bc){
      for(const [mipLevel,m] of t.mipmaps!.entries()){
        const {data,width,height}=m as {data:Uint8Array<ArrayBuffer>;width:number;height:number};
        const bw=Math.max(4,width),bh=Math.max(4,height);
        device.queue.writeTexture({texture:v.texture,mipLevel},data,{bytesPerRow:bw*(format==="bc1-rgba-unorm"?2:4)},[bw,bh]);
      }
    }else{
      if(canvas)device.queue.copyExternalImageToTexture({source:t.image as OffscreenCanvas},{texture:v.texture},[w,h]);
      else device.queue.writeTexture({texture:v.texture},image.data,
        {bytesPerRow:image.data.byteLength/h/depth,rowsPerImage:h},[w,h,depth]);
      if(levels>1)downsample(v.texture);
    }
    v.version=t.version;
    return v;
  }
  return {vertex,index,texture,quad,quadIndex};
}
