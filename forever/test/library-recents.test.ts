import {test} from "node:test";
import assert from "node:assert/strict";
import {latestRuns,runHistory} from "../src/library-recents.ts";

function store(){
  const rows=new Map<string,string>();
  return {
    getItem:(key:string)=>rows.get(key)??null,
    setItem:(key:string,value:string)=>{rows.set(key,value);},
    removeItem:(key:string)=>{rows.delete(key);}
  };
}
const report=(n:number)=>({code:String(n).padStart(16,"0"),title:"Raid "+n});

test("viewing pulls updates a single report and preserves its date and zone",()=>{
  const storage=store(),history=runHistory(7,storage);
  history.visit({...report(1),zone:"Hyjal",startTime:1000});
  history.visit(report(2));
  history.visit({...report(1),fight:4,boss:"Bandalar"});
  history.visit({...report(1),fight:5,boss:"Ancient of Decay"});
  assert.equal(history.entries().length,2);
  assert.deepEqual(history.entries()[0],{...report(1),zone:"Hyjal",startTime:1000,fight:5,boss:"Ancient of Decay"});
  assert.deepEqual(runHistory(7,storage).entries()[0],history.entries()[0]);
  assert.equal(runHistory(8,storage).entries().length,0);
  history.clear();
  assert.equal(runHistory(7,storage).entries().length,0);
});
test("run history stays bounded even when session storage is disabled",()=>{
  const blocked=()=>{throw Error("Storage disabled");};
  const history=runHistory(2,{getItem:blocked,setItem:blocked,removeItem:blocked});
  for(let n=0;n<20;n++)history.visit(report(n));
  assert.deepEqual(history.entries().map(row=>row.code),Array.from({length:12},(_,i)=>report(19-i).code));
  history.clear();
  assert.equal(history.entries().length,0);
});
test("starred profiles show their three newest distinct reports without reordering WCL results",()=>{
  const logs=[2,4,1,3,4].map(n=>({...report(n),startTime:n,endTime:n+100,owner:null,guild:null,zone:null,visibility:"public"}));
  assert.deepEqual(latestRuns(logs).map(r=>r.startTime),[4,3,2]);
  assert.deepEqual(logs.map(r=>r.startTime),[2,4,1,3,4]);
});
