import type {Raid} from "./raid.ts";
import type {Scene} from "./scene.ts";
import {restoreEncounterBoss,type HudData} from "./hud-data.ts";
import type {Rule} from "./plan-timing.ts";
import {resolveTiming} from "./plan-timing.ts";
import {runURL} from "./run-url.ts";

// Use the same evidence as the planner. A fast clear can skip a phase that
// a longer wipe reached. Never bake a pull number into a plan.
export async function matchGuidePull(encounter:number,rule:Rule,raid:Raid,
    load:(id:number)=>Promise<{scene:Scene;stats:HudData}>,skip?:number){
  const pulls=raid.chapters.filter(c=>c.encounterID===encounter&&!c.reason&&!c.pending&&c.id!==skip)
    .sort((a,b)=>Number(b.kind==="Kill")-Number(a.kind==="Kill")||b.duration-a.duration);
  for(const pull of pulls){
    const {scene,stats}=await load(pull.id);
    if(scene.fight!==pull.id)throw Error("Mismatched guide replay");
    restoreEncounterBoss(stats,pull);
    if(resolveTiming(rule,{scene,stats,raid}).windows.length)return pull.id;
  }
}

export async function guideReplay(encounter:number,rule:Rule,signal:AbortSignal,raid?:Raid,skip?:number){
  async function get<T>(path:string):Promise<T>{
    const response=await fetch(runURL(path),{signal});
    if(!response.ok)throw Error("Could not read the replay");
    return response.json();
  }
  return matchGuidePull(encounter,rule,raid??await get<Raid>("/raid.json"),async id=>{
    const [scene,stats]=await Promise.all([get<Scene>("/chapter/"+id),get<HudData>("/hud/"+id)]);
    return {scene,stats};
  },skip);
}
