// Check the same serialized chapters and presentation path used by the viewer.
// Usage: node tools/check-continuity.ts http://127.0.0.1:18150/
import {prepareFrame} from "../src/frame.ts";
import {playlist,type Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";

const url=new URL(process.argv[2]);
async function get<T>(path:string):Promise<T>{
  const response=await fetch(new URL(path,url));
  if(!response.ok)throw Error(path+" returned "+response.status);
  return await response.json() as T;
}
const raid=await get<Raid>("raid.json");
const {items}=playlist(raid.chapters);
const totals={chapters:items.length,players:0,untracked:0,checks:0,held:0,inferred:0,
  missing:0,wrongLife:0,noDisplay:0,activeNpcChecks:0,missingNpc:0};
const gaps=new Set<string>();
for(const chapter of items){
  const scene=await get<Scene>("chapter/"+chapter.id);
  const lives=raid.engagements?.filter(e=>e.fight===chapter.id)??[];
  const frame=prepareFrame(scene,{start:chapter.start,engagements:lives});
  const players=scene.units.filter(u=>u.type==="Player");
  totals.players+=players.length;
  if(raid.hud){
    const hud=await get<HudData>("hud/"+chapter.id);
    const missing=hud.actors.filter(a=>!players.some(u=>u.id===a.id));
    if(missing.length)console.warn("Chapter",chapter.id,"roster IDs without tracks",missing.map(a=>a.id));
    totals.untracked+=missing.length;
  }
  const appearances=new Map(players.map(u=>[u,scene.appearances.find(a=>a.id===u.id&&a.instance===u.instance)]));
  const engaged=new Map(scene.units.map(u=>[u,lives.filter(e=>e.id===u.id&&e.instance===u.instance)]));
  for(let t=0;t<scene.duration+250;t+=250){
    const ms=Math.min(t,scene.duration),reportTime=chapter.start+ms;
    for(const {unit,pose} of frame(ms)){
      if(unit.type==="NPC"&&engaged.get(unit)?.some(e=>e.start<=reportTime&&reportTime<e.end)){
        totals.activeNpcChecks++;
        if(pose.kind==="unknown"){
          totals.missingNpc++;
          gaps.add([chapter.id,unit.id,unit.instance,pose.reason].join("/"));
        }
      }
      if(unit.type!=="Player")continue;
      totals.checks++;
      if(pose.kind==="unknown"){totals.missing++;continue;}
      if(pose.continuity)totals[pose.continuity]++;
      const dead=unit.deaths?.find(d=>d.start<=ms&&ms<d.end);
      if(pose.deadSince!==dead?.start)totals.wrongLife++;
      const actor=appearances.get(unit),at=dead?.start??ms;
      const form=actor?.forms.find(f=>f.start<=at&&at<f.end);
      if(!(form?form.display:actor?.base)?.alpha)totals.noDisplay++;
    }
  }
}
if(gaps.size)console.warn("NPC gaps (chapter/id/instance/reason)",[...gaps]);
console.log(totals);
if(!totals.checks||totals.missing||totals.noDisplay||totals.wrongLife)process.exitCode=1;
