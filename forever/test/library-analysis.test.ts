import test from "node:test";
import assert from "node:assert/strict";
import {comparison,aligned,scoped,matching,pivot,uptime,readScope,queryString} from "../src/library-analysis.ts";
import {editorLink,launchRange,launchSubject} from "../src/library-launch.ts";
import {distribution,quantile,parseHistory,raceRows,starRows,progression} from "../src/library-insights.ts";
import {contributions,metrics,type Metric,type Evidence} from "../src/evidence.ts";
import type {Listing} from "../src/library-wcl.mjs";

const data:Evidence={fight:1,start:10000,duration:9000,players:{1:true,2:true},owners:{4:1},events:[
  {type:"cast",timestamp:10000,sourceID:1,abilityGameID:40},
  {type:"damage",timestamp:11000,sourceID:4,targetID:3,abilityGameID:7,amount:10},
  {type:"damage",timestamp:11500,sourceID:1,targetID:3,abilityGameID:7,amount:17,hitType:2},
  {type:"damage",timestamp:12000,sourceID:3,targetID:1,abilityGameID:8,amount:50},
  {type:"absorbed",timestamp:12000,sourceID:2,targetID:1,amount:20},
  {type:"heal",timestamp:12500,sourceID:2,targetID:1,amount:15,overheal:30},
  {type:"cast",timestamp:13000,sourceID:3,abilityGameID:40},
  {type:"interrupt",timestamp:13500,sourceID:1,targetID:3,abilityGameID:9,extraAbilityGameID:41},
  {type:"dispel",timestamp:14500,sourceID:2,targetID:1,abilityGameID:50},
  {type:"death",timestamp:19000,targetID:1,killerID:3}
]};
test("every drilldown reconciles with meter credit across pets, absorbs, healing, target and time filters",()=>{
  for(const scope of [{},{noPets:true},{target:1},{from:1000,to:2000}]){
    const d=scoped(data,scope);
    for(const id of [0,1,2])for(const amount of Object.keys(metrics) as Metric[]){
      const rows=matching(d,{amount},id,{},{});
      const sum=contributions(d,amount,[0,d.duration],id).reduce((n,r)=>n+r.value,0);
      assert.equal(comparison(d,id).totals[amount],sum);
      for(const axis of ["source","target","spell","school","result","type"])
        assert.equal(pivot(d,rows,axis).reduce((n,r)=>n+r.value,0),sum);
    }
  }
  assert.equal(comparison(data,1).totals.damage,27);
  assert.equal(comparison(scoped(data,{noPets:true}),1).totals.damage,17);
  assert.equal(comparison(data,2).totals.healing,35);
  assert.equal(matching(data,{search:"critical bolt"},1,{},{7:{name:"Shadow Bolt"}}).length,1);
  assert.equal(matching(data,{side:"hostile",type:"death"},1,{},{}).length,1);
});
test("cast alignment matches time, includes the final tick, and rejects absent casts",()=>{
  const b=scoped(data,{from:2000,to:9000}),pair=aligned(data,b,40,1)!;
  assert.equal(pair.duration,6000);assert.equal(pair.right.start,13000);
  assert.deepEqual(comparison(pair.right,1).deaths,[6000]);
  assert.equal(aligned(data,b,40,2),undefined);
  assert.equal(uptime([{start:100,end:500},{start:300,end:1000},{start:1200,end:1600}],200,1300),900);
});
test("events preserve filters, including zero IDs, and never trust unknown metrics",()=>{
  const q={from:0,to:6000,spell:0,search:"Rage + /",noPets:true,amount:"damage" as const};
  const parsed=readScope(new URLSearchParams(queryString(q)));
  for(const [k,v] of Object.entries(q))assert.equal(parsed[k as keyof typeof parsed],v);
  assert.equal(readScope(new URLSearchParams("amount=constructor")).amount,undefined);
});
test("launch keeps a full run, clamps time and never follows an ambiguous character",()=>{
  const link=editorLink("/?fight=2&run=abc&timeline=raid",{code:"R",fight:2,name:"Mira",view:"map",ms:9000,spell:42},6500);
  const p=new URLSearchParams(link.slice(2));
  assert.deepEqual(["run","timeline","ms","workspace","reviewSpell"].map(k=>p.get(k)),["abc","raid","6500","map","42"]);
  const players=[{id:2,name:"Mira"},{id:4,name:"mira"}];
  assert.equal(launchSubject(p,players),0);p.set("subject","4");assert.equal(launchSubject(p,players),4);
});
test("the selected browser interval arrives as an editable timeline range",()=>{
  const link=editorLink("/?fight=2",{code:"R",fight:2,view:"plan",from:1200,to:21000},17500);
  const params=new URLSearchParams(link.slice(2));
  assert.deepEqual(launchRange(params,17500),[1200,17500]);
  assert.equal(launchRange(params,1000),undefined);
  assert.equal(launchRange(new URLSearchParams(),1000),undefined);
});
test("percentiles keep zeros, use the nearest replayable result and never pool specs",()=>{
  assert.equal(quantile([],0.5),undefined);assert.equal(quantile([0,5,10,15],0.5),7.5);
  const result=distribution([0,10,25,100].map((amount,i)=>({name:"A",spec:i===3?"B":"A",amount,server:"EU",position:null,
    reportCode:i===1?null:"GxCpwQB94D8jnatZ",fightID:1})));
  assert.equal(result.length,2);assert.equal(result[1].value,10);
  assert.equal(result[1].example?.amount,0);assert.equal(result[1].max,25);
});
test("first kill and best wipe count duplicate uploads only once with positive roster evidence",()=>{
  function log(code:string,startTime:number,kill=false):Listing{
    return {code,title:"Run",startTime,endTime:startTime+60000,visibility:"public",zone:null,owner:null,
      guild:{name:"G",server:{slug:"pvp",region:{slug:"eu"}}},
      masterData:{actors:["A","B"].map((name,id)=>({id:id+1,name,subType:"Mage"}))},
      fights:[{id:1,name:"B",startTime:0,endTime:60000,encounterID:3337,kill,completeRaid:false,size:20,difficulty:1,
        fightPercentage:12,gameZone:null,enemyNPCs:[],friendlyPlayers:[2,1]}]};
  }
  const [g]=progression([log("C",200000,true),log("A",500),log("B",900)]);
  assert.equal(g.kills,1);assert.equal(g.toFirst,2);assert.equal(g.best?.c.remaining,12);
  assert.equal(progression([log("A",500),{...log("B",900),guild:null}])[0].rows.length,2);
});
test("profiles separate historical from today, unknown standings never become scores",()=>{
  const [r]=parseHistory({ranks:[{amount:0,rankPercent:50,historicalPercent:49,report:{code:"bad",fightID:2}}]});
  assert.equal(r.percentile,50);assert.equal(r.today,undefined);assert.equal(r.historical,49);assert.equal(r.code,undefined);
  assert.equal(raceRows([{name:"A",kills:15},{name:"B",kills:0}],13).length,1);
  assert.deepEqual(starRows({allStars:[{points:"unknown"}]}),[]);
});
