import { test } from "node:test";
import assert from "node:assert/strict";
import { readPull } from "../src/log.ts";
import { prepareFrame } from "../src/frame.ts";
import { totemPositions } from "../src/totem-positions.ts";
import type { Appearance } from "../src/appearance.ts";
import type { Floor } from "../src/ground.ts";

const floor: Floor = {area:"room",vertices:[[0,0,4],[40,0,4],[0,40,4]],indices:[0,1,2]};
const catalog = {source:{buildKey:"test"},spells:{
  10438:{durationMs:55000}, 10497:{durationMs:300000}, 10587:{durationMs:20000},
  437009:{visuals:[{id:140079}]}
}};
const slot = (a:number) => [{effect:28,a,b:0}];
const motion = {buildKey:"test",targets:{10438:slot(44),10497:slot(42),10587:slot(44),437009:slot(18)}};
const summon = (timestamp=49760, abilityGameID=10438, targetID=57, targetInstance=2) =>
  ({timestamp,type:"summon",sourceID:9,targetID,targetInstance,abilityGameID});
const witness = (timestamp:number,x=5,facing=139) =>
  ({timestamp,type:"cast",sourceID:57,sourceInstance:2,resourceActor:1,x:-100,y:x*100,facing,hitPoints:5});
const call = (timestamp:number) => ({timestamp,type:"cast",sourceID:9,abilityGameID:437009});
const input = (events:object[]) => ({
  gameVersion:"forever",fight:{id:33,startTime:0,endTime:120000},
  actors:[{id:9,type:"Player",subType:"Shaman"},{id:57,type:"Pet",gameID:7402,petOwner:9}],
  events
});
function body(id:number,instance:number,modelID=376): Appearance {
  const water=modelID===374, entry=water?7416:7402;
  return {id,instance,entry,forms:[],base:{
    entry,displayID:water?4587:4589,modelID,fileDataID:water?126041:126012,scale:1,alpha:255,source:"wdb",
    textures:[],extraDisplayID:0,bakeFileDataID:0
  }};
}
function replay(events:object[], modelID=376, data:object=motion) {
  const source=input(events);
  const appearance=body(57,2,modelID);
  source.actors[1].gameID=appearance.entry;
  const pull=readPull(source);
  const unit=pull.units.find(u=>u.id===57 && u.instance===2)!;
  const original=structuredClone(unit.track);
  totemPositions(events,pull,[appearance],catalog,data);
  assert.deepEqual(unit.track,original);
  const frame=prepareFrame({...pull,floor},{start:0});
  return {at:(t:number)=>frame.displayAt(unit,t)!,raw:(t:number)=>frame.positionAt(unit,t)!};
}

test("Searing: hold the witnessed body between casts, independently of seek order and evidence",()=>{
  const {at,raw}=replay([summon(),witness(63993),witness(66405),witness(68818),
    witness(71256),witness(73692),summon(74000,10438,57,3)]);
  const mid=at(71700);
  assert.deepEqual(raw(71700),{kind:"unknown",reason:"sparse"});
  assert.ok(mid.kind==="interpolated" && mid.continuity==="held");
  assert.deepEqual([mid.t,mid.x,mid.y,mid.z,mid.vx,mid.vy],[71700,5,1,4,0,0]);
  assert.equal(at(71256).kind,"observed");
  assert.equal(at(64214).kind,"interpolated");
  assert.equal(at(70300).kind,"interpolated");
  for(const t of [49759,49760,63992,73693,74000])assert.equal(at(t).kind,"unknown");
  assert.deepEqual(at(71700),mid);
});

test("two shamans can have the same fire rig active and replace it independently",()=>{
  const other=(t:number)=>({...witness(t,8),sourceID:168,sourceInstance:1});
  const events=[summon(6104,10438,57,1),{...witness(23957),sourceInstance:1},
    {...summon(24753,10438,168,1),sourceID:11},other(24776),
    {...witness(26377),sourceInstance:1},other(26960),summon(27000,10587,58,1),
    {...witness(30000),sourceInstance:1},other(31000)];
  const source=input(events);
  source.actors.push({id:11,type:"Player",subType:"Shaman"},{id:168,type:"Pet",gameID:7402,petOwner:11});
  const pull=readPull(source);
  totemPositions(events,pull,[body(57,1),body(168,1)],catalog,motion);
  const frame=prepareFrame({...pull,floor},{start:0});
  const visible=(t:number)=>frame(t).filter(({unit,pose})=>unit.type==="Pet" && pose.kind!=="unknown")
    .map(({unit})=>unit.id);
  assert.deepEqual(visible(24753),[57]);
  assert.deepEqual(visible(25000),[57,168]);
  assert.deepEqual(visible(28000),[168]);
});

test("replacing fire leaves water in place and stops the previous fire instance",()=>{
  const events=[summon(50000,10497),witness(51000),summon(52000,10587,58),witness(54000)];
  assert.equal(replay(events,374).at(52500).kind,"interpolated");
  assert.equal(replay([summon(),...events.slice(1)]).at(52500).kind,"unknown");
  assert.equal(replay([summon(),witness(51000),summon(52000,10438,57,3),witness(54000)]).at(52500).kind,"unknown");
});

test("Totemic Call splits one instance even at equal coordinates and in short interpolation gaps",()=>{
  const {at}=replay([call(55000),witness(57000),summon(),witness(51000),witness(54000),
    witness(60000),call(60500),witness(61000,6),witness(64000,6)]);
  for(const t of [52500,58000,62000])assert.equal(at(t).kind,"interpolated");
  for(const t of [54500,55000,56500,60400,60600])assert.equal(at(t).kind,"unknown");
});

test("no carry across removal, owner death, reuse, zone change, expiry or incomplete coverage",()=>{
  for(const boundary of [
    {type:"death",targetID:57,targetInstance:2},{type:"despawn",targetID:57,targetInstance:2},
    {type:"despawn",sourceID:57,sourceInstance:2},{type:"instakill",targetID:9},{type:"zonechange"},summon(52000)
  ])assert.equal(replay([summon(),witness(51000),{timestamp:52000,...boundary},witness(54000)]).at(51500).kind,"unknown");
  assert.equal(replay([summon(),witness(103000),witness(106000)]).at(104000).kind,"unknown");
  assert.throws(()=>readPull({...input([summon(),witness(51000),witness(54000)]),
    stream:{full:[[0,52000],[53000,120000]]}}),/Partial replay coverage/);
});

test("no guessed position for an unproven body, mobile pet, conflicting pose or missing floor",()=>{
  const pair=[witness(51000),witness(54000)];
  for(const events of [pair,[summon(),pair[0]],[{...summon(),fake:true},...pair],
    [{...summon(),sourceID:8},...pair],[summon(),...pair,witness(54000,6)],
    [summon(),pair[0],{...pair[1],isFake:true}],[summon(),pair[0],witness(54000,6)],[summon(),pair[0],witness(54000,5,140)],
    [summon(),witness(51000,60),witness(54000,60)]])
    assert.equal(replay(events).at(52500).kind,"unknown");
  assert.equal(replay([summon(),...pair],999).at(52500).kind,"unknown");
  assert.equal(replay([summon(),...pair],376,{}).at(52500).kind,"unknown");
  assert.equal(replay([summon(),...pair],376,{...motion,buildKey:"wrong"}).at(52500).kind,"unknown");
});
