export type ParseOptions = {
  compare: "Parses" | "Rankings";
  timeframe: "Historical" | "Today";
  bracket: "overall" | "itemLevel";
};
export type ParseEncounter = {
  id: number;
  encounterID: number;
  name: string;
  start: number;
  end: number;
  kill?: boolean;
};
export type ParseThreshold = { dps: number; percentile: number };
export type RankedPlayer = {
  name: string;
  className: string;
  spec: string;
  server: string;
  role: string;
  amount: number;
  percentile: number | null;
  bracketPercentile: number | null;
  bracket: number | null;
  population: number;
};
export type ParseReference = {
  player: RankedPlayer;
  curve: ParseThreshold[] | null;
  note: string | null;
};
export type ParseData = {
  references: ParseReference[];
  fetchedAt: number;
  category?: { encounter: number; partition: number; difficulty: number; size: number };
};

export function predictionSupported(options: ParseOptions) {
  return options.compare === "Rankings" && options.timeframe === "Today";
}
