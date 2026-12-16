import test from "node:test";
import assert from "node:assert/strict";
import {logIndex,logResult,type LogFilter} from "../src/combat-log.ts";
import type {RecordEvent} from "../src/evidence.ts";
import {lastEventIndex} from "../src/event-query.ts";
import {reportSpellArt} from "../tools/report-spells.ts";

test("report-only effects keep their recorded name and use only unambiguous client icons",()=>{
  const rows=[{gameID:31,name:"Trap",icon:"Spell_Fire.jpg"},{gameID:32,name:"Bolt",icon:"bolt.jpg"}];
  const art=reportSpellArt(rows,"71;interface/icons/spell_fire.blp\r\n72;interface/icons/bolt.blp\n73;interface/icons/bolt.blp");
  assert.deepEqual(art.get(31),{name:"Trap",iconFile:71});
  assert.equal(art.get(32)?.iconFile,undefined);
  assert.equal(reportSpellArt(rows,"").get(31)?.name,"Trap");
  assert.equal(art.get(33),undefined);
});

const all:LogFilter={kind:"All",spell:0,search:""};
const events:RecordEvent[]=[
  {timestamp:1099,type:"begincast",sourceID:7,targetID:5,abilityGameID:31},
  {timestamp:1100,type:"interrupt",sourceID:5,targetID:7,abilityGameID:41,extraAbilityGameID:31},
  {timestamp:1100,type:"damage",sourceID:5,targetID:7,targetInstance:2,abilityGameID:131},
  {timestamp:1100,type:"death",killerID:7,killerInstance:2,targetID:5,killingAbilityGameID:31},
  {timestamp:1101,type:"refreshdebuff",sourceID:7,targetID:5},
  {timestamp:1102,type:"absorbed",sourceID:5,targetID:8},
  {timestamp:1103,type:"resourcechange",targetID:9},
];
const filter=logIndex(events,e=>e.type+" "+(e.extraAbilityGameID?"KICK Frost Bolt":""));

test("combat log preserves every record and the order of simultaneous events at both boundaries",()=>{
  assert.deepEqual(filter(all,undefined,1099,1103),events);
  const tie=filter(all,undefined,1100,1100);
  assert.deepEqual(tie,events.slice(1,4));
  assert.equal(lastEventIndex(tie,1099),-1);
  assert.equal(lastEventIndex(tie,1100),2);
});

test("combat log shows both directions for an exact mob instance, including killer credit",()=>{
  const mob={actor:7,id:-12,instance:2,name:"Treant #2"};
  assert.deepEqual(filter(all,mob,0,2000),events.slice(2,4));
  assert.deepEqual(filter({...all,kind:"Deaths",spell:31},mob,0,2000),[events[3]]);
  const player={actor:5,id:5,instance:0,name:"Midori"};
  assert.deepEqual(filter(all,player,0,2000),events.slice(0,6));
});

test("combat log combines secondary spell, exact ID, search, type and interval",()=>{
  const find=(f:Partial<LogFilter>)=>filter({...all,...f},undefined,0,2000);
  assert.deepEqual(find({search:"#31"}),[events[0],events[1],events[3]]);
  assert.deepEqual(find({spell:31,kind:"Interrupts",search:"bolt kick"}),[events[1]]);
  assert.deepEqual(find({kind:"Casts"}),[events[0]]);
  assert.deepEqual(find({kind:"Healing"}),[events[5]]);
  assert.deepEqual(find({kind:"Auras"}),[events[4]]);
  assert.deepEqual(find({kind:"Damage",spell:31}),[]);
});

test("compact outcomes distinguish a missed hit, a critical and a refreshed debuff",()=>{
  assert.equal(logResult({...events[2],amount:0,hitType:0},"0","Damage"),"Miss");
  assert.equal(logResult({...events[2],amount:50,hitType:2},"−50","Damage"),"−50!");
  assert.equal(logResult(events[4],"","Refresh debuff"),"↻Debuff");
});
