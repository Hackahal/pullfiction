import assert from "node:assert/strict";
import test from "node:test";
import { displayAt, resolveAppearances } from "../src/appearance.ts";
import { readPull } from "../src/log.ts";
import { indexRaid } from "../src/raid.ts";

const buildKey = "a".repeat(32);
const source = { version: "1.60.1.71346", buildKey, product: "wowf" };
const info = { modelID: 9, scale: 2, alpha: 255, extraDisplayID: 0, textures: [80, 0, 82, 0] };
const creatures = {
  source, displays: { 10: { ...info, extraDisplayID: 7 }, 11: info },
  models: { 9: { fileDataID: 123, scale: 0.5 } }, extras: { 7: { bakeFileDataID: 77 } },
};
const references = { ...source, entries: { 20: [[10, 2.25, 123]], 21: [[11, 3, 123]] } };
const transforms = { buildKey, templates: { 101: 21, 102: 22 } };
const options = { creatures, references, transforms };
const aura = (type: string, t: number, spell = 101) =>
  ({ type, timestamp: 1000 + t, targetID: 1, targetInstance: 2, abilityGameID: spell });

function log(...events: unknown[]) {
  return {
    gameVersion: "forever", fight: { id: 8, startTime: 1000, endTime: 2000 },
    actors: [{ id: 1, type: "NPC", gameID: 20 }, { id: 2, type: "NPC", gameID: 21 },
      { id: 3, type: "Player" }],
    events: [
      { timestamp: 1000, sourceID: 3, sourceResources: { x: 5, y: 1 } },
      ...[1, 2].map(sourceInstance =>
        ({ timestamp: 1000, sourceID: 1, sourceInstance, sourceResources: { x: 5, y: 1 } })),
      ...events,
    ],
  };
}

test("resolve positioned NPC instances only, join baked extras and apply each scale once", () => {
  const raw = log();
  const result = resolveAppearances(raw, readPull(raw), options);
  assert.deepEqual(result.map(u => [u.id, u.instance]), [[1, 1], [1, 2]]);
  assert.deepEqual(result[0].base, {
    entry: 20, displayID: 10, modelID: 9, fileDataID: 123, textures: [80, 0, 82, 0],
    extraDisplayID: 7, bakeFileDataID: 77, alpha: 255, scale: 2.25, source: "catalog",
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test("pair a classic bake with the matching race rig and retain the authored HD identity", () => {
  const raw = log();
  const pair = { ...options, creatures: { ...creatures,
    extras: { 7: { race: 4, sex: 0, bakeFileDataID: 77 } },
    displays: { ...creatures.displays, 12: { ...info, modelID: 15 } },
    models: { ...creatures.models, 15: { fileDataID: 99, scale: 1 } } },
    characters: { source, coverage: { bodyStyle: "classic" }, bodies: [{ race: 4, sex: 0, displayId: 12 }] },
    details: { ...source, extras: { 7: { race: 4, sex: 0, bake: 77, geosets: {0: 12},
      classic: {fileDataID: 99, hairFileDataID: 152, geosets: {0: 7}},
      attachments: [{slot: 1, index: 0, displayID: 33, fileDataID: 22, textureFileDataID: 66}] } } },
  };
  const display = resolveAppearances(raw, readPull(raw), pair)[0].base!;
  assert.equal(display.fileDataID, 123);
  assert.equal(display.classicFileDataID, 99);
  assert.equal(display.hairFileDataID, 152);
  assert.deepEqual(display.geosets, {0: 7});
  assert.equal(display.scale, 2.25);
  assert.deepEqual(display.equipment, [{attachment: 6, displayID: 33, fileDataID: 22, objectTexture: 66}]);
  assert.throws(() => resolveAppearances(raw, readPull(raw), {
    ...pair, details: { ...pair.details, buildKey: "x" } }), /detail build/);
});

test("forms follow target-instance auras across seeks, refreshes and overlapping unknown displays", () => {
  const raw = log(aura("cast", 30), aura("removebuff", 700), aura("applybuff", 100),
    aura("refreshbuff", 200), aura("applydebuff", 300, 102), aura("removedebuff", 500, 102),
    { ...aura("removebuff", 600), fight: 9 }, aura("applybuff", 800));
  const [first, second] = resolveAppearances(raw, readPull(raw), options);
  assert.deepEqual(first.forms, []);
  assert.deepEqual(second.forms.map(f => [f.start, f.end, f.spell, f.entry]), [
    [100, 300, 101, 21], [300, 500, 102, 22], [500, 700, 101, 21], [800, 1000, 101, 21],
  ]);
  assert.equal(displayAt(second, 999)?.scale, 3);
  assert.equal(displayAt(second, 700), second.base);
  assert.equal(displayAt(second, 500)?.displayID, 11);
  assert.equal(displayAt(second, 300), null);
  assert.equal(displayAt(second, 100)?.displayID, 11);
  assert.equal(displayAt(second, 99), second.base);
  const authoritative = { ...creatures, transformTemplates: {} };
  assert.deepEqual(resolveAppearances(raw, readPull(raw), { ...options, creatures: authoritative })[1].forms, []);
});

test("hotfixes fill missing displays, preserve transparency and yield to final replay scale", () => {
  const observations = {
    buildKey, templates: { 20: { source: "hotfix", displayID: 12, scale: 1.5, variants: 1 } },
    displayPatches: { 12: { ...info, scale: 0.5, alpha: 0 }, 11: { ...info, scale: 100 } },
  };
  const raw = log(aura("applybuff", 150));
  const resolve = (models = {}) =>
    resolveAppearances({ ...raw, models }, readPull(raw), { ...options, observations })[1];
  assert.equal(resolve().base?.source, "hotfix");
  assert.equal(resolve().base?.alpha, 0);
  assert.equal(resolve().base?.scale, 0.375);
  assert.equal(resolve().forms[0].display?.scale, 3);
  const pin = resolve({ 20: { displayID: 10, scale: 1.75 } });
  assert.equal(pin.base?.source, "replay");
  assert.equal(pin.base?.scale, 1.75);
  assert.deepEqual(pin.forms, []);
});

test("a reused summoned unit never inherits the previous form", () => {
  const raw = log(aura("applybuff", 10), aura("summon", 100), aura("applybuff", 150), aura("resurrect", 200));
  const [, subject] = resolveAppearances(raw, readPull(raw), options);
  assert.deepEqual(subject.forms.map(f => [f.start, f.end]), [[10, 100], [150, 200]]);
  assert.equal(displayAt(subject, 100), subject.base);
});

test("owner-matched permanent summons resolve WCL pet IDs across pulls without overriding template evidence", () => {
  const summon = {type:"summon",timestamp:100,fight:1,sourceID:3,targetID:1,abilityGameID:691};
  function resolve(events: unknown[], gameID=670202) {
    const raw = log();
    const raid = indexRaid({...raw, fight:{chapters:[{id:1,startTime:0,endTime:900},raw.fight]},
      actors:[{id:1,type:"Pet",gameID,petOwner:3},{id:3,type:"Player"}],events:[...events,...raw.events]});
    const source = raid.source(8);
    return resolveAppearances(source,readPull(source,8),{...options,
      transforms:{...transforms,petTemplates:{691:21,688:22}}});
  }
  const [first,other] = resolve([summon]);
  assert.equal(first.entry,670202);
  assert.equal(first.base?.entry,21);
  assert.equal(first.base?.summonSpell,691);
  assert.equal(other.base,null);
  assert.equal(resolve([summon],20)[0].base?.entry,20);
  assert.equal(resolve([{...summon,sourceID:4}])[0].base,null);
  assert.equal(resolve([{...summon,fake:true}])[0].base,null);
  assert.equal(resolve([summon,{...summon,abilityGameID:688}])[0].base,null);
});

test("texture-only variations are stable per spawn, marked estimates and subordinate to stronger evidence", () => {
  const raw = log(aura("applybuff", 100), aura("removebuff", 200), aura("applybuff", 300));
  const pull = readPull(raw);
  const other = { ...info, textures: [81, 0, 0, 0] };
  const variants = [[11, 0.75, 123], [12, 0.75, 123]];
  const data = { ...options, creatures: { ...creatures, displays: { 11: info, 12: other } },
    references: { ...references, entries: { 20: variants, 21: variants } } };
  const actors = resolveAppearances(raw, pull, data);
  assert.deepEqual(actors.map(a => a.base?.source), ["estimate", "estimate"]);
  assert.equal(actors[0].base?.scale, 0.75);
  assert.notDeepEqual(actors[0].base?.textures, actors[1].base?.textures);
  assert.deepEqual(actors[1].forms.map(f => f.display), [actors[1].base, actors[1].base]
    .map(d => ({ ...d, entry: 21 })));
  assert.deepEqual(resolveAppearances(raw, pull, data), actors);
  const observations = { buildKey, templates: { 20: { source: "addon", variants: 1, displayID: 11 } } };
  const observed = resolveAppearances(raw, pull, { ...data, observations });
  assert.deepEqual(observed.map(a => a.base?.displayID), [11, 11]);
  assert.equal(observed[0].base?.source, "addon");
  assert.equal(observed[0].base?.scale, 0.75);
  for (const mismatch of [{ scale: 1 }, { modelID: 12 }, { alpha: 0 }, { textures: [10] }]) {
    const changed = { ...creatures, displays: { 11: info, 12: { ...other, ...mismatch } } };
    const ambiguous = resolveAppearances(raw, pull, { ...data, creatures: changed });
    assert.ok(ambiguous.every(a => !a.base));
  }
});

test("Invisible Stalker displays retain identity but never request a body, even with opaque client alpha", () => {
  const raw = log();
  const model = { fileDataID: 124640, flags: 3, bounds: [1,1,1,-1,-1,-1], scale: 1 };
  const resolve = (fileDataID: number) => resolveAppearances(raw, readPull(raw), {
    ...options, creatures: { ...creatures, displays: {144508: info}, models: { 9: { ...model, fileDataID } } },
    references: { ...references, entries: { 20: [[144508, 1, fileDataID]] } },
  })[0].base;
  assert.equal(resolve(124640)?.displayID, 144508);
  assert.equal(resolve(124640)?.alpha, 0);
  assert.equal(resolve(125995)?.alpha, 255);
});

test("reject mismatched builds and leave ambiguous, incomplete or stale model joins unresolved", () => {
  const raw = log(), pull = readPull(raw);
  for (const mismatch of [
    { observations: { buildKey: "other", templates: {} } },
    { transforms: { ...transforms, buildKey: "other" } },
    { references: { ...references, version: "1.60.1.1" } },
    { references: { ...references, buildKey: "other" } },
  ]) assert.throws(() => resolveAppearances(raw, pull, { ...options, ...mismatch }), /build mismatch/);
  for (const variants of [[[10, 1, 123], [11, 1, 123]], [[10, 1, 456]], [[10, -1, 123]]]) {
    const data = { ...references, entries: { 20: variants } };
    assert.equal(resolveAppearances(raw, pull, { ...options, references: data })[0].base, null);
  }
  const broken = { ...creatures, extras: {} };
  assert.equal(resolveAppearances(raw, pull, { ...options, creatures: broken })[0].base, null);
});
