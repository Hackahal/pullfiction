import type { Equipment } from "./appearance.ts";
import type { RosterEntry } from "./roster.ts";

type Region = { slot: number; section: number; fileDataID: number };
type Issue = { slot: number; id: number; reason: string };
type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const id = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 0xffffffff;

// WCL slot -> valid InventoryType values. Jewelry and trinkets have no body layers.
const inventories: Record<number, number[]> = {
  0: [1], 2: [3], 3: [4], 4: [5, 20], 5: [6], 6: [7], 7: [8], 8: [9], 9: [10],
  14: [16], 15: [13, 17, 21], 16: [13, 14, 22, 23], 17: [15, 25, 26, 28], 18: [19],
};

function choose(files: unknown, race: number, sex: number, fallback: number, model = false, side?: number) {
  if (!Array.isArray(files)) return 0;
  let best = -1, result = 0;
  for (const f of files) {
    if (!row(f) || !id(f.file)) continue;
    const body = f.race === race ? 2 : f.race === 0 ? 0 : f.race === fallback ? 1 : -1;
    if (body < 0 || (f.sex !== sex && f.sex !== -1 && f.sex !== (model ? 2 : 3))) continue;
    if (side !== undefined && f.position !== side && f.position !== -1) continue;
    const score = 4 * body + 2 * Number(f.sex === sex) + Number(side !== undefined && f.position === side);
    if (score > best) { best = score; result = f.file; }
    else if (score === best && result !== f.file) result = 0;
  }
  return result;
}

function helmet(groups: Record<number, number>, data: Row, vis: number, race: number) {
  const slots = [0, 1, 2, 3, 7];
  if (race < 32 && Array.isArray(data.helmetMasks)) {
    const record = data.helmetMasks.find(m => m?.id === vis);
    slots.forEach((g, i) => { if (record?.masks?.[i] & (1 << race)) groups[g] = 1; });
  }
  // The pack retains direct race rules separately, including the Skyborne races.
  if (Array.isArray(data.additionalHelmetRules)) for (const r of data.additionalHelmetRules) {
    if (r?.HelmetGeosetVisDataID === vis && r.RaceID === race && !r.RaceBitSelection &&
        slots.includes(r.HideGeosetGroup)) groups[r.HideGeosetGroup] = 1;
  }
}

/** Resolve available weapon sets and classic body atlas layers. Race and sex describe
 * the supplied rig, never new evidence about the player in the combat log. */
export function gearFor(gear: RosterEntry["gear"], race: number, sex: number, items: unknown, characters?: unknown) {
  if (!id(race) || (sex !== 0 && sex !== 1)) throw Error("Expected a race and body sex");
  if (!row(items) || !row(items.source) || items.source.product !== "wowf" ||
      !row(items.items) || !row(items.displays)) throw Error("Expected a Forever item catalog");
  if (characters != null && (!row(characters) || !row(characters.source) ||
      characters.source.product !== "wowf" || characters.source.buildKey !== items.source.buildKey))
    throw Error("Expected a matching Forever character catalog");
  // ChrRaces on 1.60.1.71346 specifies the same fallback for both models and textures,
  // preserving sex. Visibility remains keyed by the original race.
  const fallback = items.source.version === "1.60.1.71346" && (race === 95 || race === 96) ? 10 : 0;
  const equipment: Equipment[] = [], unresolved: Issue[] = [], layers: Region[] = [];
  const geosets: Record<number, number> = {}, offsets: Record<number, number[]> = {};
  const texture = (files: unknown) => choose(files, race, sex, fallback);
  const melee = gear.some(g => g.id && (g.slot === 15 || g.slot === 16));
  let objectTexture = 0;
  for (const { slot, id: item } of [...gear].sort((a, b) => a.slot - b.slot)) {
    if (!inventories[slot] || !item) continue;
    const issue = (reason: string) => unresolved.push({ slot, id: item, reason });
    const info = items.items[item] ?? (row(items.unresolvedItems) && items.unresolvedItems[item]);
    if (!row(info) || !id(info.inventory) || !inventories[slot].includes(info.inventory)) {
      issue("Missing item or incompatible inventory type"); continue;
    }
    if (info.inventory === 28) continue; // relic
    const display = id(info.display) && items.displays[info.display];
    if (!row(display) || !id(info.display)) { issue("Missing item display"); continue; }
    // Alternate ranged models are drawn by a weapon visual. Keep the
    // default melee set when the client supplies no ranged binding.
    if (slot === 17 && melee && !(info.class === 2 && id(display.rangedVisual))) continue;
    if (Array.isArray(display.geosets)) offsets[slot] = display.geosets.map(n => id(n) && n <= 97 ? n : 0);
    if (row(display.regions)) for (const [key, choices] of Object.entries(display.regions)) {
      const fileDataID = texture(choices);
      if (fileDataID && /^[0-7]$/.test(key)) layers.push({slot, section: Number(key), fileDataID});
      else issue("Unresolved body region " + key);
    }
    const bindings = Array.isArray(display.textures) ? display.textures : [];
    if (slot === 14) {
      objectTexture = texture(bindings[0]);
      if (!objectTexture) issue("Unresolved cloak texture");
    }
    const points = slot === 0 ? [11] : slot === 2 ? [6, 5] : slot === 15 ? [1] :
      slot === 16 ? [info.inventory === 14 ? 0 : 2] : slot === 17 ? [info.class === 2 && info.subclass === 2 ? 2 : 1] : [];
    const models = Array.isArray(display.models) ? display.models : [];
    for (const [index, attachment] of points.entries()) {
      const choices = models[index];
      if (slot === 2 && !choices?.length && models.some(m => m?.length)) continue;
      const fileDataID = choose(choices, race, sex, fallback, true, slot === 2 ? index : undefined);
      if (!fileDataID) { issue("Unresolved model at attachment " + attachment); continue; }
      const files = bindings[index]?.length ? bindings[index] : bindings[0];
      const skin = texture(files);
      if (files?.length && !skin) { issue("Unresolved object texture at attachment " + attachment); continue; }
      const weapon = slot === 17 ? "ranged" : slot === 15 || slot === 16 ? "melee" : undefined;
      equipment.push({displayID: info.display, fileDataID, attachment, objectTexture: skin,
        ...(weapon && { weapon })});
      if (slot === 0 && row(characters) && Array.isArray(display.helmet) && id(display.helmet[sex]))
        helmet(geosets, characters, display.helmet[sex], race);
    }
  }

  const g = (slot: number, sub = 0) => offsets[slot]?.[sub] ?? 0;
  const robe = g(4, 2) || g(6, 2);
  // Sort within each atlas section. Sleeves cover bracers, gauntlets cover
  // sleeves, and the outer robe covers the shins even over tall boots.
  function order({slot, section}: Region) {
    if (section === 1 && g(slot) && (slot === 4 || slot === 9)) return slot === 4 ? 5 : 6;
    if (section === 6 && g(slot, 2)) return slot === 6 && g(4, 2) ? 3 : 4;
    return slot === 3 || slot === 6 ? 0 : slot === 4 ? 1 : slot === 9 ? 3 : slot === 18 ? 4 : 2;
  }
  const regions = layers.sort((a, b) => order(a) - order(b) || a.slot - b.slot);
  if (g(9)) geosets[4] = g(9) + 1;
  else if (g(4)) geosets[8] = g(4) + 1;
  else if (g(3) && !regions.some(r => r.section === 1 && r.slot !== 3)) geosets[8] = g(3) + 1;
  if (robe) {
    geosets[13] = robe + 1;
    geosets[5] = geosets[11] = 0; // fully hidden, including the bare variant
  } else {
    if (g(7)) geosets[5] = g(7) + 1;
    else if (g(6, 1)) geosets[9] = g(6, 1) + 1;
    if (g(18)) geosets[12] = g(18) + 1;
  }
  if (!g(4, 2) && !g(18)) {
    if (g(3, 1)) geosets[10] = g(3, 1) + 1;
    if (g(6)) geosets[11] = g(6) + 2;
  }
  if (objectTexture && g(14)) geosets[15] = g(14) + 1;
  return { regions, equipment, geosets, objectTexture, unresolved };
}
