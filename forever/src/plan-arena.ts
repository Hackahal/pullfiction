import type {Scene} from "./scene.ts";
import type {SpellInfo} from "./hud-combat.ts";
import type {Rule} from "./plan-timing.ts";
export type ArenaChoice={rule:Rule;group:string;spell?:number};
export type PlanArena={
  encounter:number;name:string;map:number;build:string;version:string;center:Scene["origin"];
  floor:Scene["floor"];objects:Scene["objects"];resources:string[];
  spells:Record<number,SpellInfo>;abilities:number[];options:ArenaChoice[];
};

export function emptyRoom(room:PlanArena):Scene{
  return {title:room.name,map:room.map,version:room.version,revision:room.build,origin:room.center,
    floor:room.floor,objects:room.objects,resources:room.resources,groups:[],terrain:[],
    fight:0,duration:0,units:[],appearances:[],atlases:{},visuals:[],cues:[],spellNames:{},
    particleModels:[],ribbonModels:[],effectMeshes:[]};
}
