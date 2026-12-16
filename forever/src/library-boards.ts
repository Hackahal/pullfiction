import type {RankingEntry,RankingSearch} from "./library-wcl.mjs";
type Selection=Pick<RankingSearch,"encounter"|"partition"|"difficulty"|"size">;
type Board=RankingSearch["metric"];
type Response={worldData?:{encounter?:Record<string,unknown>}};
type Results=Record<string,RankingEntry[]|Error>;

// Use aliases so a six-board landing page takes one round trip. Cache in the
// connected session only. A malformed board must not hide its siblings.
export function boardPreview(
  query:(q:string,selection:Selection,version:string,signal:AbortSignal)=>Promise<Response>,
  signal:AbortSignal,boards:Map<string,{time:number;task:Promise<Results>}>,
  selection:Selection,metrics:Board[],
  readRankings:(input:unknown,search:Selection&{metric:Board;page:number})=>{entries:RankingEntry[]}
){
  const version="forever";
  const key=JSON.stringify([selection,metrics]);
  const cached=boards.get(key);
  if(cached&&Date.now()-cached.time<120000)return cached.task;
  const args="partition:$partition,difficulty:$difficulty,size:$size,page:1";
  const fields={
    speed:`fightRankings(metric:speed,${args})`,
    progress:`fightRankings(metric:progress,${args})`,
    dps:`characterRankings(metric:dps,${args})`,
    hps:`characterRankings(metric:hps,${args})`,
    tanks:`characterRankings(metric:dps,className:"Tanks",${args})`,
    execution:`fightRankings(metric:execution,${args})`,
    playerspeed:`characterRankings(metric:playerspeed,${args})`,
    bossdps:`characterRankings(metric:bossdps,${args})`,
    wdps:`characterRankings(metric:wdps,${args})`
  };
  const aliases=(Object.keys(fields) as Board[]).filter(k=>metrics.includes(k)).map(k=>k+":"+fields[k]).join("\n");
  const task=query(`query($encounter:Int!,$partition:Int!,$difficulty:Int!,$size:Int){
    worldData{encounter(id:$encounter){${aliases}}}}`,selection,version,signal)
    .then(data=>{
      const records=data.worldData?.encounter;
      if(!records)throw Error("No ranking category returned by WCL.");
      return Object.fromEntries(metrics.map(metric=>{
        try{
          const {entries}=readRankings(records[metric],{...selection,metric,page:1});
          return [metric,entries.slice(0,5)];
        }catch(e){return [metric,e instanceof Error?e:Error(String(e))];}
      }));
    }).catch(e=>{boards.delete(key);throw e;});
  boards.set(key,{task,time:Date.now()});return task;
}
