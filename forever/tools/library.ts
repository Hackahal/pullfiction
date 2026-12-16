import {readFileSync,existsSync} from "node:fs";
import {parseEnv} from "node:util";
import {gzipSync} from "node:zlib";
import {build} from "esbuild";
import type {Routes} from "./serve.ts";
import {summitArt} from "./summit-art.ts";

export async function libraryBundle(){
  return (await build({entryPoints:["src/library.ts"],format:"esm",bundle:true,minify:true,write:false,
    platform:"browser",target:"es2023"})).outputFiles[0].contents;
}
export function libraryCSS(){
  return Buffer.from(["library","library-meter"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n"));
}
export async function libraryRoutes(routes:Routes,metadata:object){
  const env=".env.local";
  const clientId=existsSync(env)?parseEnv(readFileSync(env,"utf8")).VITE_WCL_CLIENT_ID:"";
  routes.set("/library.json",{type:"application/json",encoding:"gzip",body:gzipSync(JSON.stringify({...metadata,clientId:clientId??""}))});
  routes.set("/library",{type:"text/html; charset=utf-8",body:readFileSync("library.html")});
  routes.set("/library.js",{type:"text/javascript",body:await libraryBundle()});
  routes.set("/library.css",{type:"text/css",body:libraryCSS()});
  routes.set("/tour/flight/0.webp",{type:"image/webp",body:readFileSync("tour/flight/0.webp")});
  for(const id of [3337,3349,251084])for(const ext of ["json","bin"]){
    const file="private/tour/"+id+"."+ext+".gz";
    routes.set("/tour/"+id+"."+ext,{type:ext==="json"?"application/json":"application/octet-stream",encoding:"gzip",
      get body(){return readFileSync(file);}});
  }
  routes.set("/summit.svg",{type:"image/svg+xml",encoding:"gzip",body:gzipSync(summitArt())});
  for(const name of ["inter-latin-wght-normal","source-serif-4-latin-standard-normal","source-serif-4-latin-standard-italic"]){
    const folder=name.split("-latin")[0];
    routes.set("/"+name+".woff2",{type:"font/woff2",body:readFileSync("node_modules/@fontsource-variable/"+folder+"/files/"+name+".woff2")});
  }
}
