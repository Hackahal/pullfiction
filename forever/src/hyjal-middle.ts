import { type GroundContext, type Point, type Row } from "./hyjal-ground.ts";
import { fit } from "./ground-fit.ts";

export const middleIDs:number[]=[1289431,1294725,1294728];
export const middleRelated:number[]=[1269555,1286298,1286299,1269557,1286114];

export function middle({targets,pull,rows,same,time,subject,at,trigger,add,bursts,points}:GroundContext) {
  // Kathris. Each Soul Rip expiry creates one stationary pool. Fractured
  // Soul's self-hit carries the player's position in that batch. Splash
  // victims and later Shadow Vent debuffs are occupants, never new pools.
  if (targets[1289431]?.some((s:Row)=>s.effect===179 && s.a===63 && s.areaTrigger===42303)) {
    const expired=[1269555,1286298,1286299].flatMap(id=>rows(id,"removedebuff"));
    const hits=rows(1269557,"damage");
    for (const e of rows(1269557,"applybuff")) {
      if (e.sourceID!==e.targetID || subject(e)?.type!=="Player") continue;
      const removals=expired.filter(r=>r.targetID===e.targetID && Math.abs(time(r)-time(e))<=50);
      if (removals.length!==1) continue;
      const self=hits.find(h=>h.sourceID===e.targetID && h.targetID===e.targetID && Math.abs(time(h)-time(e))<=50);
      const p=at(self ?? e);
      if (p) trigger(removals[0],1289431,p,"soul rip expiry and fractured soul",true,time(e),pull.duration);
    }
  }

  // Anara. Multiple stars can reach different spots in the same batch.
  // Separate contacts only when one 3-yard hit circle cannot explain them.
  const period=targets[1286114]?.find((s:Row)=>s.effect===6 && s.trigger===1294721)?.periodMs;
  const missile=targets[1294725]?.some((s:Row)=>s.effect===32 && s.trigger===1294728);
  for (const hits of bursts(1294728)) {
    const clusters:Point[][]=[];
    for (const p of points(hits).sort((a,b)=>a.x-b.x || a.y-b.y)) {
      const group=clusters.find(g=>fit([...g,p]).error<=3);
      if (group) group.push(p);
      else clusters.push([p]);
    }
    // All recorded hits in this build's five pulls arrive 3002–3029 ms
    // after release. Require a unique matching cast before reconstructing
    // the intermediary missile's two area kits. No marker for a blind miss.
    const e=hits[0], casts=rows(1286114,"cast").filter(c=>same(c,e) && Math.abs(time(e)-time(c)-3000)<=50);
    for (const cluster of clusters) {
      const p=fit(cluster).point;
      add(e,p,"starfall contacts",true);
      if (casts.length!==1 || !missile || period!==1000) continue;
      const cast=casts[0];
      trigger(cast,1294725,p,"starfall channel tick",true,time(cast)+period,undefined,["Cast"]);
      trigger(cast,1294725,p,"starfall arrival",true,time(e),undefined,["Travel End"]);
    }
  }
}
