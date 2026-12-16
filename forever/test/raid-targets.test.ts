import test from "node:test";
import assert from "node:assert/strict";
import {guildIndex} from "../src/guilds.ts";
import {copyRaidTargets,raidTargetClips} from "../src/raid-targets.ts";
import {readStrategy} from "../src/plan-document.ts";
import type {Unit} from "../src/log.ts";
import type {PositionAt} from "../src/plan-review.ts";

const player={id:1,type:"Player",gameID:23,name:"Alice Green",server:"PvP",subType:"Mage"};
const detail={id:1,guid:23,name:player.name,region:"EU"};
const entry={name:player.name,server:"PvP",subType:"Mage",region:"eu",guild:"Silver"};
const raw=(actor:object=player,info:object=detail)=>({actors:[actor],report:{guild:{name:"Other"}},
  playerDetails:{data:{playerDetails:{dps:[info]}}}});
test("guild labels require per-character evidence and reject ambiguous or mismatched rosters",()=>{
  assert.equal(guildIndex(raw()).size,0);
  assert.equal(guildIndex(raw(),[entry]).get(1),"Silver");
  for(const conflict of [{region:"US"},{server:"PvE"},{name:"Alice Grey"},{subType:"Priest"}])
    assert.equal(guildIndex(raw(),[{...entry,...conflict}]).size,0);
  assert.equal(guildIndex(raw(),[entry,{...entry,guild:"Another"}]).size,0);
  assert.equal(guildIndex(raw(player,{...detail,guid:900}),[entry]).size,0);
});
test("prefer report guild to profile guild and external roster data",()=>{
  const actor={...player,profile:{source:"wcl",guild:"Blue"}};
  assert.equal(guildIndex(raw(actor),[entry]).get(1),"Blue");
  assert.equal(guildIndex(raw(actor,{...detail,guild:{name:"Red"}}),[entry]).get(1),"Red");
});

const clips=raidTargetClips({1:[[100,8],[300,0]],2:[[300,8],[600,7],[600,1]]},{1:"Alice Green",2:"Sentinel"},800);
test("raid marker tracks follow observed handoffs and drop zero-length replacements",()=>{
  assert.deepEqual(clips.map(c=>[c.id,c.icon,c.start,c.end]),[[1,8,100,300],[2,8,300,600],[2,1,600,800]]);
});
const npc:Unit={type:"NPC",id:2,instance:1,role:"Boss",entry:90,track:{samples:[{x:1,y:3,t:350,facing:null}],breaks:[]}};
const alice:Unit={...npc,type:"Player",id:1,entry:0};
const at:PositionAt=(u,t)=>u===npc&&t===300?{kind:"unknown",reason:"outside"}:
  {kind:"observed",x:1,y:3,z:2,vx:0,vy:0,t,facing:null};
test("an editable copy retains timings and follows portable anchors, including when observations precede positions",()=>{
  const {layer,skipped}=copyRaidTargets(clips,new Map([[1,alice],[2,npc]]),at);
  assert.deepEqual(skipped,[]);
  const doc=readStrategy(JSON.stringify({version:3,name:"Example",map:11,encounter:33,layers:[layer]}),11,33);
  assert.deepEqual(doc.layers[0].marks.map(m=>[m.marker,m.start,m.end,m.anchor]),[
    [8,100,300,{kind:"player",name:"Alice Green"}],[8,300,600,{kind:"boss",entry:90}],[1,600,800,{kind:"boss",entry:90}]]);
});
test("a repeated creature is never copied as a different spawn",()=>{
  const {layer,skipped}=copyRaidTargets(clips,new Map([[1,alice],[2,npc],[3,{...npc,instance:2}]]),at);
  assert.deepEqual(skipped,["Sentinel","Sentinel"]);
  assert.equal(layer.marks.length,1);
});
