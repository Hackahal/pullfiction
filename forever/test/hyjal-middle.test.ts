import assert from "node:assert/strict";
import test from "node:test";
import { hyjalGround } from "../src/hyjal-ground.ts";
import { readPull } from "../src/log.ts";

const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"}};
const rules={
  1289431:[{effect:179,a:63,areaTrigger:42303}],
  1286114:[{effect:6,trigger:1294721,periodMs:1000}],
  1294725:[{effect:32,trigger:1294728}],
};
const row=(abilityGameID:number,t:number,type:string,sourceID:number,targetID:number,x?:number)=>
  ({abilityGameID,timestamp:t+400,type,sourceID,targetID,amount:10,
    ...(x===undefined?{}:{resourceActor:2,x:-100,y:x*100})});
function run(events:object[],targets:object=rules) {
  const pull=readPull({gameVersion:"forever",fight:{id:5,startTime:400,endTime:50400,gameZone:{id:2981}},
    actors:[{id:1,type:"NPC",gameID:250077},{id:2,type:"Player"},{id:3,type:"Player"}],events});
  return hyjalGround(pull,events,catalog,targets);
}

test("Soul Rip anchors one pool per confirmed carrier even with splash, re-entry and movement",()=>{
  const events=[row(1286299,5200,"removedebuff",1,2),row(1269557,5201,"applybuff",2,2),
    row(1269557,5202,"damage",2,3,14),row(1269557,5203,"damage",2,2,17),
    row(1289433,8240,"cast",1,3),row(1289433,8500,"cast",1,2),row(1289433,9500,"damage",1,2,25)];
  const {triggered,landings}=run(events);
  assert.equal(triggered.length,1);
  const [e]=triggered;
  assert.equal(e.sourceID,1);
  assert.equal(e.abilityGameID,1289431);
  const [p]=landings.get(e)!;
  assert.deepEqual([p.x,p.at,p.until,p.estimated],[17,5201,50000,true]);
  assert.equal(run(events.slice(1)).triggered.length,0);
  assert.equal(run(events,{}).triggered.length,0);
  assert.equal(run([events[0],...events.slice(2)]).triggered.length,0);
});

test("Starfall separates channel release from impact, with one marker per observed cluster",()=>{
  const cast=row(1286114,1000,"cast",1,-1);
  const hits=[row(1294728,4013,"damage",1,2,20),row(1294728,4014,"damage",1,3,21)];
  const {triggered,landings}=run([cast,...hits]);
  assert.deepEqual(triggered.map(e=>[e.abilityGameID,e.groundStages,landings.get(e)?.[0].at]),
    [[1294725,["Cast"],2000],[1294725,["Travel End"],4013]]);
  assert.deepEqual([...landings.values()].flat().map(p=>p.x),[20.5,20.5,20.5]);
  assert.equal(run([cast]).landings.size,0);
  assert.equal(run(hits).landings.size,1);
  assert.equal(run([cast,...hits],{}).triggered.length,0);
  assert.equal(run([row(1286114,1100,"cast",1,-1),...hits]).triggered.length,0);
  assert.equal(run([cast,row(1286114,1001,"cast",1,-1),...hits]).triggered.length,0);
});
