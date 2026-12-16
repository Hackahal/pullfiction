import {test} from "node:test";
import assert from "node:assert/strict";
import {comparisonFile} from "../src/comparison-file.ts";
import {compare,pairedGroups,reportLinks,sharedCasts} from "../src/comparison.ts";

const dest={map:2981,encounterID:3337,difficulty:3};
function fixture(swap=false){
  const A=swap?2:1,B=swap?1:2,boss=swap?5:3,pet=swap?3:5;
  const startTime=swap?5678:1234;
  const actors=[
    {type:"Player",id:A,gameID:801,subType:"Rogue",server:"PvP",name:"Anna"},
    {type:"Player",id:B,gameID:802,subType:"Paladin",server:"PvP",name:"Kyn"},
    {type:"Pet",id:pet,petOwner:A,name:"Pet"},
    {type:"NPC",id:boss,gameID:250079,subType:"Boss",name:"Valdrus"},
    {type:"NPC",id:4,gameID:21,subType:"Add",name:"Add"},
  ];
  const hit=(sourceID:number,targetID:number,amount:number)=>({sourceID,targetID,amount,type:"damage",timestamp:startTime+600,abilityGameID:99});
  return {gameVersion:"forever",report:{code:swap?"abcdefghijklmnop":"1234567890123456",title:"Night"},
    fight:{id:4,startTime,endTime:startTime+1000,gameZone:{id:dest.map},difficulty:3,
      name:"Valdrus",encounterID:dest.encounterID,enemyNPCs:[{id:boss},{id:4}]},actors,
    abilities:[{gameID:99,name:"Spell"}],events:[
      {sourceID:boss,type:"begincast",timestamp:startTime+(swap?300:100),abilityGameID:13},
      hit(A,boss,swap?20:30),hit(B,boss,50),hit(A,4,10),hit(pet,boss,5),
      {...hit(A,boss,10000),fake:true},{...hit(A,boss,10000),fight:8}
    ]};
}
const first=()=>({...comparisonFile(fixture(),dest).read(4,{}),external:undefined});
test("same pull numbers and reordered actor IDs across reports never imply shared identity",()=>{
  const a=first(),raw=fixture(true);
  const b=comparisonFile({format:"pullfiction.project",replay:raw},dest).read(4,{99:{name:"Spell",icon:32}});
  assert.equal(b.stats.combat.spells[99].icon,32);
  const links=reportLinks(a.stats,b.stats);
  assert.deepEqual([...links],[[1,2],[2,1],[3,5]]);
  assert.deepEqual(sharedCasts(a.stats,b.stats,links).map(c=>[c.spell,c.a,c.b]),[[13,100,300]]);
  const p=compare(a,b,"damage",[0,1000],[0,0],200)!;
  assert.deepEqual([p.left.total,p.right.total,p.duration],[95,85,800]);
  assert.deepEqual(pairedGroups(p,"actor").map(g=>[g.key,g.delta]),[["1",-10],["2",0]]);
  const targets=pairedGroups(p,"target");
  assert.deepEqual(targets.map(g=>g.delta),[-10,undefined,undefined]);
  const filtered=compare(a,b,"damage",[0,1000],[1,2],0,{target:"3/1",source:"1/1",spell:"99"})!;
  assert.deepEqual([filtered.left.total,filtered.right.total],[30,20]);
  assert.deepEqual(filtered.right.rows.map(r=>r.event),[raw.events[1]]);
  assert.equal(compare(a,b,"damage",[0,1000],[1,2],0,{target:"3/1"},false)?.right.total,20);
  assert.throws(()=>compare(a,b,"damage",[0,1000],[0,0],0,{target:"4/1"}),/cannot be identified/);
});

test("incomplete, duplicated and contradictory identities leave unpaired rows",()=>{
  const a=first(),raw=fixture(true);
  raw.actors[0].server="PvE";
  raw.actors[1].gameID=0;
  raw.actors[3].gameID=250080;
  const b=comparisonFile(raw,dest).read(4,{});
  const links=reportLinks(a.stats,b.stats);
  assert.equal(links.size,0);
  assert.equal(sharedCasts(a.stats,b.stats,links).length,0);
  const p=compare(a,b,"damage",[0,1000],[0,0])!;
  const rows=pairedGroups(p,"actor");
  assert.equal(rows.length,4);assert.ok(rows.every(r=>r.delta===undefined));
  const c=first().stats;
  c.actors.push({...c.actors[0],id:99});
  c.identities![99]=c.identities![1];
  assert.ok(!reportLinks(a.stats,c).has(1));
});

test("file input rejects missing or incompatible recordings",()=>{
  assert.throws(()=>comparisonFile({format:"pullfiction.project",replay:null},dest),/No replay/);
  assert.throws(()=>comparisonFile({...fixture(),gameVersion:"sod"},dest),/Forever/);
  assert.throws(()=>comparisonFile(fixture(),{...dest,encounterID:42}),/selected boss/);
  assert.throws(()=>comparisonFile(fixture(),{...dest,difficulty:2}),/difficulty/);
  assert.throws(()=>comparisonFile(fixture(),{...dest,map:409}),/map/);
  assert.throws(()=>comparisonFile({...fixture(),events:[]},dest),/No complete/);
  const raw=fixture();raw.actors.push(raw.actors[0]);
  assert.throws(()=>comparisonFile(raw,dest),/duplicate/);
});

test("a gap in buffered combat events cannot turn into a low damage rate",()=>{
  const file=fixture();
  const stream={version:1,history:[[0,1000]],full:[[0,500],[501,1000]]};
  assert.throws(()=>comparisonFile({...file,stream},dest),/No complete/);
  stream.full=[[500,1000],[0,500]];
  assert.equal(comparisonFile({...file,stream},dest).read(4,{}).data.events.length,4);
  stream.full=[[0,1001]];
  assert.throws(()=>comparisonFile({...file,stream},dest),/Invalid buffered/);
});
