import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,Vector3} from "three";
import {flyInput} from "../src/fly-input.ts";

import type {CameraMotion} from "../src/camera-drive.ts";

function input(t:TestContext,motions?:CameraMotion[]){
  const camera=new PerspectiveCamera(),aim=new Vector3(1,0,0),offset=new Vector3();
  const state={map:false,active:false,allowed:true,typing:false};
  const canvas=Object.assign(new EventTarget(),{setPointerCapture(){},style:{removeProperty(){}}});
  const controller=new AbortController();
  t.after(()=>controller.abort());
  let frame:FrameRequestCallback|undefined,now=0;
  const mocks={window:new EventTarget(),performance:{now:()=>now},
    document:Object.assign(new EventTarget(),{activeElement:{closest:()=>state.typing}}),
    requestAnimationFrame(fn:FrameRequestCallback){frame=fn;return 1;},
    cancelAnimationFrame(){frame=undefined;}};
  for(const [key,value] of Object.entries(mocks)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):Reflect.deleteProperty(globalThis,key));
  }
  flyInput(canvas as unknown as HTMLCanvasElement,camera,aim,controller.signal,{
    motion:motions?event=>motions.push(event):undefined,
    allowed:()=>state.allowed,planning:()=>true,active:()=>state.active,
    map:()=>state.map?(x,y)=>{offset.x+=x;offset.y+=y;}:undefined,
    start(){state.active=true;},stop(){state.active=false;},toggle(){},changed(){}
  });
  function key(code:string,type="keydown",ctrlKey=false){
    const e=Object.assign(new Event(type,{cancelable:true}),{code,ctrlKey});
    mocks.window.dispatchEvent(e);return e.defaultPrevented;
  }
  function tick(){const fn=frame;frame=undefined;now+=50;fn?.(now);}
  return {state,key,tick,eye:camera.position,aim,offset,canvas,mocks};
}

test("worker camera forwards input without a HUD frame and stops on focus loss",t=>{
  const sent:CameraMotion[]=[];
  const {canvas,mocks,key,eye}=input(t,sent);
  canvas.dispatchEvent(Object.assign(new Event("pointerdown"),{button:2,clientX:10,clientY:20}));
  mocks.document.dispatchEvent(Object.assign(new Event("mousemove"),{buttons:2,clientX:12,clientY:24}));
  key("KeyW");
  mocks.document.dispatchEvent(Object.assign(new Event("mousemove"),{buttons:2,movementX:3,movementY:-5}));
  key("ShiftLeft");
  key("ShiftLeft","keyup");
  canvas.dispatchEvent(Object.assign(new Event("wheel"),{deltaY:-1,deltaMode:1}));
  mocks.window.dispatchEvent(new Event("blur"));
  assert.deepEqual(sent,[
    {kind:"orbit",dx:2,dy:4},
    {kind:"keys",codes:["KeyW"]},
    {kind:"look",dx:3,dy:-5},
    {kind:"keys",codes:["KeyW","ShiftLeft"]},
    {kind:"keys",codes:["KeyW"]},
    {kind:"zoom",delta:-16},
    {kind:"keys",codes:[]},
  ]);
  assert.equal(eye.length(),0);
});

test("raw camera motion wins over duplicate mouse events for just that drag",t=>{
  const sent:CameraMotion[]=[];
  const {canvas,mocks}=input(t,sent);
  function drag(){canvas.dispatchEvent(Object.assign(new Event("pointerdown"),{button:2,clientX:10,clientY:20}));}
  function move(type:string,x:number){
    mocks.document.dispatchEvent(Object.assign(new Event(type),{pointerType:"mouse",buttons:2,clientX:x,clientY:20}));
  }
  drag();
  move("pointerrawupdate",12);
  move("mousemove",11);
  move("pointerrawupdate",16);
  mocks.window.dispatchEvent(Object.assign(new Event("mouseup"),{button:2}));
  move("pointerrawupdate",19);
  drag();
  move("mousemove",9);
  assert.deepEqual(sent,[{kind:"orbit",dx:2,dy:0},{kind:"orbit",dx:4,dy:0},{kind:"orbit",dx:-1,dy:0}]);
});

test("a map pan stays local in a threaded editor",t=>{
  const sent:CameraMotion[]=[];
  const {state,key,tick,offset}=input(t,sent);
  state.map=true;key("KeyW");tick();key("KeyW","keyup");
  assert.deepEqual(sent,[]);
  assert.equal(offset.x,5);
});

test("the worker receives either strafe key from rest in Plan without a mouse drag",t=>{
  const sent:CameraMotion[]=[];
  const {state,key}=input(t,sent);
  for(const code of ["KeyA","KeyD"]){
    assert.equal(state.active,false);
    assert.ok(key(code));
    key(code,"keyup");
    assert.deepEqual(sent.splice(0),[{kind:"keys",codes:[code]},{kind:"keys",codes:[]}]);
    key("Escape");
  }
});

test("all four plan movement keys can start flight and translate without rotating",t=>{
  const {state,key,tick,eye,aim}=input(t);
  for(const [code,x,y] of [["KeyW",5,0],["KeyA",0,5],["KeyS",-5,0],["KeyD",0,-5]] as const){
    const start=eye.clone();
    assert.ok(key(code));assert.ok(state.active);
    tick();key(code,"keyup");tick();
    assert.deepEqual(eye.clone().sub(start).toArray(),[x,y,0]);
    assert.deepEqual(aim.clone().sub(eye).toArray(),[1,0,0]);
    key("Escape");assert.equal(state.active,false);
  }
});

test("plan flight respects typing, editing shortcuts and in-progress drags",t=>{
  const {state,key,tick,eye}=input(t);
  key("KeyW");tick();state.typing=true;tick();
  assert.equal(key("KeyA"),false);
  state.typing=false;
  key("ControlLeft","keydown",true);
  for(const code of ["KeyA","KeyC","KeyD"])assert.equal(key(code,"keydown",true),false);
  key("ControlLeft","keyup");
  state.allowed=false;assert.equal(key("KeyS"),false);
  state.allowed=true;tick();
  assert.deepEqual(eye.toArray(),[5,0,0]);
});

test("2D pans on screen axes without starting flight or carrying held keys across views",t=>{
  const {state,key,tick,eye,offset}=input(t);
  state.map=true;key("KeyW");tick();key("KeyW","keyup");key("KeyD");tick();
  assert.equal(state.active,false);
  assert.deepEqual(offset.toArray(),[5,-5,0]);
  state.map=false;tick();key("KeyA");tick();
  assert.deepEqual(eye.toArray(),[0,5,0]);
  state.map=true;tick();tick();
  assert.deepEqual(offset.toArray(),[5,-5,0]);
  assert.deepEqual(eye.toArray(),[0,5,0]);
});
