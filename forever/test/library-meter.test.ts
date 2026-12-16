import test from "node:test";
import assert from "node:assert/strict";
import {meterSeries,meterSnapshot} from "../src/library-meter.ts";
import {recordedDeaths} from "../src/death-review.ts";
import {metrics,type Metric} from "../src/evidence.ts";

const chapter={id:3,title:"Boss",kind:"Kill" as const,start:1000,duration:10000};
const raw={
  actors:[
    {id:1,type:"Player",name:"One",subType:"Hunter"},
    {id:2,type:"Player",name:"Two",subType:"Priest"},
    {id:3,type:"Pet",petOwner:1},
    {id:4,type:"NPC",name:"Boss"},
  ],
  abilities:[{gameID:32,name:"Bite"}],
  events:[
    {timestamp:1000,type:"damage",sourceID:3,targetID:4,amount:20,abilityGameID:32},
    {timestamp:1001,type:"damage",sourceID:1,targetID:4,amount:40,abilityGameID:2},
    {timestamp:1600,type:"cast",sourceID:1,targetID:4,abilityGameID:2},
    {timestamp:2200,type:"interrupt",sourceID:1,targetID:4},
    {timestamp:2500,type:"damage",sourceID:4,targetID:1,amount:38},
    {timestamp:3000,type:"absorbed",sourceID:2,targetID:1,amount:11},
    {timestamp:3350,type:"heal",sourceID:2,targetID:1,amount:18,overheal:2},
    {timestamp:4500,type:"dispel",sourceID:2,targetID:1},
    {timestamp:9000,type:"death",targetID:1,isFeign:true},
    {timestamp:9800,type:"instakill",targetID:1},
    {timestamp:9800,type:"death",targetID:1,killerID:4,killingAbilityGameID:45},
    {timestamp:11000,type:"damage",sourceID:2,targetID:4,amount:40,abilityGameID:3},
    {timestamp:11001,type:"damage",sourceID:2,targetID:4,amount:10,abilityGameID:3},
  ],
};

test("browser totals match the replay and its spell rows across all metrics",()=>{
  const {hud,evidence}=meterSnapshot(raw,chapter);
  assert.equal(hud.combat.spells[32].name,"Bite");
  for(const key of Object.keys(metrics) as Metric[]){
    const raid=meterSeries(evidence,key);
    const total=hud.actors.reduce((sum,a)=>sum+(a[key].at(-1)?.[1]??0),0);
    assert.equal(raid.series.total,total,key);
    for(const row of raid.rows){
      const detail=meterSeries(evidence,key,row.id);
      assert.equal(detail.rows.reduce((sum,r)=>sum+r.series.total,0),row.series.total);
    }
  }
  const damage=meterSeries(evidence,"damage");
  assert.equal(damage.average(damage.series.total),10);
  assert.deepEqual(damage.rows.map(row=>row.series.total),[60,40]);
  assert.deepEqual(meterSeries(evidence,"damage",1).rows.map(r=>r.id),[2,32]);
  assert.deepEqual(recordedDeaths(evidence,hud.actors).map(d=>[d.t,d.source,d.spell]),[[8800,4,45]]);
});

test("prepared browser snapshots reject the wrong fight or time range",()=>{
  const snapshot=meterSnapshot(raw,chapter);
  assert.equal(meterSnapshot(snapshot,chapter),snapshot);
  assert.throws(()=>meterSnapshot(snapshot,{...chapter,id:12}),/another pull/);
  assert.throws(()=>meterSnapshot(snapshot,{...chapter,start:5000}),/another pull/);
});
