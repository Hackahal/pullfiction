import test from "node:test";
import assert from "node:assert/strict";
import {ownedUnits,statistics,statisticRate} from "../src/statistics.ts";
import {contributions,type Evidence,type RecordEvent} from "../src/evidence.ts";

const damage=(t:number,amount:number|undefined,sourceID=1,targetID=3):RecordEvent=>({
  type:"damage",sourceID,targetID,timestamp:100+t,abilityGameID:40,amount
});
const make=(...events:RecordEvent[]):Evidence=>({events,players:{1:true,2:true},owners:{4:1},schools:{40:4},duration:1000,start:100,fight:1});

test("zeroes stay inspectable without adding unknown amounts or changing credited totals",()=>{
  const data=make({...damage(0,0),hitType:0},damage(0,undefined),{...damage(500,90,4),hitType:2},damage(1000,10,2));
  const table=statistics(data,"damage",[0,1000],"player","included",[]);
  assert.deepEqual(table.groups.map(g=>[g.key,g.total,g.zero,g.critical,g.petTotal]),[["1",90,1,1,90],["2",10,0,0,0]]);
  assert.equal(table.total,100);
  assert.deepEqual(contributions(data,"damage",[0,1000]).map(r=>r.value),[90,10]);
  assert.deepEqual(statistics(data,"damage",[0,0],"outcome","included",[]).groups.map(g=>g.key),["Miss"]);
  assert.equal(statisticRate("damage",90,[200,200]),undefined);
  assert.equal(statisticRate("casts",2,[200,5200]),24);
});
test("source and target filters preserve instances, ownership, school and inclusive endpoints",()=>{
  const data=make(...[1,2].flatMap(sourceInstance=>[1,2].map(targetInstance=>({...damage(77,10,4),sourceInstance,targetInstance}))));
  const view=statistics(data,"damage",[77,77],"spell","only",[
    {pivot:"player",key:"1"},{pivot:"source",key:"4/2"},{pivot:"target",key:"3/1"},{pivot:"school",key:"Fire"}
  ]);
  assert.equal(view.groups[0].key,"40");assert.equal(view.total,10);
  assert.deepEqual(view.rows.map(r=>r.event),[data.events[2]]);
  assert.equal(statistics(data,"damage",[0,1000],"player","excluded",[]).total,0);
});
test("pet recipient opt-in and healer source policy are independent",()=>{
  const data=make(damage(0,24,3,1),damage(1,51,3,4),{...damage(2,0,4,1),type:"heal",overheal:27},
    {...damage(3,10,4,1),type:"absorbed"});
  assert.equal(contributions(data,"taken",[0,1000]).length,1);
  assert.deepEqual((["excluded","included","only"] as const).map(mode=>statistics(data,"taken",[0,1000],"player",mode,[]).total),[24,75,51]);
  const heal=statistics(data,"healing",[0,1000],"outcome","only",[]);
  assert.equal(heal.total,10);assert.equal(heal.rows.length,2);
  assert.equal(statistics(data,"overheal",[0,1000],"spell","only",[]).total,27);
  assert.equal(statistics(data,"shields",[0,1000],"player","only",[]).total,10);
});
test("pet evidence keeps repeated summons, includes uncredited activity and counts a self event once",()=>{
  const summon={...damage(0,undefined,1,4),type:"summon"};
  const data=make(summon,{...summon,timestamp:102},{...damage(4,undefined,4,4),type:"cast"},
    {...damage(4,undefined,4),type:"resourcechange",sourceInstance:2},damage(10,20,4));
  const [first,second]=ownedUnits(data,[0,10]);
  assert.equal(first.summons.length,2);assert.equal(first.casts,1);assert.equal(first.damage,20);
  assert.equal(first.events.length,4);assert.deepEqual(second.events,[data.events[3]]);
  assert.deepEqual(ownedUnits(data,[5,9]),[]);
});
