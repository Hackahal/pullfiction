import {test} from "node:test";
import assert from "node:assert/strict";
import {compare,comparisonBins,pairedGroups,pairedPeriod,perSecond,sharedCasts} from "../src/comparison.ts";
import {buildHud} from "../src/hud-data.ts";
import {pullEvidence} from "../src/evidence.ts";

function sample(id:number,delay=0,repeat=false){
  const start=10000*id,chapter={id,start,duration:2000};
  const actors=[{id:1,type:"Player"},{id:2,type:"Player"},{id:3,type:"Pet",petOwner:1},
    {id:4,type:"NPC",name:"Boss"},{id:5,type:"NPC",name:"Add"}];
  const hit=(ms:number,sourceID:number,targetID:number,amount:number)=>({
    timestamp:start+ms+delay,sourceID,targetID,type:"damage",amount,abilityGameID:99
  });
  const events=[hit(0,1,4,50),hit(100,3,4,20),hit(200,1,5,10),hit(200,4,1,2),hit(201,1,4,2000),
    ...(id===1?[hit(100,2,4,25)]:[]),
    ...["begincast","begincast","cast"].map((type,i)=>({type,timestamp:start+delay+50*i,sourceID:4,abilityGameID:7}))];
  const raw={actors,events};
  const data=pullEvidence(raw,chapter);
  const lives=[4,5,...(repeat?[4]:[])].map((actor,i)=>({id:actor,instance:i===2?2:1,fight:id,name:"Unit",boss:actor===4,
    start:0,end:2000,first:"combat" as const,last:"wipe" as const}));
  return {data,stats:buildHud(raw,chapter,undefined,data,lives)};
}
test("align the same reported occurrence, separating starts and releases",()=>{
  const a=sample(1),b=sample(2,450);
  assert.deepEqual(sharedCasts(a.stats,b.stats).map(m=>[m.kind,m.n,m.a,m.b]),[
    ["start",1,0,450],["start",2,50,500],["release",1,100,550]]);
  assert.deepEqual(sharedCasts(a.stats,sample(2,450,true).stats),[]);
});
test("shared time never pads either side of the alignment",()=>{
  assert.deepEqual(pairedPeriod([0,2000],2000,1600,200),{a:[0,1400],b:[200,1600],clipped:true,duration:1400});
  assert.deepEqual(pairedPeriod([0,2000],1600,2000,-200),{a:[200,1600],b:[0,1400],clipped:true,duration:1400});
  assert.equal(pairedPeriod([1800,2000],2000,1000,0),undefined);
  assert.equal(perSecond(7,200),35);
  assert.equal(perSecond(1,0),undefined);
});
test("same player, shared range, pets attributed or explicitly excluded",()=>{
  const a=sample(1),b=sample(2,450);
  const owners=compare(a,b,"damage",[0,200],[1,1],450)!;
  assert.equal(owners.left.total,80);assert.equal(owners.right.pet,20);
  assert.deepEqual(comparisonBins(owners,2).bins,[
    {from:0,to:99,left:50,right:50},{from:100,to:200,left:30,right:30}]);
  const noPets=compare(a,b,"damage",[0,200],[1,1],450,{target:"4/1",spell:"99"},false)!;
  assert.equal(noPets.left.total,50);assert.equal(noPets.right.total,50);
  assert.equal(compare(a,a,"damage",[100,100],[1,2])!.right.total,25);
  assert.equal(compare(a,b,"taken",[0,200],[1,1],450,{},false)!.right.total,2);
});
test("absent players and local add identities never get false deltas",()=>{
  const a=sample(1),b=sample(2,450);
  const raid=compare(a,b,"damage",[0,200],[0,0],450)!;
  const targets=pairedGroups(raid,"target");
  assert.equal(targets.find(g=>g.key==="4/1")?.delta,-25);
  assert.equal(targets.filter(g=>g.delta===undefined).length,2);
  assert.deepEqual(pairedGroups(raid,"actor").map(g=>[g.key,g.delta]),[["1",0],["2",undefined]]);
  assert.throws(()=>compare(a,b,"damage",[0,200],[2,2]),/absent/);
  assert.throws(()=>compare(a,b,"damage",[0,200],[1,1],450,{target:"5/1"}),/cannot be identified/);
  assert.equal(compare(a,a,"damage",[0,200],[1,2],0,{target:"5/1"})!.left.total,10);
});
