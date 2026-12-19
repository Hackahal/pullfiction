import type { readPull } from "./log.ts";

type Pull = ReturnType<typeof readPull>;
type Row = Record<string, unknown>;
type Inputs = { creatures: unknown; references: unknown; observations?: unknown; transforms?: unknown;
  characters?: unknown; details?: unknown };
export type Equipment = {
  displayID: number; fileDataID: number; objectTexture: number; attachment: number;
  weapon?: "melee" | "ranged";
};
export type Display = {
  entry: number; displayID: number; modelID: number; fileDataID: number;
  textures: number[]; extraDisplayID: number; bakeFileDataID: number; alpha: number; scale: number;
  source: "catalog" | "wdb" | "hotfix" | "addon" | "replay" | "estimate";
  classicFileDataID?: number; hairFileDataID?: number; equipment?: Equipment[];
  geosets?: Record<number, number>;
  atlasKeys?: Record<number, string>; objectTexture?: number;
  fallbackRace?: number;
  priorGearTime?: number;
  summonSpell?: number;
};
type Form = { start: number; end: number; spell: number; entry: number; display: Display | null };
export type ActorTint = { start:number; end:number; rgb:number };
export type Appearance = { id: number; instance: number; entry: number; base: Display | null; forms: Form[];
  tints?:ActorTint[] };

const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const uint = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
const id = (v: unknown): v is number => uint(v) && v > 0;
const scale = (v: unknown): v is number => typeof v === "number" && v > 0 && v <= 100;
const field = (table: unknown, key: number) => row(table) ? table[key] : undefined;
const template = (v: unknown): v is Row =>
  row(v) && v.variants === 1 && id(v.displayID) &&
  (v.source === "addon" || ((v.source === "hotfix" || v.source === "wdb") && scale(v.scale)));

// creature/invisiblestalker/invisiblestalker.m2. The client assigns this file
// to several different model records, all with opaque display alpha. Empty
// bounds alone are insufficient evidence (spell emitters also use them).
const invisibleModels = new Set([124640, 124639]); // Invisible Stalker and zero-vertex Invisible Man.

function resolver(options: Inputs, overrides: unknown) {
  const { creatures, references, observations, transforms } = options;
  if (!row(creatures) || !row(creatures.source) || creatures.source.product !== "wowf" ||
      typeof creatures.source.buildKey !== "string" || !/^[a-f0-9]{32}$/.test(creatures.source.buildKey) ||
      !row(creatures.displays) || !row(creatures.models)) throw Error("Invalid Forever creature catalog");
  const { buildKey, version } = creatures.source;
  const { characters, details } = options;
  if (characters !== undefined && (!row(characters) || !row(characters.source) ||
      characters.source.buildKey !== buildKey || !row(characters.coverage) ||
      characters.coverage.bodyStyle !== "classic" || !Array.isArray(characters.bodies)))
    throw Error("Classic character catalog mismatch");
  if (details !== undefined && (!row(details) || details.buildKey !== buildKey ||
      details.product !== "wowf" || !row(details.extras))) throw Error("NPC detail build mismatch");
  if (!row(references) || !row(references.entries) || references.buildKey !== buildKey ||
      typeof version !== "string" || references.version !== version) throw Error("NPC reference build mismatch");
  function matching(input: unknown): Row {
    if (input === undefined) return {};
    if (!row(input) || input.buildKey !== buildKey || !row(input.templates))
      throw Error("Template build mismatch");
    return input;
  }
  const local = matching(observations);
  const { displays, models, extras } = creatures;
  const { entries } = references;
  const supplied = matching(transforms);
  const spells = creatures.transformTemplates ?? supplied.templates;
  const patches = new Set<number>();
  for (const [key, item] of Object.entries(row(local.templates) ? local.templates : {}))
    if (/^[1-9]\d*$/.test(key) && template(item) && id(item.displayID)) patches.add(item.displayID);

  function displayInfo(displayID: number) {
    const patch = patches.has(displayID) ? field(local.displayPatches, displayID) : undefined;
    return patch ?? field(displays, displayID);
  }

  // Equal-weight references can describe a single rig with several skins.
  // Only estimate the texture when every candidate agrees on the body.
  function skins(variants: unknown[]): variants is [number, number, number][] {
    const ref = variants[0];
    if (variants.length < 2 || variants.length > 64 || !Array.isArray(ref)) return false;
    const ids = new Set<number>();
    let first: Row | undefined;
    for (const v of variants) {
      if (!Array.isArray(v) || v.length !== 3 || !id(v[0]) || ids.has(v[0]) ||
          !scale(v[1]) || !id(v[2]) || v[1] !== ref[1] || v[2] !== ref[2]) return false;
      ids.add(v[0]);
      const info = displayInfo(v[0]);
      if (!row(info) || !Array.isArray(info.textures) || info.textures.length !== 4 ||
          !info.textures.every(uint)) return false;
      first ??= info;
      if (info.modelID !== first.modelID || info.scale !== first.scale ||
          info.alpha !== first.alpha || info.extraDisplayID !== first.extraDisplayID ||
          info.flags !== first.flags || info.particleColorID !== first.particleColorID) return false;
    }
    return true;
  }

  function display(entry: number, actor: number, instance: number): Display | null {
    const observed = field(local.templates, entry);
    const variants = field(entries, entry);
    const reference = Array.isArray(variants) && variants.length === 1 && Array.isArray(variants[0]) && variants[0].length === 3
      ? variants[0] : undefined;
    const pin = field(overrides, entry);
    let displayID: unknown, multiplier: unknown, expected: unknown;
    let source: Display["source"];
    if (row(pin) && id(pin.displayID)) {
      displayID = pin.displayID; multiplier = 1; source = "replay";
    } else if (template(observed) &&
        (observed.source === "hotfix" || observed.source === "wdb")) {
      displayID = observed.displayID; multiplier = observed.scale; source = observed.source;
    } else if (reference) {
      [displayID, multiplier, expected] = reference;
      if (!id(expected)) return null;
      source = "catalog";
    } else if (Array.isArray(variants) && skins(variants)) {
      const known = template(observed) && observed.source === "addon"
        ? variants.find(v => v[0] === observed.displayID) : undefined;
      [displayID, multiplier, expected] = known ?? variants[(actor + instance - 1) % variants.length];
      source = known ? "addon" : "estimate";
    } else if (template(observed) && observed.source === "addon" && !variants) {
      displayID = observed.displayID; multiplier = 1; source = "addon";
    } else return null; // No per-spawn evidence to distinguish multiple skins.
    if (!id(displayID) || !scale(multiplier)) return null;
    const info = displayInfo(displayID);
    if (!row(info) || !id(info.modelID) || !scale(info.scale) || !uint(info.alpha) || info.alpha > 255 ||
        !Array.isArray(info.textures) || info.textures.length !== 4 || !info.textures.every(uint) ||
        !uint(info.extraDisplayID)) return null;
    const model = field(models, info.modelID);
    if (!row(model) || !id(model.fileDataID) || !scale(model.scale) ||
        (expected !== undefined && model.fileDataID !== expected)) return null;
    const extra = field(extras, info.extraDisplayID);
    const bake = !info.extraDisplayID ? 0 : row(extra) ? extra.bakeFileDataID : undefined;
    if (!uint(bake)) return null;
    // Exported replay scales already include both intrinsic factors.
    const final = row(pin) && scale(pin.scale) ? pin.scale : undefined;
    const result: Display = { entry, displayID, modelID: info.modelID, fileDataID: model.fileDataID,
      textures: [...info.textures], extraDisplayID: info.extraDisplayID, bakeFileDataID: bake,
      alpha: invisibleModels.has(model.fileDataID) ? 0 : info.alpha, scale: final ?? multiplier * info.scale * model.scale,
      source: final === undefined ? source : "replay" };
    if (bake && row(extra) && row(characters) && Array.isArray(characters.bodies)) {
      // The pack's bakeFileDataID is the classic atlas. The original model
      // may have HD UVs. Keep that identity for provenance and use the body
      // selected by the classic catalog through its CreatureDisplayInfo row.
      const body = characters.bodies.find(b => b.race === extra.race && b.sex === extra.sex);
      const classic = row(body) && id(body.displayId) && field(displays, body.displayId);
      const rig = row(classic) && id(classic.modelID) && field(models, classic.modelID);
      if (!row(rig) || !id(rig.fileDataID)) return null;
      result.classicFileDataID = rig.fileDataID;
      const record = row(details) && field(details.extras, info.extraDisplayID);
      if (row(record)) {
        if (record.race !== extra.race || record.sex !== extra.sex || record.bake !== bake)
          throw Error("NPC customization disagrees with display extra");
        const look = record.classic;
        if (row(look) && look.fileDataID === rig.fileDataID) {
          if (id(look.hairFileDataID)) result.hairFileDataID = look.hairFileDataID;
          if (row(look.geosets)) result.geosets = Object.fromEntries(
            Object.entries(look.geosets).filter(([, v]) => uint(v))) as Record<number, number>;
        }
        if (Array.isArray(record.attachments)) result.equipment = record.attachments.flatMap(part => {
          if (!row(part) || !id(part.displayID) || !id(part.fileDataID) || !uint(part.textureFileDataID)) return [];
          const attachment = part.slot === 0 ? 11 : part.slot === 1 ?
            (part.index === 0 ? 6 : part.index === 1 ? 5 : undefined) : undefined;
          return attachment ? [{ displayID: part.displayID, fileDataID: part.fileDataID,
            objectTexture: part.textureFileDataID, attachment }] : [];
        });
      }
    }
    return result;
  }
  return { display, spells, petTemplates: supplied.petTemplates };
}

/** Resolve only positioned creatures. Intervals use pull-relative milliseconds [start, end). */
export function resolveAppearances(raw: unknown, pull: Pull, options: Inputs): Appearance[] {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Missing replay events");
  const { display, spells, petTemplates } = resolver(options, raw.models);
  const subjects = new Map<string, Appearance>();
  for (const { id, instance, entry, type, track } of pull.units) {
    if (type !== "Player" && entry > 0 && track.samples.length)
      subjects.set(id + ":" + instance, { id, instance, entry, base: display(entry, id, instance), forms: [] });
  }

  // WCL can identify a persistent pet by a character-specific number instead
  // of a creature template. A report-wide owner/actor/instance match can
  // recover its body, without copying any movement or auras across pulls.
  if (row(petTemplates)) {
    const pending = new Map(pull.units.filter(u => u.type === "Pet" && u.petOwner)
      .map(u => [u.id + ":" + u.instance, u.petOwner]));
    const resolved = new Map<string, {template: number; spell: number} | null>();
    for (const e of Array.isArray(raw.rosterEvents) ? raw.rosterEvents : raw.events) {
      if (!row(e) || e.type !== "summon" || e.fake || e.isFake || !id(e.targetID) || !id(e.sourceID)) continue;
      const key = e.targetID + ":" + (id(e.targetInstance) ? e.targetInstance : 1);
      if (pending.get(key) !== e.sourceID) continue;
      const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
      const template = id(spell) && field(petTemplates, spell), prior = resolved.get(key);
      if (!id(spell) || !id(template) || prior === null || (prior && prior.template !== template))
        resolved.set(key, null);
      else resolved.set(key, {template, spell});
    }
    for (const [k, match] of resolved) {
      const pet = subjects.get(k);
      if (!pet || pet.base || !match) continue;
      const body = display(match.template, pet.id, pet.instance);
      if (body) pet.base = { ...body, summonSpell: match.spell };
    }
  }

  type Change = { at: number; subject: Appearance } &
    ({ reset: true } | { reset: false; spell: number; entry: number; remove: boolean });
  const changes: Change[] = [];
  for (const e of raw.events) {
    if (!row(e) || !id(e.targetID) || typeof e.timestamp !== "number" || !Number.isSafeInteger(e.timestamp) ||
        (e.fight != null && e.fight !== pull.id)) continue;
    const at = e.timestamp - pull.startTime;
    if (at < 0 || at > pull.duration) continue;
    const reset = e.type === "summon" || e.type === "resurrect";
    const remove = e.type === "removebuff" || e.type === "removedebuff";
    if (!reset && !remove && e.type !== "applybuff" && e.type !== "applydebuff" &&
        e.type !== "refreshbuff" && e.type !== "refreshdebuff") continue;
    const subject = subjects.get(e.targetID + ":" + (id(e.targetInstance) ? e.targetInstance : 1));
    if (!subject || subject.base?.source === "replay") continue;
    if (reset) {
      changes.push({ at, subject, reset });
      continue;
    }
    const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
    if (!id(spell)) continue;
    const entry = field(spells, spell);
    if (id(entry)) changes.push({ at, subject, spell, entry, remove, reset });
  }
  // The most recently applied active aura wins. Refreshing a lower layer
  // doesn't move it above a newer form. A new spawn starts with no auras.
  const active = new Map<Appearance, Map<number, number>>();
  for (const change of changes.sort((a, b) => a.at - b.at)) {
    const { at, subject } = change;
    const auras = active.get(subject) ?? new Map<number, number>();
    active.set(subject, auras);
    if (change.reset) auras.clear();
    else if (change.remove) auras.delete(change.spell);
    else auras.set(change.spell, change.entry);
    const next = Array.from(auras).at(-1);
    const previous = subject.forms.at(-1);
    if (previous?.end === pull.duration) {
      if (previous.spell === next?.[0]) continue;
      previous.end = at;
      if (previous.start === at) subject.forms.pop();
    }
    if (next && at < pull.duration) subject.forms.push({ start: at, end: pull.duration, spell: next[0],
      entry: next[1], display: display(next[1], subject.id, subject.instance) });
  }
  return [...subjects.values()];
}

export function displayAt(appearance: Appearance, t: number): Display | null {
  const form = appearance.forms.find(f => f.start <= t && t < f.end);
  return form ? form.display : appearance.base;
}
