import test from "node:test";
import assert from "node:assert/strict";
import {groupKey,series,nearby,runSplits} from "../src/analysis-tools.ts";
import {contributions,type Evidence} from "../src/evidence.ts";
import type {Chapter} from "../src/raid.ts";

test("one-second bins preserve boundary hits, player credit, and target instances",()=>{
  const data:Evidence={fight:1,start:520,duration:2000,players:{1:true},owners:{2:1},
    events:[0,999,1000,2000].map((t,i)=>({timestamp:t+520,type:"damage",sourceID:2,targetID:4,targetInstance:i%2+1,amount:i+1,abilityGameID:40}))};
  const rows=contributions(data,"damage",[0,2000]);
  const trace=series(rows,520,2000,"player","damage","1");
  assert.deepEqual([...trace.values],[3,7]);
  const part=trace.selection([999,1000]);
  assert.equal(part.total,5);
  assert.equal(part.rows[0].event,data.events[1]);
  assert.deepEqual([...series(rows,520,2000,"other","damage","4/2").values],[2,4]);
  assert.equal(groupKey(rows[0],"spell","damage"),"40");
  assert.equal(groupKey(rows[0],"other","taken"),"2/1");
});

test("split clock includes unavailable chapters once, gaps, wipes and an unfinished tail",()=>{
  const chapter=(id:number,start:number,duration:number,kind:Chapter["kind"],reason?:string)=>({id,start,duration,kind,reason,title:"Fight"});
  const run=runSplits([chapter(3,180,40,"Kill"),chapter(2,120,40,"Trash","missing"),chapter(1,100,30,"Wipe"),chapter(4,240,10,"Trash")]);
  assert.deepEqual([run.elapsed,run.combat,run.idle,run.wipes,run.unavailable],[150,110,40,1,30]);
  assert.deepEqual(run.splits.map(s=>[s.finish,s.elapsed,s.kill?.id,s.first?.id]),[[120,120,3,1],[150,30,undefined,4]]);
  assert.equal(runSplits([]).elapsed,0);
});

test("range includes the boundary, separates unknowns and sorts by distance",()=>{
  assert.deepEqual(nearby({x:1,y:1},[{id:1,point:{x:4,y:5}},{id:2},{id:3,point:{x:1,y:0}},{id:4,point:{x:1,y:7}}],5),
    {unknown:1,rows:[{id:3,distance:1},{id:1,distance:5}]});
});
