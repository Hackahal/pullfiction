import test from "node:test";
import assert from "node:assert/strict";
import {curve,linkRanks,standing,type RankResult} from "../src/rankings.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Chapter} from "../src/raid.ts";

const kill:Chapter={id:6,kind:"Kill",title:"Boss",start:200,duration:900,encounterID:400,difficulty:3};
const source={actors:[{id:2,name:"Ada",role:"Mage",damage:[[100,20],[500,70]]},{id:4,name:"Bo",role:"Druid",damage:[[100,20],[200,60]]}],
  identities:{2:JSON.stringify(["Player",123,"WildRealm","Ada","Mage"])}} as unknown as HudData;
function sample():RankResult{
  return {version:1,recording:"only-this-report",fight:6,options:{compare:"Rankings",timeframe:"Today",bracket:"overall"},
    data:{category:{partition:2,size:20,difficulty:3,encounter:400},fetchedAt:123,
      references:[{player:{name:"Ada",className:"Mage",server:"Wild Realm",spec:"Fire",amount:800,role:"dps",
        percentile:79,bracket:3,bracketPercentile:92,population:300},note:null,
        curve:[{dps:200,percentile:0},{dps:1000,percentile:100}]}]}};
}
const link=(packet:RankResult)=>linkRanks(packet,kill,"only-this-report",source);

test("local positions handle ties, no damage, seeks and a zero playhead without leaking later totals",()=>{
  assert.equal(standing(source.actors,0)[0].dps,undefined);
  assert.equal(standing(source.actors,800)[0].player.id,2);
  assert.deepEqual(standing(source.actors,200).map(r=>[r.player.id,r.position,r.dps]),[[4,1,300],[2,2,100]]);
  assert.deepEqual(standing(source.actors,100).map(r=>r.position),[1,1]);
  assert.deepEqual(standing(source.actors,99).map(r=>r.position),[undefined,undefined]);
});
test("match realm spelling and player class, reject duplicates or conflicting realms",()=>{
  const result=sample();
  const match=link(result).get(2)!;
  assert.equal(match.recorded,79);
  assert.equal(match.project?.(600),50);
  result.data.references.push(structuredClone(result.data.references[0]));
  assert.equal(link(result).size,0);
  result.data.references.pop();
  result.data.references[0].player.server="Elsewhere";
  assert.equal(link(result).size,0);
  result.data.references[0].player.server="WildRealm";
  result.data.references[0].player.className="Druid";
  assert.equal(link(result).size,0);
});
test("saved rankings are specific to report, kill, difficulty and encounter",()=>{
  const result=sample();
  assert.throws(()=>linkRanks(result,kill,"different",source));
  for(const change of [{kind:"Wipe" as const},{id:7},{difficulty:4},{encounterID:401}]){
    assert.throws(()=>linkRanks(result,{...kill,...change},result.recording,source));
  }
  result.data.references[0].player.percentile=101;
  assert.throws(()=>link(result));
});
test("estimates respect population, item bracket, role and historical options independently of recorded results",()=>{
  const result=sample(),player=result.data.references[0].player;
  result.options.bracket="itemLevel";
  assert.equal(link(result).get(2)?.recorded,92);
  player.bracket=null;assert.equal(link(result).get(2)?.project,undefined);
  result.options.bracket="overall";
  result.options.compare="Parses";assert.equal(link(result).get(2)?.project,undefined);
  result.options.compare="Rankings";
  result.options.timeframe="Historical";assert.equal(link(result).get(2)?.project,undefined);
  result.options.timeframe="Today";
  player.population=1;assert.equal(link(result).get(2)?.project,undefined);
  player.role="healers";assert.equal(link(result).get(2)?.recorded,null);
});
test("estimates never extrapolate from stale, malformed or out-of-range samples",()=>{
  const lookup=curve([{dps:12,percentile:70},{dps:12,percentile:76},{dps:20,percentile:96}])!;
  assert.equal(lookup(12),76);assert.equal(lookup(16),86);
  assert.equal(lookup(10),undefined);assert.equal(lookup(22),undefined);
  assert.equal(curve([{dps:12,percentile:70},{dps:20,percentile:30}]),undefined);
});
