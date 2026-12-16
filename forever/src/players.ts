import type { Appearance } from "./appearance.ts";
import { validateAtlas, type Atlas, type Rect } from "./atlas.ts";
import { gearFor } from "./gear.ts";
import type { RosterEntry } from "./roster.ts";

type Body = {
  race: number; sex: number; displayID: number; fileDataID: number;
  sections: Record<number, Rect>; geosets: Record<number, number[]>;
  textures: (Atlas & {type: number})[];
};
type Recipes = { product: string; buildKey: string; bodies: Record<string, Body> };
type Creatures = {
  source: {buildKey: string};
  displays: Record<number, { modelID: number; scale: number; alpha: number }>;
  models: Record<number, { fileDataID: number; scale: number }>;
};

// Some NPC displays select a player rig with no baked skin, gear, or NPC
// customization record. Bind only the unique matching client body recipe.
// The display and rig remain authoritative, the skin is an estimate.
export function characterSurfaces(looks:Appearance[],bodies:Recipes,atlases:Record<string,Atlas>) {
  for (const look of looks) for (const d of [look.base,...look.forms.map(f=>f.display)]) {
    if (!d?.alpha || !d.entry || d.bakeFileDataID || d.extraDisplayID || d.textures.some(Boolean) ||
        d.atlasKeys || d.classicFileDataID || d.hairFileDataID) continue;
    const matches=Object.values(bodies.bodies).filter(b=>b.fileDataID===d.fileDataID);
    if (matches.length!==1 || !matches[0].textures.some(t=>t.type===1)) continue;
    const body=matches[0], keys:Record<number,string>={};
    for (const {type,layers,width,height} of body.textures) {
      const key="atlas:npc-"+d.fileDataID+":"+type;
      const atlas={width,height,layers};
      validateAtlas(atlas);
      atlases[key]=atlas;
      keys[type]=key;
    }
    d.atlasKeys=keys;
    d.geosets=Object.fromEntries(Object.entries(body.geosets).flatMap(([group,v])=>
      v.length===1 && Math.floor(v[0]/100)===Number(group) ? [[group,v[0]%100]] : []));
    d.source="estimate";
  }
}

export function players(roster: Map<number, RosterEntry>, bodies: Recipes, creatures: Creatures,
                        items: unknown, characters: unknown) {
  if (bodies.product !== "wowf" || bodies.buildKey !== creatures.source.buildKey)
    throw Error("Body recipe build mismatch");
  const appearances: Appearance[] = [];
  const atlases: Record<string, Atlas> = {};
  const gaps: Record<string, number> = {};
  function gap(reason: string) { gaps[reason] = (gaps[reason] ?? 0) + 1; }
  for (const [id, player] of roster) {
    // Keep independently observed fields fixed, including sex 0. Only
    // unreported fields can use the first compatible client recipe.
    const fixedRace = player.conflict ? null : player.race;
    const sexFor = (r:number) => player.sex ?? (bodies.bodies[r+":0"] ? 0 : 1);
    const race = fixedRace ?? player.compatibleRaces?.find(r => bodies.bodies[r+":"+sexFor(r)]);
    if (!race) { gap("race"); continue; }
    const sex = sexFor(race);
    const body = bodies.bodies[race + ":" + sex];
    if (!body) { gap("body"); continue; }
    const display = creatures.displays[body.displayID];
    const model = creatures.models[display?.modelID];
    if (body.race !== race || body.sex !== sex || !model || model.fileDataID !== body.fileDataID)
      throw Error("Incorrect body model binding");
    const outfit = gearFor(player.gear, race, sex, items, characters);
    for (const issue of outfit.unresolved) gap(issue.reason);
    const geosets: Record<number, number> = {};
    for (const [group, variants] of Object.entries(body.geosets)) {
      if (variants.length === 1 && Math.floor(variants[0] / 100) === Number(group))
        geosets[Number(group)] = variants[0] % 100;
      else gap("ambiguous geoset");
    }
    const atlasKeys: Record<number, string> = {};
    for (const channel of body.textures) {
      const layers = [...channel.layers];
      if (channel.type === 1) for (const region of outfit.regions) {
        const rect = body.sections[region.section];
        if (!rect) { gap("atlas section"); continue; }
        layers.push({ fileDataID: region.fileDataID, blend: 15, rect });
      }
      const key = "atlas:" + (channel.type === 1 ? id : "body-" + body.fileDataID) + ":" + channel.type;
      const atlas = { width: channel.width, height: channel.height, layers };
      validateAtlas(atlas);
      atlases[key] = atlas;
      atlasKeys[channel.type] = key;
    }
    if (!atlasKeys[1]) { gap("skin"); continue; }
    appearances.push({ id, instance: 1, entry: 0, forms: [], base: {
      entry: 0, source: "estimate", displayID: body.displayID, fileDataID: body.fileDataID,
      ...(!fixedRace && { fallbackRace:race }),
      ...(player.priorGearTime !== undefined && { priorGearTime:player.priorGearTime }),
      modelID: display.modelID, textures: [], extraDisplayID: 0, bakeFileDataID: 0, alpha: display.alpha,
      scale: display.scale * model.scale, atlasKeys, geosets: { ...geosets, ...outfit.geosets },
      equipment: outfit.equipment, objectTexture: outfit.objectTexture,
    } });
  }
  return { appearances, atlases, gaps };
}
