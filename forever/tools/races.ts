// Produce a local, anonymous per-pull roster for inspection without logging the players.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readPull } from "../src/log.ts";
import { readRoster } from "../src/roster.ts";
import { openPack } from "./pack.ts";

const { values } = parseArgs({ options: {
  pack: { type: "string" }, log: { type: "string" }, fight: { type: "string" },
  races: { type: "string" }, output: { type: "string" },
} });
if (!values.pack || !values.log || !values.races || !values.output)
  throw Error("Supply --pack DIR --log EXPORT.json [--fight ID] --races races.json --output roster.json");
const { build } = openPack(values.pack);
const json = (file: string) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const input = json(values.log);
const raw = input.replay ?? input;
const pull = readPull(raw, values.fight === undefined ? undefined : Number(values.fight));
const players = readRoster(raw, pull, json(values.races), build.buildKey);
const entries = [...players.values()];
writeFileSync(values.output, JSON.stringify({
  build, fight: pull.id, players: Object.fromEntries(players),
}) + "\n");
console.log({ players: players.size, gear: entries.reduce((sum, p) => sum + p.gear.length, 0),
  unknownRace: entries.filter(p => p.unknownRace).length, unknownSex: entries.filter(p => p.unknownSex).length,
  conflicts: entries.filter(p => p.conflict).length });
