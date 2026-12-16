import test from "node:test";
import assert from "node:assert/strict";
import {
  rankingPage,
  rankingHasMore,
  type RankingSearch,
} from "../src/wcl/wcl-discovery.ts";
test("ranking page controls respect explicit ends and incomplete metadata",()=>{
  assert.equal(rankingHasMore({hasMorePages:false},1,3),false);
  assert.equal(rankingHasMore({has_more_pages:1},2,50),true);
  assert.equal(rankingHasMore({last_page:3},2,50),true);
  assert.equal(rankingHasMore({total:120,perPage:50},3,20),false);
  assert.equal(rankingHasMore({},1,50),true);
  assert.equal(rankingHasMore({},2,0),false);
});
const search: RankingSearch = {
  encounter: 1,
  metric: "speed",
  partition: 1,
  difficulty: 3,
  size: 40,
  region: "eu",
  className: "",
  page: 1,
};
test("Forever ranking scopes preserve the realm, spec and metric without reinterpreting a duration as a score",async()=>{
  for(const metric of ["execution","playerspeed","bossdps"] as const){
    const guild=metric==="execution";
    const result=await rankingPage(async(q,v)=>{
      assert.equal(v.serverSlug,"pvp");
      assert.match(q,/serverSlug:\$serverSlug/);
      if(!guild)assert.match(q,/specName:\$specName/);
      const rankings=[{duration:99100,amount:722,score:7.8,name:"Mira",spec:{name:"Fire"},guild:{name:"Guild"}}];
      return {worldData:{encounter:{[guild?"fightRankings":"characterRankings"]:{rankings}}}};
    },{...search,serverSlug:"pvp",metric,...(guild?{}:{className:"Mage",specName:"Fire"})},"forever");
    assert.equal(result.entries[0].amount,guild?7.8:metric==="playerspeed"?99100:722);
    assert.equal(result.entries[0].duration,99100);
  }
});
test("Forever uses complete-raid progress order and preserves official scores",async()=>{
  const result=await rankingPage(async(q,v)=>{
    assert.match(q,/fightRankings/);
    assert.equal(v.encounter,30000);
    assert.equal(v.metric,"progress");
    return {worldData:{encounter:{fightRankings:{rankings:[
      {guild:{name:"First"},killTime:1,duration:9000},
      {guild:{name:"Second"},killTime:2,duration:5000}
    ]}}}};
  },{...search,metric:"progress",encounter:30000},"forever");
  assert.deepEqual(result.entries.map(r=>[r.name,r.position,r.killTime]),[["First",1,1],["Second",2,2]]);
  const damage=await rankingPage(async()=>({worldData:{encounter:{characterRankings:{rankings:[
    {name:"Mage",amount:879.341,report:{code:"GxCpwQB94D8jnatZ"}}
  ]}}}}),{...search,metric:"dps",encounter:30000},"forever");
  assert.equal(damage.entries[0].amount,879.341);
  assert.equal(damage.entries[0].fightID,null);
  const empty=await rankingPage(async()=>({worldData:{encounter:{characterRankings:null}}}),
    {...search,metric:"wdps",encounter:30000},"forever");
  assert.deepEqual(empty.entries,[]);
});
