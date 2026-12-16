import { characterClass } from "./identity-model.ts";

type Row = Record<string, unknown>;
type Profile = { source: "wcl"; raceID?: number; sex?: 0 | 1; guild?: string };
const row = (x: unknown): x is Row =>
  typeof x === "object" && !!x && !Array.isArray(x);
const id = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const text = (x: unknown) =>
  typeof x === "string" ? x.normalize("NFC").trim().toLowerCase() : "";
const realm = (x: unknown) =>
  text(x).replace(/['’ ]/gu, "").replaceAll("-", "");
const array = (x: unknown) => (Array.isArray(x) ? x.filter(row) : []);

// Character.gameData is nullable, untyped JSON. Accept explicit fields only.
// Do not persist the Armory response, avatar, WCL account ID or character ID.
function appearance(data: Row): Profile | undefined {
  const races = [
    data.raceID,
    data.raceId,
    row(data.race) ? data.race.id : data.race,
  ].filter((x) => x != null);
  const sexes = [data.sex, data.gender]
    .filter((x) => x != null)
    .map((value) => {
      const v = row(value) ? value.type : value;
      if (v === 0 || text(v) === "male") return 0;
      if (v === 1 || text(v) === "female") return 1;
    });
  const result: Profile = { source: "wcl" };
  if (races.length && races.every((r) => id(r) && r <= 255 && r === races[0]))
    result.raceID = races[0] as number;
  if (
    sexes.length &&
    sexes[0] !== undefined &&
    sexes.every((s) => s === sexes[0])
  )
    result.sex = sexes[0];
  const guild = row(data.guild) ? data.guild.name : data.guildName ?? data.guild;
  if (typeof guild === "string" && /^[^<>\p{Cc}]{1,64}$/u.test(guild.trim()))
    result.guild = guild.trim().normalize("NFC");
  return result.raceID || result.sex !== undefined || result.guild
    ? result
    : undefined;
}

// Build the join first so anonymous, partial or already enriched imports do
// not need a profile request. A player may appear once in several role lists.
export function wclAppearance(actors: unknown[], details: unknown) {
  if (!row(details) || !row(details.data) || !row(details.data.playerDetails))
    return;
  const groups = Object.values(details.data.playerDetails).map(array);
  const players = actors.filter(row).filter((a) => a.type === "Player");
  const eligible = new Map<Row, string>();
  for (const actor of players) {
    const name = text(actor.name),
      server = realm(actor.server);
    const klass = characterClass(actor.subType);
    if (
      !id(actor.id) ||
      !id(actor.gameID) ||
      !klass ||
      !server ||
      !/^\p{L}+ \p{L}+$/u.test(name) ||
      actor.profile != null
    )
      continue;
    if (
      players.some(
        (p) =>
          p !== actor &&
          (p.id === actor.id ||
            p.gameID === actor.gameID ||
            (text(p.name) === name && realm(p.server) === server)),
      )
    )
      continue;
    const matches = groups.map((group) =>
      group.filter((p) => p.id === actor.id),
    );
    if (matches.some((list) => list.length > 1)) continue;
    const entries = matches.flat(),
      region = text(entries[0]?.region);
    if (
      !/^(eu|us|kr|tw|cn)$/.test(region) ||
      !entries.every(
        (p) =>
          p.guid === actor.gameID &&
          text(p.name) === name &&
          text(p.region) === region &&
          realm(p.server) === server &&
          characterClass(p.type) === klass,
      )
    )
      continue;
    const facts = [
      actor,
      ...entries,
      ...entries.map((p) => p.combatantInfo).filter(row),
    ];
    if (
      facts.some((f) => id(f.raceID) || id(f.race)) &&
      facts.some((f) => [f.sex, f.gender].some((v) => v === 0 || v === 1))
    )
      continue;
    eligible.set(actor, region);
  }
  if (!eligible.size) return;
  return (ranked: unknown, classes: unknown) => {
    const characters = array(ranked),
      catalog = array(classes);
    return actors.map((actor) => {
      if (!row(actor) || !eligible.has(actor)) return actor;
      const matches = characters.filter((c) => {
        const s = c.server;
        return (
          text(c.name) === text(actor.name) &&
          row(s) &&
          row(s.region) &&
          text(s.region.slug) === eligible.get(actor) &&
          [s.name, s.slug].some((x) => realm(x) === realm(actor.server))
        );
      });
      if (matches.length !== 1) return actor;
      const c = matches[0],
        data = c.gameData;
      // WCL class IDs and Blizzard class IDs have separate namespaces.
      const klass = catalog.filter((x) => x.id === c.classID);
      if (
        !row(data) ||
        !id(c.classID) ||
        klass.length !== 1 ||
        typeof klass[0].name !== "string" ||
        characterClass(klass[0].name) !== characterClass(actor.subType)
      )
        return actor;
      // Only a game identifier can be compared to actor.gameID. Character.id
      // and canonicalID are WCL database keys and never take part in the join.
      if (
        [data.id, data.gameID, data.guid].some(
          (x) => x != null && x !== actor.gameID,
        )
      )
        return actor;
      if (
        data.surname != null &&
        text(actor.name) !== text(data.name) + " " + text(data.surname)
      )
        return actor;
      if (
        row(data.character_class) &&
        data.character_class.id != null &&
        characterClass(data.character_class.id) !==
          characterClass(actor.subType)
      )
        return actor;
      const profile = appearance(data);
      return profile ? { ...actor, profile } : actor;
    });
  };
}
