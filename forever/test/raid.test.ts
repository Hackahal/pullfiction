import test from "node:test";
import assert from "node:assert/strict";
import {indexRaid,playlist} from "../src/raid.ts";
import {readPull} from "../src/log.ts";
import {readRoster} from "../src/roster.ts";

const chapters=[
  {id:1,startTime:1000,endTime:4000,encounterID:8,kill:false},
  {id:2,startTime:4010,endTime:4010},
  {id:3,startTime:5000,endTime:6000},
  {id:4,startTime:8000,endTime:9000,encounterID:8,kill:true},
];
const events=[{type:"combatantinfo",timestamp:1000,fight:1,sourceID:1,gear:[{id:12}]},
  {type:"damage",sourceID:1,timestamp:5010},{type:"death",targetID:1,timestamp:5020,fight:1},
  {type:"combatantinfo",timestamp:8000,fight:4,sourceID:1,gear:[{id:26}]}];
const raid=indexRaid({gameVersion:"forever",fight:{chapters},actors:[{id:1,type:"Player"}],events});

test("the strict ledger detects orphaned, ambiguous and malformed records before chapter grouping",()=>{
  const report=indexRaid({fight:{chapters:[...chapters,{id:5,startTime:2000,endTime:2500}]},
    events:[{timestamp:2200},{fight:4,timestamp:8000},{timestamp:4001},{fight:9,timestamp:1050},null]});
  assert.deepEqual(report.accounting,{records:5,unassigned:3,ambiguous:1});
});

test("raid clock advances through wipes, trash and kills with exact seek boundaries",()=>{
  const {items,locate,length}=playlist(raid.chapters);
  assert.deepEqual(items.map(c=>c.kind),["Wipe","Trash","Kill"]);
  assert.equal(length,5000);
  assert.deepEqual(locate(3000),{item:items[1],local:0});
  assert.equal(locate(3000).item.start,5000);
  assert.deepEqual(locate(5000),{item:items[2],local:1000});
  assert.equal(locate(2999).local,2999);
});

test("only outfit history can cross into trash without combatantinfo",()=>{
  const raw=raid.source(3), pull=readPull(raw,3);
  assert.equal(raw.events.length,1);
  assert.deepEqual(pull.players.get(1)?.breaks,[]);
  const player=readRoster(raw,pull,undefined,"").get(1)!;
  assert.equal(player.priorGearTime,1000);
  assert.deepEqual(player.gear,[{id:12,slot:0}]);
  const last=raid.source(4), final=readRoster(last,readPull(last,4),undefined,"").get(1)!;
  assert.deepEqual(final.gear,[{id:26,slot:0}]);
  assert.equal(final.priorGearTime,undefined);
});
