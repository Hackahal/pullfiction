// Smoke-test only the published static files, without user credentials.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {digest} from "./static-pack.ts";
import {assetOrigin} from "./hosted-release.ts";
import {checkIndex,unpack} from "../src/static-pack.ts";
import {selectedKills,showcaseRun} from "../src/guide-examples.ts";
import assert from "node:assert/strict";

const root=process.argv[2];
if(!root)throw Error("Supply the local release directory.");
const origin="https://forever.pullfiction.com";
const split=readFileSync(join(root,"site","replay-cache.js"),"utf8").includes(assetOrigin);
const release=JSON.parse(readFileSync(join(root,"release.json"),"utf8"));
async function get(path:string){
  const game=split&&path.startsWith("/forever/");
  const res=await fetch((game?assetOrigin:origin)+path,{redirect:"error",signal:AbortSignal.timeout(60000)});
  assert.equal(res.status,200,path);
  if(game)assert.equal(res.headers.get("access-control-allow-origin"),"*");
  const bytes=Buffer.from(await res.arrayBuffer());
  if(path.startsWith("/forever/")){
    assert.match(res.headers.get("cache-control")??"",/immutable/);
    assert.equal("/forever/"+digest(bytes)+".bin",path);
  }else{
    assert.equal(digest(bytes),digest(readFileSync(join(root,"site",path==="/"?"index.html":path))),path);
  }
  return bytes;
}
for(const path of ["/","/start.js","/library.js","/library.json","/replay-cache.js","/app.js","/connect.js","/prepare.js"])await get(path);
const index=checkIndex(JSON.parse(gunzipSync(await get("/forever/"+release.path)).toString()));
assert.equal(index.revision,release.revision);
const needed=new Set<number>();
for(const [id,kill] of selectedKills){
  const prefix="/run/"+showcaseRun(id)+"/";
  for(const key of ["raid.json","chapter/"+kill.fight,"hud/"+kill.fight,"arena/"+id]){
    for(const [chunk] of index.entries[prefix+key])needed.add(chunk);
  }
}
const chunks=new Map<number,Buffer>();
for(const i of needed){
  const [hash,length]=index.chunks[i];
  const data=gunzipSync(await get("/forever/"+hash+".bin"));
  assert.equal(data.length,length);
  chunks.set(i,data);
}
for(const [id,kill] of selectedKills){
  const parts=index.entries["/run/"+showcaseRun(id)+"/chapter/"+kill.fight];
  const chapter=JSON.parse(new TextDecoder().decode(unpack(parts,parts.map(([i])=>chunks.get(i)!))));
  assert.ok(chapter.units.length>0,chapter.title);
}
console.log("Production bundles match. Verified game index and",selectedKills.size,"showcases.");
if(process.argv.includes("--apex")){
  for(const path of ["/","/?fight=4&ms=1234","/?code=test%2B1&state=pf-rank-test","/plans/example"]){
    const res=await fetch("https://pullfiction.com"+path,{redirect:"manual"});
    assert.equal(res.status,302);
    assert.equal(res.headers.get("location"),origin+path);
  }
  console.log("Verified apex redirects including replay and callback parameters.");
}
