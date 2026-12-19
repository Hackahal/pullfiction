// Local model time is distinct from combat time. A slowed or reversed
// animation changes the sampled pose and emitter tracks, never the age of
// a particle already in flight or the timestamp of a recorded removal.
export type EffectClock = { kit: number; clip: number; startMs: number; speed: number; flags: number };
export const effectTime = (clock: EffectClock | undefined, elapsed: number) =>
  clock ? Math.max(0, clock.startMs + elapsed * clock.speed) : elapsed;

// attachmentClock has already verified the single whole-body segment.
// A signed rate sets direction. The caller checks placement before
// resolving a reverse one-shot against the selected clip's end.
export function simpleOneShotClock(clock: EffectClock) {
  return clock.flags===0 && clock.startMs===0 && clock.speed!==0;
}

type Row = Record<string, unknown>;
const object = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const members = (v: unknown) => object(v) && object(v.rows) ? v.rows : {};

// Model attachments have their own AnimKit. Never apply this to the host's
// skeleton, or flatten a conditional / partial-body kit into a single clip.
export function attachmentClock(definitions: unknown, kit: number): EffectClock | undefined {
  if (!object(definitions) || !object(definitions.tables)) return;
  const tables = definitions.tables;
  const root = members(tables.AnimKit)[kit];
  if (!object(root) || root.OneShotDuration || root.OneShotStopAnimKitID || root.LowDefAnimKitID) return;
  const segments = Object.values(members(tables.AnimKitSegment)).filter(object).filter(s=>s.ParentAnimKitID===kit);
  const s = segments[0];
  const selfLoop=kit===29677 && s?.LoopToSegmentIndex===0 && s.SegmentFlags===2 && s.AnimID===0 && s.Speed===.5;
  if (segments.length!==1 || s.OrderIndex!==0 || !selfLoop && s.LoopToSegmentIndex!==-1 ||
      s.StartCondition || s.EndCondition || s.StartConditionDelay || s.EndConditionDelay ||
      s.StartConditionParam || s.EndConditionParam || s.BlendInTimeMs || s.BlendOutTimeMs ||
      s.OverrideConfigFlags || s.ForcedVariation || (!selfLoop && s.SegmentFlags!==0 && s.SegmentFlags!==1) ||
      typeof s.AnimKitConfigID!=="number" || typeof s.AnimID!=="number" ||
      !Number.isInteger(s.AnimID) || s.AnimID<0 || s.AnimID>=65535 ||
      typeof s.AnimStartTime!=="number" || !Number.isSafeInteger(s.AnimStartTime) || s.AnimStartTime<0 ||
      typeof s.Speed!=="number" || !Number.isFinite(s.Speed)) return;
  const config = members(tables.AnimKitConfig)[s.AnimKitConfigID];
  if (!object(config) || config.ConfigFlags!==256) return;
  const bones = Object.values(members(tables.AnimKitConfigBoneSet)).filter(object)
    .filter(b=>b.ParentAnimKitConfigID===s.AnimKitConfigID);
  if (bones.length!==1 || bones[0].AnimKitBoneSetID!==0) return;
  return {kit, clip:s.AnimID, startMs:s.AnimStartTime, speed:s.Speed, flags:Number(s.SegmentFlags)};
}
