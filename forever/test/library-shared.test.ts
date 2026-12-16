import test from "node:test";
import assert from "node:assert/strict";
import {sharedLoad} from "../src/library-shared.ts";

test("opening the editor during report loading shares events and detaching one view leaves the other alive",async()=>{
  const read=sharedLoad<string,number>(),a=new AbortController(),b=new AbortController();
  const updates:number[]=[];let calls=0;
  const start=async(signal:AbortSignal,send:(n:number)=>void)=>{
    calls++;send(1);a.abort();signal.throwIfAborted();send(2);return "pull";
  };
  const report=read("1",a.signal,start,n=>updates.push(-n));
  const editor=read("1",b.signal,start,n=>updates.push(n));
  await assert.rejects(report);assert.equal(await editor,"pull");assert.equal(calls,1);
  assert.deepEqual(updates,[-1,1,2]);
});
test("last cancellation stops the request and a retry starts cleanly",async()=>{
  const read=sharedLoad<string,never>(),a=new AbortController();
  let stopped=false;
  const first=read("1",a.signal,async signal=>{
    a.abort();stopped=signal.aborted;return "stale";
  });
  await assert.rejects(first);assert.equal(stopped,true);
  assert.equal(await read("1",new AbortController().signal,async()=>"fresh"),"fresh");
});
