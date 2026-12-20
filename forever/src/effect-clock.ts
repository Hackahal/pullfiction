// Local model time is distinct from combat time. A slowed or reversed
// animation changes the sampled pose and emitter tracks, never the age of
// a particle already in flight or the timestamp of a recorded removal.
type Blend = { inMs:number; outMs:number; duration:number };
export type EffectClock = { kit: number; clip: number; startMs: number; speed: number; flags: number; blend?: Blend };

// Weight the attachment, not its playback speed or individual particle ages.
// Use the original segment span even when a recast cuts emission short.
export function attachmentWeight(blend: Blend, elapsed: number) {
  return Math.max(0,Math.min(1,elapsed/blend.inMs,(blend.duration-elapsed)/blend.outMs));
}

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

const ms = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>0;

// Timed, whole-body segment observed on the paired cast sockets in 71346.
// Only accept this interpretation when the selected M2 sequence independently
// covers both transitions. EndConditionDelay runs from segment start,
// so blend-in overlaps the timed interval. Blend-out begins on release.
function timedBlend(s:Row): Blend | undefined {
  const {BlendInTimeMs:inMs,BlendOutTimeMs:outMs,EndConditionDelay:release}=s;
  if (s.SegmentFlags===0xf00 && s.EndCondition===3 && s.Speed===1 && s.AnimStartTime===0 &&
      ms(inMs) && ms(outMs) && ms(release) && inMs<=release) return {inMs,outMs,duration:release+outMs};
}

// Model attachments have their own AnimKit. Never apply this to the host's
// skeleton, or flatten a conditional / partial-body kit into a single clip.
export function attachmentClock(definitions: unknown, kit: number): EffectClock | undefined {
  if (!object(definitions) || !object(definitions.tables)) return;
  const tables = definitions.tables;
  const root = members(tables.AnimKit)[kit];
  if (!object(root) || root.OneShotDuration || root.OneShotStopAnimKitID || root.LowDefAnimKitID) return;
  const segments = Object.values(members(tables.AnimKitSegment)).filter(object).filter(s=>s.ParentAnimKitID===kit);
  if (segments.length!==1) return;
  const s = segments[0], blend=timedBlend(s);
  const selfLoop=kit===29677 && s?.LoopToSegmentIndex===0 && s.SegmentFlags===2 && s.AnimID===0 && s.Speed===.5;
  if (s.OrderIndex!==0 || !selfLoop && s.LoopToSegmentIndex!==-1 ||
      s.StartCondition || s.StartConditionDelay || s.StartConditionParam || s.EndConditionParam ||
      !blend && (s.EndCondition || s.EndConditionDelay || s.BlendInTimeMs || s.BlendOutTimeMs ||
        !selfLoop && s.SegmentFlags!==0 && s.SegmentFlags!==1) ||
      s.OverrideConfigFlags || s.ForcedVariation ||
      typeof s.AnimKitConfigID!=="number" || typeof s.AnimID!=="number" ||
      !Number.isInteger(s.AnimID) || s.AnimID<0 || s.AnimID>=65535 ||
      typeof s.AnimStartTime!=="number" || !Number.isSafeInteger(s.AnimStartTime) || s.AnimStartTime<0 ||
      typeof s.Speed!=="number" || !Number.isFinite(s.Speed)) return;
  const config = members(tables.AnimKitConfig)[s.AnimKitConfigID];
  if (!object(config) || config.ConfigFlags!==256) return;
  const bones = Object.values(members(tables.AnimKitConfigBoneSet)).filter(object)
    .filter(b=>b.ParentAnimKitConfigID===s.AnimKitConfigID);
  if (bones.length!==1 || bones[0].AnimKitBoneSetID!==0) return;
  return {kit, clip:s.AnimID, startMs:s.AnimStartTime, speed:s.Speed, flags:Number(s.SegmentFlags), ...(blend && {blend})};
}
