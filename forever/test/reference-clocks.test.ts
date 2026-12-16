import assert from "node:assert/strict";
import test from "node:test";
import { referenceClocks } from "../tools/reference-clocks.ts";

const report = {code:"GxCpwQB94D8jnatZ"};
const startTime = 24962;
const fight = {startTime, chapters:[{id:1,startTime,endTime:110000}]};
const raw = {report,fight,actors:[{type:"NPC",id:37}],
  abilities:[{gameID:1250387,name:"Heaven's Wrath"}],
  events:[
    {fight:1,type:"cast",timestamp:startTime+51495,sourceID:37,abilityGameID:1250387},
    {fight:1,type:"damage",timestamp:startTime+71000,targetID:37,resourceActor:2,hitPoints:61,maxHitPoints:100},
    {fight:1,type:"damage",timestamp:startTime+51001,targetID:37,resourceActor:2,hitPoints:20,maxHitPoints:100},
    {fight:1,type:"damage",timestamp:startTime+50999,sourceID:37,sourceResources:{hitPoints:727,maxHitPoints:1000}},
  ]};

test("the common recording offset uses only past HP observations and a nearby matching cast success", () => {
  const [a,b] = referenceClocks(raw);
  assert.deepEqual(a,{fight:1,id:37,stamp:323,at:51000,expectedHP:73,hp:73,
    cast:"Heaven's Wrath",castSpell:1250387,castAt:51495,failures:[]});
  assert.deepEqual(b,{fight:1,id:37,stamp:343,at:71000,expectedHP:61,hp:61,failures:[]});
  assert.deepEqual(referenceClocks({...raw,events:[]})[0].failures,["HP","cast"]);
});

test("no checkpoints from other reports, absent chapters or incomplete stream coverage", () => {
  assert.deepEqual(referenceClocks({...raw,report:{code:"other"}}),[]);
  assert.deepEqual(referenceClocks({...raw,fight:{id:2,startTime,endTime:110000}}),[]);
  assert.deepEqual(referenceClocks({...raw,stream:{full:[[0,80000]]}}),[]);
  assert.equal(referenceClocks({...raw,stream:{full:[[0,85038]]}}).length,2);
});

test("Soul Tether requires the cast's matching channel aura to survive through the anchor", () => {
  const stamp = 4868, at = (stamp-272)*1000+24962, startTime = at-65922;
  const row = {timestamp:at-25021,sourceID:173,targetID:173,abilityGameID:1270498,fight:33};
  const input = {report,fight:{id:33,startTime,endTime:at+20000},actors:[{type:"NPC",id:173}],
    abilities:[{gameID:1270498,name:"Soul Tether"}],
    events:[{...row,type:"cast"},{...row,type:"applybuff"},
      {...row,type:"damage",timestamp:at,resourceActor:1,hitPoints:25,maxHitPoints:100}]};
  assert.equal(referenceClocks(input)[0].castAt,40901);
  const remove = {...row,type:"removebuff",timestamp:at};
  assert.deepEqual(referenceClocks({...input,events:[...input.events,remove]})[0].failures,["cast"]);
});

test("Wild King form checkpoints check actual aura intervals independently from HP", () => {
  const at = (15687-272)*1000+24962;
  const row = {timestamp:at-500,sourceID:335,targetID:335,abilityGameID:1268815,fight:72};
  const input = {report,fight:{id:72,startTime:at-31902,endTime:at+250000},actors:[{type:"NPC",id:335}],
    events:[{...row,type:"applybuff",resourceActor:1,hitPoints:90,maxHitPoints:100},
      {...row,type:"removebuff",timestamp:at+20000}]};
  const clocks = referenceClocks(input);
  assert.equal(clocks.length,5);
  assert.equal(clocks[0].template,256411);
  assert.deepEqual(clocks[0].failures,[]);
  assert.deepEqual(clocks[1].failures,["form"]);
});
