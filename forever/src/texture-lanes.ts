// Reorder the 32-bit lanes of BC texture blocks so similar values are
// adjacent during compression. Keep the header, mip offsets and tail bytes.
// BLPZ is internal to the map stream and is undone before any BLP reader.
export function textureLanes(bytes:Uint8Array,encode:boolean){
  if(bytes[0]!==66||bytes[1]!==76||bytes[2]!==80||bytes[3]!== (encode?50:90)||bytes[8]!==2)return bytes;
  const src=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const start=src.getUint32(20,true),stride=bytes[10]===0?8:16;
  if(start<148||start>bytes.length)throw Error("Invalid texture offset");
  const count=Math.floor((bytes.length-start)/stride);
  const result=new Uint8Array(bytes),dst=new DataView(result.buffer);
  for(let lane=0,p=start;lane<stride;lane+=4)for(let i=0;i<count;i++,p+=4){
    const q=start+i*stride+lane;
    dst.setUint32(encode?p:q,src.getUint32(encode?q:p));
  }
  result[3]=encode?90:50;
  return result;
}
