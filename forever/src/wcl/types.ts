export type GameVersion = "forever";
export interface Fight {
  reportedBounds?: { startTime: number; endTime: number };
  recordedPrelude?: {
    kind: "recorded-encounter-boundaries";
    rawEncounterID: number;
    startEvent: { timestamp: number; fight: number | string };
    endEvent: { timestamp: number; fight: number | string };
    chapterIds: (number | string)[];
  };
  enemyNPCs?: { id: number; instanceCount?: number }[];
  categoryMixed?: boolean;
  difficulty?: number;
  size?: number;
  id: number | string;
  name: string;
  startTime: number;
  endTime: number;
  gameZone: { name: string; id?: number };
  reportedZone?: { name: string; id?: number } | null;
  zoneSource?: "encounter" | "inferred";
  completeRaid?: boolean;
  friendlyPlayers: number[];
  encounterID?: number;
  kill?: boolean;
}
export interface RawReplay {
  stream?: {
    version: 1;
    id: string;
    revision: number;
    segments: number;
    reportEnd: number;
    full: [number, number][];
    history: [number, number][];
    stateEvents: any[];
    contextEvents: any[];
    foreign: [number, number][];
  };
  models?: Record<string, unknown>;
  gameVersion?: GameVersion;
  report: { code: string; title: string; gameVersion?: GameVersion };
  fight: Fight;
  actors: unknown[];
  abilities?: { gameID: number; name?: string; icon?: string }[];
  playerDetails?: any;
  events: unknown[];
  appearanceOverrides?: Record<string, Appearance>;
}
export interface Appearance {
  race?: number;
  sex?: number;
  display?: number;
  look?: number[];
}
