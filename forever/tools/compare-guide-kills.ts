// Pass one or more local editor links. Reuse the preview's imported fights.
// No WCL queries, credentials or per-player output.
import {hyjalGuide} from "../src/hyjal-guide.ts";
import {prepareFrame} from "../src/frame.ts";
import {stageGround} from "../src/stage.ts";
import {resolveTiming} from "../src/plan-timing.ts";
import {recordedDrawings} from "../src/plan-recording.ts";
import {distance} from "../src/plan-ink.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";

const links=process.argv.slice(2);
if(!links.length)throw Error("Pass the editor links for the kills to compare");
for(const link of links){
  const {searchParams:q,origin}=new URL(link),run=q.get("run"),id=Number(q.get("fight"));
  const base=origin+(run?"/run/"+run:"")+"/";
  async function get<T>(path:string):Promise<T>{
    const r=await fetch(base+path);
    if(!r.ok)throw Error("Reopen the kill in the library · "+path+" · "+r.status);
    return r.json();
  }
  const raid=await get<Raid>("raid.json"),c=raid.chapters.find(c=>c.id===id);
  if(!c?.encounterID)throw Error("Select a boss pull");
  const scene=await get<Scene>("chapter/"+id),stats=await get<HudData>("hud/"+id);
  const floor=stageGround(scene.floor),plan=hyjalGuide(c.encounterID,floor,stats.combat.spells);
  const at=prepareFrame(scene).positionAt,draw=recordedDrawings({scene,stats,raid},at,floor);
  const players=scene.units.filter(u=>u.type==="Player");
  console.log(raid.recording??"Local",id,c.title,c.kind);
  for(const layer of plan.layers){
    const {windows}=resolveTiming(layer.rule,{scene,stats,raid});
    if(!windows.length){console.log("  No matching event · "+layer.name);continue;}
    const mark=layer.marks.find(m=>m.replay==="groups");
    if(!mark?.radius)continue;
    let total=0,usable=0,split=0,stack=0;
    for(let t=0;t<scene.duration;t+=500){
      if(!windows.some(w=>w.start<=t&&w.end>t))continue;
      total++;
      const poses=players.map(u=>at(u,t)).filter(p=>p&&p.kind!=="unknown"&&p.deadSince===undefined);
      if(poses.length<16)continue;
      usable++;
      const counts=draw(mark,layer,windows,t).map(m=>poses.filter(p=>
        p&&p.kind!=="unknown"&&Math.abs(p.z-m.point[2])<5&&distance([p.x,p.y,p.z],m.point)<=mark.radius!).length);
      if(counts.filter(n=>n>=4).length===2)split++;
      if(counts.some(n=>n>=12))stack++;
    }
    console.log(" ",layer.name,{radius:mark.radius,total,usable,split,stack});
  }
}
