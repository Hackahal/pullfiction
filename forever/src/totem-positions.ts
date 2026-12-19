import type { Appearance } from "./appearance.ts";
import type { readPull, Unit } from "./log.ts";
import { partition } from "./track.ts";

type Row = Record<string, any>;
type Placement = { unit: Unit; start: number; end: number; expires: number };
type Catalog = {source?: {buildKey?: string}; spells?: Record<number, {durationMs?: number; visuals?: {id:number}[]}>};
type Motion = {buildKey?: string; targets?: Record<number, {effect:number; a:number; b:number}[]>};
const key = (id: number, instance?: number) => id + ":" + (instance || 1);

// Implicit targets 41–44 are also used by mobile summons. Require the
// corresponding earth/water/air/fire totem rig (no Walk or Run clips).
const rigs = new Map([[41,375], [42,374], [43,377], [44,376]]);

/** Record only the adjacent sample pairs that support a planted body.
 * Neither a summon destination nor the owner's pose is a body witness. */
export function totemPositions(events: readonly Row[], pull: ReturnType<typeof readPull>,
                               appearances: Appearance[], catalog: Catalog, motion?: Motion) {
  if (!motion?.targets || !catalog.source?.buildKey || motion.buildKey !== catalog.source.buildKey) return;
  const owners = new Set(pull.units.filter(u => u.type === "Player" && u.role === "Shaman").map(u => u.id));
  if (!owners.size) return;
  const pets = new Map(pull.units.filter(u => u.type === "Pet" && u.petOwner && owners.has(u.petOwner))
    .map(u => [key(u.id,u.instance),u]));
  const models = new Map(appearances.filter(a => a.base?.alpha && !a.forms.length && a.base.source !== "estimate")
    .map(a => [key(a.id,a.instance),a.base!.modelID]));
  if (![...pets.keys()].some(k => models.has(k))) return;
  const slots = new Map<number,Map<number,Placement>>();
  const placements: Placement[] = [];
  // readPull retains positions even from synthetic events. Never promote
  // a synthetic endpoint into evidence for a new span.
  const synthetic = new Set<string>();
  const changes = events.filter(e =>
    (e.fight == null || e.fight === pull.id) && Number.isSafeInteger(e.timestamp) &&
    e.timestamp >= pull.startTime && e.timestamp <= pull.startTime + pull.duration &&
    (e.fake || e.isFake || e.type === "summon" || e.type === "cast" && owners.has(e.sourceID) ||
     e.type === "death" || e.type === "despawn" || e.type === "instakill" || e.type === "resurrect"));
  for (const e of changes.sort((a,b) => a.timestamp - b.timestamp)) {
    const t = e.timestamp - pull.startTime;
    const target = key(e.targetID,e.targetInstance);
    if (e.fake || e.isFake) {
      if (e.sourceResources || e.resourceActor === 1) synthetic.add(key(e.sourceID,e.sourceInstance) + ":" + t);
      if (e.targetResources || e.resourceActor === 2) synthetic.add(target + ":" + t);
      continue;
    }
    if (e.isFeign || e.feign) continue;
    if (e.type !== "cast") {
      // A replacement may reuse an actor and instance, even without a death.
      const fromSource = e.type === "despawn" && !(e.targetID > 0);
      const pet = pets.get(fromSource ? key(e.sourceID,e.sourceInstance) : target);
      const owner = pet?.petOwner ?? (fromSource ? e.sourceID : e.targetID);
      for (const current of slots.get(owner)?.values() ?? []) {
        if (current.unit === pet || !pet && e.type !== "summon") current.end = Math.min(current.end,t);
      }
      if (e.type !== "summon") continue;
    }
    if (!owners.has(e.sourceID)) continue;
    const spell = e.abilityGameID ?? e.ability?.guid;
    const info = catalog.spells?.[spell], rows = motion.targets[spell];
    const active = slots.get(e.sourceID) ?? new Map<number,Placement>();
    if (e.type === "cast") {
      // Totemic Call retains the instance. Restart evidence at the new site.
      if (info?.visuals?.some(v => v.id === 140079)) {
        for (const [slot,current] of active) {
          if (current.end <= t) continue;
          const moved = { ...current, start:t };
          current.end = t;
          active.set(slot,moved);
          placements.push(moved);
        }
      }
      continue;
    }
    if (rows?.length !== 1 || rows[0]?.effect !== 28 || rows[0].b) continue;
    const slot = rows[0].a, model = rigs.get(slot);
    if (!model) continue;
    const old = active.get(slot);
    if (old) old.end = Math.min(old.end,t);
    const unit = pets.get(target);
    const duration = info?.durationMs;
    if (!unit || unit.petOwner !== e.sourceID || models.get(target) !== model ||
        !duration || !Number.isSafeInteger(duration) || duration <= 0) continue;
    const placement = {unit, start:t, end:pull.duration+1, expires:t+duration};
    active.set(slot,placement);
    slots.set(e.sourceID,active);
    placements.push(placement);
  }

  for (const {unit,start,end,expires} of placements) {
    const {samples,blocked} = unit.track;
    if (samples.length < 2) continue;
    const {gaps} = partition(unit.track);
    const prefix = key(unit.id,unit.instance) + ":";
    const holds = unit.totemHolds ??= [];
    for (let i = 0; i < gaps.length; i++) {
      const a = samples[i], b = samples[i+1];
      if (a.t < start || b.t >= end || a.x !== b.x || a.y !== b.y) continue;
      // Preserve ordinary short turns in place. Extending sparse evidence
      // requires identical facing and both witnesses inside the base lifetime.
      if (!gaps[i] || gaps[i] === "sparse" && b.t < expires && !blocked?.[a.t] &&
          !synthetic.has(prefix+a.t) && !synthetic.has(prefix+b.t) &&
          a.facing !== null && a.facing === b.facing) holds.push(i);
    }
  }
}
