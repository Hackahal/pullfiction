import {test} from "node:test";
import assert from "node:assert/strict";
import {characterPull,compareNights,nights,percentileColor,rosterChange} from "../src/library-journal.ts";
import {runHistory} from "../src/library-recents.ts";
import {raceRows} from "../src/library-insights.ts";
import type {Listing} from "../src/library-wcl.mjs";

const player={kind:"character" as const,name:"Sage",realm:"pvp",region:"eu"};
test("regional and realm standings never borrow a missing rank from the world board",()=>{
  const rows=[{name:"Guild",kills:12,worldRank:50,regionRank:30}];
  assert.equal(raceRows(rows,13,"world")[0].rank,50);
  assert.equal(raceRows(rows,13,"region")[0].rank,30);
  assert.equal(raceRows(rows,13,"realm")[0].rank,undefined);
});
function log(code:string,day:number,hour:number,duration=70000):Listing{
  const startTime=new Date(2026,1,day,hour).getTime();
  return {code,title:"Run",startTime,endTime:startTime+duration,owner:null,guild:null,zone:null,visibility:"public",
    masterData:{actors:[{id:7,name:"Sage",server:"PvP",subType:"Mage"}]},
    fights:[{id:11,encounterID:3337,startTime:0,endTime:duration,name:"Bandalar",difficulty:3,size:40,
      gameZone:null,enemyNPCs:[],completeRaid:false,kill:true,friendlyPlayers:[7]}]};
}

test("profile playback requires participation and resolves the right character across realms",()=>{
  const listing=log("a",2,20);
  listing.masterData!.actors.unshift({id:4,name:"Sage",server:"Other",subType:"Mage"});
  assert.equal(characterPull(listing,player)?.actor.id,7);
  assert.equal(characterPull(listing,{...player,realm:"Other"}),undefined);
  listing.masterData!.actors[0].server="PvP";
  assert.equal(characterPull(listing,player),undefined);
});
test("profile playback skips synthetic full raids, prefers kills and allows a progression wipe",()=>{
  const listing=log("b",2,20),f=listing.fights![0];
  listing.fights=[{...f,id:1,completeRaid:true},{...f,id:2,kill:false},f];
  assert.equal(characterPull(listing,player)?.fight.id,11);
  listing.fights.pop();
  assert.equal(characterPull(listing,player)?.fight.id,2);
});
test("a raid continuing past midnight stays together until four, with duplicate pulls removed",()=>{
  const a=log("a",2,20),b=log("b",3,1),c=log("c",3,4);
  const days=nights([a,b,a,c]);
  assert.deepEqual(days.map(day=>day.kills),[1,2]);
  assert.equal(days[1].logs[0],b);
});
test("time deltas require the same boss, difficulty, raid size and a kill on both nights",()=>{
  const a=log("a",2,20),b=log("b",4,20,60000);
  const delta=()=>compareNights(nights([a])[0],nights([b])[0])[0].delta;
  assert.equal(delta(),-10000);
  const f=b.fights![0];
  f.difficulty=4;assert.equal(delta(),undefined);
  f.difficulty=3;f.size=20;assert.equal(delta(),undefined);
  f.size=40;f.kill=false;assert.equal(delta(),undefined);
  f.kill=true;f.encounterID=3338;assert.equal(delta(),undefined);
});
test("roster differences match by realm as well as character name",()=>{
  const a=log("a",2,20),b=log("b",4,20);
  b.masterData!.actors[0].server="Other";
  const {joined,absent}=rosterChange(nights([a])[0],nights([b])[0]);
  assert.equal(joined[0].realm,"Other");
  assert.equal(absent[0].realm,"PvP");
});
test("missing and zero percentiles are distinct, with changes at the rank thresholds",()=>{
  for(const n of [25,50,75,95,99,100])assert.notEqual(percentileColor(n),percentileColor(n-.01));
  assert.notEqual(percentileColor(),percentileColor(0));
});
test("replay checkpoints remain per account, ignore invalid times and clear with history",()=>{
  const kv=new Map<string,string>();
  const storage={getItem:(k:string)=>kv.get(k)??null,setItem:(k:string,v:string)=>kv.set(k,v),removeItem:(k:string)=>kv.delete(k)};
  const saved={code:"1234567890ABCdef",fight:2,ms:14312,boss:"Sage"};
  const a=runHistory(1,storage);a.checkpoint(saved);a.checkpoint({...saved,ms:-1});
  assert.deepEqual(runHistory(1,storage).resume(),saved);
  assert.equal(runHistory(2,storage).resume(),undefined);
  a.clear();assert.equal(runHistory(1,storage).resume(),undefined);
});
