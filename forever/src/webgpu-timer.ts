import {GPUBufferUsage as B} from "./webgpu-assets.ts";

// Optional profiling only. A late readback never holds up a frame and a
// full ring skips sampling rather than growing while the GPU catches up.
export function gpuTimer(device:GPUDevice,fail:(reason:unknown)=>void){
  if(!device.features.has("timestamp-query"))return;
  const querySet=device.createQuerySet({type:"timestamp",count:2});
  const resolve=device.createBuffer({size:256,usage:B.QUERY_RESOLVE|B.COPY_SRC});
  const ring=Array.from({length:6},()=>device.createBuffer({size:16,usage:B.COPY_DST|B.MAP_READ}));
  return (record:(ms:number)=>void)=>{
    const dest=ring.pop();
    if(!dest)return;
    return {
      start:{querySet,beginningOfPassWriteIndex:0},
      end:{querySet,endOfPassWriteIndex:1},
      resolve(encoder:GPUCommandEncoder){
        encoder.resolveQuerySet(querySet,0,2,resolve,0);
        encoder.copyBufferToBuffer(resolve,0,dest,0,16);
      },
      read(){
        void dest.mapAsync(1).then(()=>{
          const [a,b]=new BigUint64Array(dest.getMappedRange());
          dest.unmap();ring.push(dest);
          if(b>a)record(Number(b-a)*1e-6);
        }).catch(fail);
      }
    };
  };
}
