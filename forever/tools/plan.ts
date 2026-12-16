import {readFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {openPack} from "./pack.ts";
import {withSupplement} from "./spell-supplement.ts";
import {worldFiles} from "./world-files.ts";
import {iconPNG} from "./hud-icon.ts";
import {compile,serve,type Routes} from "./serve.ts";
import type {PlanArena} from "../src/plan-arena.ts";

// This server never opens a report. A prepared arena catalog and client pack
// suffice, including when a recording is unavailable or should stay private.
const {values}=parseArgs({options:{
  pack:{type:"string"},supplement:{type:"string"},arenas:{type:"string"},
  encounter:{type:"string"},watch:{type:"boolean"},port:{type:"string",default:"8098"}
}});
if(!values.pack||!values.arenas)throw Error("Supply --pack DIRECTORY --arenas CATALOG [--encounter ID]");
const pack=withSupplement(openPack(values.pack),values.supplement);
const rooms:PlanArena[]=JSON.parse(readFileSync(values.arenas,"utf8"));
const initial=values.encounter===undefined?rooms[0]:rooms.find(r=>r.encounter===Number(values.encounter));
if(!initial)throw Error("Encounter unavailable");
const routes:Routes=new Map();
const json=(path:string,data:unknown)=>routes.set(path,{type:"application/json",body:Buffer.from(JSON.stringify(data))});
const icon=(url:string,key:string)=>{
  if(!routes.has(url))routes.set(url,{type:"image/png",body:iconPNG(pack.read(key))});
};
icon("/icon/raid-marks.png","read:interface/targetingframe/ui-raidtargetingicons.blp");
for(const room of rooms){
  if(room.build!==pack.build.buildKey)throw Error("Arena is for a different client build");
  json("/arena/"+room.encounter,room);
  for(const key of room.resources)routes.set("/asset/"+encodeURIComponent(key),{type:"application/octet-stream",body:pack.read(key)});
  for(const {icon:file} of Object.values(room.spells))if(file)icon("/icon/"+file+".png","read:id:"+file);
}
for(const map of new Set(rooms.map(room=>room.map))){
  const assets=new Map<string,Buffer>();
  function read(k:string){
    if(!assets.has(k))assets.set(k,pack.read(k));
    return assets.get(k)!;
  }
  const {world,blocks,emitters}=worldFiles(map,read,pack.has);
  const path="/world/"+map;
  json(path,{world,blocks,emitters});
  blocks.forEach((list,i)=>routes.set(path+"/"+i,{type:"application/octet-stream",
    body:Buffer.concat(list.map(([k])=>read(k)))}));
}
pack.release();
routes.set("/",{type:"text/html",body:readFileSync("index.html")});
routes.set("/app.js",{type:"text/javascript",body:(await compile()).outputFiles[0].contents});
serve(routes,values,undefined,"?plan="+initial.encounter);
