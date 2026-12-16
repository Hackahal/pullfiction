import test from "node:test";
import assert from "node:assert/strict";
import {bindTimelineDrag,panOrigin} from "../src/timeline-scrub.ts";

test("grab pans by pointer distance, bounded by the track, at both timeline scales",()=>{
  for(const scale of [1/.082,120]){
    const initial=30000,duration=120000,span=10000;
    const shifted=panOrigin(initial,47,scale,duration,span);
    assert.ok(Math.abs((initial-shifted)/scale-47)<1e-8);
    assert.equal(panOrigin(initial,10000,scale,duration,span),0);
    assert.equal(panOrigin(initial,-10000,scale,duration,span),duration-span);
    assert.equal(panOrigin(initial,0,scale,duration,span),initial);
    assert.equal(panOrigin(0,-100,scale,5000,span),0);
  }
});

test("secondary drag pans once per frame without seeking or opening the contextual action",t=>{
  let captured=false,menus=0,frame:(()=>void)|undefined;
  const pan:number[]=[],seek:number[]=[];
  class Host extends EventTarget {
    classList={add(){},remove(){}};
    contains(node:unknown){return node===this;}
    oncontextmenu(){menus++;}
    setPointerCapture(){captured=true;}
    releasePointerCapture(){captured=false;}
    hasPointerCapture(){return captured;}
  }
  const host=new Host();
  const mocks={window:new EventTarget(),Element:Host,HTMLElement:Host,
    requestAnimationFrame(fn:()=>void){frame=fn;return 1;},
    cancelAnimationFrame(){frame=undefined;}};
  for(const [key,value] of Object.entries(mocks)){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):Reflect.deleteProperty(globalThis,key));
  }
  const stop=bindTimelineDrag(host as unknown as HTMLElement,(_,start)=>x=>pan.push(x-start),()=>x=>seek.push(x));
  function send(type:string,x:number,button=2){
    const e=Object.assign(new Event(type,{cancelable:true}),{clientX:x,button,isPrimary:true,pointerId:3});
    host.dispatchEvent(e);
    return e.defaultPrevented;
  }
  send("pointerdown",100);
  assert.equal(send("contextmenu",100),true);
  send("pointermove",101);send("pointerup",101);
  assert.equal(menus,1);
  assert.deepEqual(pan,[]);
  send("pointerdown",100);
  send("pointermove",106);send("pointermove",180);
  assert.equal(captured,true);
  frame?.();
  send("pointermove",120);send("pointerup",115);
  assert.deepEqual(pan,[80,15]);
  assert.equal(captured,false);
  assert.equal(menus,1);
  assert.deepEqual(seek,[]);
  send("pointerdown",45,0);send("pointermove",88,0);send("pointerup",92,0);
  assert.deepEqual(seek,[92]);
  send("pointerdown",34);send("pointermove",44);send("pointercancel",44);
  assert.equal(captured,false);
  assert.equal(frame,undefined);
  assert.deepEqual(pan,[80,15]);
  stop();
});
