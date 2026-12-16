import test from "node:test";
import assert from "node:assert/strict";
import {rankRows,tableRows,reportData} from "../src/library-report-data.ts";
import {phaseWindows} from "../src/library-analysis.ts";
const code="GxCpwQB94D8jnatZ",signal=new AbortController().signal;
test("browserQuery already unwraps the report for gear, phases and official totals",async()=>{
  const feeds=new Map(),calls:string[]=[];
  const data=reportData(()=>({signal,feeds,query:async (q,v)=>{
    calls.push(q);assert.deepEqual(v,{code,fights:[4]});
    return {playerDetails:{data:{playerDetails:{tanks:[{name:"A"}]}}},fights:[{id:4,phaseTransitions:[{id:1,startTime:1000}]}],table:{data:{entries:[{id:1,name:"B",total:0}]}}};
  }}));
  assert.equal((await data.fightDetails(code,4,signal)).data.playerDetails.tanks[0].name,"A");
  await data.fightDetails(code,4,signal);assert.equal(calls.length,1);
  assert.deepEqual(await data.phases(code,4,signal),[{id:1,startTime:1000}]);
  assert.equal(tableRows(await data.table(code,[4],"Threat",signal))[0].total,0);
  assert.equal(calls.length,3);assert.match(calls[2],/dataType:Threat/);
  await assert.rejects(data.table(code,[4],"Ranks",AbortSignal.abort()));
  assert.equal(feeds.size,3);
});
test("report ranks align by player identity, never by order or across mismatched rules",()=>{
  const row=(name:string,rankPercent:number)=>({name,rankPercent,spec:"Fire",class:"Mage",totalParses:100});
  const result=(characters:unknown[],partition=1)=>({data:[{fightID:2,kill:1,encounter:{id:5},partition,difficulty:1,size:20,roles:{dps:{characters}}}]});
  const historical=result([row("A",25),row("B",75)]),today=result([row("B",55),row("A",0)]);
  const rows=rankRows({historical,today},2,5);
  assert.equal(rows[0].historical?.pct,25);assert.equal(rows[0].today?.pct,0);
  assert.equal(rankRows({historical,today},2,6).length,0);
  assert.throws(()=>rankRows({historical,today:result([],2)},2,5),/different/);
  assert.deepEqual(tableRows([{name:"a",id:2,total:null}]),[]);
});
test("phase windows use report time and assign boundary hits only to the new phase",()=>{
  const d={fight:1,start:10000,duration:9000,players:{},owners:{},events:[]};
  const rows=phaseWindows(d,[{id:1,startTime:10000},{id:2,startTime:13500},{id:1,startTime:17500}]);
  assert.equal(rows[0].to,3499);assert.equal(rows[1].from,3500);assert.equal(rows[2].to,9000);assert.equal(rows[2].label,"Phase 1 · 2");
});
