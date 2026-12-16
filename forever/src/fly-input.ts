import {Vector3,type PerspectiveCamera} from "three";
import type {CameraMotion} from "./camera-drive.ts";
import {flightStep,turn} from "./replay-camera.ts";

export function flyInput(canvas:HTMLCanvasElement,camera:PerspectiveCamera,aim:Vector3,signal:AbortSignal,
  ops:{allowed:()=>boolean;planning:()=>boolean;map:()=>((x:number,y:number)=>void)|undefined;
    motion?:(event:CameraMotion,timeStamp?:number)=>void;interrupt?:()=>void;
    active:()=>boolean;start:()=>void;stop:()=>void;toggle:()=>void;changed:()=>void}){
  const keys=new Set<string>(),direction=new Vector3(),delta=new Vector3();
  let last=0,raf=0,looking=false,held=false,panning=false,streaming=false;
  let x=0,y=0,raw=false;
  function sendKeys(timeStamp?:number){
    streaming=[...keys].some(k=>k.startsWith("Key")||k==="Space");
    ops.motion?.({kind:"keys",codes:streaming?[...keys]:[]},timeStamp);
  }
  const usable=()=>ops.allowed()&&!document.activeElement?.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],dialog");
  function release(){
    looking=false;
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    canvas.style.removeProperty("cursor");
  }
  function endDrag(){
    held=raw=false;
    document.removeEventListener("pointerrawupdate",rawMove,{capture:true});
    if(looking)release();
  }
  function clear(){
    endDrag();keys.clear();cancelAnimationFrame(raf);raf=last=0;
    if(streaming)sendKeys();
  }
  function translate(distance:Vector3){
    camera.position.add(distance);aim.add(distance);
    camera.updateMatrixWorld();ops.changed();
  }
  function step(now:number){
    raf=0;
    const pan=ops.map();
    if(panning!==!!pan||(!pan&&!ops.active())||!usable())return clear();
    const dt=Math.max(0,Math.min(.1,(now-last)/1000));
    last=now;
    if(pan)direction.set(1,0,0);
    else direction.subVectors(aim,camera.position).normalize();
    flightStep(direction,keys,dt,delta);
    if(delta.lengthSq()){
      if(pan)pan(delta.x,delta.y);
      else translate(delta);
    }
    if([...keys].some(k=>k.startsWith("Key")||k==="Space"))raf=requestAnimationFrame(step);
  }
  window.addEventListener("keydown",e=>{
    if(!usable()||e.metaKey||e.altKey||e.defaultPrevented)return;
    const map=!!ops.map(),active=!map&&ops.active();
    if((raf||streaming)&&panning!==map)clear();
    if(e.repeat&&keys.has(e.code)){e.preventDefault();e.stopImmediatePropagation();return;}
    // Reserve Ctrl+A/C/D for plan editing even after entering Fly.
    if(e.ctrlKey&&ops.planning())return;
    if(e.code==="ControlLeft"||e.code==="ShiftLeft"){keys.add(e.code);if(streaming)sendKeys(e.timeStamp);return;}
    if(active&&e.code==="Escape"){
      e.preventDefault();e.stopImmediatePropagation();clear();ops.stop();return;
    }
    if(active&&e.code==="KeyP"&&!e.ctrlKey&&!ops.planning()){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)ops.toggle();return;
    }
    if(!["KeyW","KeyA","KeyS","KeyD","KeyC","Space"].includes(e.code))return;
    if(e.repeat||!active&&(e.ctrlKey||e.code==="Space"||e.code==="KeyC"))return;
    if(e.ctrlKey&&!keys.has("ControlLeft"))return;
    e.preventDefault();e.stopImmediatePropagation();
    panning=map;
    if(!active&&!map){
      ops.start();
      // WASD may be pressed partway through an existing right-drag.
      // OrbitControls already owns capture until that button is released.
      if(held)looking=true;
    }
    keys.add(e.code);
    if(!map&&ops.motion){sendKeys(e.timeStamp);return;}
    if(!raf){last=performance.now();raf=requestAnimationFrame(step);}
  },{capture:true,signal});
  window.addEventListener("keyup",e=>{
    if(!keys.has(e.code))return;
    if(raf){cancelAnimationFrame(raf);step(performance.now());}
    keys.delete(e.code);
    if(streaming)sendKeys(e.timeStamp);
  },{signal,capture:true});
  canvas.addEventListener("contextmenu",e=>e.preventDefault(),{signal});
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==2||ops.map()||!ops.allowed())return;
    ops.interrupt?.();
    held=true;x=e.clientX;y=e.clientY;raw=false;
    // Listen only during a drag. Supporting browsers can deliver these
    // before the next UI animation frame, even when mousemove is coalesced.
    if(ops.motion)document.addEventListener("pointerrawupdate",rawMove,{capture:true,passive:true});
    if(!ops.active()){
      if(ops.motion)canvas.setPointerCapture(e.pointerId);
      return;
    }
    looking=true;canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor="none";
    // Pointer capture continues to work if the host browser declines lock.
    canvas.requestPointerLock?.()?.catch(()=>{});
  },{signal});
  document.addEventListener("pointerlockchange",()=>{
    raw=false;
    if(document.pointerLockElement===canvas&&!looking)release();
    else if(!document.pointerLockElement&&looking)release();
  },{signal});
  function rawMove(e:Event){
    const p=e as PointerEvent;
    if(!held||p.pointerType!=="mouse"||!(p.buttons&2))return;
    if(looking&&!p.movementX&&!p.movementY)return;
    raw=true;
    move(p);
  }
  function move(e:MouseEvent){
    if(held&&ops.motion&&!ops.active()&&!ops.map()&&ops.allowed()&&(e.buttons&2)){
      const dx=e.clientX-x,dy=e.clientY-y;
      x=e.clientX;y=e.clientY;
      if(dx||dy)ops.motion({kind:"orbit",dx,dy},e.timeStamp);
      return;
    }
    if(!looking||!ops.active())return;
    if(!(e.buttons&2)||ops.map()||!ops.allowed())return release();
    if(ops.motion){ops.motion({kind:"look",dx:e.movementX,dy:e.movementY},e.timeStamp);return;}
    direction.subVectors(aim,camera.position);
    const length=direction.length();
    turn(direction.normalize(),e.movementX,e.movementY);
    aim.copy(camera.position).addScaledVector(direction,length);
    camera.lookAt(aim);camera.updateMatrixWorld();ops.changed();
  }
  document.addEventListener("mousemove",e=>{if(!raw)move(e);},{signal});
  window.addEventListener("mouseup",e=>{
    if(e.button===2)endDrag();
  },{signal});
  canvas.addEventListener("pointercancel",clear,{signal});
  canvas.addEventListener("wheel",e=>{
    if(ops.map()||!ops.allowed())return;
    if(ops.motion){
      ops.interrupt?.();
      e.preventDefault();e.stopImmediatePropagation();
      const scale=e.deltaMode===1?16:e.deltaMode===2?100:1;
      ops.motion({kind:"zoom",delta:e.deltaY*scale*(e.ctrlKey&&!keys.has("ControlLeft")?10:1)},e.timeStamp);
      return;
    }
    if(!ops.active())return;
    e.preventDefault();
    translate(direction.subVectors(aim,camera.position).normalize().multiplyScalar(-Math.sign(e.deltaY)*2));
  },{passive:false,capture:!!ops.motion,signal});
  document.addEventListener("focusin",()=>{if(streaming&&!usable())clear();},{capture:true,signal});
  window.addEventListener("blur",clear,{signal});
  document.addEventListener("visibilitychange",clear,{signal});
  signal.addEventListener("abort",clear,{once:true});
  return clear;
}
