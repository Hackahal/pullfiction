import assert from "node:assert/strict";
import test from "node:test";
import {hyjalGround} from "../src/hyjal-ground.ts";
import {readPull} from "../src/log.ts";

const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
  spells:{1290793:{durationMs:8000},1272594:{durationMs:25000}},
  kits:{252411:{effects:[{id:601763,delay:5}]}}};
const targets={1290793:[{trigger:1290792,b:63,periodMs:1000}],1290792:[{effect:179,areaTrigger:44544}],
  1272591:[{effect:140,trigger:1272594}],1272594:[{effect:179,areaTrigger:40884}]};
function row(abilityGameID:number,timestamp:number,type:string,targetID:number,x?:number) {
  return {abilityGameID,timestamp,type,targetID,sourceID:1,
    ...(x!==undefined && {resourceActor:2,x:-100,y:x*100}),
    ...(type==="damage" && {amount:10,tick:true})};
}
function spots(events:object[],selectors:object=targets) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:0,endTime:90000,gameZone:{id:2981}},
    actors:[{id:1,type:"NPC",gameID:123},{id:2,type:"Player"},{id:3,type:"Player"}],events};
  const ctx=hyjalGround(readPull(raw),events,catalog,selectors);
  return ctx.triggered.map(e=>({spell:e.abilityGameID,...ctx.landings.get(e)![0]}));
}

test("Brand plants once per matched tick, including a final absorb at removal, never on a bystander",()=>{
  const events=[row(1290793,100,"applydebuff",2),row(1290793,1101,"damage",2,4),
    row(1290793,1102,"damage",2,4),row(1313148,1110,"cast",3,24),row(1290793,2100,"damage",3,24),
    row(1290793,2100,"removedebuff",2),{...row(1290793,2110,"damage",2,9),amount:0,absorbed:100},
    row(1290793,3100,"damage",2,14),row(1290793,9100,"cast",3),row(1290793,10100,"damage",3,34)];
  assert.deepEqual(spots(events).map(p=>[p.spell,p.x,p.at,p.estimated]),
    [[1290792,4,1101,false],[1290792,9,2110,false]]);
  assert.deepEqual(spots(events,{...targets,1290792:[{effect:179,areaTrigger:1}]}),[]);
});

test("Rain uses estimated stationary footprints, merging repeated contacts without extending the lifetime",()=>{
  const events=[row(1272606,9000,"applydebuff",2,4),row(1272606,10000,"damage",2,8),
    row(1272606,10100,"removedebuff",2),row(1272606,11000,"applydebuff",3,6),
    row(1272606,12000,"damage",3,8),row(1272606,12100,"removedebuff",3),
    row(1272606,18000,"applydebuff",2,45),row(1272606,18500,"removedebuff",2),
    row(1272606,30000,"applydebuff",3,6),row(1272606,31000,"damage",3,8)];
  const placed=spots(events);
  assert.deepEqual(placed.map(p=>[p.spell,p.at,p.estimated]),
    [[1272594,4000,true],[1272594,13000,true],[1272594,25000,true]]);
  assert.ok(Math.abs(placed[0].x-6)<.01);
  assert.deepEqual(spots(events,{}),[]);
  assert.deepEqual(spots([row(1272606,9000,"cast",2),row(1272606,9010,"applydebuff",2)]),[]);
});
