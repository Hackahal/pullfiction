import type { readPull } from "./log.ts";

type Gear = { slot: number; id: number; permanentEnchant?: number; temporaryEnchant?: number };
export type RosterEntry = {
  race: number | null;
  raceSource?: "report" | "spell" | "wcl";
  sex: 0 | 1 | null;
  sexSource?: "report" | "wcl";
  unknownRace: boolean;
  // Only for the preview. Never let a compatible default become race evidence.
  compatibleRaces?: number[];
  priorGearTime?: number;
  unknownSex: boolean;
  conflict: boolean;
  spells: number[];
  gear: Gear[];
};

const row = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 0xffffffff;

// A snapshot for this pull takes priority over a report-wide field or
// another fight. Conflicting fields at the same priority stay unresolved.
type Fact<T> = { priority:number; value:T|null };
function observe<T>(prior:Fact<T>|undefined, value:T, priority:number):Fact<T> {
  if (!prior || priority > prior.priority) return {priority,value};
  if (priority === prior.priority && value !== prior.value) prior.value=null;
  return prior;
}

function raceSignals(catalog: unknown, buildKey: string) {
  const signals = new Map<number, number>();
  if (catalog == null) return signals;
  if (!row(catalog) || catalog.product !== "wowf" || catalog.buildKey !== buildKey ||
      !/^[a-f0-9]{32}$/.test(buildKey) || !row(catalog.signals) || !row(catalog.races))
    throw Error("Expected a matching Forever race catalog");
  for (const [spell, signal] of Object.entries(catalog.signals)) {
    if (!id(Number(spell)) || String(Number(spell)) !== spell || !row(signal) ||
        !id(signal.race) || !Array.isArray(signal.mask) || signal.mask.length !== 2) continue;
    const race: unknown = catalog.races[signal.race];
    const bit: unknown = row(race) ? race.bit : null;
    if (typeof bit !== "number" || !Number.isInteger(bit) || bit < 0 || bit >= 64) continue;
    // PlayableRaceBit is a distinct index. It need not equal race ID minus one.
    const word = bit < 32 ? 0 : 1;
    if (signal.mask[word] === 2 ** (bit % 32) && signal.mask[1 - word] === 0)
      signals.set(Number(spell), signal.race);
  }
  return signals;
}

function equipment(slots: unknown[]) {
  const gear: Gear[] = [];
  for (let slot = 0; slot < Math.min(slots.length, 19); slot++) {
    const item = slots[slot];
    if (!row(item) || !id(item.id)) continue;
    const entry: Gear = { slot, id: item.id };
    if (id(item.permanentEnchant)) entry.permanentEnchant = item.permanentEnchant;
    if (id(item.temporaryEnchant)) entry.temporaryEnchant = item.temporaryEnchant;
    gear.push(entry);
  }
  return gear;
}

/** Source casts anywhere in this report can support race. If combatantinfo
 * is missing during trash, preserve the last known outfit as an estimate. */
export function readRoster(raw: unknown, pull: ReturnType<typeof readPull>,
  catalog: unknown, buildKey: string): Map<number, RosterEntry> {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Expected replay events");
  const signals = raceSignals(catalog, buildKey);
  const roster = new Map<number, RosterEntry>();
  const gearTime = new Map<number, number>();
  const factions = new Map<number,number | null>();
  function recordFaction(actor: unknown, value: unknown) {
    if (!id(actor) || !roster.has(actor) || (value!==0 && value!==1)) return;
    const prior = factions.get(actor);
    factions.set(actor, prior === undefined || prior === value ? value : null);
  }
  for (const key of pull.players.keys()) {
    roster.set(key, { race: null, sex: null, unknownRace: true, unknownSex: true,
      conflict: false, spells: [], gear: [] });
  }
  const known = row(catalog) && row(catalog.races) ? catalog.races : undefined;
  const raceFacts = new Map<number,Fact<number>>(), sexFacts = new Map<number,Fact<0|1>>();
  function identity(actor:unknown, fields:unknown, priority:number) {
    if (!id(actor) || !roster.has(actor) || !row(fields)) return;
    for (const race of [fields.raceID,fields.race]) {
      if (id(race) && (!known || row(known[race])))
        raceFacts.set(actor,observe(raceFacts.get(actor),race,priority));
    }
    // ChrModel.Sex is zero-based. Do not coerce strings, missing values or
    // the neutral texture selectors into a player body.
    for (const sex of [fields.sex,fields.gender]) if (sex===0 || sex===1)
      sexFacts.set(actor,observe<0|1>(sexFacts.get(actor),sex,priority));
  }
  if (Array.isArray(raw.actors)) for (const actor of raw.actors)
    if (row(actor) && actor.type==="Player") identity(actor.id,actor,1);
  const details = row(raw.playerDetails) && raw.playerDetails.data;
  if (row(details) && row(details.playerDetails)) for (const group of Object.values(details.playerDetails)) {
    if (!Array.isArray(group)) continue;
    for (const detail of group) if (row(detail)) {
      identity(detail.id,detail,1);
      identity(detail.id,detail.combatantInfo,1);
      if (row(detail.combatantInfo)) recordFaction(detail.id,detail.combatantInfo.factionID);
    }
  }
  const prior = new Map<number, {time:number; gear:Gear[]}>();
  const history = Array.isArray(raw.rosterEvents) ? raw.rosterEvents : raw.events;
  for (const e of history) {
    if (!row(e) || (e.type !== "cast" && e.type !== "combatantinfo") ||
        !id(e.sourceID) || e.fake || e.isFake || typeof e.timestamp !== "number" ||
        !Number.isSafeInteger(e.timestamp)) continue;
    const player = roster.get(e.sourceID);
    if (!player) continue;
    if (e.type === "combatantinfo") {
      const current = (e.fight == null || e.fight === pull.id) && e.timestamp >= pull.startTime &&
        e.timestamp <= pull.startTime + pull.duration;
      identity(e.sourceID,e,current ? 2 : 0);
      recordFaction(e.sourceID,e.faction);
      if (e.timestamp < pull.startTime && Array.isArray(e.gear) &&
          e.timestamp > (prior.get(e.sourceID)?.time ?? -Infinity))
        prior.set(e.sourceID, {time:e.timestamp,gear:equipment(e.gear)});
      if (!current || !Array.isArray(e.gear) ||
          e.timestamp >= (gearTime.get(e.sourceID) ?? Infinity)) continue;
      player.gear = equipment(e.gear);
      gearTime.set(e.sourceID, e.timestamp);
      continue;
    }
    const spell = e.abilityGameID ?? (row(e.ability) ? e.ability.guid : null);
    if (!id(spell)) continue;
    const race = signals.get(spell);
    if (race === undefined || player.spells.includes(spell)) continue;
    player.spells.push(spell);
    raceFacts.set(e.sourceID,observe(raceFacts.get(e.sourceID),race,-1));
  }
  // Cached WCL character profiles may postdate the raid. Check the build's
  // playable combinations and keep each fact below all in-report evidence.
  if (Array.isArray(raw.actors)) for (const actor of raw.actors) {
    if (!row(actor) || actor.type!=="Player" || !id(actor.id) || !roster.has(actor.id) ||
        typeof actor.subType!=="string" || !actor.subType || !row(actor.profile) ||
        actor.profile.source!=="wcl") continue;
    const {raceID,sex}=actor.profile;
    if (raceID!==undefined) {
      const race = id(raceID) && known?.[raceID], faction = factions.get(actor.id);
      if (!row(race) || !Array.isArray(race.classes) || !race.classes.includes(actor.subType.toUpperCase()) ||
          faction==null || race.faction!==faction) continue;
    }
    identity(actor.id,{raceID,sex},-2);
  }
  for (const [actor,player] of roster) {
    const race = raceFacts.get(actor), sex = sexFacts.get(actor);
    player.race = race?.value ?? null;
    player.conflict = race?.value === null;
    if (race && player.race) player.raceSource = race.priority>=0 ? "report" : race.priority===-1 ? "spell" : "wcl";
    player.sex = sex?.value ?? null;
    if (sex && player.sex!==null) player.sexSource = sex.priority>=0 ? "report" : "wcl";
    player.unknownRace = player.race === null;
    player.unknownSex = player.sex === null;
  }
  for (const [actor,last] of prior) if (!gearTime.has(actor)) {
    const player = roster.get(actor)!;
    player.gear = last.gear;
    player.priorGearTime = last.time;
  }
  if (row(catalog) && row(catalog.races) && Array.isArray(raw.actors)) {
    const races = Object.entries(catalog.races);
    for (const actor of raw.actors) {
      if (!row(actor) || actor.type !== "Player" || !id(actor.id) || typeof actor.subType !== "string") continue;
      const player = roster.get(actor.id), faction = factions.get(actor.id);
      if (!player || player.race || faction == null) continue;
      const token = actor.subType.toUpperCase();
      const allowed = races.filter(([key, r]) => id(Number(key)) && row(r) && r.faction === faction &&
        Array.isArray(r.classes) && r.classes.includes(token)).map(([key]) => Number(key));
      // Use the same race on every pull, independent of pack row order or
      // random choices. The renderer can skip an unavailable body recipe.
      if (allowed.length) player.compatibleRaces = allowed.sort((a,b) => a-b);
    }
  }
  return roster;
}
