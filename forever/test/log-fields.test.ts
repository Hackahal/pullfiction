import assert from "node:assert/strict";
import test from "node:test";
import { logFields, type FieldRow } from "../tools/log-fields.ts";
import { readPull } from "../src/log.ts";

const field=(rows:FieldRow[],path:string)=>rows.find(r=>r.path===path);

test("read counts are per event, independent of key enumeration, presence checks and audit passes",()=>{
  const raw={actors:[{id:3}],events:[
    {type:"damage",timestamp:40,amount:0,critical:false,extra:null},
    {type:"damage",timestamp:10,amount:10,critical:true,extra:null},
    {type:"heal",timestamp:15,amount:1},
  ]};
  const {instrumented,summary}=logFields(raw);
  const wrapped=instrumented as typeof raw;
  assert.equal(wrapped.actors,raw.actors);
  assert.notEqual(wrapped.events[0],raw.events[0]);
  assert.equal(wrapped.events[0],wrapped.events[0]);
  const event=wrapped.events[0];
  assert.equal("amount" in event,true);
  assert.ok(Object.hasOwn(event,"critical"));
  assert.deepEqual(Object.keys(event),Object.keys(raw.events[0]));
  for (const key in event) assert.ok(key);
  assert.ok(summary().every(r=>!r.read));
  assert.equal(event.amount,0);
  assert.equal(event.amount,0);
  assert.equal(event.critical,false);
  const rows=summary();
  assert.deepEqual(rows,summary());
  assert.deepEqual(field(rows,"damage.amount"),{path:"damage.amount",read:1,present:2,example:10});
  assert.equal(field(rows,"damage.critical")?.read,1);
  assert.equal(field(rows,"heal.amount")?.read,0);
  assert.equal(field(rows,"damage.type")?.example,10);
  assert.equal(field(rows,"damage.extra"),undefined);
  assert.equal(wrapped.events[1].amount,10);
  assert.deepEqual(field(summary(),"damage.amount"),{path:"damage.amount",read:2,present:2});
  assert.equal(field(rows,"damage.amount")?.read,1);
});

test("nested arrays aggregate sibling fields but keep separate access bits through wide objects and indexes",()=>{
  const stats=Object.fromEntries(Array.from({length:80},(_,i)=>["f"+i,i]));
  const gear=Array.from({length:70},(_,id)=>({id,gems:[{id},{id}]}));
  const raw={events:[{timestamp:0,type:"combatantinfo",gear,stats}]};
  const {instrumented,summary}=logFields(raw);
  const [event]=(instrumented as typeof raw).events;
  summary();
  assert.equal(event.gear[63].gems[1].id,63);
  assert.equal(event.gear[63].gems[1].id,63);
  assert.equal(event.gear[31].id,31);
  assert.equal(event.gear[69].id,69);
  assert.equal(event.stats.f64,64);
  assert.equal(event.stats.f31,31);
  const rows=summary();
  const get=(path:string)=>field(rows,"combatantinfo."+path)!;
  assert.equal(get("gear").read,1);
  assert.deepEqual(get("gear[]"),{path:"combatantinfo.gear[]",read:3,present:70,example:0});
  assert.equal(get("gear[].id").read,2);
  assert.equal(get("gear[].gems[].id").present,140);
  assert.equal(get("gear[].gems[].id").read,1);
  assert.equal(get("stats.f0").read,0);
  assert.equal(get("stats.f32").read,0);
  assert.equal(get("stats.f31").read,1);
  assert.equal(get("stats.f64").read,1);
});

test("actual pull extraction reads positions without touching unrelated combat data",()=>{
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:2000},
    actors:[{id:1,type:"Player"},{id:2,type:"NPC"}],events:[
      {type:"damage",timestamp:1050,sourceID:1,targetID:2,abilityGameID:40,amount:25,
        targetResources:{x:500,y:1000,facing:0,armor:180},sourceResources:{x:1000,y:500,health:400}}
    ]};
  const {instrumented,summary}=logFields(raw);
  assert.deepEqual(readPull(instrumented),readPull(raw));
  const rows=summary();
  assert.equal(field(rows,"damage.targetResources.x")?.read,1);
  assert.equal(field(rows,"damage.targetResources.armor")?.read,0);
  assert.equal(field(rows,"damage.sourceResources.y")?.read,1);
  assert.equal(field(rows,"damage.sourceResources.health")?.read,0);
  assert.equal(field(rows,"damage.amount")?.read,0);
});
