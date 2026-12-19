import type {Scene} from "./scene.ts";
import type {Visual} from "./spell-visuals.ts";
import type {HudData} from "./hud-data.ts";
export type MapEffects={mechanics:number[];players:boolean};

// Animation cues alone miss instant casts and debuffs like Mycosis.
export function encounterSpells(hud?:Pick<HudData,"enemies"|"combat"|"bosses">){
  const spells=new Set<number>();
  if(!hud)return [];
  const hostile=new Set([...(hud.enemies??[]),...hud.bosses].map(u=>u.id));
  for(const [id,u] of Object.entries(hud.combat.units)){
    if(hostile.has(+id)){
      for(const c of u.casts)spells.add(c.spell);
      for(const c of u.channels??[])spells.add(c.spell);
      for(const [,spell] of u.releases)spells.add(spell);
    }
    for(const aura of u.auras)if(hostile.has(aura.source))spells.add(aura.spell);
  }
  return [...spells].filter(id=>id>1);
}

// Hostile casts can attach their impact or aura to a player. Keep all
// pieces of those spells together, including secondary ground triggers
// that have no cast row of their own.
export function tacticalEffects(scene:Pick<Scene,"units"|"cues"|"visuals">,recorded:number[]=[]){
  const enemies=new Set(scene.units.filter(u=>u.type==="NPC").map(u=>u.id));
  const spells=new Set(recorded);
  for(const cue of scene.cues)if(enemies.has(cue.id)&&cue.spell>1)spells.add(cue.spell);
  const hostileSource=(from:string)=>enemies.has(Number(from.split(":")[0]));
  // A player totem also supplies a world point, but is hidden with player spells.
  for(const v of scene.visuals)if(v.ground&&(v.ground.point&&!("totem" in v.ground.point)||
    hostileSource(v.ground.source))||v.travel||v.roll||v.orb||
    v.missile&&enemies.has(v.id))spells.add(v.spell);
  return {
    show:(v:Visual)=>spells.has(v.spell),
    beam:hostileSource,
  };
}
