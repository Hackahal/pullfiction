type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const rows = (v: unknown) => row(v) && row(v.rows) ? v.rows : {};
const positive = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const forward = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

export type CasterClock = {
  speed: number; oneShot: boolean;
  resume?: { at: number; offset: number; speed: number };
};

// Only a single forward clip on the entire host skeleton. A segment may
// change the clip clock, but cannot select another layer, variant or loop.
export function casterClock(definitions: unknown, event: Row, action: Row) {
  const kit = action.AnimKitID;
  if (!positive(kit) || action.InitialAnimID !== -1 || action.LoopAnimID !== -1 ||
      action.Field_12_0_0_63967_003 || event.delay || event.maxDelay ||
      (event.end !== "One-Shot" && event.end !== "Precast End") ||
      !row(event.authored) || Object.keys(event.authored).length ||
      !row(definitions) || !row(definitions.tables)) return;
  const tables = definitions.tables;
  const root = rows(tables.AnimKit)[kit];
  if (!row(root) || root.OneShotDuration || root.OneShotStopAnimKitID || root.LowDefAnimKitID) return;
  const segments = Object.values(rows(tables.AnimKitSegment)).filter(row).filter(s => s.ParentAnimKitID === kit);
  const a = segments.find(s => s.OrderIndex === 0);
  if (!a || segments.length > 2 || !positive(a.AnimID) || a.AnimID >= 65535 ||
      !positive(a.AnimKitConfigID) || !forward(a.Speed) || a.AnimStartTime !== 0 ||
      a.StartCondition !== 0 || a.StartConditionDelay !== 0) return;
  // Spawn belongs to stationarySummons, which verifies the summon and its lifetime.
  if (a.AnimID === 145) return;
  const config = rows(tables.AnimKitConfig)[a.AnimKitConfigID];
  const bones = Object.values(rows(tables.AnimKitConfigBoneSet)).filter(row)
    .filter(b => b.ParentAnimKitConfigID === a.AnimKitConfigID);
  if (!row(config) || config.ConfigFlags !== 256 || bones.length !== 1 || bones[0].AnimKitBoneSetID !== 0) return;
  for (const s of segments) {
    if (s.AnimKitConfigID !== a.AnimKitConfigID || s.AnimID !== a.AnimID ||
        s.LoopToSegmentIndex !== -1 || s.ForcedVariation !== 0 || s.OverrideConfigFlags ||
        s.StartConditionParam || s.EndConditionParam || s.BlendInTimeMs || s.BlendOutTimeMs ||
        (s.SegmentFlags !== 0 && s.SegmentFlags !== 2) || s.Field_9_0_1_34278_018 !== 1) return;
  }
  const clock: CasterClock = { speed: a.Speed, oneShot: event.end === "One-Shot" };
  if (segments.length === 1) {
    // A timed stop without its continuation may require holding a pose
    // until a separate Cast kit. Only accept self-contained actions.
    if (a.EndCondition !== 0 || a.EndConditionDelay !== 0) return;
  } else {
    const b = segments.find(s => s.OrderIndex === 1);
    if (!b || b.EndCondition !== 0 || b.EndConditionDelay !== 0 ||
        !positive(a.EndConditionDelay) || !positive(b.AnimStartTime) || !forward(b.Speed)) return;
    // Relative to the end of segment zero, or both offsets relative to
    // the kit start. Reject overlaps, gaps and unresolved dependencies.
    const linked = a.EndCondition === 4 && b.StartCondition === 2 && b.StartConditionDelay === 0;
    const aligned = a.EndCondition === 2 && b.StartCondition === 0 && b.StartConditionDelay === a.EndConditionDelay;
    if (!linked && !aligned) return;
    clock.resume = { at: a.EndConditionDelay, offset: b.AnimStartTime, speed: b.Speed };
  }
  return { initial: [a.AnimID], animations: [], clock };
}

export function casterWindow(clock: CasterClock, clip: { id: number; duration: number },
                             start: number, limit: number, t: number) {
  const { speed, resume } = clock;
  let length = clip.duration / speed;
  if (resume) {
    if (resume.at > length || resume.offset >= clip.duration) return;
    length = resume.at + (clip.duration - resume.offset) / resume.speed;
  }
  const end = Math.min(limit, start + length);
  if (end <= start) return;
  const age = Math.max(0, Math.min(t, end - 0.001) - start);
  // A new segment can skip keys in the same clip. Expose that boundary
  // so creatureClip blends from the outgoing pose using the model's blend time.
  if (resume && age >= resume.at) return { id: clip.id, start: start + resume.at, end,
    elapsed: resume.offset + (age - resume.at) * resume.speed };
  return { id: clip.id, elapsed: age * speed, start, end };
}
