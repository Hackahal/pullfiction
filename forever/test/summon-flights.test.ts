import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Vector3 } from "three";
import { readPull } from "../src/log.ts";
import { missilePath } from "../src/projectile-path.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const cast={type:"cast",timestamp:1000,sourceID:1,targetID:-1,resourceActor:1,x:-100,y:100,abilityGameID:1293400};
const birth={type:"summon",timestamp:1600,sourceID:1,targetID:2,targetInstance:1,abilityGameID:1293401};
const seen={type:"cast",timestamp:1600,sourceID:2,sourceInstance:1,resourceActor:1,x:-100,y:1000,abilityGameID:1};
const events=[cast,birth,seen];

function fixture() {
  const parent=(trigger:number)=>[{index:0,a:72,b:138,effect:32,chain:0,trigger}];
  const child=()=>[{index:0,a:87,b:0,effect:28,chain:0,trigger:0}];
  const motion={...source,targets:{1293400:parent(1293401),1293401:child(),1293403:parent(1293402),1293402:child()}};
  const info=(id:number)=>({speed:15,visuals:[{id,difficulty:0,conditions:[]}]});
  const visual=(id:number,effect:number)=>({hasMissile:true,events:[],missiles:[{
    id,effect,attachment:-1,destination:34,positioner:0,motion:13,authored:{Flags:262148}}]});
  const fx=(GenericID:number)=>({fileDataID:0,type:2,scale:1,alpha:1,authored:{GenericID}});
  const spells={source,spells:{1293400:info(1),1293403:info(2)},visuals:{1:visual(28714,45092),2:visual(28717,55383)},
    effects:{45092:fx(12349),55383:fx(144304)}};
  const display=(modelID:number,texture:number)=>({modelID,textures:[texture,0,0,0],
    alpha:255,scale:1,extraDisplayID:0,particleColorID:0});
  const model={fileDataID:125958,scale:1};
  const creatures={source:{...source},displays:{12349:display(991,125962),144304:display(17504,125959)},
    models:{991:model,17504:model}};
  function schedule(rows:object[]=events,height:(x:number,y:number)=>number|undefined=()=>0) {
    const raw={gameVersion:"forever",fight:{id:5,startTime:0,endTime:9000},
      actors:[{id:1,type:"NPC"},{id:2,type:"NPC"}],events:rows};
    return readVisuals(raw,readPull(raw),spells,undefined,{motion,creatures,height});
  }
  return {schedule,creatures,motion,spells};
}

test("same-origin volley uses only observed births and both clocks, even when facing conflicts",()=>{
  const {schedule}=fixture();
  const rows=[cast,{...cast,facing:17},{...cast,timestamp:1001},birth,seen,
    {...birth,targetInstance:2,timestamp:1700},{...seen,sourceInstance:2,timestamp:1800,y:1150},
    {...birth,targetInstance:3,timestamp:1800},{...seen,sourceInstance:3,timestamp:1800,x:-1300,y:100},
    {...seen,timestamp:1640,y:1100}];
  const copy=structuredClone(rows), list=schedule(rows);
  assert.deepEqual(rows,copy);
  assert.deepEqual(schedule(rows.toReversed()),list);
  assert.deepEqual(list.map(v=>[v.start,v.end,v.missile?.point?.x,v.missile?.point?.y]),[[1000,1600,10,1],[1000,1800,1,13]]);
  const v=list[0];
  assert.deepEqual([v.kit,v.fileDataID,v.scale,v.missile?.motion,v.missile?.speed],[28714,125958,1,13,15]);
  assert.equal(v.missile?.point?.estimated,false);
  const path=missilePath(v,()=>assert.fail("no homing actor or casting socket"),true,true,{origin:[1,1,0],height:()=>0});
  assert.ok(path);
  const at=(t:number)=>new Vector3().setFromMatrixPosition(path(t,new Matrix4())).toArray();
  assert.deepEqual(at(1600),[9,0,0]);
  assert.ok(Math.abs(at(1300)[2]-1.35)<1e-6);
  assert.deepEqual(at(1000),[0,0,0]);
  assert.deepEqual(at(1600),[9,0,0]);
});

test("the alternate missile uses its own display texture on the same model",()=>{
  const list=fixture().schedule([...events,{...cast,abilityGameID:1293403,timestamp:2000},
    {...birth,abilityGameID:1293402,targetInstance:2,timestamp:2600},{...seen,sourceInstance:2,timestamp:2600}]);
  assert.deepEqual(list.map(v=>[v.kit,v.fileDataID,v.creatureTextures?.[0]]),[[28714,125958,125962],[28717,125958,125959]]);
});

test("no speculative destination, ambiguous source, old life, miss or oversubscribed cast",()=>{
  const {schedule}=fixture();
  for (const rows of [
    [cast,birth], [cast,birth,{...seen,timestamp:1601}], [cast,birth,{...seen,fake:true}],
    [cast,birth,{...seen,sourceInstance:undefined}], [cast,birth,{...seen,sourceInstance:2}],
    [cast,birth,{...seen,y:1300}], [cast,birth,{...seen,hitType:7}],
    [cast,{...cast,timestamp:1001},birth,{...seen,y:1075}],
    [{...cast,hitType:7},birth,seen], [{...cast,fake:true},birth,seen],
    [cast,{...birth,hitType:14},seen], [cast,{...birth,sourceInstance:2},seen],
    [cast,{...birth,targetInstance:undefined},seen], [{...cast,targetID:2},birth,seen],
    [...events,{...seen,y:1001}], [...events,birth], [...events,{...cast,timestamp:1020}],
    [...events,{...cast,abilityGameID:1293401}], [...events,{...seen,timestamp:900}],
    [...events,{type:"death",targetID:1,timestamp:1400}],
    [cast,{type:"death",targetID:2,targetInstance:1,timestamp:1600},birth,seen],
    [cast,{...birth,sourceInstance:1},seen,{...cast,sourceInstance:2}],
    [...events,{type:"death",targetID:2,targetInstance:1,timestamp:1600}],
    [...events,{...birth,targetInstance:2},{...seen,sourceInstance:2}]
  ]) assert.deepEqual(schedule(rows),[],JSON.stringify(rows));
  assert.deepEqual(schedule(events,x=>x===1?undefined:0),[]);
  assert.deepEqual(schedule(events,x=>x===1?0:8),[]);
});

test("reject unsupported builds, selectors, displays and placement",()=>{
  for (const change of [
    (f:ReturnType<typeof fixture>)=>f.creatures.source.buildKey="other",
    (f:ReturnType<typeof fixture>)=>f.motion.targets[1293400][0].trigger=1293402,
    (f:ReturnType<typeof fixture>)=>f.motion.targets[1293401][0].effect=2,
    (f:ReturnType<typeof fixture>)=>f.creatures.displays[12349].textures[0]=0,
    (f:ReturnType<typeof fixture>)=>f.spells.visuals[1].missiles[0].authored.Flags=4,
    (f:ReturnType<typeof fixture>)=>f.spells.visuals[1].missiles[0].motion=0,
    (f:ReturnType<typeof fixture>)=>f.spells.effects[45092].type=0
  ]) {
    const f=fixture();
    change(f);
    assert.deepEqual(f.schedule(),[]);
  }
});
