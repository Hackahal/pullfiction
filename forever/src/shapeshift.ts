import type { Appearance, Display } from "./appearance.ts";
import type { readPull } from "./log.ts";

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const uint = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
const id = (v: unknown): v is number => uint(v) && v > 0;
const scale = (v: unknown): v is number => typeof v === "number" && v > 0 && v <= 100;

export type Shapeshift = Appearance["forms"][number] & {
  formID: number;
  evidence: "application" | "refresh" | "snapshot" | "openingRemoval";
};

// SpellShapeshiftForm names a display directly, without a creature template.
// The log lacks the server's live display and the player's cosmetic choices.
function body(displayID: number, displays: Row, models: Row): Display | null {
  const info = displays[displayID];
  if (!row(info) || !id(info.modelID) || !scale(info.scale) || !uint(info.alpha) || info.alpha > 255 ||
      info.extraDisplayID !== 0 || !Array.isArray(info.textures) || info.textures.length !== 4 ||
      !info.textures.every(uint)) return null;
  const model = models[info.modelID];
  if (!row(model) || !id(model.fileDataID) || !scale(model.scale)) return null;
  return { entry: 0, displayID, modelID: info.modelID, fileDataID: model.fileDataID,
    textures: [...info.textures], scale: info.scale * model.scale, alpha: info.alpha,
    extraDisplayID: 0, bakeFileDataID: 0, source: "estimate" };
}

/** Mutually exclusive visual forms, in pull-relative [start,end) milliseconds. */
export function readShapeshifts(raw: unknown, pull: ReturnType<typeof readPull>, catalog: unknown,
  creatures: unknown): Map<number, Shapeshift[]> {
  const result = new Map<number, Shapeshift[]>();
  if (catalog == null) return result;
  if (!row(catalog) || catalog.product !== "wowf" || !row(catalog.spells) || !row(catalog.forms) ||
      !row(creatures) || !row(creatures.source) || creatures.source.product !== "wowf" ||
      typeof catalog.buildKey !== "string" || !/^[a-f0-9]{32}$/.test(catalog.buildKey) ||
      catalog.buildKey !== creatures.source.buildKey || catalog.version !== creatures.source.version ||
      !row(creatures.displays) || !row(creatures.models)) throw Error("Shapeshift catalog build mismatch");
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Expected replay events");
  const { spells, forms } = catalog, { displays, models } = creatures;
  const active = new Map<number, Shapeshift>();
  const seen = new Set<number>();
  let opening = false;
  function close(actor: number, t: number) {
    const form = active.get(actor);
    if (!form) return;
    form.end = t;
    if (form.start === t) result.get(actor)!.pop();
    active.delete(actor);
  }
  function change(actor: unknown, spell: unknown, t: number, evidence: Shapeshift["evidence"] | "remove") {
    if (!id(actor) || !pull.players.has(actor) || !id(spell)) return;
    const formID = spells[spell];
    if (!id(formID)) return;
    const displayID = forms[formID];
    if (!id(displayID)) return;
    const current = active.get(actor);
    const first = !seen.has(actor);
    seen.add(actor);
    if (evidence === "remove") {
      if (current?.spell === spell) close(actor, t);
      // A pre-pull form may first appear when cancelled. Never backfill past a
      // death, a different form or a partial encounter with no opening event.
      if (!first || !opening || !t) return;
      evidence = "openingRemoval";
    } else {
      if (current?.spell === spell) return;
      close(actor, t);
      if (t >= pull.duration) return;
    }
    const inferred = evidence === "openingRemoval";
    const window: Shapeshift = { start: inferred ? 0 : t, end: inferred ? t : pull.duration,
      spell, entry: 0, formID, evidence, display: body(displayID, displays, models) };
    const list = result.get(actor) ?? [];
    list.push(window);
    result.set(actor, list);
    if (!inferred) active.set(actor, window);
  }

  const events = raw.events.filter((e): e is Row & {timestamp: number} => row(e) &&
    typeof e.timestamp === "number" && Number.isSafeInteger(e.timestamp) &&
    e.timestamp >= pull.startTime && e.timestamp <= pull.startTime + pull.duration &&
    (e.fight == null || e.fight === pull.id) && !e.fake && !e.isFake && !e.isFeign);
  for (const e of events.sort((a,b) => a.timestamp - b.timestamp)) {
    const t = e.timestamp - pull.startTime;
    const { type, targetID } = e;
    if (type === "encounterstart" && t === 0) opening = true;
    if (type === "combatantinfo" && Array.isArray(e.auras)) {
      for (const aura of e.auras) if (row(aura)) change(e.sourceID, aura.ability, t, "snapshot");
    } else if (type === "death" || type === "instakill" || type === "resurrect") {
      if (id(targetID)) {
        close(targetID, t);
        seen.add(targetID);
      }
    } else {
      const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
      if (type === "applybuff" || type === "applydebuff") change(targetID, spell, t, "application");
      if (type === "refreshbuff" || type === "refreshdebuff") change(targetID, spell, t, "refresh");
      if (type === "removebuff" || type === "removedebuff") change(targetID, spell, t, "remove");
    }
  }
  return result;
}
