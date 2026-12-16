import test from "node:test";
import assert from "node:assert/strict";
import {analyze,frameRecorder,timelineTrace,type ProfileFrame} from "../src/frame-profile.ts";
import {Mesh,ShaderMaterial,type WebGLRenderer} from "three";

const info={render:{calls:10,triangles:42},memory:{textures:3,geometries:2}};

test("frame intervals include scheduling gaps and delayed GPU results keep their originating frame",()=>{
  const r=frameRecorder();
  const t=performance.now()-100;
  r.begin(33,1300,t,t+2);
  r.mark("actors",t+6);r.mark("actors",t+8);
  r.end(info);
  const end=r.frames[0].end-performance.timeOrigin;
  r.begin(34,1400,end+20,end+20);
  r.gpu(0,7,5);
  const [f]=r.complete();
  assert.equal(f.seq,33);
  assert.equal(f.parts.actors,6);
  assert.equal(f.parts.wait,2);
  assert.equal(f.parts.gap,20);
  assert.equal(f.gpu,7);
  assert.equal(f.gpuScene,5);
  assert.equal(r.complete().length,1);
  assert.equal(r.frames[1].gpu,undefined);
  r.reset();
  assert.deepEqual(r.complete(),[]);
});

function frame(ms:number,draw:number):ProfileFrame{
  return {seq:1,start:1000,end:1000+draw,ms,time:0,parts:{submit:draw,gap:ms-draw},batches:{},
    programs:0,textures:0,geometries:0,opaque:0,transparent:0,draws:0,triangles:0};
}

test("rank bottlenecks without adding parallel work or treating missing samples as zero",()=>{
  const a=frame(10,6),b=frame(30,18);
  a.simulation={start:980,ms:13};
  a.hud={start:1006,ms:5};
  b.gpu=15;
  b.batches.Buildings={ms:5,calls:120,triangles:7000};
  const result=analyze([a,b],60);
  assert.equal(result.fps,50);
  assert.equal(result.render.mean,12);
  assert.equal(result.gpu.mean,15);
  assert.equal(result.gpu.count,1);
  assert.equal(result.sim.mean,13);
  assert.equal(result.hud.mean,5);
  assert.equal(result.late,1);
  assert.equal(result.stats[0].key,"submit");
  assert.equal(result.stats[0].late,18);
  assert.equal(result.stats[0].peakIndex,1);
  assert.equal(result.batches[0].peakIndex,1);
  assert.equal(result.worst,1);
  assert.equal(analyze([a,b],120).late,2);
  const spans=timelineTrace([a,b]).traceEvents.filter(e=>e.ph==="X");
  assert.deepEqual(spans.map(e=>[e.tid,e.ts,e.dur]),[[0,20000,6000],[1,0,13000],[2,26000,5000],[0,20000,18000]]);
});

test("WebGPU records preparation and candidate triangles independently of WebGL calls",()=>{
  const rec=frameRecorder(),mesh=new Mesh(),material=new ShaderMaterial({uniforms:{disc:{value:null}}});
  const t=performance.now();
  rec.begin(1,100,t,t);
  rec.prepared(material,mesh,180,t);
  rec.prepared(material,mesh,95,t);
  rec.end(info);
  const batch=rec.frames[0].batches["Unit shadows"];
  assert.equal(batch.calls,2);
  assert.equal(batch.triangles,275);
  assert.ok(batch.ms>=0);
  assert.equal(rec.frames[0].gpu,undefined);
});

test("capture the submitted draw deltas and restore the original Three renderer",()=>{
  const rec=frameRecorder();
  const renderer={info:{render:{calls:0,triangles:0},memory:info.memory},
    renderBufferDirect(){this.info.render.calls+=2;this.info.render.triangles+=500;}};
  const original=renderer.renderBufferDirect;
  const restore=rec.observe(renderer as unknown as WebGLRenderer);
  rec.begin(1,0,0,0);
  (renderer.renderBufferDirect as Function)(null,null,null,{defines:{MATERIAL:0}},{userData:{}},null);
  rec.end(renderer.info);
  assert.equal(rec.frames[0].batches.Buildings.calls,2);
  assert.equal(rec.frames[0].batches.Buildings.triangles,500);
  restore();
  assert.equal(renderer.renderBufferDirect,original);
});
