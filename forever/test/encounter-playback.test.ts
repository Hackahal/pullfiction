import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Scene,Mesh} from "three";
import {breathPatch,onyxiaFlight,eruptionWaves,lavaHits} from "../src/onyxia.ts";
import {lavaEruptions} from "../src/lava-eruptions.ts";
import {program} from "../src/webgpu-shaders.ts";
import {barrowEffects} from "../src/barrow-effects.ts";
import {areaFlight} from "../src/projectile-path.ts";
import {windFields} from "../src/stillwind.ts";
import type {Cue} from "../src/cues.ts";
import type {Unit} from "../src/log.ts";
import type {Visual} from "../src/spell-visuals.ts";

function unit(entry:number,id:number):Unit{
  return {id,entry,instance:1,type:"NPC",role:"Boss",track:{breaks:[],samples:[
    {t:1000,x:10,y:2,facing:0},{t:1500,x:20,y:2,facing:0},{t:5500,x:100,y:2,facing:Math.PI}
  ]}};
}
const cast=(t:number,spell:number):Cue=>({id:1,instance:1,t,spell,kind:"cast",animations:[],estimated:false});

test("Onyxia eruptions follow successful roars and victim evidence, including reverse seeks and clean dodges",()=>{
  const hit={type:"damage",abilityGameID:1297431,timestamp:51220,x:-200,y:1200,resourceActor:2};
  const hits=lavaHits([hit,{...hit,resourceActor:1},{...hit,type:"cast"}],50000);
  assert.deepEqual(hits,[{t:1220,x:12,y:2}]);
  const roar=cast(1000,22686);
  const vents=[{x:12,y:2,z:-85},{x:44,y:2,z:-88}];
  const data={map:249,units:[unit(10184,1)],lavaHits:hits,
    cues:[{...roar,kind:"begin" as const},{...roar,instance:2},roar,cast(5500,22686)]};
  assert.deepEqual(eruptionWaves({...data,map:1},vents),[]);
  const waves=eruptionWaves(data,vents);
  assert.deepEqual(waves.map(w=>w.start),[1000,5500]);
  assert.deepEqual(waves[0].delays,[.22,1]);
  assert.ok(waves[1].delays[0]>waves[1].delays[1]);
  const scene=new Scene(),draw=lavaEruptions(data,vents,scene)!;
  const mesh=scene.getObjectByName("Lava Eruption");
  assert.ok(mesh instanceof Mesh);
  for(const field of program(mesh.material).fields)
    assert.equal(mesh.geometry.getAttribute(field.name).itemSize,field.size);
  draw(999);assert.equal(mesh.visible,false);
  draw(1220);assert.equal(mesh.visible,true);
  const delay=mesh.geometry.getAttribute("delay");
  assert.equal(delay.getX(0),Math.fround(.22));
  assert.equal(mesh.material.uniforms.tint.value.x,.22);
  draw(7500);assert.ok(delay.getX(0)>2);
  draw(1220);assert.equal(delay.getX(0),Math.fround(.22));
  draw(10000);assert.equal(mesh.visible,false);
});

test("Onyxia rises only for an observed air phase and delayed fire advances once",()=>{
  const boss=unit(10184,1),cues=[cast(1000,1297517),cast(6000,18392),cast(15000,22686)];
  assert.equal(onyxiaFlight(boss,cues.slice(-1)),undefined);
  const height=onyxiaFlight(boss,cues)!;
  assert.equal(height(5500),25);
  assert.equal(height(15000),0);
  const v:Visual={id:1,instance:1,spell:1297517,kit:267634,attachment:-1,offset:[10,0,-25],
    fileDataID:166629,plantedAt:1500,scale:1,start:1500,end:5500,loop:true};
  assert.deepEqual(breathPatch(v,cues,boss),{x:20,y:2});
  assert.equal(breathPatch({...v,instance:2},cues,boss),undefined);
});

test("wind uses the matching emitter instance, not the boss heading",()=>{
  const emitter=unit(277865,1);
  assert.deepEqual(windFields({units:[emitter],cues:[{...cast(500,1335354),instance:2},cast(1000,1335354)]}),
    [{x:10,y:2,yaw:0,start:1000,end:6000}]);
});

test("Snowlder respects observed travel even when the wind-up exceeds the flight",()=>{
  const boss=unit(259867,1),player=unit(0,2);
  player.type="Player";
  const pull={map:3052,units:[boss,player],players:new Set([2]),duration:6000,startTime:0} as unknown as Parameters<typeof barrowEffects>[0];
  const kit={effects:[{effect:1,delay:3,scale:1}]};
  const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},kits:{271763:kit},
    effects:{1:{fileDataID:4699058,assetFormat:"m2",alpha:1}}};
  const release={type:"cast",timestamp:1000,sourceID:1,abilityGameID:1302770};
  const impact={type:"damage",timestamp:1500,sourceID:1,targetID:2,abilityGameID:1302846};
  const visuals:Visual[]=[];
  barrowEffects(pull,[release],catalog,visuals,()=>0);
  assert.equal(visuals.length,0);
  barrowEffects(pull,[release,impact],catalog,visuals,()=>0);
  const path=areaFlight(visuals[0].travel!,[0,0,0],()=>0)!;
  const point=(t:number)=>path(t,new Matrix4()).elements.slice(12,15);
  assert.deepEqual(point(1500),[20,2,0]);
  assert.deepEqual(point(1000),[10,2,4]);
  assert.equal(point(1250)[0],15);
  assert.ok(point(1250)[2]>2);
});

test("each advancing image leaves a six-second pool even when all cast together",()=>{
  const units=[unit(259911,1),unit(265728,2)];
  units[1].track={breaks:[],samples:[{x:17,y:22,t:1000,facing:null}]};
  const pull={map:3052,units,players:new Set(),duration:10000,startTime:0} as unknown as Parameters<typeof barrowEffects>[0];
  const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},spells:{1297898:{durationMs:6000}},
    kits:{268019:{effects:[{effect:1,delay:0,scale:2,authored:{AnimKitID:37117}}]}},
    effects:{1:{fileDataID:877441,assetFormat:"m2",alpha:1}}};
  const events=units.map(u=>({type:"cast",timestamp:1000,sourceID:u.id,abilityGameID:1297898}));
  const out:Visual[]=[];
  barrowEffects(pull,events,catalog,out,()=>600);
  assert.deepEqual(out.filter(v=>v.animation===158).map(v=>[v.ground?.point?.x,v.start,v.end,v.clock?.speed]),
    [[10,1200,7000,3],[17,1200,7000,3]]);
});
