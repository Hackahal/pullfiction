import {GPUBufferUsage as B} from "./webgpu-assets.ts";

// WebGL rows start at the bottom. WebGPU rows start at the top and are
// padded to 256 bytes. Compare the same camera and pose, including post FX.
export function comparePixels(reference:Uint8Array,actual:Uint8Array,width:number,height:number,pitch:number,bgra:boolean,sameOrigin=false){
  if(reference.length!==(sameOrigin?pitch:width*4)*height||actual.length!==pitch*height||pitch<width*4)throw Error("Invalid GPU comparison shape");
  let changed=0,large=0,total=0,peak=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const b=y*pitch+4*x,a=sameOrigin?b:4*((height-y-1)*width+x);
    const r=Math.abs(reference[a]-actual[b+(bgra?2:0)]),g=Math.abs(reference[a+1]-actual[b+1]);
    const blue=Math.abs(reference[a+2]-actual[b+(bgra?0:2)]);
    const diff=Math.max(r,g,blue);
    if(diff>3)changed++;
    if(diff>24)large++;
    total+=r+g+blue;peak=Math.max(peak,diff);
  }
  return {changed,large,mean:total/(width*height*3),peak,pixels:width*height};
}

export async function compareGPU(device:GPUDevice,output:GPUTexture,gl:WebGL2RenderingContext){
  const {width,height}=output,pitch=Math.ceil(width/64)*256;
  const buffer=device.createBuffer({size:pitch*height,usage:B.MAP_READ|B.COPY_DST});
  try{
    const copy=device.createCommandEncoder();
    copy.copyTextureToBuffer({texture:output},{buffer,bytesPerRow:pitch},[width,height]);
    device.queue.submit([copy.finish()]);
    const reference=new Uint8Array(width*height*4);
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,reference);
    await buffer.mapAsync(1);
    return comparePixels(reference,new Uint8Array(buffer.getMappedRange()),width,height,pitch,output.format==="bgra8unorm");
  }finally{buffer.destroy();}
}

// Diagnostic only. Snapshot the submitted image before the unfiltered
// draw can reuse its buffers. Both draws see exactly the same replay pose.
export async function compareVisibility(device:GPUDevice,output:GPUTexture,reference:()=>void){
  const {width,height}=output,pitch=Math.ceil(width/64)*256;
  const copies=[0,1].map(()=>device.createBuffer({size:pitch*height,usage:B.MAP_READ|B.COPY_DST}));
  try{
    for(const [i,buffer] of copies.entries()){
      if(i)reference();
      const copy=device.createCommandEncoder();
      copy.copyTextureToBuffer({texture:output},{buffer,bytesPerRow:pitch},[width,height]);
      device.queue.submit([copy.finish()]);
    }
    await Promise.all(copies.map(b=>b.mapAsync(1)));
    const [filtered,full]=copies.map(b=>new Uint8Array(b.getMappedRange()));
    return comparePixels(full,filtered,width,height,pitch,false,true);
  }finally{for(const b of copies)b.destroy();}
}
