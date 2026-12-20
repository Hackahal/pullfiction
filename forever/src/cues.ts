import { casterClock, casterWindow, type CasterClock } from "./caster-clock.ts";
import type { readPull } from "./log.ts";
import { usesArrows } from "./arrow.ts";
import { readRoster } from "./roster.ts";

type Row = Record<string, unknown>;
type Sequence = { id: number; duration: number; variation: number };
export type Cue = {
  id: number; instance: number; t: number; spell: number;
  kind: "melee" | "begin" | "cast" | "interrupt" | "stop";
  animations: number[]; initial?: number[]; ranged?: true; estimated: boolean; end?: number; clock?: CasterClock;
};
const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const lookup = (table: unknown, key: unknown) => row(table) && id(key) ? table[key] : undefined;

function chain(catalog: Row, first: number) {
  const result: number[] = [];
  let next: unknown = first;
  while (id(next) && !result.includes(next)) {
    result.push(next);
    next = lookup(catalog.animationFallbacks, next);
  }
  return result;
}

type Clips = Pick<Cue, "animations" | "initial" | "ranged" | "clock">;
// Use only unambiguous default caster animations. A missile, impact, target
// effect or conditional kit cannot tell us which pose the caster used.
function spellAnimations(catalog: Row, spell: number, begin: boolean, npc: boolean, weapon?: number): Clips {
  const info = lookup(catalog.spells, spell);
  if (!row(info) || !Array.isArray(info.visuals)) return { animations: [] };
  const candidates = new Map<string, Clips>();
  let stages = 0, timed: Clips | undefined;
  function collect(key: unknown) {
    const visual = lookup(catalog.visuals, key);
    if (!row(visual) || !Array.isArray(visual.events)) return;
    for (const event of visual.events) {
      if (!row(event) || event.target !== "Caster" || !id(event.kit) ||
          event.start !== (begin ? "Precast Start" : "Cast")) continue;
      stages++;
      if (event.delay) continue;
      const kit = lookup(catalog.kits, event.kit);
      if (!row(kit) || !Array.isArray(kit.animations)) continue;
      const only = kit.animations[0];
      if (npc && begin && kit.animations.length === 1 && row(only) && only.AnimKitID)
        timed = casterClock(catalog.referenceDefinitions, event, only);
      for (const a of kit.animations) {
        if (!row(a) || a.AnimKitID) continue;
        const initial = id(a.InitialAnimID) ? a.InitialAnimID : 0;
        const loop = id(a.LoopAnimID) ? a.LoopAnimID : 0;
        if (initial || loop) candidates.set(initial + ":" + loop, {
          animations: chain(catalog, loop), ...(initial && { initial: chain(catalog, initial) }),
        });
      }
    }
  }
  for (const ref of info.visuals) {
    if (row(ref) && ref.difficulty === 0 && Array.isArray(ref.conditions) && !ref.conditions.some(Boolean))
      collect(ref.id);
  }
  // Benilla resolve_stages: an equipped ranged visual fills only absent
  // stages. An unsupported or delayed caster kit is still an authored stage.
  const attributes = Array.isArray(info.attributes) ? info.attributes : [];
  const rangedSlot = attributes[0] & 2;
  if (!stages && weapon && rangedSlot) collect(weapon);
  if (stages === 1 && timed) return timed;
  const action: Clips = candidates.size === 1 ? candidates.values().next().value! : { animations: [] };
  // Benilla's START also draws for auto-repeat. GO redraws only when the
  // spell uses the ranged slot. This stance survives the release clip.
  if (weapon && (rangedSlot || (begin && (attributes[2] & 0x20)))) action.ranged = true;
  return action;
}

export function rangedVisuals(raw: Row, pull: ReturnType<typeof readPull>, spells: unknown, items: unknown, arrows?: Set<number>) {
  const result = new Map<number, number>();
  if (items === undefined) return result;
  if (!row(spells) || !row(spells.source) || !row(items) || !row(items.source) ||
      items.source.product !== "wowf" || typeof items.source.buildKey !== "string" ||
      items.source.buildKey !== spells.source.buildKey || !row(items.items) || !row(items.displays))
    throw Error("Expected matching Forever item and spell catalogs");
  for (const [actor, player] of readRoster(raw, pull, undefined, items.source.buildKey)) {
    const weapon = player.gear.find(g => g.slot === 17)?.id;
    if (!weapon) continue;
    const item = lookup(items.items, weapon);
    if (!row(item) || item.class !== 2 || !id(item.inventory) || ![15, 25, 26].includes(item.inventory)) continue;
    const display = lookup(items.displays, item.display);
    if (!row(display) || !id(display.rangedVisual)) continue;
    result.set(actor, display.rangedVisual);
    if (arrows && usesArrows(items, weapon, item, display.rangedVisual)) arrows.add(actor);
  }
  return result;
}

/** Event times are recorded. Starting a swing at the damage timestamp and
 * starting a one-shot at cast success are estimates, not measured windups. */
export function readCues(raw: unknown, pull: ReturnType<typeof readPull>, spells?: unknown, items?: unknown): Cue[] {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Missing replay events");
  if (spells !== undefined && (!row(spells) || !row(spells.source) || spells.source.product !== "wowf"))
    throw Error("Expected a Forever spell catalog");
  const units = new Map(pull.units.map(u => [u.id + ":" + u.instance, u.type]));
  const ranged = rangedVisuals(raw, pull, spells, items);
  const clips = new Map<string, Clips>();
  const cues: Cue[] = [];
  for (const e of raw.events) {
    if (!row(e) || typeof e.timestamp !== "number" || !Number.isSafeInteger(e.timestamp) ||
        (e.fight != null && e.fight !== pull.id)) continue;
    const t = e.timestamp - pull.startTime;
    if (t < 0 || t > pull.duration) continue;
    const ability = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
    let kind: Cue["kind"];
    if (e.type === "damage" && ability === 1) kind = "melee";
    else if ((e.type === "begincast" || e.type === "cast") && id(ability) && ability !== 1)
      kind = e.type === "cast" ? "cast" : "begin";
    else if (e.type === "interrupt") kind = "interrupt";
    else if (e.type === "summon" || e.type === "resurrect" ||
        ((e.type === "death" || e.type === "instakill") && !e.fake && !e.isFake && !e.isFeign && e.feign!==true)) kind = "stop";
    else continue;
    const target = kind === "interrupt" || kind === "stop";
    const actor = target ? e.targetID : e.sourceID;
    if (!id(actor)) continue;
    const number = target ? e.targetInstance : e.sourceInstance;
    const instance = !pull.players.has(actor) && id(number) ? number : 1;
    const type = units.get(actor + ":" + instance);
    if (!type) continue;
    const extra = e.extraAbilityGameID ?? (row(e.extraAbility) ? e.extraAbility.guid : undefined);
    const spell = target ? (kind === "interrupt" && id(extra) ? extra : 0) : Number(ability);
    let action: Clips = { animations: kind === "melee" ? [16] : [] };
    if (kind === "begin" || kind === "cast") {
      const weapon = ranged.get(actor);
      const key = type + kind + spell + ":" + (weapon ?? 0);
      const begin = kind === "begin";
      action = clips.get(key) ?? (row(spells) ? spellAnimations(spells, spell, begin, type === "NPC", weapon)
        : { animations: begin ? [51, 52, 31] : [53, 54, 33] });
      clips.set(key, action);
    }
    const cue: Cue = { id: actor, instance, t, kind, spell, ...action, estimated: !target };
    if (kind === "begin" && row(spells)) {
      const info = lookup(spells.spells, spell);
      if (row(info) && id(info.castMs)) cue.end = t + info.castMs;
    }
    cues.push(cue);
  }

  const pending = new Map<string, Cue>();
  cues.sort((a, b) => a.t - b.t);
  for (const cue of cues) {
    const key = cue.id + ":" + cue.instance;
    const begin = pending.get(key);
    const matched = (cue.kind === "cast" || cue.kind === "interrupt") && cue.spell === begin?.spell;
    if (begin && (matched || cue.kind === "begin" || cue.kind === "stop" ||
        (cue.kind === "interrupt" && !cue.spell))) {
      // Another begin bounds a canceled cast, but doesn't prove it lasted
      // the entire gap. Keep the authored cast time or just one clip.
      if (matched || cue.kind === "interrupt") {
        begin.end = cue.t;
        begin.estimated = !spells;
      } else if (begin.end !== undefined) begin.end = Math.min(begin.end, cue.t);
      pending.delete(key);
    }
    if (cue.kind === "begin") pending.set(key, cue);
  }
  return cues;
}

function sequence(ids: readonly number[], sequences: readonly Sequence[]) {
  for (const id of ids) {
    const clip = sequences.find(s => s.id === id && s.variation === 0 && s.duration > 0);
    if (clip) return clip;
  }
}

const silent = (cue: Cue) => cue.kind === "cast" && !cue.animations.length && !cue.initial;

/** Latest resolved phase for one actor, including its held final frame during release. */
export function animationWindow(cues: readonly Cue[], t: number, sequences: readonly Sequence[]):
    { id: number; elapsed: number; start: number; end: number; ranged?: true } | undefined {
  let lo = 0, hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo - 1; i >= 0; i--) {
    const cue = cues[i];
    if (cue.kind === "stop") return;
    if (silent(cue)) continue;
    while (lo < cues.length && silent(cues[lo])) lo++;
    const next = cues[lo]?.t ?? Infinity;
    const limit = Math.min(next, cue.end ?? Infinity);
    const initial = cue.initial && sequence(cue.initial, sequences);
    if (cue.clock) {
      // A one-shot can recover through a silent success. Interrupts,
      // life changes and the next action still bound its playback.
      const through = cue.clock.oneShot && !cue.estimated ? next : limit;
      const frame = initial && casterWindow(cue.clock, initial, cue.t, through, t);
      if (frame) return frame;
      lo = i;
      continue;
    }
    const loop = sequence(cue.animations, sequences);
    const hold = cue.t + (initial?.duration ?? 0);
    const loading = initial && (!loop || t < hold || hold >= limit);
    const clip = loading ? initial : loop;
    // Interrupts and unavailable clips stop the previous animation. Keep
    // that outgoing pose for its release, just like a natural completion.
    // A death or summon above always ends the pose history instead.
    if (cue.kind === "interrupt" || !clip) {
      lo = i;
      continue;
    }
    const start = loading ? cue.t : hold;
    const end = Math.min(limit, cue.end ?? start + clip.duration,
      loading ? hold : Infinity);
    if (end <= start) return;
    // Sample just inside the last frame so the looping M2 reader does not
    // wrap back to the first pose during an outgoing blend.
    const elapsed = ((t < end ? t : end - 0.001) - start) % clip.duration;
    return { id: clip.id, elapsed, start, end, ...(cue.ranged && { ranged: cue.ranged }) };
  }
}

export function animationAt(cues: readonly Cue[], t: number, sequences: readonly Sequence[]) {
  const frame = animationWindow(cues, t, sequences);
  if (frame && t < frame.end) return { id: frame.id, elapsed: frame.elapsed };
}
