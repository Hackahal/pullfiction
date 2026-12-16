import {test} from "node:test";
import assert from "node:assert/strict";
import {Vector3} from "three";
import {arrivalOffset,pullCamera,type Departure} from "../src/pull-camera.ts";

const from:Departure={aim:new Vector3(0,0,10),eye:new Vector3(-30,20,50),map:1};
const to=new Vector3(0,180,25),clear=()=>undefined;
const offset=arrivalOffset(from);

test("pull travel starts at the outgoing camera and lands with its zoom and bearing intact",()=>{
  const move=pullCamera(from,1,to,offset,clear),eye=new Vector3(),aim=new Vector3();
  assert.ok(!move.remote&&move.duration>1000);
  assert.equal(move.sample(0,eye,aim),false);
  assert.deepEqual(eye,from.eye);
  assert.deepEqual(aim,from.aim);
  move.sample(move.duration/2,eye,aim);
  assert.equal(aim.y,90);
  assert.ok(eye.z>80);
  const mid=eye.clone();
  assert.equal(move.sample(move.duration+100,eye,aim),true);
  assert.deepEqual(aim,to);
  assert.deepEqual(eye,to.clone().add(offset));
  move.sample(move.duration/2,eye,aim);
  assert.deepEqual(eye,mid);
  assert.ok(pullCamera(from,1,to,offset,clear,true).duration<move.duration);
  assert.equal(pullCamera(from,1,from.aim,offset,clear).duration,0);
});

test("camera checks ridges once and stays low beneath the terrain",()=>{
  const eye=new Vector3(),aim=new Vector3();
  let calls=0;
  const move=pullCamera(from,1,to,offset,(_x,y)=>{
    calls++;
    return y>106&&y<114?{low:90,high:155}:undefined;
  });
  const checks=calls;
  move.sample(move.duration/2,eye,aim);
  assert.ok(eye.z>=160);
  assert.equal(calls,checks);
  const room=pullCamera(from,1,to,offset,()=>({low:500,high:600}));
  room.sample(room.duration/2,eye,aim);
  assert.ok(eye.z<70);
});

test("portal and separate map transitions never fly across the space between worlds",()=>{
  for(const [map,target] of [[2,to],[1,new Vector3(0,9300,50)],[1,new Vector3(0,100,-600)]] as const){
    const path=pullCamera(from,map,target,offset,clear);
    assert.ok(path.remote);
    const eye=new Vector3(),aim=new Vector3();
    path.sample(0,eye,aim);
    assert.deepEqual(aim,target);
    assert.ok(eye.z>target.z+offset.z);
    path.sample(path.duration,eye,aim);
    assert.deepEqual(eye,target.clone().add(offset));
  }
});

test("a panned overhead view starts at its own center, and upward flight settles above the new floor",()=>{
  const view={...from,overhead:{x:10,y:15,span:120,tracking:false,filter:"",names:true,grid:true,radius:10}};
  const path=pullCamera(view,1,to,offset,clear),aim=new Vector3();
  path.sample(0,new Vector3(),aim);
  assert.deepEqual(aim.toArray(),[10,15,10]);
  const fly=arrivalOffset({...from,eye:new Vector3(2,3,7),mode:"fly"});
  assert.ok(fly.z>0&&fly.length()>40);
});
