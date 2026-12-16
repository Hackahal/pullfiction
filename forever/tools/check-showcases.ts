import {tourFiles,shots} from "../src/tour-scenes.ts";
import assert from "node:assert/strict";
import {selectedKill,selectedKills,showcaseRun} from "../src/guide-examples.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const base="http://127.0.0.1:"+Number(process.argv[2]??18167);
async function get(path:string){
  const res=await fetch(base+path,{redirect:"error"});
  assert.ok(res.ok,path+" returned "+res.status);
  return res;
}
const runs=new Set<string>();
for(const [id,kill] of selectedKills){
  const prefix="/run/"+showcaseRun(id);
  assert(!runs.has(prefix));
  runs.add(prefix);
  const local="private/showcases/"+id;
  const meta=JSON.parse(readFileSync(local+"/index.json","utf8"));
  assert.equal(meta.digest,createHash("sha256").update(readFileSync(local+(id===3341?"-run":"")+".json.gz")).digest("hex"));
  const raid:Raid=await (await get(prefix+"/raid.json")).json();
  assert.equal(selectedKill(id,raid),kill);
  if(id===3341){
    assert(raid.chapters.some(c=>c.id===39&&c.kind==="Wipe"&&!c.reason));
    const wipe=await (await get(prefix+"/chapter/39")).json();
    assert.equal(wipe.fight,39);
  }
  const scene:Scene=await (await get(prefix+"/chapter/"+kill.fight)).json();
  assert.equal(scene.fight,kill.fight);
  assert.equal(scene.duration,kill.duration);
  const hud=await (await get(prefix+"/hud/"+kill.fight)).json();
  assert(hud.actors.length&&scene.units.length);
  const evidence=await get(prefix+"/evidence/"+kill.fight);
  assert.equal(evidence.headers.get("Content-Type"),"application/json");
  await evidence.json();
  console.log(scene.title,kill.guild,hud.actors.length,"players");
}
for(const {id} of shots){
  const manifest=await get("/tour/"+id+".json");
  const {scene,info,ranges}=await manifest.json();
  assert.equal(scene.fight,selectedKills.get(id)!.fight);
  const binary=await get("/tour/"+id+".bin");
  const files=tourFiles(new Uint8Array(await binary.arrayBuffer()),info.blocks[0],ranges);
  assert.equal(files.size,info.blocks[0].length);
  const wire=Number(manifest.headers.get("content-length"))+Number(binary.headers.get("content-length"));
  console.log(scene.title,(wire/1e6).toFixed(2),"MB transferred");
}
console.log(runs.size,"local showcase runs verified");
