type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);

// 71346 Item.db2 (9a2a4834) retains AmmunitionType, which the appearance
// catalog omits. Across the two standard selectors every matching weapon
// takes arrows (2) except 211445 (3, bullets) and 264671 (0, none).
export function usesArrows(items: Row, weapon: number, item: Row, visual: number) {
  if (!row(items.source) || items.source.buildKey !== "c92e92629e8cc3b3e5c28db0b6429cc4" ||
      item.class !== 2 || weapon === 211445 || weapon === 264671) return false;
  const bow = visual === 5 && item.inventory === 15 && (item.subclass === 2 || item.subclass === 18);
  const crossbow = visual === 743 && item.inventory === 26 && item.subclass === 18;
  if (!bow && !crossbow) return false;

  // Combatant gear does not identify a stack. Use only the shared plain
  // arrow appearance (e.g. 2512 and 11285), never a special ammo variant.
  const ammo = row(items.items) && items.items[2512];
  if (!row(ammo) || ammo.class !== 6 || ammo.subclass !== 2 || ammo.inventory !== 24 || ammo.display !== 737993)
    return false;
  const display = row(items.displays) && items.displays[ammo.display];
  const models = row(display) && Array.isArray(display.models) && display.models[1];
  return Array.isArray(models) && models.length === 1 && row(models[0]) && models[0].file === 137240;
}

// Only the ranged auto-repeat rows with no spell visual use this fallback.
// 46909 is the catalog's M2 effect for the same file. Guns already have a
// real effect on their weapon visual, and thrown weapons also have zeroes.
export function arrowEffect(info: Row, visual: number | undefined, missile: Row, effects: unknown) {
  const attrs = info.attributes, fx = row(effects) && effects[46909];
  if (Array.isArray(attrs) && (attrs[0] & 2) && (attrs[2] & 32) && info.speed === 40 &&
      Array.isArray(info.visuals) && !info.visuals.length && missile.effect === 0 &&
      (visual === 5 && missile.id === 12572 || visual === 743 && missile.id === 12582) &&
      row(missile.authored) && missile.authored.Flags === 2 && missile.attachment === -1 &&
      missile.destination === 34 && missile.motion === 0 && missile.positioner === 0 &&
      row(fx) && fx.fileDataID === 137240) return 46909;
}
