import assert from "node:assert/strict";
import test from "node:test";
import { animationAt, animationWindow, readCues } from "../src/cues.ts";
import { creatureClip, creatureGaits } from "../src/creature-clip.ts";
import { readPull } from "../src/log.ts";

function fixture() {
  const first = {
    ParentAnimKitID: 30, OrderIndex: 0, AnimKitConfigID: 40, AnimID: 87, Speed: .65,
    AnimStartTime: 0, ForcedVariation: 0, SegmentFlags: 2, LoopToSegmentIndex: -1,
    StartCondition: 0, StartConditionDelay: 0, EndCondition: 4, EndConditionDelay: 800,
    Field_9_0_1_34278_018: 1,
  };
  const last = { ...first, OrderIndex: 1, AnimStartTime: 800, StartCondition: 2, EndCondition: 0, EndConditionDelay: 0 };
  const event = { start: "Precast Start", target: "Caster", delay: 0, kit: 20, end: "One-Shot", authored: {} };
  const bone = { ParentAnimKitConfigID: 40, AnimKitBoneSetID: 0 };
  const segments: Record<number,typeof first> = { 1: last, 2: first };
  const catalog = {
    source: { product: "wowf" }, animationFallbacks: { 87: 16 },
    spells: { 10: { castMs: 1000, visuals: [{ id: 11, difficulty: 0, conditions: [0] }] } },
    visuals: { 11: { events: [event] } },
    kits: { 20: { animations: [{ InitialAnimID: -1, LoopAnimID: -1, AnimKitID: 30 }] } },
    referenceDefinitions: { tables: {
      AnimKit: { rows: { 30: { ID: 30 } } }, AnimKitSegment: { rows: segments },
      AnimKitConfig: { rows: { 40: { ConfigFlags: 256 } } },
      AnimKitConfigBoneSet: { rows: { 50: bone } },
    } },
  };
  const begin = { type: "begincast", timestamp: 100, sourceID: 1, abilityGameID: 10 };
  const cast = { ...begin, type: "cast", timestamp: 1103 };
  function cues(...events: unknown[]) {
    const raw = { gameVersion: "forever", fight: { id: 1, startTime: 0, endTime: 5000 },
      actors: [{ id: 1, type: "NPC", gameID: 90 }, { id: 2, type: "Player" }], events: [begin, ...events] };
    return readCues(raw, readPull(raw), catalog);
  }
  return { first, last, event, segments, catalog, bone, begin, cast, cues };
}
const clips = [0, 16, 87, 130].map(id => ({ id, variation: 0, duration: 1500, blendMs: 150 }));

test("linked segments advance in local time and blend from the windup even after seeking", () => {
  const { cues, cast } = fixture();
  const list = cues(cast);
  const gait = creatureGaits({ id: 1, instance: 1, entry: 90, type: "NPC", role: "Boss",
    track: { samples: [0, 2000].map(t => ({ t, x: 1, y: 1, facing: 0 })), breaks: [] } }, list);
  const at = (t: number) => creatureClip(gait, clips, list, 0, animationWindow(list, t, clips), t);
  assert.equal(list[0].end, 1103);
  assert.deepEqual(animationAt(list, 800, clips), { id: 87, elapsed: 455 });
  const changing = at(950);
  assert.equal(changing.elapsed, 832.5);
  assert.equal(changing.previous?.age, 50);
  assert.equal(changing.previous?.id, 87);
  assert.ok(Math.abs(changing.previous!.elapsed - 520) < .001);
  assert.deepEqual(animationAt(list, 1200, clips), { id: 87, elapsed: 995 });
  assert.equal(animationAt(list, 1977, clips), undefined);
  assert.deepEqual(at(950), changing);
});

test("a precast-bound leap uses both speeds and stops on the logged success", () => {
  const { cues, cast, first, last, event } = fixture();
  event.end = "Precast End";
  Object.assign(first, { AnimID: 130, Speed: .89, SegmentFlags: 0, EndConditionDelay: 1000 });
  Object.assign(last, { AnimID: 130, Speed: .85, SegmentFlags: 0, AnimStartTime: 1000 });
  const list = cues(cast);
  assert.deepEqual(animationAt(list, 800, clips), { id: 130, elapsed: 623 });
  assert.deepEqual(animationAt(list, 1102, clips), { id: 130, elapsed: 1001.7 });
  assert.equal(animationAt(list, 1103, clips), undefined);
});

test("aligned absolute starts and standalone natural clips use the same non-looping clock", () => {
  const { first, last, segments, cues, cast } = fixture();
  first.EndCondition = 2;
  last.StartCondition = 0;
  last.StartConditionDelay = 800;
  assert.equal(animationAt(cues(cast), 1000, clips)?.elapsed, 865);
  last.StartConditionDelay++;
  assert.equal(cues(cast)[0].clock, undefined);
  delete segments[1];
  assert.equal(cues(cast)[0].clock, undefined);
  Object.assign(first, { EndCondition: 0, EndConditionDelay: 0, Speed: 2 });
  assert.equal(animationAt(cues(cast), 849, clips)?.elapsed, 1498);
  assert.equal(animationAt(cues(cast), 850, clips), undefined);
  first.AnimID = 145;
  assert.equal(cues(cast)[0].initial, undefined);
});

test("interrupts, missing success, death and later actions bound a one-shot", () => {
  const { cues, cast, begin } = fixture();
  assert.equal(animationAt(cues(), 1100, clips), undefined);
  for (const e of [
    { type: "interrupt", targetID: 1, extraAbilityGameID: 10 },
    { type: "death", targetID: 1 }, { ...begin, abilityGameID: 99 },
  ]) assert.equal(animationAt(cues({ ...e, timestamp: 700 }, cast), 700, clips), undefined);
  const list = cues(cast, { type: "damage", sourceID: 1, abilityGameID: 1, timestamp: 1300 });
  assert.deepEqual(animationAt(list, 1300, clips), { id: 16, elapsed: 0 });
});

test("no fallback, partial clock, player cache leak or unsupported variation", () => {
  const { cues, begin, cast } = fixture();
  const list = cues({ ...begin, sourceID: 2 }, cast);
  assert.ok(list[0].clock);
  assert.equal(list[1].clock, undefined);
  for (const bad of [{ variation: 1 }, { duration: 800 }, { id: 16 }])
    assert.equal(animationAt(cues(cast), 200, [{ ...clips[2], ...bad }]), undefined);
  for (const bad of [{ ForcedVariation: 2 }, { SegmentFlags: 22 }, { Speed: -1 }, { Speed: NaN },
    { LoopToSegmentIndex: 0 }, { AnimID: 130 }, { BlendInTimeMs: 50 }, { StartConditionParam: 2 }]) {
    const f = fixture();
    Object.assign(f.last, bad);
    assert.equal(f.cues()[0].clock, undefined);
  }
  for (const change of [
    (f: ReturnType<typeof fixture>) => f.bone.AnimKitBoneSetID++,
    (f: ReturnType<typeof fixture>) => f.event.delay++,
    (f: ReturnType<typeof fixture>) => f.event.authored = { EndMaxOffsetMs: 1000 },
    (f: ReturnType<typeof fixture>) => f.catalog.visuals[11].events.push(f.event),
    (f: ReturnType<typeof fixture>) => f.catalog.spells[10].visuals[0].conditions[0]++,
    (f: ReturnType<typeof fixture>) => f.segments[3] = { ...f.last, OrderIndex: 2 },
  ]) {
    const f = fixture();
    change(f);
    assert.equal(f.cues()[0].clock, undefined);
  }
});
