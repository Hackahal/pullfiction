import {gzipSync,gunzipSync} from "node:zlib";
import {join} from "node:path";
import {readFileSync,writeFileSync} from "node:fs";
import {digest} from "./static-pack.ts";

export const assetOrigin="https://forever-assets.pullfiction.com";
// This pins the release metadata and the two public tables embedded in the
// client. Changes to the game pack require an explicit release and review.
export const releaseHash="e6dc7b4b40aab04c8beb6b63cd1c9c2c694831da7bede321a06ecaca14d23120";
export const tables=["unit-font","plan-areas"] as const;

export function publishInputs(root:string,clientId:string){
  const read=(file:string)=>JSON.parse(readFileSync(file,"utf8"));
  const info={release:read(join(root,"release.json")),clientId,
    ...Object.fromEntries(tables.map(name=>[name,read("private/"+name+".json")]))};
  const data=gzipSync(JSON.stringify(info),{level:9});
  const hash=digest(data);
  writeFileSync(join(root,"assets",hash+".bin"),data);
  return hash;
}

export function decodeInputs(bytes:Uint8Array){
  if(digest(bytes)!==releaseHash)throw Error("Hosted release checksum mismatch");
  return JSON.parse(gunzipSync(bytes,{maxOutputLength:1024*1024}).toString());
}

export async function hostedInputs(){
  const res=await fetch(assetOrigin+"/"+releaseHash+".bin",{
    redirect:"error",credentials:"omit",signal:AbortSignal.timeout(30000)
  });
  if(!res.ok)throw Error("Cannot fetch pinned release: "+res.status);
  return decodeInputs(new Uint8Array(await res.arrayBuffer()));
}
