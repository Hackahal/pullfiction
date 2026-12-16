import assert from "node:assert/strict";
import test from "node:test";
import { creatureClip, creatureGaits } from "../src/creature-clip.ts";
import { animationWindow, type Cue } from "../src/cues.ts";
import type { Appearance, Display } from "../src/appearance.ts";
import type { Unit } from "../src/log.ts";

const sequences = [0,4,5,16,19].map(id=>({
  id, variation:0, duration:500, blendMs:id===19 ? 25 : 150,
}));
function swing(t:number, id:number):Cue {
  return {id:1,instance:1,t,kind:"melee",spell:1,estimated:true,animations:[id]};
}
function fixture(cues:Cue[]=[], breaks:number[]=[], clips=sequences, appearance?:Appearance) {
  const samples = [[0,0],[300,0],[400,1],[500,2],[800,2],[1300,2],[1800,2]]
    .map(([t,x])=>({t,x,y:0,facing:0}));
  const unit:Unit={id:1,instance:1,entry:1,role:"Boss",type:"NPC",track:{samples,breaks}};
  const gaitAt=creatureGaits(unit,cues,appearance);
  return (time:number,origin=0)=>creatureClip(gaitAt,clips,cues,origin,
    animationWindow(cues,time,clips),time);
}

test("quick acceleration retains the partially blended walk on a run, even after seeking",()=>{
  const at=fixture();
  const run=at(325);
  assert.equal(run.id,5);
  assert.equal(run.previous?.id,4);
  assert.equal(run.previous?.previous?.id,0);
  assert.ok(run.previous!.age>0 && run.previous!.age<25);
  assert.equal(at(900).previous,undefined);
  assert.deepEqual(at(325),run);
  assert.deepEqual(fixture()(325),run);
});

test("full-body attacks retain their own clock and blend time across locomotion and restarts",()=>{
  const at=fixture([swing(250,16),swing(360,19),swing(420,19)]);
  assert.equal(at(340).previous?.age,90);
  assert.equal(at(365).previous?.id,16);
  assert.equal(at(365).previous?.previous?.id,0);
  assert.equal(at(385).previous,undefined);
  assert.equal(at(425).previous?.id,19);
  assert.ok(Math.abs(at(425).previous!.elapsed-60)<.002);
  assert.equal(at(930).id,0);
  assert.equal(at(930).previous?.id,19);
  assert.ok(Math.abs(at(930).previous!.elapsed-500)<.002);
  assert.equal(at(1070).previous,undefined);
});

test("respect zero-duration blends, new forms and gaps in position evidence",()=>{
  const cues=[swing(690,16),swing(820,16)];
  assert.equal(fixture(cues)(830,820).previous,undefined);
  assert.equal(fixture(cues,[800])(830).previous?.previous,undefined);
  assert.equal(fixture([swing(690,16)],[800])(810).previous,undefined);
  const instant=sequences.map(s=>s.id===0 ? {...s,blendMs:0} : s);
  assert.equal(fixture(cues,[],instant)(1320).previous,undefined);
});

test("ready stance requires two observed swings, a supported empty-hand clip and continuous coverage",()=>{
  const cues=[swing(600,16),swing(1500,16)];
  const clips=[...sequences,{id:25,variation:0,duration:700,blendMs:125}];
  const at=fixture(cues,[],clips);
  assert.equal(at(580).id,0);
  assert.equal(at(1150).id,25);
  assert.equal(at(1150).previous?.age,50);
  assert.equal(at(1225).previous,undefined);
  assert.equal(at(1500).previous?.id,25);
  assert.equal(fixture(cues)(1150).id,0);
  assert.equal(fixture(cues,[1300],clips)(1150).id,0);
  assert.equal(fixture([cues[0],{...cues[0],kind:"stop",t:1220},cues[1]],[],clips)(1150).id,0);
  const base:Display={entry:1,displayID:1,modelID:1,fileDataID:1,textures:[],extraDisplayID:0,
    bakeFileDataID:0,alpha:255,scale:1,source:"catalog"};
  const appearance:Appearance={id:1,instance:1,entry:1,base,forms:[]};
  const form={start:1250,end:1600,spell:11,entry:2,display:base};
  assert.equal(fixture(cues,[],clips,{...appearance,forms:[form]})(1150).id,0);
  base.equipment=[{displayID:2,fileDataID:2,objectTexture:1,attachment:1,weapon:"melee"}];
  assert.equal(fixture(cues,[],clips,appearance)(1150).id,0);
});
