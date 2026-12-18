// Paths in the index are logical replay routes or client resource keys.
// One entry can span several independently compressed, immutable files.
export type Part=[chunk:number,offset:number,length:number];
export type PackIndex={
  edition:"forever";build:{product:"wowf";version:string;buildKey:string};revision:string;
  chunks:[digest:string,bytes:number][];
  entries:Record<string,Part[]>;
};
export function checkIndex(index:PackIndex){
  if(index.edition!=="forever"||index.build?.product!=="wowf"||!/^[a-f0-9]{64}$/.test(index.revision))
    throw Error("Incompatible game data. Reload Pull Fiction.");
  return index;
}
export function readResource(entries:PackIndex["entries"],key:string,chunk:(id:number)=>Uint8Array){
  // Match the local pack reader so stage selection can retry named and WDT-only maps.
  if(!Object.hasOwn(entries,key))throw Error("Missing pack resource: "+key);
  const parts=entries[key];
  return unpack(parts,parts.map(([id])=>chunk(id)));
}
export function unpack(parts:Part[],chunks:Uint8Array[]){
  if(!parts.length||parts.length!==chunks.length)throw Error("Missing resource data");
  let length=0;
  parts.forEach(([,start,n],i)=>{
    if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(n)||n<=0||start+n>chunks[i].length)
      throw Error("Invalid resource range");
    length+=n;
  });
  const result=new Uint8Array(length);
  let cursor=0;
  parts.forEach(([,offset,n],i)=>{result.set(chunks[i].subarray(offset,offset+n),cursor);cursor+=n;});
  return result;
}
