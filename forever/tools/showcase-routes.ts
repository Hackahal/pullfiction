import {textureLanes} from "../src/texture-lanes.ts";
import {existsSync,readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {selectedKills,showcaseRun} from "../src/guide-examples.ts";
import type {Routes} from "./serve.ts";
import {worldFiles} from "./world-files.ts";

export function showcaseRoutes(routes:Routes,pack:{read:(key:string)=>Buffer;has:(key:string)=>boolean},bodies?:string,digest?:(data:Uint8Array)=>string){
  const folder="private/showcases";
  for(const [id,kill] of selectedKills){
    const dir=folder+"/"+id,manifest=dir+"/index.json";
    if(!existsSync(manifest))continue;
    const index:{recording:string;fight:number;map:number;paths:string[];resources:string[]}=JSON.parse(readFileSync(manifest,"utf8"));
    if(index.recording!==kill.recording||index.fight!==kill.fight)throw Error("Stale showcase "+id);
    const prefix="/run/"+showcaseRun(id);
    index.paths.forEach((path,i)=>{
      if(path.startsWith("/icon/")){
        if(!routes.has(path)&&/^\/icon\/[\w-]+\.png$/.test(path))
          routes.set(path,{type:"image/png",get body(){return readFileSync(folder+"/"+path.slice(6));}});
      }else{
        routes.set(prefix+path,{type:"application/json",encoding:"gzip",get body(){return readFileSync(dir+"/"+i+".gz");}});
      }
    });
    for(const key of index.resources){
      const path="/asset/"+encodeURIComponent(key);
      if(routes.has(path))continue;
      const bodyID=/^read:id:(\d+)$/.exec(key)?.[1];
      const file=bodies&&bodyID&&!pack.has(key)?join(dirname(bodies),bodyID+".blp"):undefined;
      routes.set(path,{type:"application/octet-stream",get body(){return file?readFileSync(file):pack.read(key);}});
    }
    const root="/world/"+index.map;
    if(!routes.has(root)){
      const {world,blocks,emitters,terrainBlocks,aliases}=worldFiles(index.map,pack.read,pack.has,digest);
      routes.set(root,{type:"application/json",body:Buffer.from(JSON.stringify({world,blocks,emitters,terrainBlocks,aliases}))});
      blocks.forEach((block,i)=>routes.set(root+"/"+i,{
        type:"application/octet-stream",get body(){return Buffer.concat(block.map(([key])=>digest?textureLanes(pack.read(key),true):pack.read(key)));}
      }));
    }
  }
}
