import assert from "node:assert/strict";
import test from "node:test";
import {Quaternion} from "three";
import {combatPipeline,type CombatCache} from "../src/combat-pipeline.ts";
import type {Job,Reply,Setup} from "../src/combat-worker.ts";
import type {Scene} from "../src/scene.ts";

class Simulated {
  static all:Simulated[]=[];
  sent:(Setup|Job)[]=[];
  stopped=false;
  constructor(){Simulated.all.push(this);}
  onmessage?:({data}:{data:Reply})=>void;
  onerror?:()=>void;
  postMessage(data:Setup|Job,transfer:ArrayBuffer[]){
    this.sent.push(structuredClone(data,{transfer}));
  }
  reply(t:number){
    this.onmessage!({data:{t,buffer:new ArrayBuffer(16)}});
  }
  terminate(){this.stopped=true;}
}

test("combat pipeline discards stale times, keeps one job and transfers model ownership across chapters",async t=>{
  const initial=globalThis.Worker;
  globalThis.Worker=Simulated as unknown as typeof Worker;
  t.after(()=>{globalThis.Worker=initial;});
  const cache:CombatCache={};
  const scene={resources:["model:id:11","read:id:15"],appearances:[],effectMeshes:[11],particleModels:[11,12],ribbonModels:[]} as unknown as Scene;
  const eye=new Quaternion();
  const files=new Map([["model:id:11",new Uint8Array([5])],["model:id:12",new Uint8Array([7])]]);
  const open=()=>combatPipeline(scene,k=>files.get(k)!,undefined,cache);
  const a=open(),worker=Simulated.all[0];
  const setup=worker.sent[0] as Setup;
  assert.equal(setup.models.size,2);
  assert.deepEqual(setup.scene.resources,["read:id:15"]);
  assert.equal(files.get("model:id:11")![0],5);
  assert.equal(setup.models.get("model:id:11")![0],5);
  const ready=a.warm(1,eye);
  worker.onmessage!({data:{ready:true}});
  worker.reply(1);
  await ready;
  const frame=a.take(1,eye)!;
  assert.equal(frame.rotated,false);
  a.recycle(frame);
  a.submit(2,eye);
  assert.equal(frame.buffer.byteLength,0);
  a.submit(3,eye);
  assert.equal(worker.sent.length,3);
  assert.equal(a.pending(3,()=>assert.fail()),false);
  assert.equal(a.pending(2,()=>assert.fail()),true);
  a.cancel();
  worker.reply(2);
  assert.equal(a.take(3,eye),undefined);
  a.submit(4,eye);
  let woke=0;
  a.pending(4,()=>woke++);
  worker.reply(4);
  assert.equal(woke,1);
  assert.equal(a.take(4,eye.set(0,0,1,0))!.rotated,true);
  a.dispose(true);
  files.set("model:id:12",new Uint8Array([9]));
  scene.resources=["read:id:16"];
  const b=open();
  await Promise.resolve();
  assert.equal(worker.stopped,false);
  const setup2=worker.sent.at(-1) as Setup;
  assert.deepEqual(setup2.scene.resources,["read:id:16"]);
  assert.deepEqual(setup2.retain,["model:id:11"]);
  assert.deepEqual([...setup2.models.keys()],["model:id:12"]);
  const warming=b.warm(1,eye);
  b.dispose(true);
  await warming;
  assert.ok(worker.stopped);
  const c=open();
  const active=Simulated.all.at(-1)!;
  const cold=c.warm(10,eye);
  active.onerror!();
  await cold;
  assert.equal(c.take(10,eye),undefined);
  assert.ok(active.stopped);
  c.dispose();
});

test("parallel preparation waits for every lane and rejects old results on seek",async t=>{
  const initial=globalThis.Worker;
  globalThis.Worker=Simulated as unknown as typeof Worker;
  t.after(()=>{globalThis.Worker=initial;});
  const data={resources:[],appearances:[],effectMeshes:[],particleModels:[],ribbonModels:[]} as unknown as Scene;
  const pipeline=combatPipeline(data,()=>new Uint8Array(),undefined,{},false,2);
  const workers=Simulated.all.slice(-2);
  const q=new Quaternion(),warm=pipeline.warm(20,q);
  for(const [i,w] of workers.entries()){
    const setup=w.sent[0] as Setup;
    assert.equal(setup.lane,i);
    assert.equal(setup.lanes,2);
    w.onmessage!({data:{ready:true}});
  }
  workers[1].reply(20);
  let count=0;
  assert.ok(pipeline.pending(20,()=>count++));
  workers[0].reply(20);
  await warm;
  assert.equal(count,1);
  const frame=pipeline.take(20,q)!;
  assert.notEqual(frame.select(0),frame.select(1));
  assert.equal(frame.select(1,1),frame.select(0));
  frame.verify=true;
  assert.equal(frame.select(1)?.verify,true);
  pipeline.recycle(frame);
  pipeline.submit(30,q);
  assert.ok(frame.peers!.every(p=>!p.buffer.byteLength));
  assert.ok(pipeline.pending(30,()=>assert.fail("old frame resumed after seek")));
  workers[0].reply(30);
  pipeline.cancel();
  workers[1].reply(30);
  assert.equal(pipeline.take(400,q),undefined);
  pipeline.submit(401,q);
  for(const w of workers)w.reply(401);
  assert.ok(pipeline.take(401,q.set(0,0,1,0))?.peers?.every(f=>f.rotated));
  pipeline.dispose();
  assert.ok(workers.every(w=>w.stopped));
});
