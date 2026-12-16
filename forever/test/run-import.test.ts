import test from "node:test";
import assert from "node:assert/strict";
import {keepRun,runURL} from "../src/run-url.ts";
import {readImport,importer} from "../tools/run-import.ts";
import {packRun} from "../src/run-payload.ts";
import {createServer} from "node:http";
import {once} from "node:events";

test("imported data stays scoped through workers, standalone plans and replay links",()=>{
  const id="a3".repeat(16),query="?fight=1&run="+id;
  assert.equal(runURL("/chapter/1","?fight=1"),"/chapter/1");
  assert.equal(runURL("/chapter/1",query),"/run/"+id+"/chapter/1");
  assert.equal(keepRun("/chapter-worker.js",query),"/chapter-worker.js?run="+id);
  assert.equal(keepRun("/?plan=4&return=1",query),"/?plan=4&return=1&run="+id);
  assert.equal(keepRun("/?fight=1","?plan=4"),"/?fight=1");
  for(const key of ["","bad","../","%2f","0".repeat(33)])assert.throws(()=>runURL("/raid.json","?run="+key));
});

test("the single-pull endpoint requires a single Forever pull in an installed raid map",()=>{
  const raw={gameVersion:"forever",report:{code:"abcd".repeat(4)},fight:{id:5,startTime:10,endTime:60,
    gameZone:{id:2981}},events:[{type:"cast",timestamp:25}],actors:[]};
  const read=(obj:unknown)=>readImport({kind:"forever-pull",body:Buffer.from(JSON.stringify(obj)),shared:new Set()},id=>id!==3052);
  assert.deepEqual(read(raw),raw);
  assert.throws(()=>read({...raw,fight:{...raw.fight,gameZone:{id:2}}}),/matching raid map/);
  assert.throws(()=>read({...raw,fight:{...raw.fight,gameZone:{id:3052}}}),/matching raid map/);
  assert.equal(read({...raw,fight:{...raw.fight,gameZone:{id:249}}}).fight.gameZone.id,249);
  for(const bad of [{gameVersion:"vanilla"},{fight:{...raw.fight,chapters:[raw.fight]}},{events:[]},{replay:raw},
    {report:{code:"not a report"}}])assert.throws(()=>read({...raw,...bad}),/Cannot prepare replay/);
});

test("full runs accept timed boss and trash chapters only within one installed map and report interval",()=>{
  const gameZone={id:2981};
  const first={id:2,startTime:40,endTime:60,encounterID:3337,gameZone};
  const next={id:5,startTime:85,endTime:98,encounterID:0,gameZone};
  const read=(chapters:unknown[])=>readImport({kind:"forever-run",shared:new Set(),body:Buffer.from(JSON.stringify({
    gameVersion:"forever",report:{code:"ABcd".repeat(4)},actors:[],events:[{timestamp:45}],
    fight:{id:"run",completeRaid:true,startTime:40,endTime:98,gameZone,chapters}
  }))},id=>id===2981);
  assert.deepEqual(read([first,next]).fight.chapters,[first,next]);
  for(const bad of [[],[first,first],[{...first,gameZone:{id:249}}],[{...first,startTime:39}],
    [{...next,endTime:99}],[{...first,endTime:40}],[{...first,completeRaid:true}],[{...first,chapters:[next]}]])
    assert.throws(()=>read(bad),/Cannot prepare replay/);
});

test("a full run preserves events across compressed pages and rejects damaged or cancelled imports",async()=>{
  const gameZone={id:2981},pull={id:1,startTime:1,endTime:11000,gameZone};
  const raw={gameVersion:"forever",report:{code:"abcd".repeat(4)},actors:[],
    fight:{...pull,id:"run",completeRaid:true,chapters:[pull]},
    events:Array.from({length:10001},(_,i)=>({timestamp:i+1,name:"Hål"}))};
  const packed=await packRun(raw,new AbortController().signal);
  assert.equal(packed.eventPages.length,2);
  const read=(input:unknown)=>readImport({kind:"forever-run",shared:new Set(),body:Buffer.from(JSON.stringify(input))},()=>true);
  assert.deepEqual(read(packed),raw);
  assert.throws(()=>read({...packed,eventPages:["broken"]}),/event page/);
  assert.throws(()=>read({...packed,events:[]}),/Invalid event pages/);
  await assert.rejects(packRun(raw,AbortSignal.abort()),{name:"AbortError"});
});

test("import endpoint rejects cross-origin and non-JSON requests before launching preparation",async t=>{
  const host="127.0.0.1";
  const server=createServer().listen(0,host);
  t.after(()=>server.close());
  await once(server,"listening");
  const address=server.address();
  assert.ok(address&&typeof address!=="string");
  const base="http://"+host+":"+address.port;
  server.on("request",importer(new Map(),address.port));
  const post=(origin:string,mime:string)=>fetch(base+"/import",{method:"POST",
    headers:{origin,"Content-Type":mime},body:"{}"});
  assert.equal((await post("https://example.test","application/json")).status,403);
  assert.equal((await post(base,"text/plain")).status,415);
});
