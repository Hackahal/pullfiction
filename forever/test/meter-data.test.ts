import test from "node:test";
import assert from "node:assert/strict";
import {buildHud} from "../src/hud-data.ts";
import {pullEvidence} from "../src/evidence.ts";
import {meterDeaths,meterEase,meterIndex,meterRange,standings} from "../src/meter-data.ts";

const chapter={id:56,start:1000,duration:3000};
const raw={actors:[{id:2,type:"Player",name:"B"},{id:1,type:"Player",name:"A"},
  {id:3,type:"Pet",petOwner:1,name:"Pet"},{id:4,type:"NPC",name:"Enemy"}],
  events:[
    {type:"damage",sourceID:2,targetID:4,amount:50,timestamp:1000,abilityGameID:5},
    {type:"damage",sourceID:3,targetID:4,targetInstance:2,amount:35,timestamp:1800,abilityGameID:6},
    {type:"damage",sourceID:1,targetID:4,amount:15,timestamp:2000,abilityGameID:7},
    {type:"damage",sourceID:4,sourceInstance:2,targetID:2,amount:80,timestamp:2100,abilityGameID:9},
    {type:"absorbed",sourceID:1,targetID:2,amount:10,timestamp:2200,abilityGameID:10},
    {type:"heal",sourceID:1,targetID:2,amount:20,timestamp:2250,abilityGameID:11},
    {type:"instakill",targetID:2,timestamp:2300},{type:"death",targetID:2,timestamp:2300},
    {type:"resurrect",targetID:2,timestamp:2500},{type:"death",targetID:2,timestamp:2700},
  ]};
const {actors}=buildHud(raw,chapter),data=pullEvidence(raw,chapter);

test("live meters use the playhead, pull or selected interval and handle ties consistently",()=>{
  const live=standings(actors,"damage",meterRange("live",1000,3000));
  assert.deepEqual(live.rows.map(r=>[r.actor.id,r.n]),[[1,50],[2,50]]);
  assert.equal(live.sum,100);
  assert.equal(live.seconds,1);
  assert.deepEqual(meterRange("pull",1000,3000,[20,200]),[0,3000]);
  assert.deepEqual(meterRange("range",1000,3000),[0,1000]);
  const range=standings(actors,"damage",meterRange("range",1000,3000,[800,1000]));
  assert.equal(range.sum,50);
  assert.equal(range.seconds,.2);
  assert.equal(range.rows.length,1);
  assert.equal(standings(actors,"damage",[50,799]).sum,0);
});
test("hover previews match credited totals, including pets, shield healing and incoming instances",()=>{
  const damage=meterIndex(data,"damage");
  assert.deepEqual(damage(1,[0,1000]),{spells:[[6,35],[7,15]],targets:[["4/2",35],["4/1",15]]});
  assert.deepEqual(damage(1,[1000,1000]).spells,[[7,15]]);
  assert.deepEqual(meterIndex(data,"healing")(1,[0,3000]).targets,[["2/1",30]]);
  assert.deepEqual(meterIndex(data,"taken")(2,[0,3000]).targets,[["4/2",80]]);
});
test("death counts and recaps agree across duplicate records, resurrection and selection",()=>{
  assert.equal(standings(actors,"deaths",[0,2000]).sum,2);
  assert.equal(standings(actors,"deaths",[0,2000]).count,true);
  assert.deepEqual(meterDeaths(actors,[1300,1700],2).map(d=>d.t),[1700,1300]);
  assert.equal(meterDeaths(actors,[1301,1699]).length,0);
});
test("number animation converges monotonically within one live update",()=>{
  assert.equal(meterEase(-1),0);
  assert.equal(meterEase(190),1);
  assert.equal(meterEase(200),1);
  for(let i=1;i<=200;i++)assert.ok(meterEase(i)>=meterEase(i-1));
});
