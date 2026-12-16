import test from "node:test";
import assert from "node:assert/strict";
import {bossPages,progressRows,mergeReports} from "../src/library-progress.ts";
import type {RankingEntry,RankingSearch} from "../src/library-wcl.mjs";

const search:RankingSearch={encounter:30000,metric:"speed",className:"",difficulty:3,partition:1,size:20,region:"eu",page:1};
const row=(killTime:number,region="eu"):RankingEntry=>({position:1,name:"Team",server:"PvP",region,amount:5000,killTime,reportCode:null,fightID:null});
test("all bosses batches the 13 Hyjal fights once and preserves every row and cursor",async()=>{
  const ids=[3337,3338,3345,3346,3341,3342,3343,3344,3340,3347,3348,3339,3349];
  const cache=new Map(),signal=new AbortController().signal;
  let calls=0;
  const request=()=>bossPages(async(q,vars)=>{
    calls++;
    assert.equal(vars.metric,"speed");
    assert.equal(vars.region,"eu");
    assert.equal(q.match(/fightRankings\(/g)?.length,13);
    assert.ok(!q.includes("30000"));
    return {worldData:Object.fromEntries(ids.map(id=>["b"+id,{rows:id}]))};
  },signal,cache,ids,search,(value,s)=>{
    assert.equal(value,s.encounter);
    return {entries:Array.from({length:50},()=>row(123)),more:value===3337};
  });
  const [a,b]=await Promise.all([request(),request()]);
  assert.equal(calls,1);assert.equal(a,b);
  assert.equal(a.flatMap(p=>p.entries).length,650);
  assert.deepEqual(a.filter(p=>p.more).map(p=>p.id),[3337]);
});
test("boss pages preserve role, page and successful siblings",async()=>{
  const pages=await bossPages(async(q,v)=>{
    assert.match(q,/className:\$role/);assert.equal(v.role,"Tanks");
    assert.equal(v.page,2);assert.equal(v.metric,"dps");
    return {worldData:{b11:{rows:[]},b15:null}};
  },new AbortController().signal,new Map(),[11,15],{...search,metric:"tanks",page:2},v=>{
    if(!Array.isArray(v))throw Error("No board");
    return {entries:v,more:false};
  });
  assert.equal(pages[1].error,"No board");assert.deepEqual(pages[0].entries,[]);
});
test("progress uses distinct bosses, earliest kills and realm identity across pages",()=>{
  const pages=[{id:1,entries:[row(50),row(10,"us")],more:true},{id:3,entries:[row(20)],more:false},{id:1,entries:[row(40)],more:false}];
  const rows=progressRows(pages);
  assert.deepEqual(rows.map(r=>[r.guild.region,r.kills.size,r.last]),[["eu",2,40],["us",1,10]]);
  assert.equal(rows[0].kills.get(1)?.killTime,40);
});
test("overlapping pages never double count a report",()=>{
  assert.deepEqual(mergeReports([{code:"a"},{code:"b"}],[{code:"b"},{code:"c"}]).map(x=>x.code),["a","b","c"]);
});
