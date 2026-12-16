import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {CombatFrame} from "../src/combat-frame.ts";

function batch(ribbon:boolean,drawn:number){
  const geom=new T.InstancedBufferGeometry();
  const stride=ribbon?5:19;
  const buffer=new T.InstancedInterleavedBuffer(new Float32Array(stride*12),stride);
  geom.setAttribute(ribbon?"position":"center",new T.InterleavedBufferAttribute(buffer,3,0));
  if(ribbon)geom.setDrawRange(0,(drawn/2-1)*6);
  else geom.instanceCount=drawn;
  const tint=new T.Vector4();
  const mesh=new T.Mesh(geom,new T.ShaderMaterial({uniforms:{tint:{value:tint}}}));
  mesh.visible=drawn>0;
  return {mesh,buffer,geom,tint};
}

test("combat packets preserve socket precision, sprite prefixes, hidden siblings and ribbon ranges",()=>{
  const send=new CombatFrame(true,new ArrayBuffer(16));
  const pose=new T.Matrix4().makeRotationZ(1/9).setPosition(125.123456789,1/7,1/11);
  const a=batch(false,3),b=batch(false,0),c=batch(true,6);
  a.buffer.array.fill(1/3);
  c.buffer.array.fill(2/7);
  c.tint.set(.2,.8,.123,.45);
  send.pose(123,1,7,9,[pose]);
  send.placement(pose);
  send.stream(88,new T.Group().add(a.mesh,b.mesh));
  send.stream(88,new T.Group().add(c.mesh),true);
  send.pose(456,2,7,9);
  send.end();
  const original=send.buffer;
  const receive=new CombatFrame(false,structuredClone(original,{transfer:[original]}));
  assert.equal(original.byteLength,0);
  const result=new T.Matrix4();
  assert.ok(receive.pose(123,1,7,9,[result]));
  assert.deepEqual(result,pose);
  receive.rotated=true;
  assert.equal(receive.placement(new T.Matrix4()),false);
  const x=batch(false,0),y=batch(false,6),z=batch(true,2);
  assert.ok(receive.stream(88,new T.Group().add(x.mesh,y.mesh)));
  assert.equal(x.geom.instanceCount,3);
  assert.ok(x.mesh.visible);
  assert.equal(y.mesh.visible,false);
  assert.equal(y.geom.instanceCount,0);
  assert.deepEqual(x.buffer.array.slice(0,57),a.buffer.array.slice(0,57));
  assert.equal(x.buffer.array[57],0);
  assert.ok(receive.stream(88,new T.Group().add(z.mesh),true));
  assert.equal(z.geom.drawRange.count,12);
  assert.deepEqual(z.tint,c.tint);
  assert.deepEqual(z.buffer.array.slice(0,30),c.buffer.array.slice(0,30));
  assert.equal(receive.pose(456,2,7,9,[result]),false);
  receive.end();
});

test("packet validation rejects wrong actors, batches and unread records",()=>{
  const sender=new CombatFrame(true);
  sender.pose(1,2,3,4,[]);
  sender.stream(77,new T.Group().add(batch(false,1).mesh));
  sender.end();
  const read=new CombatFrame(false,sender.buffer);
  assert.throws(()=>read.pose(1,3,3,4,[]),/out of sync/);
  assert.ok(read.pose(1,2,3,4,[]));
  assert.throws(()=>read.end(),/out of sync/);
  assert.throws(()=>read.stream(77,new T.Group()),/out of sync/);
});
