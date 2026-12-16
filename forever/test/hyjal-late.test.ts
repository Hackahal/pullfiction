import assert from "node:assert/strict";
import test from "node:test";
import { hyjalGround, type Row } from "../src/hyjal-ground.ts";
import { readPull } from "../src/log.ts";

const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"}};
const targets={
  1288490:[{effect:179,a:63,areaTrigger:43435}],
  1306794:[{effect:179,a:1,areaTrigger:43966}],
};
const beam={type:"cast",timestamp:1000,sourceID:8,sourceInstance:2,targetID:-1,abilityGameID:1288490};
const contact=(timestamp:number,y:number,targetID=1)=>({...beam,type:"damage",abilityGameID:1300821,
  timestamp,targetID,amount:42,resourceActor:2,x:-100,y});
function locate(events:Row[],selectors:Row=targets) {
  const pull=readPull({gameVersion:"forever",fight:{id:48,startTime:0,endTime:40000,gameZone:{id:2981}},
    actors:[{id:8,type:"NPC",gameID:254160},{id:1,type:"Player"},{id:2,type:"Player"}],events});
  return hyjalGround(pull,events,catalog,selectors).landings;
}

test("Lucent Beam stays at its own opening footprint and excludes secondary contacts",()=>{
  const hits=[contact(1020,400),contact(1060,800,2),{...contact(1070,5000),sourceInstance:3},
    {...contact(1075,4000),tick:true},{...contact(1080,1800),amount:0},contact(3100,3000)];
  const placements=locate([beam,...hits]);
  assert.equal(placements.size,1);
  assert.deepEqual(placements.get(beam),[{x:6,y:1,method:"lucent beam opening footprint",estimated:true,at:1000}]);
  assert.equal(locate([beam,...hits.slice(2)]).size,0);
  assert.equal(locate([beam,...hits],{}).size,0);
});

test("a witnessed primary target outranks estimates, and Lunar Rage originates on its caster",()=>{
  const direct={...beam,targetID:2,resourceActor:2,x:-100,y:1200};
  const rage={...beam,abilityGameID:1306794,timestamp:2000,resourceActor:1,x:-100,y:300};
  const placements=locate([direct,contact(1020,400),rage]);
  assert.deepEqual(placements.get(direct),[{x:12,y:1,method:"lucent beam primary target",estimated:false,at:1000}]);
  assert.deepEqual(placements.get(rage),[{x:3,y:1,method:"lunar rage caster",estimated:false,at:2000}]);
  assert.equal(locate([rage],{1306794:[{effect:179,a:1,areaTrigger:123}]}).size,0);
});
