// Browser-only adapter. The legacy client uses bundler module resolution.
export type Account={id:number;name:string;guilds:({id:number}&GuildRef)[]};
export type GuildRef={name:string;faction?:{name:string}|string|null;server?:{slug:string;region:{slug:string}}};
export type Listing={
  region?:{slug:string};
  code:string;title:string;startTime:number;endTime:number;visibility:string;
  zone:{id:number;name:string}|null;owner:{name:string}|null;guild:GuildRef|null;
  fights?:Fight[];masterData?:{actors:{id:number;subType:string;name?:string;server?:string|null}[]};
};
export type ListingPage={data:Listing[];has_more_pages:boolean;player?:{id:number;name:string;className?:string|null};guild?:{id:number}&GuildRef};
type Ranking={spec?:string;encounter?:{id:number;name:string};rankPercent?:number;medianPercent?:number;totalKills?:number;bestAmount?:number;fastestKill?:number;report?:{code:string;fightID:number}};
export type Fight={
  id:number;name:string;startTime:number;endTime:number;encounterID:number;
  bossPercentage?:number|null;fightPercentage?:number|null;
  completeRaid:boolean;size:number;difficulty:number;kill:boolean;friendlyPlayers:number[];
  gameZone:{id:number;name:string}|null;enemyNPCs:{id:number;instanceCount:number}[];
};
type Actor={id:number;name:string;type:string;subType:string;gameID:number;petOwner:number|null;server?:string|null};
export type Report={
  code:string;title:string;startTime:number;endTime:number;visibility:string;
  guild?:GuildRef|null;owner?:{name:string}|null;zone?:{id:number;name:string}|null;
  gameVersion:"forever";revision?:number;fights:Fight[];masterData:{actors:Actor[]};
};
export type Replay={
  gameVersion:"forever";report:{code:string;title:string;gameVersion:"forever"};
  fight:Fight;actors:Actor[];abilities:{gameID:number;name:string;icon:string;type:number}[];
  events:import("./evidence.ts").RecordEvent[];playerDetails:unknown;
};
export type RankingRaid={
  map:number;name:string;zoneID:number;encounterID:number;
  encounters:{id:number;name:string}[];partitions:{id:number;name:string;default:boolean}[];
  difficulties:{id:number;name:string;sizes:number[]}[];
};
export type RankingSearch={
  encounter:number;metric:"dps"|"hps"|"speed"|"progress"|"wdps"|"tanks"|"bossdps"|"playerspeed"|"execution";serverSlug?:string;specName?:string;partition:number;difficulty:number;
  size:number|null;region:string;className:string;page:number;
};
export type RankingEntry={
  spec?:string;duration?:number;ilvl?:number;
  killTime?:number;points?:number;
  region?:string;
  guild?:{id?:number;name:string;server:string;region:string};
  position:number|null;name:string;server:string;amount:number;reportCode:string|null;
  fightID:number|null;className?:string|null;faction?:string|null;
};
export function availableRuns(report:Pick<Report,"gameVersion"|"fights">):{map:number;name:string}[];
export function warcraft(clientId:string,onExpired?:()=>void):{
  connect():Promise<Account>;
  connect(restore:true):Promise<Account|undefined>;
  disconnect():void;
  guild(id:number):Promise<GuildRef|null>;
  recent(zone:number,page:number,startTime?:number,guild?:number):Promise<ListingPage>;
  realms(region:string):Promise<{slug:string;name:string}[]>;
  guilds(realm:string,region:string,page:number):Promise<{data:{id:number;name:string;faction?:{name:string};server:{name:string;slug:string;region:{slug:string}}}[];has_more_pages:boolean}>;
  profile(id:number,zone:number,metric:string):Promise<{name:string;level:number;hidden:boolean;guilds:GuildRef[];zoneRankings?:{bestPerformanceAverage?:number;medianPerformanceAverage?:number;rankings?:Ranking[]}}>;
  standings(zone:number,region:string,realm?:string):Promise<unknown>;
  roster(id:number,page:number):Promise<{data:{id:number;name:string;level:number;role:string|null;guildRank:number;server?:{slug:string;region:{slug:string}}}[];has_more_pages:boolean}>;
  history(id:number,encounter:number,metric:string):Promise<unknown>;
  career(id:number,zones:number[],metric:string):Promise<Record<string,{rankings:Ranking[];allStars?:unknown}>|null>;
  reports(search:{userID?:number;guildID?:number;page:number;detailed?:boolean}):Promise<ListingPage>;
  find(kind:"guild"|"character",name:string,realm:string,region:string,page:number,detailed?:boolean):Promise<ListingPage>;
  fightDetails(code:string,fight:number,cancel:AbortSignal):Promise<unknown>;
  table(code:string,ids:number[],kind:import("./library-report-data.ts").Table,cancel:AbortSignal):Promise<unknown>;
  phases(code:string,fight:number,cancel:AbortSignal):Promise<unknown>;
  report(code:string):Promise<Report>;
  replay(code:string,id:number,signal:AbortSignal,onProgress:(progress:{events:number})=>void):Promise<Replay>;
  run(report:Report,map:number,signal:AbortSignal):Promise<{
    chapters:Fight[];
    read(chapters:Fight[],signal:AbortSignal,onProgress:(progress:{events:number})=>void):Promise<
      Omit<Replay,"fight">&{fight:{id:"run";chapters:Fight[]};section:number[]}>;
  }>;
  raids():Promise<RankingRaid[]>;
  boards(category:Pick<RankingSearch,"encounter"|"partition"|"difficulty"|"size">,metrics:RankingSearch["metric"][]):Promise<Record<string,RankingEntry[]|Error>>;
  bosses(ids:number[],search:RankingSearch):Promise<import("./library-progress.ts").BoardPage[]>;
  ranking(search:RankingSearch):Promise<{entries:RankingEntry[];more:boolean}>;
};
