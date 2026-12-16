import test from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {CameraDrive} from "../src/camera-drive.ts";

const anchor={eye:[0,0,0],aim:[10,0,0],height:1000,automatic:"fly" as const,cameraEpoch:1};
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+" vs "+expected);

test("the render clock advances flight without a replay tick or another input message",()=>{
  const drive=new CameraDrive();
  drive.sync(anchor,0);
  drive.apply({kind:"keys",codes:["KeyW"]},10);
  for(let i=1;i<=60;i++){
    drive.advance(10+i*1000/120);
    near(drive.eye.x,100*i/120);
    near(drive.aim.x-drive.eye.x,10);
  }
  drive.apply({kind:"keys",codes:[]},515);
  drive.advance(700);
  near(drive.eye.x,50.5);
  assert.equal(drive.moving,false);
});

test("right drag turns in flight before applying more movement and zoom",()=>{
  const drive=new CameraDrive();
  drive.sync(anchor,0);
  drive.apply({kind:"keys",codes:["KeyW"]},0);
  drive.apply({kind:"look",dx:Math.PI/.006,dy:0},50);
  drive.advance(100);
  near(drive.eye.x,5);near(drive.eye.y,-5);
  drive.apply({kind:"zoom",delta:-100},100);
  near(drive.eye.y,-7);
  drive.apply({kind:"keys",codes:["KeyD","ShiftLeft"]},100);
  drive.advance(150);
  near(drive.eye.x,-20);
});

test("an orbit rotates around the pivot and clamps wheel zoom to the editor limits",()=>{
  const drive=new CameraDrive();
  const pivot=new Vector3(10,0,0);
  drive.sync({...anchor,automatic:"boss"},0);
  drive.apply({kind:"orbit",dx:250,dy:125},3);
  assert.deepEqual(drive.aim,pivot);
  near(drive.eye.distanceTo(pivot),10);near(drive.eye.y,Math.sqrt(50));near(drive.eye.z,Math.sqrt(50));
  drive.apply({kind:"zoom",delta:100},4);
  near(drive.eye.distanceTo(pivot),10/.95);
  drive.apply({kind:"zoom",delta:100000},5);
  near(drive.eye.distanceTo(pivot),400);
  drive.apply({kind:"zoom",delta:-100000},6);
  near(drive.eye.distanceTo(pivot),5);
});

test("HUD echoes cannot move the camera back and switching away clears held keys",()=>{
  const drive=new CameraDrive();
  drive.sync(anchor,0);
  drive.apply({kind:"keys",codes:["Space"]},0);
  drive.advance(50);
  drive.sync(anchor,50);
  drive.advance(100);
  near(drive.eye.z,10);
  drive.sync({...anchor,cameraEpoch:2,eye:[3,4,5]},110);
  assert.equal(drive.moving,false);
  assert.deepEqual(drive.snapshot(drive.eye,drive.aim),{epoch:2,eye:[3,4,5],aim:[10,0,0]});
  drive.sync({...anchor,cameraEpoch:undefined},120);
  drive.apply({kind:"keys",codes:["KeyW"]},130);
  assert.equal(drive.enabled,false);
  assert.equal(drive.snapshot(drive.eye,drive.aim),undefined);
});
