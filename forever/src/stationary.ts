import type { Appearance } from "./appearance.ts";
import type { Cue } from "./cues.ts";
import type { readPull } from "./log.ts";

type Row = Record<string, unknown>;
type Catalog = {
  spells?: Record<number, { durationMs?:number; castMs: number; visuals: { id: number; difficulty: number; conditions: number[] }[] }>;
  visuals?: Record<number, { events: { start: string; target: string; delay: number; kit: number }[] }>;
  kits?: Record<number, { animations: { AnimKitID: number }[] }>;
  referenceDefinitions?: { tables: Record<string, { rows: Record<number, Row> }> };
};
const key = (unit: {id:number; instance:number}) => unit.id + ":" + unit.instance;

// Only an unconditional, full-body, one-segment Spawn qualifies. This
// excludes ordinary casters, conditional AnimKits and partial-body layers.
function spawnKit(catalog: Catalog, spell: number) {
  const info = catalog.spells?.[spell];
  if (!info || !(info.castMs > 0)) return;
  const refs = info.visuals.filter(v => !v.difficulty && !v.conditions.some(Boolean));
  if (refs.length !== 1) return;
  const precast = catalog.visuals?.[refs[0].id]?.events.filter(
    e => e.start === "Precast Start" && e.target === "Caster" && !e.delay);
  if (precast?.length !== 1) return;
  const actions = catalog.kits?.[precast[0].kit]?.animations;
  if (actions?.length !== 1 || !actions[0].AnimKitID) return;
  const id = actions[0].AnimKitID, tables = catalog.referenceDefinitions?.tables;
  const kit = tables?.AnimKit?.rows[id];
  if (!kit || kit.OneShotDuration || kit.OneShotStopAnimKitID || kit.LowDefAnimKitID) return;
  const segments = Object.values(tables?.AnimKitSegment?.rows ?? {}).filter(s => s.ParentAnimKitID === id);
  const s = segments[0];
  if (segments.length !== 1 || s.AnimID !== 145 || s.Speed !== 1 || s.LoopToSegmentIndex !== -1 ||
      s.StartCondition || s.EndCondition || s.StartConditionDelay || s.EndConditionDelay ||
      s.ForcedVariation || s.SegmentFlags || s.AnimStartTime || s.OverrideConfigFlags) return;
  const bones = Object.values(tables?.AnimKitConfigBoneSet?.rows ?? {})
    .filter(b => b.ParentAnimKitConfigID === s.AnimKitConfigID);
  return bones.length === 1 && bones[0].AnimKitBoneSetID === 0;
}

/** Reconstruct a stationary summon only from its own cast position. Keep the
 * original sample and use creation + the summoning spell's duration for the
 * body. The triggered explosion and its particles have independent lifetimes.
 * Never extrapolate an unfinished or interrupted cast. */
export function stationarySummons(events: readonly Row[], pull: ReturnType<typeof readPull>,
  appearances: Appearance[], cues: Cue[], catalog: Catalog,
  duration: (file: number, animation: number) => number | undefined) {
  const models = new Map(appearances.filter(a => a.base?.alpha && !a.forms.length)
    .map(a => [key(a), a.base!.fileDataID]));
  const summons = new Map<string, { t:number; spell:number }>();
  const actions = new Map<string, Cue[]>();
  for (const e of events) {
    if (e.type !== "summon" || e.fake || e.isFake || (e.fight != null && e.fight !== pull.id) ||
        typeof e.timestamp !== "number" || typeof e.abilityGameID !== "number") continue;
    summons.set(e.targetID + ":" + (e.targetInstance || 1), { t: e.timestamp-pull.startTime, spell: e.abilityGameID });
  }
  for (const cue of cues) {
    const k = key(cue);
    if (!summons.has(k)) continue;
    const list = actions.get(k) ?? [];
    list.push(cue);
    actions.set(k, list);
  }
  const verified = new Map<number, boolean>();
  let count = 0;
  for (const unit of pull.units) {
    if (unit.type !== "NPC" || unit.track.samples.length !== 1 || unit.track.breaks.length) continue;
    const k = key(unit), file = models.get(k), summon = summons.get(k), list = actions.get(k);
    if (!file || !summon || list?.length !== 3) continue;
    const [reset, begin, cast] = list;
    if (reset.kind !== "stop" || reset.t !== summon.t || begin.kind !== "begin" || cast.kind !== "cast" ||
        begin.spell !== cast.spell || begin.end !== cast.t || begin.t >= cast.t ||
        unit.track.samples[0].t !== cast.t || cast.animations[0] !== 153 || cast.initial) continue;
    if (!verified.has(cast.spell)) verified.set(cast.spell, !!spawnKit(catalog, cast.spell));
    if (!verified.get(cast.spell) || duration(file, 4) || duration(file, 5) || !duration(file, 145)) continue;
    const lifetime=catalog.spells?.[summon.spell]?.durationMs;
    if (!duration(file,153) || !lifetime || !Number.isSafeInteger(lifetime) ||
        lifetime<=0 || summon.t+lifetime<=cast.t) continue;
    begin.initial = [145];
    unit.track = { ...unit.track, stationary: { start: summon.t, begin: begin.t, cast: cast.t,
      end: Math.min(pull.duration, summon.t + lifetime), spell: cast.spell, summon: summon.spell } };
    count++;
  }
  return count;
}
