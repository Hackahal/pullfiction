import test from "node:test";
import assert from "node:assert/strict";
import {defaults,normalizeGraphics,setGraphics} from "../src/graphics.ts";
import {Atmosphere,airBase,tuningBase,coneBase} from "../src/atmosphere.ts";
import {PerspectiveCamera,Vector3} from "three";

test("graphics values migrate safely and respect slider limits",()=>{
  assert.deepEqual(normalizeGraphics(null),defaults);
  assert.deepEqual(normalizeGraphics({shafts:Infinity,vegetation:"invalid",ambient:103,fog:-1,colour:1000}),
    {...defaults,ambient:105,fog:0,colour:180});
});

test("graphics controls reach the lighting grid on a paused frame",()=>{
  const a=new Atmosphere(),camera=new PerspectiveCamera();
  try{
    setGraphics({...defaults,shadows:0,sunlight:50,shafts:150,drift:0,colour:125});
    a.begin(true,[0,0,0]);a.pack(camera,[]);
    assert.deepEqual([...a.value.slice(tuningBase*4,(tuningBase+2)*4)],[0,1,1,1.25,1,1,.75,0]);
  }finally{setGraphics(defaults);}
});

test("environment and spell mist cannot leak across chapters or paused seeks",()=>{
  const a=new Atmosphere(),camera=new PerspectiveCamera();
  a.begin(true,[0,0,0]);
  a.air=new Float32Array(20).fill(.25);
  a.grading=1;
  const v={id:1,instance:1,spell:1,fileDataID:1,kit:1,start:0,end:5000,scale:1,attachment:-1,loop:true};
  const p=new Vector3(0,0,-10),color=new Vector3(.3,.6,1);
  a.spell({...v,plantedAt:0},1200,p,color);
  a.pack(camera,[]);
  assert.equal(a.value[airBase*4],.25);
  assert.equal(a.value[coneBase*4+7],1);
  a.begin(true,[0,0,0]);
  a.spell(v,1200,p,color);
  a.pack(camera,[]);
  assert.equal(a.grading,0);
  assert.equal(a.value[airBase*4],0);
  assert.equal(a.value[coneBase*4+7],0);
});
