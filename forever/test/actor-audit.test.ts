import assert from "node:assert/strict";
import test from "node:test";
import type { Display } from "../src/appearance.ts";
import type { Scene } from "../src/scene.ts";
import { actorAudit } from "../tools/actor-audit.ts";

const body: Display = {entry:50,displayID:11,modelID:6,fileDataID:25,alpha:255,scale:1,
  source:"catalog",textures:[],extraDisplayID:0,bakeFileDataID:0};
const sample = (t:number) => ({t,x:1,y:1,facing:null});
function scene(...times:number[]): Scene {
  const identity = {id:8,instance:3,entry:50};
  return {fight:2,title:"",duration:5000,revision:"",version:"",map:12,origin:[0,0,0],
    units:[{...identity,type:"NPC",role:"NPC",track:{samples:times.map(sample),breaks:[]}}],
    floor:{area:"floor",vertices:[[0,0,0],[4,0,0],[0,4,0]],indices:[0,1,2]},
    appearances:[{...identity,base:body,forms:[]}],groups:[],terrain:[],objects:[],particleModels:[],
    ribbonModels:[],effectMeshes:[],resources:[],cues:[],visuals:[],spellNames:{},atlases:{}};
}

test("strict actor checks report unresolved and estimated identities once, including forms", () => {
  const data = scene(20,300,600);
  assert.deepEqual(actorAudit(data),[]);
  data.appearances = [];
  assert.deepEqual(actorAudit(data),[{actor:"8:3",at:20,reason:"missing base display"}]);
  const look = scene().appearances[0];
  data.appearances = [look];
  look.base = {...body,source:"estimate"};
  assert.equal(actorAudit(data)[0].reason,"estimated base display");
  look.base.fallbackRace = 3;
  const form = {spell:81,entry:6,start:100,end:200,display:null};
  look.forms = [form,{...form,start:300,end:350},{...form,start:400,end:500,
    display:{...body,source:"estimate"}}];
  assert.deepEqual(actorAudit(data),[
    {actor:"8:3",at:20,reason:"fallback race"},
    {actor:"8:3",at:100,reason:"missing form display"},
    {actor:"8:3",at:400,reason:"estimated form display"},
  ]);
});

test("invisible helpers need no sustained track; visible summons need a valid stationary interval", () => {
  const data = scene(1000);
  const look = data.appearances[0];
  assert.deepEqual(actorAudit(data),[{actor:"8:3",at:1000,reason:"single position sample"}]);
  look.base = {...body,alpha:0};
  assert.deepEqual(actorAudit(data),[]);
  look.base = body;
  const unit = data.units[0];
  unit.track = {...unit.track,stationary:{start:0,begin:10,cast:1000,end:2000,spell:11,summon:12}};
  assert.deepEqual(actorAudit(data),[]);
  data.floor.indices = [];
  assert.equal(actorAudit(data)[0].reason,"no floor under track");
});

test("isolated sparse samples cannot pass, but legitimate gaps outside a sustained span are allowed", () => {
  assert.equal(actorAudit(scene())[0].reason,"no position samples");
  assert.equal(actorAudit(scene(0,4000))[0].reason,"no continuous position span");
  assert.deepEqual(actorAudit(scene(0,4000,4200)),[]);
});
