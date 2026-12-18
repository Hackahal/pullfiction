import {createHash} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {gzipSync,zstdCompressSync,constants} from "node:zlib";
import type {PackIndex} from "../src/static-pack.ts";

export const digest=(data:Uint8Array)=>createHash("sha256").update(data).digest("hex");
export function packWriter(root:string,source:Pick<PackIndex,"revision"|"build">){
  mkdirSync(root,{recursive:true});
  const index:PackIndex={edition:"forever",build:source.build,revision:source.revision,chunks:[],entries:Object.create(null)};
  let compact=false;
  let used=0,limit=0;
  const buffer=Buffer.alloc(16*1024*1024);
  function flush(){
    if(!used)return;
    const data=buffer.subarray(0,used);
    const bytes=compact?zstdCompressSync(data,{params:{[constants.ZSTD_c_compressionLevel]:14}}):gzipSync(data,{level:6});
    const hash=digest(bytes);
    writeFileSync(join(root,hash+".bin"),bytes);
    index.chunks.push([hash,used]);
    used=0;
  }
  function put(key:string,bytes:Uint8Array,size=buffer.length){
    if(!bytes.length||index.entries[key]||size<=0||size>buffer.length)throw Error("Invalid entry "+key);
    if(limit!==size||used&&used+bytes.length>size)flush();
    limit=size;
    const parts=index.entries[key]=[] as PackIndex["entries"][string];
    for(let i=0;i<bytes.length;){
      const n=Math.min(limit-used,bytes.length-i);
      buffer.set(bytes.subarray(i,i+n),used);
      parts.push([index.chunks.length,used,n]);
      i+=n;used+=n;
      if(used===limit)flush();
    }
  }
  return {put,flush,compact(value:boolean){flush();compact=value;},has:(key:string)=>!!index.entries[key],finish(){
    flush();
    const data=gzipSync(JSON.stringify(index),{level:9});
    const path=digest(data)+".bin";
    writeFileSync(join(root,path),data);
    return {path,chunks:index.chunks.length,keys:Object.keys(index.entries).length};
  }};
}
