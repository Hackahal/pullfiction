import type {Unit} from "./log.ts";
import type {Positioned,Missing,prepareFrame} from "./frame.ts";

// Unnerving Mist. The spectator sees the union of living players' sight.
// Keep this separate from evidence queries, which must retain hidden spawns.
export const sight=23;
export const maxViewers=40;
export function terrainMist(){
  const mistInfo={value:new Float32Array([-1,0,sight,0])};
  const mistPlayers={value:new Float32Array(maxViewers*4)};
  function update(rows:ReturnType<ReturnType<typeof prepareFrame>>,time:number,origin:readonly number[]){
    let n=0;
    for(const {unit,pose} of rows){
      if(unit.type!=="Player"||pose.kind==="unknown"||pose.deadSince!==undefined)continue;
      if(n===maxViewers)break;
      const i=n++*4;
      mistPlayers.value[i]=pose.x-origin[0];
      mistPlayers.value[i+1]=pose.y-origin[1];
      mistPlayers.value[i+2]=pose.z-origin[2];
    }
    mistInfo.value[0]=n;
    mistInfo.value[1]=time*.001;
  }
  return {mistInfo,mistPlayers,update};
}
export function hasMist(units:readonly Unit[]){
  return units.some(u=>u.type==="NPC"&&u.entry===250070);
}
export function inSight(target:Positioned,players:readonly (Positioned|Missing)[]){
  for(const p of players){
    if(p.kind==="unknown"||p.deadSince!==undefined)continue;
    const dx=p.x-target.x,dy=p.y-target.y,dz=p.z-target.z;
    if(dx*dx+dy*dy+dz*dz<sight*sight)return true;
  }
  return false;
}
