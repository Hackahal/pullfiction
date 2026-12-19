import assert from "node:assert/strict";
import test from "node:test";
import {PerspectiveCamera} from "three";
import {Atmosphere,fogBase,fogLimit} from "../src/atmosphere.ts";
import {readEnvironment,type FogBox} from "../src/environment.ts";

function chunk(tag:string,body:Buffer){
  const header=Buffer.alloc(8);
  header.write([...tag].reverse().join(""));
  header.writeUInt32LE(body.length,4);
  return Buffer.concat([header,body]);
}
function floats(bytes:Buffer,at:number,...values:number[]){
  values.forEach((v,i)=>bytes.writeFloatLE(v,at+4*i));
}

test("repeated fog extensions join by ID and transform into positive view depth",()=>{
  const fog=Buffer.alloc(104),extra=Buffer.alloc(96),unrelated=Buffer.alloc(96);
  floats(fog,0,.2,1,.3,.08);
  floats(fog,28,15000,100,300);
  floats(fog,44,0,0,0,1);
  fog.writeUInt32LE(12,100);
  extra.writeUInt32LE(12,68);
  floats(extra,4,50,100,200);
  const {fogs}=readEnvironment(Buffer.concat([chunk("VFEX",unrelated),chunk("VFOG",fog),chunk("VFEX",extra)]));
  assert.deepEqual(fogs[0].extent,[50,100,200]);
  const a=new Atmosphere(),camera=new PerspectiveCamera();
  camera.position.set(15025,100,400);
  camera.updateMatrixWorld();
  a.begin(true,[0,0,0]);
  a.fog(camera,fogs);
  const rows=a.value.slice(fogBase*4,fogBase*4+16);
  assert.equal(rows[3],.5);
  assert.equal(rows[11],.5);
  assert.equal(rows[10],Math.fround(-1/200));
  assert.equal(rows[13],1);
  assert.equal(rows[15],Math.fround(.08));
  a.begin(true,[0,0,0]);
  a.fog(camera,[]);
  assert.equal(a.value[fogBase*4+15],0);
});

test("MPL3 retains the original point attenuation range and color",()=>{
  const point=Buffer.alloc(56);
  point.writeUInt32LE(0xffa020,4);
  floats(point,8,7,8,9,2,30,.5);
  assert.deepEqual(readEnvironment(undefined,chunk("MPL3",point)).points,
    [{position:[7,8,9],start:2,end:30,power:.5,color:0xffa020}]);
  assert.throws(()=>readEnvironment(chunk("VFOG",Buffer.alloc(100))),/stride/);
  assert.deepEqual(readEnvironment(),{fogs:[],points:[]});
});

test("local fog survives overlapping broad layers and clears on a camera change",()=>{
  const a=new Atmosphere(),camera=new PerspectiveCamera(60,1,.1,240);
  const local:FogBox={id:1,position:[0,0,0],extent:[20,20,20],rotation:[0,0,0,1],color:[0,1,0],density:.08};
  const broad:FogBox[]=Array.from({length:fogLimit+2},(_,i)=>({
    ...local,id:i+2,extent:[3000,3000,100],color:[1,1,1],density:.1
  }));
  a.begin(true,[0,0,0]);
  a.fog(camera,[...broad,local]);
  const start=fogBase*4;
  assert.deepEqual([...a.value.slice(start+12,start+15)],[0,1,0]);
  assert.equal(a.value[start+31],Math.fround(.1));
  // These boxes still enclose the eye in their bounding spheres.
  camera.position.z=700;
  camera.updateMatrixWorld();
  a.fog(camera,broad);
  assert.ok(a.value.slice(start).every(x=>x===0));
});
