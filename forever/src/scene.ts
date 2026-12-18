import type { Floor } from "./ground.ts";
import type { Unit } from "./log.ts";
import type { Placement } from "./placements.ts";
import type { Appearance } from "./appearance.ts";
import type { Cue } from "./cues.ts";
import type { Visual } from "./spell-visuals.ts";
import type { Beam } from "./beam-events.ts";
import type { Atlas } from "./atlas.ts";
import type { MotionEvent } from "./motion-events.ts";

/** Anonymous playback data and the exact local resources for one combat segment. */
export type Scene = {
  strict?: boolean;
  title: string; fight: number; duration: number; units: Unit[];
  version: string; revision: string; map: number;
  floor: Floor; origin: [number,number,number];
  groups: { placement: Placement; group: number }[];
  terrain: string[];
  objects: { fileDataID: number; placement: Placement }[];
  particleModels: number[];
  ribbonModels: number[];
  effectMeshes: number[];
  bodyKeys?:Record<string,string>;
  resources: string[]; appearances: Appearance[]; cues: Cue[]; visuals: Visual[];
  beams?: Beam[];
  spellNames: Record<number, string>;
  atlases: Record<string, Atlas>;
  motion?: Record<number, MotionEvent[]>;
  lavaHits?: import("./onyxia.ts").LavaHit[];
};

export type Reader = (key: string) => Uint8Array;

export function textureKey(path: string) {
  const id = /^__classic\/([1-9]\d*)\.blp$/.exec(path)?.[1];
  if (!id) throw Error("Unsupported texture reference");
  return "read:id:" + id;
}
