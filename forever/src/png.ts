import { readRgba } from "../src/rgba.ts";

// Serve the original top mip over loopback. Several spells can share an image.
export function encodeIcon(bytes:Uint8Array,crc32:(data:Uint8Array)=>number,deflateSync:(data:Uint8Array)=>Uint8Array){
  const {width,height,data}=readRgba(bytes);
  const chunk=(type:string,payload:Uint8Array)=>{
    const part=Buffer.alloc(payload.length+12);
    part.writeUInt32BE(payload.length);
    part.write(type,4,"ascii");
    part.set(payload,8);
    part.writeUInt32BE(crc32(part.subarray(4,-4)),part.length-4);
    return part;
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);
  header.set([8,6],8);
  const stride=width*4,rows=Buffer.alloc(height*(stride+1));
  for(let y=0;y<height;y++)rows.set(data.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),
    chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);
}
