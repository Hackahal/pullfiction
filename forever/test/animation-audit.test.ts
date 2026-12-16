import test from "node:test";
import assert from "node:assert/strict";
import type { Display } from "../src/appearance.ts";
import type { Scene } from "../src/scene.ts";
import { animationAudit } from "../tools/animation-audit.ts";

function model(...ids:number[]) {
  const b=Buffer.alloc(0x14c+68*ids.length);
  b.write("MD20"); b.writeUInt32LE(256,4);
  b.write("PFM1",0x144); b.writeUInt32LE(1,0x148);
  b.writeUInt32LE(ids.length,0x1c); b.writeUInt32LE(0x14c,0x20);
  ids.forEach((id,i)=>{
    b.writeUInt16LE(id,0x14c+68*i);
    b.writeUInt32LE(200,0x14c+68*i+8);
  });
  return b;
}

function fixture(player=false) {
  const base:Display={entry:1,displayID:2,modelID:3,fileDataID:4,classicFileDataID:5,
    textures:[],extraDisplayID:0,bakeFileDataID:0,alpha:255,scale:1,source:"catalog"};
  const unit={id:1,instance:1,entry:1,type:player ? "Player" : "NPC",role:"",
    track:{breaks:[],samples:[0,300,600,900].map(t=>({t,x:player ? t*.007 : 0,y:0,facing:0}))}};
  return {duration:1000,units:[unit],cues:[],
    appearances:[{id:1,instance:1,entry:1,base,forms:[]}]} as unknown as Scene;
}
const cast={id:1,instance:1,kind:"cast" as const,spell:11,t:100,animations:[53,54],estimated:false};

test("actor animation requests use the classic override, selected form and actual client fallback chain",()=>{
  const scene=fixture(),a=scene.appearances[0];
  a.forms.push({start:400,end:700,spell:27,entry:2,display:{...a.base!,classicFileDataID:7}});
  scene.cues=[cast,{...cast,t:450},{...cast,t:700},{...cast,t:800,animations:[]}];
  const calls:string[]=[];
  const failures=animationAudit(scene,key=>{
    calls.push(key);
    return key==="model:id:5" ? model(0,54) : model(0);
  });
  assert.deepEqual(calls.sort(),["model:id:5","model:id:7"]);
  assert.equal(failures.length,1);
  assert.equal(failures[0].at,450);
  assert.equal(failures[0].actor,"1:1");
  assert.equal(failures[0].spell,11);
  assert.match(failures[0].reason,/53\/54.*model:id:7/);
});

test("a missing requested phase fails, but a loop cut short before its start is never demanded",()=>{
  const scene=fixture();
  scene.cues=[{...cast,initial:[52],end:250},{...cast,initial:[52],t:450,end:900}];
  const failures=animationAudit(scene,()=>model(0,52));
  assert.equal(failures.length,1);
  assert.equal(failures[0].at,650);
  assert.match(failures[0].reason,/53\/54/);
});

test("the hold uses the rig selected at handover and is cancelled by an intervening interrupt",()=>{
  const scene=fixture(),a=scene.appearances[0];
  a.forms.push({start:200,end:600,spell:21,entry:2,display:{...a.base!,classicFileDataID:7}});
  scene.cues=[{...cast,initial:[52]}, {...cast,initial:[52],t:700},
    {...cast,t:800,kind:"interrupt",animations:[]}];
  assert.deepEqual(animationAudit(scene,key=>key==="model:id:5" ? model(0,52) : model(0,53)),[]);
});

test("moving players cannot silently substitute Stand or drop an upper-body action",()=>{
  const scene=fixture(true);
  scene.cues=[cast];
  const failures=animationAudit(scene,()=>model(0,53));
  assert.equal(failures.filter(e=>e.reason.includes("gait animation 5")).length,1);
  assert.ok(failures.some(e=>e.reason.includes("upper-body") && e.spell===11));
});
