import { wrap, type Sample, type Track } from "./track.ts";
import { deathWindows, type LifeEvent, type Death } from "./life.ts";

type Row = Record<string, unknown>;
type Observations = { samples: Sample[]; breaks: Set<number>; maps: [number, number][]; life:LifeEvent[] };
export type Unit = { id: number; instance: number; entry: number; type: "Player" | "NPC" | "Pet"; petOwner?: number;
  role: string; track: Track; deaths?:Death[];
  /** Indices i where samples i and i+1 share a confirmed totem placement. */
  totemHolds?:number[] };
const row = (value: unknown): value is Row =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown): value is number => Number.isSafeInteger(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

// Coverage is relative to the exported run. A history-only segment cannot establish movement.
function covered(ranges: unknown, from: number, to: number) {
  if (!Array.isArray(ranges)) return false;
  const spans = ranges.filter(r => Array.isArray(r) && integer(r[0]) && integer(r[1]) && r[0] <= r[1]);
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    if (start > from) break;
    if (end >= to) return true;
    from = Math.max(from, end);
  }
  return false;
}

function observe(track: Observations | undefined, t: number, resource: unknown) {
  if (!track || !row(resource)) return;
  const { x, y, facing, mapID } = resource;
  if (!finite(x) || !finite(y) || (x === 0 && y === 0)) return;
  // Both positions and angles use hundredths. Rotate the log axes into world XY.
  track.samples.push({
    t, x: y / 100, y: x === 0 ? 0 : -x / 100,
    facing: finite(facing) ? wrap(-facing / 100 - Math.PI / 2) : null,
  });
  if (integer(mapID) && mapID > 0) track.maps.push([t, mapID]);
}

/** Read one pull, retaining observed positions separately for each actor and instance. */
export function readPull(raw: unknown, fightID?: number) {
  if (!row(raw) || !row(raw.fight) || !Array.isArray(raw.actors) || !Array.isArray(raw.events))
    throw new Error("Expected a replay export with fight, actors and events");
  const version = row(raw.report) ? raw.report.gameVersion : undefined;
  if ((raw.gameVersion ?? version) !== "forever" || (version !== undefined && version !== "forever"))
    throw new Error("Expected a Forever replay");
  const run = raw.fight;
  const chapters = Array.isArray(run.chapters) && run.chapters.length ? run.chapters : [run];
  const choices = chapters.filter(c => row(c) && (fightID === undefined || c.id === fightID));
  if (!choices.length) throw new Error("Fight not found in export");
  if (choices.length !== 1) throw new Error("Select a unique fight ID for this run");
  const fight: Row = choices[0];
  const { id, startTime, endTime } = fight;
  if (!integer(id) || id <= 0 || !integer(startTime) || !integer(endTime) || endTime < startTime)
    throw new Error("Invalid fight ID or time range");
  if (raw.stream != null && (!row(raw.stream) || !integer(run.startTime) ||
      !covered(raw.stream.full, startTime - run.startTime, endTime - run.startTime)))
    throw new Error("Partial replay coverage for this fight");

  const players = new Map<number, Track>();
  const actors = new Map<number, Omit<Unit, "track" | "instance">>();
  for (const actor of raw.actors) {
    if (!row(actor) || !integer(actor.id) || actor.id <= 0 ||
        (actor.type !== "Player" && actor.type !== "NPC" && actor.type !== "Pet")) continue;
    actors.set(actor.id, { id: actor.id, type: actor.type,
      role: typeof actor.subType === "string" ? actor.subType : "",
      ...(integer(actor.petOwner) && actor.petOwner > 0 ? { petOwner: actor.petOwner } : {}),
      entry: actor.type !== "Player" && integer(actor.gameID) ? actor.gameID : 0 });
  }
  const tracks = new Map<string, Observations & { unit: Omit<Unit,"track"> }>();
  function subject(id: unknown, number?: unknown) {
    if (!integer(id)) return;
    const actor = actors.get(id);
    if (!actor) return;
    const instance = actor.type !== "Player" && integer(number) && number > 0 ? number : 1;
    const key = id + ":" + instance;
    let track = tracks.get(key);
    if (!track) {
      track = { unit: { ...actor, instance }, samples: [], breaks: new Set(), maps: [], life:[] };
      tracks.set(key, track);
    }
    return track;
  }
  // Keep the selected roster's empty tracks, without admitting every player in the report.
  if (Array.isArray(fight.friendlyPlayers)) for (const actor of fight.friendlyPlayers) subject(actor);
  const zones = new Set<number>();
  for (const event of raw.events) {
    if (!row(event) || !integer(event.timestamp) || event.timestamp < startTime ||
        event.timestamp > endTime || (event.fight != null && event.fight !== id)) continue;
    const t = event.timestamp - startTime;
    if (event.type === "zonechange") zones.add(t);
    const source = subject(event.sourceID, event.sourceInstance);
    const target = subject(event.targetID, event.targetInstance);
    if (!event.isFeign && event.feign!==true && !event.fake && !event.isFake) {
      if (target && (event.type==="death" || event.type==="instakill" || event.type==="resurrect" || event.type==="summon")) {
        if (event.type!=="summon") target.breaks.add(t);
        target.life.push({t,kind:event.type==="instakill" ? "death" : event.type});
      }
      if (event.type==="cast" && source && event.resourceActor===1 && finite(event.hitPoints) && event.hitPoints>0)
        source.life.push({t,kind:"alive"});
    }
    const spell = event.abilityGameID ?? (row(event.ability) ? event.ability.guid : undefined);
    if (source && event.type === "cast" && spell === 1953) source.breaks.add(t);
    observe(source, t, event.sourceResources);
    observe(target, t, event.targetResources);
    if (event.resourceActor === 1) observe(source, t, event);
    if (event.resourceActor === 2) observe(target, t, event);
  }

  const units: Unit[] = [];
  for (const { unit, samples: observed, breaks, maps, life } of tracks.values()) {
    for (const time of zones) breaks.add(time);
    let map: number | undefined;
    for (const [t, next] of maps.sort((a, b) => a[0] - b[0])) {
      if (map !== undefined && map !== next) breaks.add(t);
      map = next;
    }
    // Keep distinct observations at the same time. Picking the last one would hide conflicts.
    observed.sort((a, b) => a.t - b.t || a.x - b.x || a.y - b.y ||
      (a.facing ?? -Infinity) - (b.facing ?? -Infinity));
    const unique = observed.filter((s, i) => {
      const p = observed[i - 1];
      return !p || p.t !== s.t || p.x !== s.x || p.y !== s.y || p.facing !== s.facing;
    });
    const deaths=deathWindows(life,unique,endTime-startTime);
    if (deaths.length) unit.deaths=deaths;
    for (const d of deaths) if (d.returnBy) breaks.add(d.end);
    const track = { samples: unique, breaks: [...breaks].sort((a, b) => a - b) };
    if (unit.type === "Player") players.set(unit.id, track);
    units.push({ ...unit, track });
  }
  const zone = fight.gameZone ?? run.gameZone;
  const map = row(zone) && integer(zone.id) ? zone.id : undefined;
  return { id, startTime, duration: endTime - startTime, players, units, map,
    title: typeof fight.name === "string" ? fight.name : "Fight " + id };
}
