import type {PlanArena} from "../src/plan-arena.ts";
import type {Scene} from "../src/scene.ts";
import type {Raid,Chapter} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import {timingOptions} from "../src/hud-timing.ts";
import {stageGround} from "../src/stage.ts";
import {modelKey,modelDraws} from "../src/model-assets.ts";
import {readModel} from "../src/model.ts";

// Persist only static geometry, camera home, and portable mechanic definitions.
// No report timestamps, player assignments, identities, paths or actor IDs.
export function collectArena(all:Map<number,PlanArena>,build:string,chapter:Chapter,scene:Scene,stats:HudData,
  raid:Raid,read:(key:string)=>Buffer){
  const encounter=chapter.encounterID;
  if(!encounter)return;
  const prior=all.get(encounter);
  if(prior&&prior.map!==scene.map)throw Error("Ambiguous encounter map "+encounter);
  const ground=stageGround(scene.floor);
  const points=scene.units.filter(u=>u.type==="Player").flatMap(u=>u.track.samples.slice(0,1));
  if(!points.length)return;
  const median=(values:number[])=>values.sort((a,b)=>a-b)[values.length>>1];
  const x=median(points.map(p=>p.x)),y=median(points.map(p=>p.y));
  const nearest=points.sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y)).find(p=>ground(p.x,p.y)!==undefined);
  if(!nearest)return;
  const resources=new Set<string>();
  for(const item of scene.objects){
    const key=modelKey(item);resources.add(key);
    for(const draw of modelDraws(readModel(read(key)),{}))for(const k of draw.keys)resources.add(k);
  }
  const room:PlanArena=prior&&chapter.kind!=="Kill"?prior:{
    encounter,name:chapter.title,map:scene.map,build,version:scene.version,
    center:[nearest.x,nearest.y,ground(nearest.x,nearest.y)!+2],floor:scene.floor,objects:scene.objects,
    resources:[...resources],spells:prior?.spells??{},abilities:prior?.abilities??[],options:prior?.options??[]};
  const known=new Set(room.options.map(o=>JSON.stringify(o.rule.trigger)));
  for(const opt of timingOptions({raid,scene,stats},[])){
    const t=opt.rule.trigger;
    if("subject" in t&&t.subject.kind==="player")continue;
    const key=JSON.stringify(t);
    if(known.has(key))continue;
    known.add(key);room.options.push(opt);
    if(opt.spell&&stats.combat.spells[opt.spell])room.spells[opt.spell]=stats.combat.spells[opt.spell];
  }
  for(const boss of stats.bosses){
    const u=stats.combat.units[boss.id];
    for(const id of [...u.casts.map(a=>a.spell),...u.releases.map(a=>a[1]),...u.auras.filter(a=>a.source===boss.id).map(a=>a.spell)]){
      if(id===1||!stats.combat.spells[id])continue;
      if(!room.abilities.includes(id))room.abilities.push(id);
      room.spells[id]=stats.combat.spells[id];
    }
  }
  all.set(encounter,room);
}
