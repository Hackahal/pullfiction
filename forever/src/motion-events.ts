import type { readPull } from "./log.ts";

/** Pull-relative milliseconds. Equal endpoints denote a movement boundary, not a travel duration. */
export type MotionEvent = {
  start: number;
  end: number;
  kind: "speed" | "slow" | "root" | "stun" | "teleport" | "forced" | "charge";
  spell: number;
  multiplier?: number;
};

type Rule = Pick<MotionEvent, "kind" | "multiplier"> & { on: "aura" | "cast" | "target" | "impact" };
type Row = Record<string, unknown>;
const row = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown): value is number => Number.isSafeInteger(value);

function validRule(value: unknown): value is Rule {
  if (!row(value)) return false;
  const { on, kind, multiplier } = value;
  if (kind === "speed" || kind === "slow")
    return on === "aura" && typeof multiplier === "number" && Number.isFinite(multiplier) &&
      (kind === "speed" ? multiplier > 1 : multiplier > 0 && multiplier < 1);
  if (multiplier !== undefined) return false;
  if (on === "aura") return kind === "stun" || kind === "root" || kind === "forced";
  if (on === "cast") return kind === "teleport" || kind === "charge" || kind === "forced";
  return (on === "target" && kind === "teleport") || (on === "impact" && kind === "forced");
}

/**
 * Keep individual, unstacked aura modifiers. WCL exposes neither the server's final
 * speed nor the spline/launch vector for charge, fear or knockback.
 */
export function readMotionEvents(raw: unknown, pull: ReturnType<typeof readPull>, catalog: unknown,
  buildKey: string): Map<number, MotionEvent[]> {
  const results = new Map<number, MotionEvent[]>();
  for (const id of pull.players.keys()) results.set(id, []);
  if (catalog == null) return results;
  if (!row(catalog) || catalog.product !== "wowf" || !buildKey || catalog.buildKey !== buildKey || !row(catalog.spells))
    throw new Error("Motion catalog must match the Forever asset build");
  if (!row(raw) || !Array.isArray(raw.events)) throw new Error("Expected replay events");
  const spells = catalog.spells;
  const active = new Map<number, Map<string, number>>();
  function record(actor: unknown, source: unknown, instance: unknown, spell: unknown, t: number,
    action: Rule["on"] | "remove") {
    if (!integer(actor) || !integer(spell) || spell <= 0) return;
    const list = results.get(actor), rules = spells[spell];
    if (!list || !Array.isArray(rules)) return;
    let start = t;
    if (action === "aura" || action === "remove") {
      const key = [spell, integer(source) ? source : 0, integer(instance) && instance > 0 ? instance : 1].join("/");
      const pending = active.get(actor) ?? new Map<string, number>();
      if (action === "aura") {
        // A refresh confirms the aura is still active, never an additional stack.
        if (!pending.has(key)) pending.set(key, t);
        active.set(actor, pending);
        return;
      }
      start = pending.get(key) ?? t;
      pending.delete(key);
      if (start >= t) return;
    }
    for (const rule of rules) {
      if (!validRule(rule) || rule.on !== (action === "remove" ? "aura" : action)) continue;
      const { kind, multiplier } = rule;
      list.push({ start, end: t, spell, kind, ...(multiplier === undefined ? {} : { multiplier }) });
    }
  }

  const events = raw.events.filter((e): e is Row & { timestamp: number } =>
    row(e) && integer(e.timestamp) && e.timestamp >= pull.startTime && e.timestamp <= pull.startTime + pull.duration &&
    (e.fight == null || e.fight === pull.id) && !e.fake && !e.isFake && !e.isFeign);
  for (const e of events.sort((a, b) => a.timestamp - b.timestamp)) {
    const { sourceID, sourceInstance, targetID, type } = e;
    const t = e.timestamp - pull.startTime;
    const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
    if (type === "combatantinfo" && Array.isArray(e.auras)) {
      for (const aura of e.auras) if (row(aura))
        record(sourceID, aura.source, aura.sourceInstance, aura.ability, t, "aura");
    } else if (type === "death" || type === "instakill" || type === "resurrect") {
      if (integer(targetID)) active.delete(targetID);
    } else if (type === "applybuff" || type === "applydebuff" || type === "refreshbuff" || type === "refreshdebuff") {
      record(targetID, sourceID, sourceInstance, spell, t, "aura");
    } else if (type === "removebuff" || type === "removedebuff") {
      record(targetID, sourceID, sourceInstance, spell, t, "remove");
    } else if (type === "cast") {
      record(sourceID, sourceID, sourceInstance, spell, t, "cast");
      record(targetID, sourceID, sourceInstance, spell, t, "target");
    } else if (type === "damage" && typeof e.amount === "number" && e.amount > 0 && !e.tick) {
      record(targetID, sourceID, sourceInstance, spell, t, "impact");
    }
  }
  // Neither an isolated removal nor an unclosed application proves a duration.
  for (const [id, list] of results) {
    list.sort((a, b) => a.start - b.start || a.end - b.end || a.spell - b.spell || a.kind.localeCompare(b.kind));
    results.set(id, list.filter((e, i) => {
      const prev = list[i - 1];
      return !prev || e.start !== prev.start || e.end !== prev.end || e.spell !== prev.spell ||
        e.kind !== prev.kind || e.multiplier !== prev.multiplier;
    }));
  }
  return results;
}
