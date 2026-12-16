import test from "node:test";
import assert from "node:assert/strict";
import {deathGroups,incomingSummary,recordedDeaths,victimHealth,deathCues,deathReplayEnd} from "../src/death-review.ts";
import {leadUp,type Evidence,type RecordEvent} from "../src/evidence.ts";

const death=(t:number,spell=23,source=2,instance=1)=>({id:1,name:"B",t,spell,source,instance});
const row=(t:number,type:string,extra:Partial<RecordEvent>={}):RecordEvent=>({timestamp:t+100,type,targetID:1,...extra});
const data=(...events:RecordEvent[]):Evidence=>({events,players:{1:true},owners:{},fight:1,start:100,duration:20000});

test("replay includes the rig's fall and a hold without crossing a resurrection or pull end",()=>{
  assert.equal(deathReplayEnd(5000,1350,12000),7100);
  assert.equal(deathReplayEnd(5000,2050,12000),7800);
  assert.equal(deathReplayEnd(5000,2050,12000,5700),5699);
  assert.equal(deathReplayEnd(5000,1350,5300),5300);
  assert.equal(deathReplayEnd(5000,undefined,12000),5750);
});

test("combat text uses effective amounts for this victim and stacks simultaneous events on each side",()=>{
  const cues=deathCues([row(10,"damage",{amount:23,overkill:20,abilityGameID:71}),row(10,"damage",{amount:12}),
    row(10,"heal",{amount:12,overheal:55}),row(11,"absorbed",{amount:50}),row(12,"heal",{amount:0}),
    row(13,"damage",{amount:450,targetID:2}),row(14,"death"),row(1160,"damage",{amount:24})],1,100);
  assert.deepEqual(cues.map(c=>[c.at,c.amount,c.side,c.lane]),[[10,23,0,0],[10,12,0,1],[10,12,1,0],[11,50,1,1],[1160,24,0,0]]);
  assert.equal(cues[0].spell,71);
});

test("death patterns keep chronological order and bound the whole group to five seconds",()=>{
  const list=[death(0),death(1,23,4),death(5000),death(5001),death(5050,0),death(5100,0),death(5150,23)];
  const groups=deathGroups(list);
  assert.deepEqual(groups.flat(),list);
  assert.deepEqual(groups.map(g=>g.length),[3,1,1,1,1]);
  assert.deepEqual(deathGroups([death(1,1),death(2,1,2,2),death(3,1,2,2),death(4,1,3)]).map(g=>g.length),[1,2,1]);
});

test("recaps follow the HUD life list and never guess a missing killing spell from adjacent damage",()=>{
  const evidence=data(row(100,"death",{isFeign:true}),row(200,"death",{sourceID:-1,killerID:2,killingAbilityGameID:23}),
    row(201,"death"),row(700,"resurrect"),row(799,"damage",{amount:100,abilityGameID:15}),row(800,"death"));
  const items=recordedDeaths(evidence,[{id:1,name:"B",deaths:[200,800]}]);
  assert.deepEqual(items,[death(200),death(800,0,0)]);
});

test("recap totals separate repeated damage from the killing blow, overkill, shields and outgoing actions",()=>{
  const evidence=data(row(100,"damage",{amount:5000}),row(300,"resurrect"),row(400,"damage",{amount:100,abilityGameID:10}),
    row(500,"damage",{amount:200,abilityGameID:10}),row(600,"damage",{amount:900,targetID:2,sourceID:1}),
    row(700,"heal",{amount:20,overheal:45}),row(800,"absorbed",{amount:50}),
    row(900,"damage",{amount:1,overkill:500,abilityGameID:23}),row(901,"death",{killingAbilityGameID:23}));
  for(const all of [true,false]){
    const {rows}=leadUp(evidence,1,901,5,300,all);
    assert.deepEqual(incomingSummary(rows,1),{damage:301,healing:20,absorbed:50,main:{amount:300,spell:10,hits:2}});
  }
});

test("a health reading belongs to the victim only and zero differs from unknown",()=>{
  const hit=row(1,"damage",{sourceID:2,resourceActor:1,hitPoints:4,maxHitPoints:12});
  assert.equal(victimHealth(hit,1),undefined);
  assert.deepEqual(victimHealth({...hit,targetResources:{hitPoints:0,maxHitPoints:20}},1),{hp:0,max:20});
  assert.deepEqual(victimHealth({...hit,sourceID:1},1),{hp:4,max:12});
  assert.equal(victimHealth({...hit,resourceActor:2,maxHitPoints:3},1),undefined);
});
