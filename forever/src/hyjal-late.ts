import { type GroundContext, type Row } from "./hyjal-ground.ts";
import { fit } from "./ground-fit.ts";

export const lateIDs: number[] = [1288490, 1306794];
export const lateRelated: number[] = [1300821];

export function late({targets,rows,same,time,at,source,points,add}: GroundContext) {
  // SpellEffect 179 with TARGET_UNIT_CASTER. Lunar Rage's impact is
  // centered on the Huntress at release, even if nobody is hit.
  if (targets[1306794]?.some((r:Row)=>r.effect===179 && r.a===1 && r.areaTrigger===43966)) {
    for (const e of rows(1306794,"cast")) add(e,source(e),"lunar rage caster");
  }

  // DEST_TARGET_ENEMY names a primary point, but in this report the cast
  // has no unit target. 1300821 damages every occupant of the new beam.
  // Only the opening batch is evidence for its location. Later contacts
  // can be players entering an already active 20-second pool.
  if (!targets[1288490]?.some((r:Row)=>r.effect===179 && r.a===63 && r.areaTrigger===43435)) return;
  const hits=rows(1300821,"damage");
  for (const e of rows(1288490,"cast")) {
    if (e.targetID>0) {
      add(e,at(e),"lucent beam primary target");
      continue;
    }
    const opening=points(hits.filter(h=>same(e,h) && !h.tick &&
      time(h)>=time(e) && time(h)-time(e)<=125));
    if (opening.length) add(e,fit(opening).point,"lucent beam opening footprint",true);
  }
}
